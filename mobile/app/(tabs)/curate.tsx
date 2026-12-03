import React, { useState, useEffect } from 'react';
import { Text, View, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator, Animated } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { getInterests, updateInterest } from '../../services/profile';
import { Category } from '../../types';
import { ALL_CATEGORIES, CATEGORY_ICONS } from '../../constants/categories';
import { useTheme } from '../../theme';
import { useTabEntranceAnimation } from './_layout';

function label(cat: Category): string {
  return cat === 'ai' ? 'AI' : cat.charAt(0).toUpperCase() + cat.slice(1);
}

export default function CurateScreen() {
  const { getToken, userId, isLoaded } = useAuth();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const tabEntranceX = useTabEntranceAnimation();

  const [interests, setInterests] = useState<Set<Category>>(new Set());
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!isLoaded || !userId) return;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const cats = await getInterests(token, userId);
        setInterests(new Set(cats));
      } catch {}
      setLoaded(true);
    })();
  }, [isLoaded, userId]);

  const toggle = async (cat: Category) => {
    if (interests.has(cat) && interests.size <= 2) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSaving(true);
    const action = interests.has(cat) ? 'remove' : 'add';
    const next = new Set(interests);
    action === 'remove' ? next.delete(cat) : next.add(cat);
    setInterests(next);
    try {
      const token = await getToken({ template: 'supabase' });
      await updateInterest(token, userId ?? '', cat, action);
    } catch {}
    setSaving(false);
  };

  const chipBg = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.08)';
  const chipBorder = isDark ? 'rgba(255,255,255,0.40)' : 'rgba(0,0,0,0.28)';
  const dimBorder = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.14)';
  const selectedLabelColor = isDark ? '#FFFFFF' : '#0A0A0A';
  const selectedBadgeBg = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)';
  const selectedBadgeBorder = isDark ? 'rgba(255,255,255,0.50)' : 'rgba(0,0,0,0.32)';
  const unselectedLabelColor = isDark ? 'rgba(255,255,255,0.26)' : 'rgba(0,0,0,0.28)';
  const unselectedBadgeBorder = isDark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.18)';
  const unselectedBadgeText = isDark ? 'rgba(255,255,255,0.26)' : 'rgba(0,0,0,0.26)';

  return (
    <Animated.View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top, transform: [{ translateX: tabEntranceX }] }]}>
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 100 }]}
      >
        <Text style={[styles.title, { color: colors.text }]}>curate your feed.</Text>
        <Text style={[styles.subtitle, { color: colors.muted }]}>
          To explore a category, tap on the name
        </Text>

        {!loaded ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={colors.accent} size="large" />
          </View>
        ) : (
          <View style={styles.grid}>
            {ALL_CATEGORIES.map((cat) => {
              const isSelected = interests.has(cat);
              return (
                <TouchableOpacity
                  key={cat}
                  onPress={() => toggle(cat)}
                  disabled={saving}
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
        )}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 18,
    paddingTop: 36,
  },
  title: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 30,
  },
  loadingWrap: {
    paddingVertical: 48,
    alignItems: 'center',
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
  chipIcon: {
    fontSize: 15,
  },
  chipLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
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
});
