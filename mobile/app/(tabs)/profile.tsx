import React, { useState, useEffect, useRef } from 'react';
import { type } from '../../constants/design';
import { Text, View, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Image, Modal, TextInput, KeyboardAvoidingView, Platform, Alert, Animated, Easing, Linking, Switch } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { useTabEntranceAnimation } from './_layout';
import * as ImagePicker from 'expo-image-picker';
import { Image as ExpoImage } from 'expo-image';
import { useAuth, useUser, useClerk } from '@clerk/clerk-expo';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Camera, Pen, ChevronRight, Bookmark, Clock, Sparkles, MessageSquare, SlidersHorizontal } from 'lucide-react-native';
import {
  getProfile,
  setUsername,
  submitFeedback,
  effectiveDailyCount,
  deleteUserData,
  getUserStats,
  getInterests,
} from '../../services/profile';
import { FREE_DAILY_LIMIT, refreshPremium } from '../../services/dailyLimit';
import { getStreakCount, getStreakFreezes } from '../../services/streak';
import { getSeenIdeaIds } from '../../services/ideas';
import { getNotifPrefs, setNotifPref, requestNotifications, notificationsGranted, NotifKind, NotifPrefs } from '../../services/notifications';
import StreakBanner from '../../components/StreakBanner';
import PaywallModal from '../../components/PaywallModal';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme, ACCENT_GRADIENT } from '../../theme';
import Purchases from 'react-native-purchases';

export default function ProfileScreen() {
  const { getToken, userId, isLoaded } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark, toggleTheme } = useTheme();
  const tabEntranceX = useTabEntranceAnimation();

  // Rotating half-circle theme icon
  const themeRotationRef = useRef(isDark ? 180 : 0);
  const themeRotateAnim = useRef(new Animated.Value(isDark ? 180 : 0)).current;
  const themeIconRotation = themeRotateAnim.interpolate({
    inputRange: [-7200, 7200],
    outputRange: ['-7200deg', '7200deg'],
    extrapolate: 'extend',
  });

  const FREE_LIMIT = FREE_DAILY_LIMIT;

  const [isSubscribed, setIsSubscribed] = useState(false);
  const [dailyCount, setDailyCount] = useState(0);
  const [streakCount, setStreakCount] = useState(0);
  const [stats, setStats] = useState<{ votes: number; read: number } | null>(null);
  const [ideasRead, setIdeasRead] = useState<number | undefined>(undefined);
  const [topicCount, setTopicCount] = useState<number | null>(null);
  const [freezes, setFreezes] = useState<number | null>(null);
  const [notifPrefs, setNotifPrefs] = useState<NotifPrefs | null>(null);
  const [notifGranted, setNotifGranted] = useState(false);
  useEffect(() => {
    getNotifPrefs().then(setNotifPrefs);
    notificationsGranted().then(setNotifGranted).catch(() => {});
  }, []);

  const toggleNotif = async (kind: NotifKind, on: boolean) => {
    Haptics.selectionAsync();
    if (on && !(await requestNotifications())) {
      Alert.alert(
        'Notifications are off',
        'Turn on notifications for HiveMind in Settings to get these.',
        [{ text: 'Cancel', style: 'cancel' }, { text: 'Open Settings', onPress: () => Linking.openSettings() }]
      );
      return;
    }
    if (on) setNotifGranted(true);
    setNotifPrefs(await setNotifPref(kind, on));
  };
  const [copied, setCopied] = useState(false);
  // The actual RevenueCat App User ID (via getAppUserID) — this is what's
  // searchable in the RevenueCat dashboard, so it's what testers send to get
  // comped Premium. No Clerk fallback: shows "loading…" until it resolves.
  const [rcUserId, setRcUserId] = useState<string | null>(null);
  const effectiveSubscribed = isSubscribed;

  useEffect(() => {
    Purchases.getAppUserID().then(setRcUserId).catch(() => {});
  }, []);

  // Feedback state
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackType, setFeedbackType] = useState<'bug' | 'feature' | 'general'>('general');
  const [feedbackContent, setFeedbackContent] = useState('');
  const [feedbackSending, setFeedbackSending] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);

  // Edit profile state
  const [editOpen, setEditOpen] = useState(false);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editImageUri, setEditImageUri] = useState<string | null>(null);
  const [editImageData, setEditImageData] = useState<string | null>(null);
  const [username, setUsernameState] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  // Reload on every focus. RevenueCat (on device) is the source of truth for the
  // subscription badge. The database flag is maintained by the RevenueCat webhook only;
  // the app must not write it, or any user could grant themselves Premium.
  useFocusEffect(
    React.useCallback(() => {
      if (!isLoaded || !userId) return;
      (async () => {
        try {
          const token = await getToken({ template: 'supabase' });
          const [p, sc, rcPremium, st, topics] = await Promise.all([
            getProfile(token, userId),
            getStreakCount(token, userId),
            refreshPremium(),
            getUserStats(token, userId).catch(() => null),
            getInterests(token, userId).catch(() => []),
          ]);
          getStreakFreezes(token, userId).then(setFreezes).catch(() => {});
          setUsernameState(p?.username ?? null);
          setIsSubscribed(rcPremium || !!p?.is_subscribed);
          setDailyCount(effectiveDailyCount(p));
          setStreakCount(sc);
          if (st) setStats(st);
          getSeenIdeaIds(userId).then((ids) => setIdeasRead(ids.size)).catch(() => {});
          setTopicCount(topics.length);
        } catch (e) {
          console.error('Profile load error:', e);
        }
      })();
    }, [isLoaded, userId])
  );

  const openEditProfile = () => {
    setEditFirstName(user?.firstName ?? '');
    setEditLastName(user?.lastName ?? '');
    setEditUsername(username ?? '');
    setEditImageUri(null);
    setEditImageData(null);
    setEditError('');
    setEditOpen(true);
  };

  const handlePickImage = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow photo access to change your profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    const asset = result.canceled ? null : result.assets[0];
    if (asset?.base64) {
      setEditImageUri(asset.uri);
      // Clerk on React Native takes the image as a data URL (a fetch()-ed blob is rejected).
      setEditImageData(`data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`);
    }
  };

  const handleSaveProfile = async () => {
    setEditSaving(true);
    setEditError('');
    try {
      // Send only what changed. Empty names are sent as '' so a name can be removed
      // (previously an emptied field was silently ignored).
      const updatePayload: Record<string, string> = {};
      const first = editFirstName.trim();
      const last = editLastName.trim();
      const uname = editUsername.trim();
      if (first !== (user?.firstName ?? '')) updatePayload.firstName = first;
      if (last !== (user?.lastName ?? '')) updatePayload.lastName = last;
      if (uname !== (username ?? '')) {
        if (!uname) throw new Error('Username can’t be empty.');
        const token = await getToken({ template: 'supabase' });
        setUsernameState(await setUsername(token, uname));
      }
      if (Object.keys(updatePayload).length > 0) {
        await user?.update(updatePayload as any);
      }
      if (editImageData) {
        await user?.setProfileImage({ file: editImageData });
      }
      setEditOpen(false);
    } catch (e: any) {
      // Clerk's short message drops the field name ("is unknown"); the long one keeps it.
      const err = e?.errors?.[0];
      const msg = err?.code === 'form_param_unknown'
        ? 'That field can’t be changed right now.'
        : err?.longMessage ?? err?.message ?? e?.message ?? 'Failed to save. Try again.';
      setEditError(msg);
    } finally {
      setEditSaving(false);
    }
  };

  const handleSubmitFeedback = async () => {
    if (!userId || !feedbackContent.trim()) return;
    setFeedbackSending(true);
    try {
      const token = await getToken({ template: 'supabase' });
      await submitFeedback(token, userId, feedbackType, feedbackContent.trim());
      setFeedbackSent(true);
      setFeedbackContent('');
      setTimeout(() => {
        setFeedbackOpen(false);
        setFeedbackSent(false);
        setFeedbackType('general');
      }, 2000);
    } catch {
      // silently fail — analytics only
    } finally {
      setFeedbackSending(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      router.replace('/(auth)/welcome');
    } catch {}
  };

  const handleCopySupportId = async () => {
    if (!rcUserId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await Clipboard.setStringAsync(rcUserId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This will permanently delete your account and all your data. This cannot be undone.' + (isSubscribed ? '\n\nDeleting your account does not cancel your subscription. Cancel it in your App Store settings first.' : ''),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              // Remove the user's rows from Supabase first: deleting only the Clerk
              // login would leave their profile, votes, comments and history behind
              // (App Store Guideline 5.1.1(v) requires deleting the account's data).
              const token = await getToken({ template: 'supabase' });
              if (userId) await deleteUserData(token, userId);
              await user?.delete();
              router.replace('/(auth)/welcome');
            } catch (e: any) {
              Alert.alert('Error', e?.errors?.[0]?.message ?? e?.message ?? 'Failed to delete account. Please try again.');
            }
          },
        },
      ]
    );
  };

  if (!isLoaded) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bg }]}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  const displayName =
    user?.firstName
      ? `${user.firstName}${user.lastName ? ` ${user.lastName}` : ''}`
      : username ?? user?.primaryEmailAddress?.emailAddress ?? 'HiveMind user';

  const avatarLabel = displayName.charAt(0).toUpperCase();

  const todayStr = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();

  return (
    <Animated.View style={{ flex: 1, backgroundColor: colors.bg, transform: [{ translateX: tabEntranceX }] }}>
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.headerTextWrap}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>your profile.</Text>
        </View>
        <TouchableOpacity onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openEditProfile(); }} style={styles.editProfileBtn} activeOpacity={0.7}>
          <Pen size={18} color={colors.muted} strokeWidth={1.8} />
          <Text style={[styles.editProfileLabel, { color: colors.muted }]}>Edit</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 96 }]}
      >
        {/* User info */}
        <View style={[styles.userCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.userCardInner}>
            <TouchableOpacity onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); openEditProfile(); }} activeOpacity={0.8}>
              {user?.imageUrl ? (
                <Image source={{ uri: user.imageUrl }} style={styles.userAvatar} />
              ) : (
                <View style={[styles.userAvatarPlaceholder, { backgroundColor: colors.accent + '33' }]}>
                  <Text style={[styles.userAvatarInitial, { color: colors.accent }]}>{avatarLabel}</Text>
                </View>
              )}
            </TouchableOpacity>
            <View style={styles.userInfo}>
              <Text style={[styles.userEmail, { color: colors.text }]}>{displayName}</Text>
              {username && user?.firstName ? (
                <Text style={[styles.userEmailSub, { color: colors.muted }]}>@{username}</Text>
              ) : user?.primaryEmailAddress?.emailAddress && user?.firstName ? (
                <Text style={[styles.userEmailSub, { color: colors.muted }]}>
                  {user.primaryEmailAddress.emailAddress}
                </Text>
              ) : null}
              <View style={styles.planRow}>
                {effectiveSubscribed ? (
                  <LinearGradient
                    colors={ACCENT_GRADIENT}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.planBadge}
                  >
                    <Text style={[styles.planBadgeText, { color: '#1C1405' }]}>✦ Premium Plan</Text>
                  </LinearGradient>
                ) : (
                  <View style={[styles.planBadge, { backgroundColor: colors.border }]}>
                    <Text style={[styles.planBadgeText, { color: colors.muted }]}>Free Plan</Text>
                  </View>
                )}
                <Text style={[styles.cardCountText, { color: colors.muted }]}>
                  {effectiveSubscribed
                    ? 'Unlimited cards'
                    : `${Math.max(0, FREE_LIMIT - dailyCount)} / ${FREE_LIMIT} cards left`}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Stats: what you've done here, at a glance */}
        <View style={styles.statsRow}>
          {[
            { value: ideasRead, label: ideasRead === 1 ? 'idea read' : 'ideas read' },
            { value: stats?.read, label: stats?.read === 1 ? 'story read' : 'stories read' },
            {
              value: streakCount,
              label: (streakCount === 1 ? 'day streak' : 'days streak') + (freezes ? ` · ❄️${freezes}` : ''),
              flame: true,
            },
          ].map((it) => (
            <View key={it.label} style={[styles.statTile, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.statValueRow}>
                {it.flame && it.value ? (
                  <ExpoImage source={require('../../assets/fire.gif')} style={styles.statFlame} contentFit="contain" />
                ) : null}
                <Text style={[styles.statValue, { color: colors.text }]} maxFontSizeMultiplier={1.3}>
                  {it.value === undefined ? '–' : it.value.toLocaleString()}
                </Text>
              </View>
              <Text style={[styles.statLabel, { color: colors.muted }]} maxFontSizeMultiplier={1.3}>{it.label}</Text>
            </View>
          ))}
        </View>

        {/* Appearance */}
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>APPEARANCE</Text>
        <View style={[styles.rowCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.rowLeft}>
            {/* Half-circle: border wrapper → clip ring → rotating halves (3 layers) */}
            <View style={styles.themeIconBorder}>
              <View style={styles.themeIconClip}>
                <Animated.View style={[styles.themeIconRotator, { transform: [{ rotate: themeIconRotation }] }]}>
                  <View style={styles.themeIconLeft} />
                  <View style={styles.themeIconRight} />
                </Animated.View>
              </View>
            </View>
            <Text style={[styles.rowText, { color: colors.text }]}>
              Dark Mode
            </Text>
          </View>
          {/* Native iOS switch: smooth thumb animation, VoiceOver and haptics for free. */}
          <Switch
            value={isDark}
            onValueChange={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              const next = themeRotationRef.current + (isDark ? -180 : 180);
              themeRotationRef.current = next;
              Animated.timing(themeRotateAnim, {
                toValue: next,
                duration: 600,
                easing: Easing.inOut(Easing.quad),
                useNativeDriver: true,
              }).start();
              toggleTheme();
            }}
            trackColor={{ false: '#D6D0C8', true: '#34C759' }}
            accessibilityLabel="Dark mode"
          />
        </View>

        {/* Notifications (local; scheduled on the device) */}
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>NOTIFICATIONS</Text>
        <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border, marginBottom: 28 }]}>
          {([
            { kind: 'streak', label: 'Streak reminder', detail: '7pm if you haven’t opened the app' },
            { kind: 'briefing', label: 'Morning headline', detail: 'The top story at 8am' },
          ] as const).map(({ kind, label, detail }, i, arr) => (
            <View
              key={kind}
              style={[styles.groupRow, i < arr.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
            >
              <View style={{ flex: 1, paddingVertical: 10 }}>
                <Text style={[styles.rowText, { color: colors.text }]}>{label}</Text>
                <Text style={[styles.groupDetail, { color: colors.muted, fontSize: 12 }]}>{detail}</Text>
              </View>
              <View style={styles.switchWrap}>
                <Switch
                  value={notifGranted && !!notifPrefs?.[kind]}
                  onValueChange={(v) => toggleNotif(kind, v)}
                  trackColor={{ false: '#D6D0C8', true: '#34C759' }}
                  accessibilityLabel={label}
                />
              </View>
            </View>
          ))}
        </View>

        {/* Activity */}
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>ACTIVITY</Text>
        {!effectiveSubscribed ? (
          <TouchableOpacity
            style={{ borderRadius: 16, marginBottom: 4, overflow: 'hidden' }}
            onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); router.push('/upgrade'); }}
            activeOpacity={0.85}
          >
            <LinearGradient
              colors={ACCENT_GRADIENT}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.upgradeRow}
            >
              <View style={styles.rowLeft}>
                <Sparkles size={18} color="#1C1405" strokeWidth={1.8} />
                <Text style={styles.upgradeRowText}>Upgrade to Premium</Text>
              </View>
              <ChevronRight size={18} color="rgba(28,20,5,0.55)" strokeWidth={1.8} />
            </LinearGradient>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={[styles.manageRow, { backgroundColor: isDark ? '#FFFFFF' : '#0E0E12', marginBottom: 4 }]}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              Purchases.showManageSubscriptions().catch(() => {});
            }}
            activeOpacity={0.8}
          >
            <View style={styles.rowLeft}>
              <Sparkles size={18} color={isDark ? '#000000' : '#FFFFFF'} strokeWidth={1.8} />
              <Text style={[styles.manageRowText, { color: isDark ? '#000000' : '#FFFFFF' }]}>Manage Subscription</Text>
            </View>
            <ChevronRight size={18} color={isDark ? 'rgba(0,0,0,0.4)' : 'rgba(255,255,255,0.5)'} strokeWidth={1.8} />
          </TouchableOpacity>
        )}
        <View style={[styles.group, { backgroundColor: colors.card, borderColor: colors.border, marginBottom: 28 }]}>
          {[
            { Icon: Bookmark, label: 'Saved', onPress: () => router.push('/saved') },
            { Icon: Clock, label: 'History', onPress: () => router.push('/history') },
            {
              Icon: SlidersHorizontal,
              label: 'Topics',
              detail: topicCount === null ? undefined : `${topicCount} selected`,
              onPress: () => router.push('/(tabs)/curate'),
            },
          ].map(({ Icon, label, detail, onPress }, i, arr) => (
            <TouchableOpacity
              key={label}
              style={[styles.groupRow, i < arr.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
              activeOpacity={0.6}
              accessibilityRole="button"
            >
              <View style={styles.rowLeft}>
                <Icon size={18} color={colors.muted} strokeWidth={1.8} />
                <Text style={[styles.rowText, { color: colors.text }]}>{label}</Text>
              </View>
              <View style={styles.rowLeft}>
                {detail && <Text style={[styles.groupDetail, { color: colors.muted }]}>{detail}</Text>}
                <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
              </View>
            </TouchableOpacity>
          ))}
        </View>

        {/* Feedback */}
        <Text style={[styles.sectionLabel, { color: colors.muted }]}>FEEDBACK</Text>
        <TouchableOpacity
          style={[styles.navRow, { backgroundColor: colors.card, borderColor: colors.border, marginBottom: 0 }]}
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setFeedbackOpen(true); }}
          activeOpacity={0.7}
        >
          <View style={styles.rowLeft}>
            <MessageSquare size={18} color={colors.muted} strokeWidth={1.8} />
            <Text style={[styles.rowText, { color: colors.text }]}>Give Feedback</Text>
          </View>
          <ChevronRight size={18} color={colors.muted} strokeWidth={1.8} />
        </TouchableOpacity>

        {/* Sign out */}
        <TouchableOpacity
          style={[styles.signOutBtn, { borderColor: colors.border }]}
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); handleSignOut(); }}
          activeOpacity={0.7}
        >
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        {/* Legal links */}
        <View style={styles.legalRow}>
          <TouchableOpacity onPress={() => Linking.openURL('https://www.hivemindnews.xyz/privacy')} activeOpacity={0.7}>
            <Text style={[styles.legalLink, { color: colors.muted }]}>Privacy Policy</Text>
          </TouchableOpacity>
          <Text style={[styles.legalDot, { color: colors.muted }]}>·</Text>
          <TouchableOpacity onPress={() => Linking.openURL('https://www.hivemindnews.xyz/terms')} activeOpacity={0.7}>
            <Text style={[styles.legalLink, { color: colors.muted }]}>Terms of Use</Text>
          </TouchableOpacity>
        </View>

        {/* Support ID — the true RevenueCat App User ID (no Clerk fallback), so
            whatever a tester copies is guaranteed to match RevenueCat search. */}
        <TouchableOpacity style={styles.supportIdRow} onPress={handleCopySupportId} activeOpacity={0.6} disabled={!rcUserId}>
          <Text style={[styles.supportIdText, { color: colors.muted }]}>
            {rcUserId
              ? (copied ? 'Copied!' : `Support ID: ${rcUserId.slice(0, 8)}…${rcUserId.slice(-4)} · tap to copy`)
              : 'Support ID: loading…'}
          </Text>
        </TouchableOpacity>

        {/* Delete account */}
        <TouchableOpacity
          style={styles.deleteAccountBtn}
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); handleDeleteAccount(); }}
          activeOpacity={0.7}
        >
          <Text style={styles.deleteAccountText}>Delete Account</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal
        visible={editOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditOpen(false)}
      >

        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.editModal, { backgroundColor: colors.bg }]}
        >
          {/* Modal header */}
          <View style={[styles.editHeader, { borderBottomColor: colors.border }]}>
            <TouchableOpacity onPress={() => setEditOpen(false)} activeOpacity={0.7}>
              <Text style={[styles.editCancelText, { color: colors.muted }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[styles.editHeaderTitle, { color: colors.text }]}>Edit Profile</Text>
            <TouchableOpacity onPress={handleSaveProfile} disabled={editSaving} activeOpacity={0.7}>
              {editSaving ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Text style={[styles.editSaveText, { color: colors.accent }]}>Save</Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView
            contentContainerStyle={styles.editScrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Avatar picker */}
            <View style={styles.editAvatarSection}>
              <TouchableOpacity onPress={handlePickImage} activeOpacity={0.8} style={styles.editAvatarWrapper}>
                {editImageUri ? (
                  <Image source={{ uri: editImageUri }} style={styles.editAvatar} />
                ) : user?.imageUrl ? (
                  <Image source={{ uri: user.imageUrl }} style={styles.editAvatar} />
                ) : (
                  <View style={[styles.editAvatarPlaceholder, { backgroundColor: colors.accent + '33' }]}>
                    <Text style={[styles.editAvatarInitial, { color: colors.accent }]}>
                      {avatarLabel}
                    </Text>
                  </View>
                )}
                <View style={[styles.editAvatarOverlay, { backgroundColor: 'rgba(0,0,0,0.45)' }]}>
                  <Camera size={20} color="#FFFFFF" strokeWidth={1.8} />
                </View>
              </TouchableOpacity>
              <Text style={[styles.editAvatarHint, { color: colors.muted }]}>
                Tap to change photo
              </Text>
            </View>

            {/* Fields */}
            <View style={styles.editFields}>
              <View style={styles.editFieldGroup}>
                <Text style={[styles.editFieldLabel, { color: colors.muted }]}>USERNAME</Text>
                <TextInput
                  style={[styles.editFieldInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                  value={editUsername}
                  onChangeText={setEditUsername}
                  placeholder="username"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={20}
                />
                <Text style={[type.caption, { color: colors.muted, marginTop: 6 }]}>
                  Shown on your comments. 3–20 letters, numbers, _ or .
                </Text>
              </View>

              <View style={styles.editFieldGroup}>
                <Text style={[styles.editFieldLabel, { color: colors.muted }]}>FIRST NAME</Text>
                <TextInput
                  style={[styles.editFieldInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                  value={editFirstName}
                  onChangeText={setEditFirstName}
                  placeholder="First name"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="words"
                />
              </View>

              <View style={styles.editFieldGroup}>
                <Text style={[styles.editFieldLabel, { color: colors.muted }]}>LAST NAME</Text>
                <TextInput
                  style={[styles.editFieldInput, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
                  value={editLastName}
                  onChangeText={setEditLastName}
                  placeholder="Last name"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="words"
                />
              </View>

              {editError ? (
                <Text style={styles.editErrorText}>{editError}</Text>
              ) : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Feedback Modal */}
      <Modal
        visible={feedbackOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setFeedbackOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.editModal, { backgroundColor: colors.bg }]}
        >
          <View style={[styles.editHeader, { borderBottomColor: colors.border }]}>
            <TouchableOpacity onPress={() => setFeedbackOpen(false)} activeOpacity={0.7}>
              <Text style={[styles.editCancelText, { color: colors.muted }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[styles.editHeaderTitle, { color: colors.text }]}>Give Feedback</Text>
            <TouchableOpacity onPress={handleSubmitFeedback} disabled={feedbackSending || !feedbackContent.trim() || feedbackSent} activeOpacity={0.7}>
              {feedbackSending ? (
                <ActivityIndicator size="small" color={colors.accent} />
              ) : (
                <Text style={[styles.editSaveText, { color: feedbackContent.trim() && !feedbackSent ? colors.accent : colors.muted }]}>Send</Text>
              )}
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.editScrollContent} showsVerticalScrollIndicator={false}>
            {feedbackSent ? (
              <View style={styles.feedbackSentWrap}>
                <Text style={styles.feedbackSentEmoji}>🙌</Text>
                <Text style={[styles.feedbackSentTitle, { color: colors.text }]}>Thanks for the feedback!</Text>
                <Text style={[styles.feedbackSentSub, { color: colors.muted }]}>We read every submission.</Text>
              </View>
            ) : (
              <>
                <Text style={[styles.editFieldLabel, { color: colors.muted, marginBottom: 10 }]}>TYPE</Text>
                <View style={styles.feedbackTypeRow}>
                  {(['bug', 'feature', 'general'] as const).map((t) => {
                    const labels = { bug: '🐛 Bug', feature: '✨ Feature', general: '💬 General' };
                    const isActive = feedbackType === t;
                    return (
                      <TouchableOpacity
                        key={t}
                        onPress={() => setFeedbackType(t)}
                        style={[
                          styles.feedbackTypeChip,
                          {
                            backgroundColor: isActive ? colors.accent + '22' : colors.card,
                            borderColor: isActive ? colors.accent : colors.border,
                          },
                        ]}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.feedbackTypeLabel, { color: isActive ? colors.accent : colors.muted }]}>
                          {labels[t]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.editFieldLabel, { color: colors.muted, marginTop: 24, marginBottom: 10 }]}>YOUR MESSAGE</Text>
                <TextInput
                  style={[
                    styles.feedbackInput,
                    { color: colors.text, borderColor: colors.border, backgroundColor: colors.card },
                  ]}
                  value={feedbackContent}
                  onChangeText={setFeedbackContent}
                  placeholder="Tell us what's on your mind..."
                  placeholderTextColor={colors.muted}
                  multiline
                  numberOfLines={6}
                  textAlignVertical="top"
                />
              </>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
    </View>

  </Animated.View>
  );
}

const styles = StyleSheet.create({
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 28 },
  statTile: { flex: 1, borderWidth: 1, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 12, gap: 2 },
  statValueRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  statFlame: { width: 20, height: 22 },
  statValue: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4, fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '500' },
  group: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  groupRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, minHeight: 52 },
  groupDetail: { fontSize: 14 },
  switchWrap: { alignSelf: 'stretch', justifyContent: 'center' },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 18,
    paddingTop: 28,
    paddingBottom: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  headerTextWrap: {
    flex: 1,
  },
  pageTitle: {
    ...type.display,
    marginBottom: 4,
  },
  pageSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  editProfileBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 4,
    paddingTop: 6,
  },
  editProfileLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  userCard: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 28,
  },
  userCardInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  userAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
  },
  userAvatarPlaceholder: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarInitial: {
    fontSize: 22,
    fontWeight: '800',
  },
  userInfo: {
    flex: 1,
    gap: 4,
  },
  userEmail: {
    fontSize: 16,
    fontWeight: '700',
  },
  userEmailSub: {
    fontSize: 12,
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  planBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  planBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  cardCountText: {
    fontSize: 11,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  streakCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 28,
    gap: 12,
  },
  streakFlame: {
    width: 44,
    height: 44,
    backgroundColor: 'transparent',
  },
  streakInfo: {
    alignItems: 'center',
    minWidth: 48,
  },
  streakCount: {
    fontSize: 28,
    fontWeight: '800',
    lineHeight: 32,
  },
  streakLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  streakSubtext: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 28,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 28,
  },
  upgradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
  },
  upgradeRowText: {
    color: '#1C1405',
    fontSize: 15,
    fontWeight: '700',
  },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderRadius: 16,
  },
  manageRowText: {
    fontSize: 15,
    fontWeight: '700',
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  // Layer 1: border ring only — no overflow, no transform
  themeIconBorder: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: 'rgba(128,128,128,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Layer 2: circular clip only — no border, no transform
  themeIconClip: {
    width: 22,
    height: 22,
    borderRadius: 11,
    overflow: 'hidden',
  },
  // Layer 3: rotating halves — oversized so circle stays filled at all angles
  themeIconRotator: {
    position: 'absolute',
    width: 32,
    height: 32,
    top: -5,
    left: -5,
    flexDirection: 'row',
  },
  themeIconLeft: {
    width: 16,
    height: 32,
    backgroundColor: '#FFFFFF',
  },
  themeIconRight: {
    width: 16,
    height: 32,
    backgroundColor: '#111111',
  },
  rowText: {
    fontSize: 15,
    fontWeight: '600',
  },
  signOutBtn: {
    marginTop: 24,
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
  },
  signOutText: {
    color: '#EF4444',
    fontSize: 15,
    fontWeight: '700',
  },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
  },
  legalLink: {
    fontSize: 12,
    fontWeight: '500',
  },
  legalDot: {
    fontSize: 12,
  },
  supportIdRow: {
    alignItems: 'center',
    marginTop: 10,
    paddingVertical: 4,
  },
  supportIdText: {
    fontSize: 11,
    fontWeight: '500',
  },
  deleteAccountBtn: {
    marginTop: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  deleteAccountText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '500',
    opacity: 0.7,
  },
  // Edit Profile Modal
  editModal: {
    flex: 1,
  },
  editHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  editHeaderTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  editCancelText: {
    fontSize: 16,
    fontWeight: '500',
  },
  editSaveText: {
    fontSize: 16,
    fontWeight: '700',
  },
  editScrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 40,
  },
  editAvatarSection: {
    alignItems: 'center',
    paddingVertical: 32,
    gap: 12,
  },
  editAvatarWrapper: {
    position: 'relative',
    width: 90,
    height: 90,
  },
  editAvatar: {
    width: 90,
    height: 90,
    borderRadius: 45,
  },
  editAvatarPlaceholder: {
    width: 90,
    height: 90,
    borderRadius: 45,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editAvatarInitial: {
    fontSize: 36,
    fontWeight: '800',
  },
  editAvatarOverlay: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editAvatarHint: {
    fontSize: 13,
  },
  editFields: {
    gap: 20,
  },
  editFieldGroup: {
    gap: 8,
  },
  editFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    paddingHorizontal: 4,
  },
  editFieldInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
  },
  editErrorText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '500',
    paddingHorizontal: 4,
  },
  feedbackTypeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  feedbackTypeChip: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: 'center',
  },
  feedbackTypeLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  feedbackInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    minHeight: 140,
  },
  feedbackSentWrap: {
    alignItems: 'center',
    paddingTop: 48,
    gap: 10,
  },
  feedbackSentEmoji: {
    fontSize: 48,
  },
  feedbackSentTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  feedbackSentSub: {
    fontSize: 14,
  },
});
