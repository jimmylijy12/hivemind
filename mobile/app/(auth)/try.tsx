import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Animated, { FadeInDown } from 'react-native-reanimated';
import OnboardingShell from '../../components/onboarding/OnboardingShell';
import { getAllIdeas, IDEA_KIND_LABEL } from '../../services/ideas';
import { KIND_ICON, coverOf } from '../../components/cards/IdeaCard';
import { Image } from 'expo-image';
import { Idea } from '../../types';
import { fonts, radius, space, type } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';

/** Onboarding step 3: an Idea, the other half of the app (short stories on tech history,
 * how things work and company stories). Shows the cover and the first two cards. */
export default function IdeaStepScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [idea, setIdea] = useState<Idea | null | undefined>(undefined);

  useEffect(() => {
    getAllIdeas().then((all) => {
      // The library is ranked best-known first: show the top one with a photo.
      const pick = all.find((i) => coverOf(i)) ?? all[0];
      setIdea(pick ?? null);
    }).catch(() => setIdea(null));
  }, []);
  // No ideas yet (offline or empty library): skip this step rather than block.
  useEffect(() => {
    if (idea === null) router.replace('/(auth)/tour');
  }, [idea]);

  const Icon = idea ? KIND_ICON[idea.kind] : null;

  return (
    <OnboardingShell
      step={3}
      total={5}
      title="Plus ideas worth keeping"
      subtitle="Short stories on tech history, how things work and the companies behind them. Each one takes about two minutes to read."
      cta="Continue"
      ctaDisabled={!idea}
      onCta={() => router.push('/(auth)/tour')}
      scroll
    >
      {!idea ? (
        <View style={styles.loading}><ActivityIndicator color={colors.muted} /></View>
      ) : (
        <Animated.View entering={FadeInDown.duration(400)} style={[styles.card, { backgroundColor: '#1C1917' }]}>
          {coverOf(idea) && (
            <Image source={{ uri: coverOf(idea)!.url }} style={styles.photo} contentFit="cover" transition={250} accessibilityIgnoresInvertColors />
          )}
          <View style={styles.kindRow}>
            {Icon && <Icon size={14} color={BRAND.honey} strokeWidth={2.2} />}
            <Text style={[type.overline, { color: BRAND.honey }]}>Idea · {IDEA_KIND_LABEL[idea.kind]}</Text>
          </View>
          <Text style={styles.title}>{idea.title}</Text>
          <View style={styles.rule} />
          {idea.cards.slice(0, 2).map((c, i) => (
            <View key={i} style={styles.section}>
              <Text style={styles.heading}>{c.heading}</Text>
              <Text style={[type.bodySm, styles.body]}>{c.body}</Text>
            </View>
          ))}
          <Text style={[type.caption, { color: 'rgba(255,255,255,0.55)' }]}>
            + {idea.cards.length - 2} more sections with pictures, a narration, and the sources
          </Text>
        </Animated.View>
      )}
    </OnboardingShell>
  );
}

const styles = StyleSheet.create({
  loading: { height: 360, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: radius.xl, padding: space.lg, gap: space.xs, overflow: 'hidden' },
  photo: { height: 180, marginTop: -space.lg, marginHorizontal: -space.lg, marginBottom: space.sm },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontFamily: fonts.serifBold, fontSize: 26, lineHeight: 32, letterSpacing: -0.4, color: '#FFFFFF', marginTop: space.xs },
  rule: { width: 40, height: 3, borderRadius: 2, backgroundColor: BRAND.honey, marginVertical: space.sm },
  section: { gap: 4, marginBottom: space.sm },
  heading: { fontFamily: fonts.serifSemiBold, fontSize: 18, lineHeight: 23, color: '#FFFFFF' },
  body: { color: 'rgba(255,255,255,0.8)' },
});
