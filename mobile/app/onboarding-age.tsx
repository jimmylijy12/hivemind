import React, { useState } from 'react';
import { type } from '../constants/design';
import { Text, View, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { saveAgeRange } from '../services/profile';
import { useTheme } from '../theme';

const AGE_RANGES = ['Under 18', '18–24', '25–34', '35–44', '45–54', '55+'];

export default function OnboardingAgeScreen() {
  const { getToken, userId } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const [selected, setSelected] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleContinue = async () => {
    if (!selected || !userId) return;
    setLoading(true);
    try {
      const token = await getToken({ template: 'supabase' });
      await saveAgeRange(token, userId, selected);
    } catch {
      // non-blocking — analytics only
    } finally {
      setLoading(false);
      router.push('/onboarding');
    }
  };

  const unselectedBorder = isDark ? 'rgba(255,255,255,0.11)' : 'rgba(0,0,0,0.09)';
  const unselectedBg = isDark ? 'rgba(255,255,255,0.04)' : colors.card;

  return (
    <View style={[styles.container, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]}
      >
        <View style={styles.headerWrap}>
          <Text style={[styles.pageTitle, { color: colors.text }]}>how old are you?</Text>
          <Text style={[styles.pageSubtitle, { color: colors.muted }]}>
            Helps us tailor content for your age group
          </Text>
        </View>

        <View style={styles.list}>
          {AGE_RANGES.map((range) => {
            const isSelected = selected === range;
            return (
              <TouchableOpacity
                key={range}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSelected(range); }}
                activeOpacity={0.7}
                style={[
                  styles.row,
                  isSelected
                    ? { borderColor: colors.text, borderWidth: 2, backgroundColor: colors.card }
                    : { borderColor: unselectedBorder, borderWidth: 1.5, backgroundColor: unselectedBg },
                ]}
              >
                <Text style={[styles.rowLabel, { color: colors.text }]}>{range}</Text>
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
            );
          })}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 20 }]}>
        <TouchableOpacity
          style={[styles.confirmBtn, { backgroundColor: colors.text, opacity: selected && !loading ? 1 : 0.35 }]}
          onPress={handleContinue}
          disabled={!selected || loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color={colors.bg} />
          ) : (
            <Text style={[styles.confirmBtnText, { color: colors.bg }]}>Continue →</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 36,
  },
  headerWrap: {
    marginBottom: 28,
  },
  pageTitle: {
    ...type.display,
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
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderRadius: 14,
  },
  rowLabel: {
    fontSize: 16,
    fontWeight: '500',
  },
  radioCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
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
