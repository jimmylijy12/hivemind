import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming, FadeIn } from 'react-native-reanimated';
import { getShowcase, ShowcaseItem } from '../../services/onboardingSample';
import { getLabels } from '../cards/CombinedCard';
import { catLabel, fmtCount } from '../../lib/format';
import { fonts, radius, space, type } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';

const INTERVAL = 3200;
/** Below this many votes a percentage says little, so the card shows the choices. */
const MIN_VOTES_FOR_RESULT = 20;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);

/** One card in the stack. `slot` 0 is the front; -1 is leaving (swiped up), 1–2 sit behind. */
function StackCard({ item, slot }: { item: ShowcaseItem; slot: number }) {
  const s = useSharedValue(slot);
  useEffect(() => { s.value = withTiming(slot, { duration: 560, easing: EASE }); }, [slot]);

  const style = useAnimatedStyle(() => ({
    // The leaving card stays solid while it slides up out of the frame (like a swipe in
    // the feed), so two stories never blend into each other.
    opacity: interpolate(s.value, [-1, -0.85, 0, 1, 2, 3], [0, 1, 1, 1, 0.9, 0]),
    transform: [
      { translateY: interpolate(s.value, [-1, 0, 1, 2, 3], [-640, 0, -34, -62, -80]) },
      { scale: interpolate(s.value, [-1, 0, 1, 2, 3], [1, 1, 0.94, 0.88, 0.84]) },
    ],
    zIndex: Math.round(10 - s.value),
  }));

  const { a, b } = getLabels(item.type, item.option_a, item.option_b);
  const lead = item.pctA >= item.pctB ? { label: a, pct: item.pctA } : { label: b, pct: item.pctB };

  return (
    <Animated.View style={[styles.card, style]} pointerEvents="none">
      {item.image_url ? (
        <Image source={{ uri: item.image_url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
      ) : null}
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.88)']} locations={[0.25, 0.5, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.cardText}>
        <Text style={[type.overline, styles.cat]}>{catLabel(item.news_card_category)}</Text>
        <Text style={[type.headlineSm, styles.headline]} numberOfLines={3}>{item.news_card_headline}</Text>
        <View style={styles.poll}>
          <Text style={[type.label, styles.question]} numberOfLines={2}>{item.question}</Text>
          {item.totalVotes >= MIN_VOTES_FOR_RESULT ? (
            <>
              <View style={styles.bar}>
                <View style={[styles.barA, { flex: Math.max(item.pctA, 4) }]} />
                <View style={[styles.barB, { flex: Math.max(item.pctB, 4) }]} />
              </View>
              <Text style={[type.caption, styles.result]} numberOfLines={1}>
                {`${lead.pct}% say ${lead.label} · ${fmtCount(item.totalVotes)} votes`}
              </Text>
            </>
          ) : (
            // Too few votes for a meaningful split: show the choices instead of a result.
            <View style={styles.options}>
              {[a, b].map((label, k) => (
                <View key={k} style={styles.option}>
                  <Text style={[type.label, { color: '#FFFFFF' }]} numberOfLines={1}>{label}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    </Animated.View>
  );
}

/**
 * A stack of today's real stories with their polls, swiping up on its own: the
 * welcome screen shows the product rather than describing it.
 */
export default function StoryStack() {
  const { colors } = useTheme();
  const [items, setItems] = useState<ShowcaseItem[] | null>(null);
  const [i, setI] = useState(0);
  const [still, setStill] = useState(false);

  useEffect(() => {
    getShowcase().then(setItems).catch(() => setItems([]));
    AccessibilityInfo.isReduceMotionEnabled().then(setStill).catch(() => {});
  }, []);

  const n = items?.length ?? 0;
  useEffect(() => {
    if (n < 2 || still) return;
    const t = setInterval(() => setI((x) => x + 1), INTERVAL);
    return () => clearInterval(t);
  }, [n, still]);

  if (!items || n === 0) {
    // Placeholder stack while loading (or offline): same shape, honey tint.
    return (
      <View style={styles.wrap}>
        {[2, 1, 0].map((k) => (
          <View
            key={k}
            style={[styles.card, {
              backgroundColor: k === 0 ? colors.card : BRAND.honey + (k === 1 ? '30' : '1A'),
              borderWidth: k === 0 ? 1 : 0, borderColor: colors.border,
              transform: [{ translateY: -18 * k }, { scale: 1 - 0.06 * k }],
            }]}
          />
        ))}
      </View>
    );
  }

  // Render the leaving card, the front card and two behind. Keys follow the item so
  // each card animates between slots instead of remounting.
  const visible = n >= 4 ? [-1, 0, 1, 2] : n === 1 ? [0] : [0, 1].slice(0, n);
  return (
    <Animated.View entering={FadeIn.duration(400)} style={styles.wrap} accessible accessibilityLabel={`Example story: ${items[i % n].news_card_headline}`}>
      {visible.map((slot) => {
        const idx = (((i + slot) % n) + n) % n;
        return <StackCard key={`${idx}`} item={items[idx]} slot={slot} />;
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Clips the card that slides out, so it never covers the logo above.
  wrap: { flex: 1, justifyContent: 'flex-end', paddingTop: 56, overflow: 'hidden' },
  card: {
    position: 'absolute', left: 0, right: 0, bottom: 0, top: 56,
    borderRadius: radius.xxl, overflow: 'hidden', backgroundColor: '#1A1A1A',
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 18, shadowOffset: { width: 0, height: 10 },
  },
  cardText: { flex: 1, justifyContent: 'flex-end', padding: space.lg, gap: space.xs },
  cat: { color: 'rgba(255,255,255,0.8)' },
  headline: { color: '#FFFFFF', fontFamily: fonts.serifBold },
  poll: {
    marginTop: space.xs, padding: space.sm, borderRadius: radius.lg, gap: 8,
    backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)',
  },
  question: { color: '#FFFFFF' },
  bar: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', gap: 3 },
  barA: { backgroundColor: BRAND.honey, borderRadius: 4 },
  barB: { backgroundColor: 'rgba(255,255,255,0.35)', borderRadius: 4 },
  result: { color: 'rgba(255,255,255,0.85)' },
  options: { flexDirection: 'row', gap: space.xs },
  option: {
    flex: 1, alignItems: 'center', paddingVertical: 8, paddingHorizontal: space.xs, borderRadius: radius.pill,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)',
  },
});
