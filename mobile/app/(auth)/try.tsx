import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import OnboardingShell from '../../components/onboarding/OnboardingShell';
import { VotePill, getLabels, optionColors, PRED_LABELS } from '../../components/cards/CombinedCard';
import { saveDraft } from '../../services/onboardingDraft';
import { getOnboardingSample, OnboardingSample } from '../../services/onboardingSample';
import { fmtCount, catLabel } from '../../lib/format';
import { radius, space, type } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';

type Sample = OnboardingSample;

/** Onboarding step 3: vote on the story's poll and see the hive's split straight away. */
export default function TryScreen() {
  const router = useRouter();
  const { colors, isDark } = useTheme();
  const [sample, setSample] = useState<Sample | null | undefined>(undefined);
  const [choice, setChoice] = useState<'a' | 'b' | null>(null);

  useEffect(() => {
    getOnboardingSample().then(setSample).catch(() => setSample(null));
  }, []);

  // No poll to show (offline or none live): don't block onboarding on it.
  useEffect(() => {
    if (sample === null) router.replace('/(auth)/tour');
  }, [sample]);

  const vote = (c: 'a' | 'b') => {
    if (choice || !sample) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setChoice(c);
    saveDraft({ vote: { predictionId: sample.id, choice: c } });
  };

  // Totals including this vote (it's saved to the account after sign-up).
  let pcts = { a: 50, b: 50 }, total = 0;
  if (sample) {
    const a = Math.round((sample.pctA / 100) * sample.totalVotes) + (choice === 'a' ? 1 : 0);
    const b = sample.totalVotes - Math.round((sample.pctA / 100) * sample.totalVotes) + (choice === 'b' ? 1 : 0);
    total = a + b;
    const pa = total > 0 ? Math.round((a / total) * 100) : 50;
    pcts = { a: pa, b: 100 - pa };
  }
  const mineShare = choice ? pcts[choice] : 0;
  const verdict = !choice ? '' : mineShare > 50
    ? `You’re with ${mineShare}% of the hive.`
    : mineShare === 50 ? 'The hive is split right down the middle.'
    : `Only ${mineShare}% of the hive agrees. Bold call.`;

  const colorsFor = sample ? optionColors(sample.type) : { a: '', b: '' };
  const labels = sample ? getLabels(sample.type, sample.option_a, sample.option_b) : { a: '', b: '' };
  const voteBg = isDark ? 'rgba(255,255,255,0.06)' : '#FFFFFF';

  return (
    <OnboardingShell
      step={3}
      total={5}
      title="Make your first call"
      subtitle="Every story comes with a question. Vote, then see where the hive lands."
      cta="Continue"
      ctaDisabled={!choice}
      onCta={() => router.push('/(auth)/tour')}
      secondary={choice ? undefined : 'Skip'}
      onSecondary={() => router.push('/(auth)/tour')}
    >
      {!sample ? (
        <View style={styles.loading}><ActivityIndicator color={colors.muted} /></View>
      ) : (
        <Animated.View entering={FadeInDown.duration(400)} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.imageWrap}>
            {sample.image_url ? (
              <Image source={{ uri: sample.image_url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
            ) : (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: BRAND.honey + '40' }]} />
            )}
            <LinearGradient colors={['transparent', 'rgba(0,0,0,0.78)']} style={StyleSheet.absoluteFill} />
            <View style={styles.imageText}>
              <Text style={[type.overline, styles.cat]}>{catLabel(sample.news_card_category)}</Text>
              <Text style={[type.headlineSm, styles.headline]} numberOfLines={3}>{sample.news_card_headline}</Text>
            </View>
          </View>

          <View style={styles.poll}>
            <View style={styles.kicker}>
              <View style={[styles.dot, { backgroundColor: BRAND.honeyDeep }]} />
              <Text style={[type.overline, { color: BRAND.honeyDeep }]}>{PRED_LABELS[sample.type] ?? 'Poll'}</Text>
            </View>
            <Text style={[type.question, { color: colors.text }]}>{sample.question}</Text>
            <View style={styles.row}>
              {(['a', 'b'] as const).map((k) => (
                <View key={k} style={{ flex: 1 }}>
                  <VotePill
                    label={labels[k]}
                    color={colorsFor[k]}
                    pct={pcts[k]}
                    chosen={choice !== null}
                    mine={choice === k}
                    loading={false}
                    disabled={choice !== null}
                    onPress={() => vote(k)}
                    voteBg={voteBg}
                    textColor={colors.text}
                  />
                </View>
              ))}
            </View>
            <Text style={[type.caption, { color: colors.muted, paddingHorizontal: 4 }]}>
              {choice ? `${fmtCount(total)} votes` : 'Tap an answer to vote'}
            </Text>
          </View>
        </Animated.View>
      )}

      {choice ? (
        <Animated.Text entering={FadeIn.delay(350).duration(400)} style={[type.title, styles.verdict, { color: colors.text }]}>
          {verdict}
        </Animated.Text>
      ) : null}
    </OnboardingShell>
  );
}

const styles = StyleSheet.create({
  loading: { height: 320, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.xl, borderWidth: 1, overflow: 'hidden' },
  imageWrap: { height: 190, justifyContent: 'flex-end' },
  imageText: { padding: space.md, gap: space.xxs },
  cat: { color: 'rgba(255,255,255,0.85)' },
  headline: { color: '#FFFFFF' },
  poll: { padding: space.md, gap: space.sm },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  row: { flexDirection: 'row', gap: space.xs },
  verdict: { marginTop: space.lg, textAlign: 'center' },
});
