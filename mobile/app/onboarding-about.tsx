import React, { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import * as Haptics from 'expo-haptics';
import OnboardingShell from '../components/onboarding/OnboardingShell';
import PressableScale from '../components/ui/PressableScale';
import { saveAgeRange, saveReferralSource } from '../services/profile';
import { radius, space, type } from '../constants/design';
import { useTheme } from '../theme';

const AGES = ['Under 18', '18–24', '25–34', '35–44', '45–54', '55+'];

const SOURCES: { key: string; logo: any; bg?: string }[] = [
  { key: 'TikTok', logo: require('../assets/logos/tiktok.png'), bg: '#010101' },
  { key: 'Instagram', logo: require('../assets/logos/instagram.png') },
  { key: 'Reddit', logo: require('../assets/logos/reddit.png') },
  { key: 'YouTube', logo: require('../assets/logos/youtube.png'), bg: '#FFFFFF' },
  { key: 'App Store', logo: require('../assets/logos/apps.png') },
  { key: 'A friend', logo: require('../assets/logos/word-of-mouth.png') },
  { key: 'Other', logo: require('../assets/logos/three-dots.png') },
];

/** Optional, after sign-up: two quick questions on one screen. Both can be skipped. */
export default function OnboardingAboutScreen() {
  const { getToken, userId } = useAuth();
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const otherRef = useRef<TextInput>(null);
  const [age, setAge] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [other, setOther] = useState('');
  const [loading, setLoading] = useState(false);

  const answered = !!age || (!!source && (source !== 'Other' || other.trim().length > 0));
  const selBg = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.055)';

  const finish = async () => {
    if (answered && userId) {
      setLoading(true);
      try {
        const token = await getToken({ template: 'supabase' });
        await Promise.all([
          age ? saveAgeRange(token, userId, age) : null,
          source && (source !== 'Other' || other.trim())
            ? saveReferralSource(token, userId, source === 'Other' ? `Other: ${other.trim().slice(0, 100)}` : source)
            : null,
        ]);
      } catch {
        // Analytics only: never block the user on it.
      }
      setLoading(false);
    }
    router.replace('/upgrade?fromOnboarding=true');
  };

  const pick = (set: (v: string) => void, v: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    set(v);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <OnboardingShell
        back={false}
        title="A bit about you"
        subtitle="Optional. It helps us improve HiveMind."
        cta={answered ? 'Continue' : 'Skip for now'}
        onCta={finish}
        loading={loading}
      >
        <Text style={[type.label, styles.section, { color: colors.muted }]}>Your age</Text>
        <View style={styles.wrap}>
          {AGES.map((a) => {
            const on = age === a;
            return (
              <PressableScale
                key={a}
                onPress={() => pick(setAge, a)}
                style={[styles.chip, { borderColor: on ? colors.text : colors.border, backgroundColor: on ? selBg : colors.card }]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <Text style={[type.callout, { color: colors.text }]}>{a}</Text>
              </PressableScale>
            );
          })}
        </View>

        <Text style={[type.label, styles.section, { color: colors.muted, marginTop: space.xl }]}>How did you find us?</Text>
        <View style={styles.wrap}>
          {SOURCES.map((s) => {
            const on = source === s.key;
            return (
              <PressableScale
                key={s.key}
                onPress={() => {
                  pick(setSource, s.key);
                  if (s.key === 'Other') setTimeout(() => otherRef.current?.focus(), 150);
                }}
                style={[styles.chip, styles.sourceChip, { borderColor: on ? colors.text : colors.border, backgroundColor: on ? selBg : colors.card }]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <View style={[styles.logo, { backgroundColor: s.bg ?? 'transparent' }]}>
                  <Image source={s.logo} style={styles.logo} resizeMode="contain" />
                </View>
                <Text style={[type.callout, { color: colors.text }]}>{s.key}</Text>
              </PressableScale>
            );
          })}
        </View>
        {source === 'Other' && (
          <TextInput
            ref={otherRef}
            value={other}
            onChangeText={setOther}
            maxLength={100}
            placeholder="Where did you hear about us?"
            placeholderTextColor={colors.muted}
            returnKeyType="done"
            style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.card }]}
          />
        )}
      </OnboardingShell>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: { borderWidth: 1.5, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: 10 },
  sourceChip: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingLeft: 6 },
  logo: { width: 24, height: 24, borderRadius: 6, overflow: 'hidden' },
  input: { borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, marginTop: space.sm },
});
