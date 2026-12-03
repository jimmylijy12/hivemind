import React, { useState, useCallback } from 'react';
import { Text, View, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { completeOnboarding } from '../services/profile';
import { Category } from '../types';
import { ALL_CATEGORIES, CATEGORY_ICONS } from '../constants/categories';
import { useTheme } from '../theme';

function label(cat: Category): string {
  return cat === 'ai' ? 'AI' : cat.charAt(0).toUpperCase() + cat.slice(1);
}

export default function OnboardingScreen() {
  const { getToken, userId, isLoaded } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const [selected, setSelected] = useState<Set<Category>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      setLoading(false);
    }, [])
  );

  const toggle = (cat: Category) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(cat) ? next.delete(cat) : next.add(cat);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (!isLoaded || !userId || selected.size < 2) return;
    setLoading(true);
    setError('');
    try {
      const token = await getToken({ template: 'supabase' });
      const result = await completeOnboarding(token, userId, Array.from(selected));
      if (result.error) {
        setError(result.error);
        setLoading(false);
        return;
      }
      router.push('/onboarding-referral');
    } catch {
      setError('Something went wrong. Please try again.');
      setLoading(false);
    }
  };

  const canConfirm = isLoaded && !!userId && selected.size >= 2;

  const chipBg = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.08)';
  const chipBorder = isDark ? 'rgba(255,255,255,0.40)' : 'rgba(0,0,0,0.28)';
  const dimBorder = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.14)';
  const selectedLabelColor = isDark ? '#FFFFFF' : '#0A0A0A';
  const selectedBadgeBg = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)';
  const selectedBadgeBorder = isDark ? 'rgba(255,255,255,0.50)' : 'rgba(0,0,0,0.32)';
  const unselectedLabelColor = isDark ? 'rgba(255,255,255,0.26)' : 'rgba(0,0,0,0.28)';
  const unselectedBadgeBorder = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.18)';
  const unselectedBadgeText = isDark ? 'rgba(255,255,255,0.26)' : 'rgba(0,0,0,0.26)';

  if (!isLoaded) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.bg }]}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
      >
        {/* Back button */}
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn} activeOpacity={0.7}>
          <ChevronLeft size={24} color={colors.text} />
        </TouchableOpacity>

        {/* Header — same style as curate/profile/predictions */}
        <View style={styles.headerWrap}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>what are you into?</Text>
          <Text style={[styles.pageSubtitle, { color: colors.muted }]}>
            Pick at least 2 to personalise your feed
          </Text>
        </View>

        {/* Category chips — same style as curate page */}
        <View style={styles.grid}>
          {ALL_CATEGORIES.map((cat) => {
            const isSelected = selected.has(cat);
            return (
              <TouchableOpacity
                key={cat}
                onPress={() => toggle(cat)}
                activeOpacity={0.75}
                style={[
                  styles.chip,
                  isSelected
                    ? { backgroundColor: chipBg, borderColor: chipBorder }
                    : { backgroundColor: 'transparent', borderColor: dimBorder, opacity: isDark ? 0.38 : 1 },
                ]}
              >
                <Text style={styles.chipIcon}>{CATEGORY_ICONS[cat]}</Text>
                <Text
                  style={[
                    styles.chipLabel,
                    { color: isSelected ? selectedLabelColor : unselectedLabelColor },
                  ]}
                >
                  {label(cat)}
                </Text>
                <View
                  style={[
                    styles.badge,
                    isSelected
                      ? { backgroundColor: selectedBadgeBg, borderColor: selectedBadgeBorder }
                      : { backgroundColor: 'transparent', borderColor: unselectedBadgeBorder },
                  ]}
                >
                  <Text
                    style={[
                      styles.badgeText,
                      { color: isSelected ? selectedLabelColor : unselectedBadgeText },
                    ]}
                  >
                    {isSelected ? '✓' : '+'}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Footer CTA */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + 20 }]}>
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <TouchableOpacity
          style={[styles.confirmBtn, { opacity: canConfirm && !loading ? 1 : 0.35 }]}
          onPress={handleConfirm}
          disabled={!canConfirm || loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.confirmBtnText}>Continue →</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 18,
    paddingTop: 28,
  },
  backBtn: {
    alignSelf: 'flex-start',
    padding: 4,
    marginBottom: 8,
  },
  headerWrap: {
    paddingTop: 8,
    paddingBottom: 28,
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  chipIcon: { fontSize: 15 },
  chipLabel: { fontSize: 14, fontWeight: '600' },
  badge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 13,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 12,
  },
  confirmBtn: {
    borderRadius: 16,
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
