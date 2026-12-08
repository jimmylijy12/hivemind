import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import Animated, { FadeInDown } from 'react-native-reanimated';
import OnboardingShell from '../../components/onboarding/OnboardingShell';
import { getOnboardingSample, OnboardingSample } from '../../services/onboardingSample';
import { catLabel, displaySource, timeAgo } from '../../lib/format';
import { CATEGORY_COLORS } from '../../constants/categories';
import { Category } from '../../types';
import { radius, space, type } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';

/** Onboarding step 2: a real story card from their topics, as it appears in the feed. */
export default function StoryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [sample, setSample] = useState<OnboardingSample | null | undefined>(undefined);

  useEffect(() => {
    getOnboardingSample().then(setSample).catch(() => setSample(null));
  }, []);
  // Offline or nothing live: skip the story and poll steps rather than block.
  useEffect(() => {
    if (sample === null) router.replace('/(auth)/tour');
  }, [sample]);

  return (
    <OnboardingShell
      step={2}
      total={5}
      title="Your news, in a minute"
      subtitle="Every story is cut down to what matters, with a link to the full article."
      cta="Continue"
      ctaDisabled={!sample}
      onCta={() => router.push('/(auth)/try')}
    >
      {!sample ? (
        <View style={styles.loading}><ActivityIndicator color={colors.muted} /></View>
      ) : (
        <Animated.View entering={FadeInDown.duration(400)} style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.image}>
            {sample.image_url ? (
              <Image source={{ uri: sample.image_url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
            ) : (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: BRAND.honey + '40' }]} />
            )}
          </View>
          <View style={styles.text}>
            <View style={styles.meta}>
              <View style={[styles.dot, { backgroundColor: CATEGORY_COLORS[sample.news_card_category as Category] ?? colors.muted }]} />
              <Text style={[type.caption, { color: colors.muted }]} numberOfLines={1}>
                {catLabel(sample.news_card_category)} · {displaySource(sample.news_card_source)} · {timeAgo(sample.news_card_published_at)}
              </Text>
            </View>
            <Text style={[type.headlineSm, { color: colors.text }]}>{sample.news_card_headline}</Text>
            <Text style={[type.bodySm, { color: colors.text, opacity: 0.85 }]} numberOfLines={9}>{sample.body}</Text>
          </View>
        </Animated.View>
      )}
    </OnboardingShell>
  );
}

const styles = StyleSheet.create({
  loading: { height: 360, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.xl, borderWidth: 1, overflow: 'hidden' },
  image: { height: 170 },
  text: { padding: space.md, gap: space.xs },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
