import React, { useState, useRef } from 'react';
import { Text, View, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, Image, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { saveReferralSource } from '../services/profile';
import { useTheme } from '../theme';

const LOGO_SIZE = 42;
const LOGO_RADIUS = 10;

type Source = {
  key: string;
  label: string;
  logo?: any;
  logoBg?: string;
  emoji?: string;
  emojiBg: string;
};

// Word of mouth is second-to-last; Other is always last
const SOURCES: Source[] = [
  {
    key: 'TikTok',
    label: 'TikTok',
    logo: require('../assets/logos/tiktok.png'),
    logoBg: '#010101',
    emojiBg: '#010101',
  },
  {
    key: 'Instagram',
    label: 'Instagram',
    logo: require('../assets/logos/instagram.png'),
    emojiBg: '#C13584',
  },
  {
    key: 'Reddit',
    label: 'Reddit',
    logo: require('../assets/logos/reddit.png'),
    emojiBg: '#FF4500',
  },
  {
    key: 'YouTube',
    label: 'YouTube',
    logo: require('../assets/logos/youtube.png'),
    logoBg: '#FFFFFF',
    emojiBg: '#FF0000',
  },
  {
    key: 'App Store',
    label: 'App Store',
    logo: require('../assets/logos/apps.png'),
    emojiBg: '#0A84FF',
  },
  {
    key: 'Google Play',
    label: 'Google Play',
    logo: require('../assets/logos/play.png'),
    logoBg: '#FFFFFF',
    emojiBg: '#FFFFFF',
  },
  {
    key: 'Word of mouth',
    label: 'Word of mouth',
    logo: require('../assets/logos/word-of-mouth.png'),
    emojiBg: '#FFFFFF',
  },
  {
    key: 'Other',
    label: 'Other',
    logo: require('../assets/logos/three-dots.png'),
    emojiBg: '#FFFFFF',
  },
];

function PlatformIcon({ source }: { source: Source }) {
  if (source.logo) {
    return (
      <View
        style={[
          styles.logoWrap,
          { backgroundColor: source.logoBg ?? 'transparent' },
        ]}
      >
        <Image
          source={source.logo}
          style={styles.logoImg}
          resizeMode="contain"
        />
      </View>
    );
  }
  return (
    <View style={[styles.logoWrap, { backgroundColor: source.emojiBg }]}>
      <Text style={styles.logoEmoji}>{source.emoji}</Text>
    </View>
  );
}

export default function OnboardingReferralScreen() {
  const { getToken, userId } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const otherInputRef = useRef<TextInput>(null);

  const [selected, setSelected] = useState<string | null>(null);
  const [otherText, setOtherText] = useState('');
  const [loading, setLoading] = useState(false);

  const canContinue =
    !!selected && (selected !== 'Other' || otherText.trim().length > 0);

  const handleContinue = async () => {
    if (!canContinue || !userId) return;
    setLoading(true);
    const value = selected === 'Other' ? `Other: ${otherText.trim()}` : selected!;
    try {
      const token = await getToken({ template: 'supabase' });
      await saveReferralSource(token, userId, value);
    } catch {
      // non-blocking — analytics only
    } finally {
      setLoading(false);
      router.replace('/upgrade?fromOnboarding=true');
    }
  };

  const unselectedBorder = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.09)';
  const unselectedBg = isDark ? 'rgba(255,255,255,0.04)' : colors.card;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.bg }]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={{ paddingTop: insets.top, flex: 1 }}>
        <ScrollView
          style={styles.scroll}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Back button */}
          <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} activeOpacity={0.7}>
            <ChevronLeft size={24} color={colors.text} />
          </TouchableOpacity>

          <View style={styles.headerWrap}>
            <Text style={[styles.pageTitle, { color: colors.text }]}>
              how did you find us?
            </Text>
            <Text style={[styles.pageSubtitle, { color: colors.muted }]}>
              Let us know where you heard about HiveMind
            </Text>
          </View>

          <View style={styles.list}>
            {SOURCES.map((source) => {
              const isSelected = selected === source.key;
              return (
                <View key={source.key}>
                  <TouchableOpacity
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSelected(source.key);
                      if (source.key === 'Other') {
                        setTimeout(() => otherInputRef.current?.focus(), 100);
                      }
                    }}
                    activeOpacity={0.7}
                    style={[
                      styles.row,
                      isSelected
                        ? { borderColor: colors.text, borderWidth: 2, backgroundColor: colors.card }
                        : { borderColor: unselectedBorder, borderWidth: 1.5, backgroundColor: unselectedBg },
                    ]}
                  >
                    <PlatformIcon source={source} />
                    <Text style={[styles.rowLabel, { color: colors.text }]}>
                      {source.label}
                    </Text>
                    <View
                      style={[
                        styles.radioCircle,
                        isSelected
                          ? { borderColor: colors.text, backgroundColor: colors.text }
                          : { borderColor: unselectedBorder },
                      ]}
                    >
                      {isSelected && <View style={styles.radioInner} />}
                    </View>
                  </TouchableOpacity>

                  {isSelected && source.key === 'Other' && (
                    <TextInput
                      ref={otherInputRef}
                      style={[
                        styles.otherInput,
                        {
                          color: colors.text,
                          borderColor: colors.border,
                          backgroundColor: colors.card,
                        },
                      ]}
                      value={otherText}
                      onChangeText={setOtherText}
                      placeholder="Where did you hear about us?"
                      placeholderTextColor={colors.muted}
                      autoCapitalize="sentences"
                      returnKeyType="done"
                    />
                  )}
                </View>
              );
            })}
          </View>
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 20 }]}>
          <TouchableOpacity
            style={[styles.confirmBtn, { backgroundColor: colors.text, opacity: canContinue && !loading ? 1 : 0.35 }]}
            onPress={handleContinue}
            disabled={!canContinue || loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color={colors.bg} />
            ) : (
              <Text style={[styles.confirmBtnText, { color: colors.bg }]}>Let's go →</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  backBtn: {
    alignSelf: 'flex-start',
    padding: 4,
    marginBottom: 8,
  },
  headerWrap: {
    marginBottom: 28,
  },
  pageTitle: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  pageSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  list: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    gap: 12,
  },
  logoWrap: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
    borderRadius: LOGO_RADIUS,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  logoImg: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
  logoEmoji: {
    fontSize: 22,
  },
  rowLabel: {
    fontSize: 15,
    fontWeight: '500',
    flex: 1,
  },
  radioCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  otherInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    marginTop: 6,
    marginHorizontal: 2,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  confirmBtn: {
    borderRadius: 999,
    paddingVertical: 17,
    alignItems: 'center',
    backgroundColor: '#0E0E12',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
});
