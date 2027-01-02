import React, { useEffect, useRef, useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Image } from 'react-native';
import { Play, RotateCcw, RotateCw } from 'lucide-react-native';
import { Image as ExpoImage } from 'expo-image';
import { HeadphonesIcon } from '../../components/onboarding/icons';
import { getOnboardingSample, OnboardingSample } from '../../services/onboardingSample';
import OnboardingShell from '../../components/onboarding/OnboardingShell';
import { radius, space, type } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';

const SLIDES = [
  {
    key: 'listen',
    title: 'Today in 5',
    body: 'Your top five stories, read aloud in about five minutes. Keeps playing with your screen locked.',
  },
  {
    key: 'ask',
    title: 'Ask about any story',
    body: 'Confused by a headline? Ask, and get a plain-English answer based on the article.',
  },
] as const;

/** A mock of the Today in 5 player (built from the app's own styles, not a screenshot). */
function ListenMock() {
  const { colors } = useTheme();
  // Use the story from the previous steps so the player looks like the real thing.
  const [sample, setSample] = useState<OnboardingSample | null>(null);
  useEffect(() => { getOnboardingSample().then(setSample).catch(() => {}); }, []);
  return (
    <View style={[styles.mock, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={[styles.art, { backgroundColor: BRAND.honey }]}>
        {sample?.image_url ? (
          <ExpoImage source={{ uri: sample.image_url }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : (
          <HeadphonesIcon size={56} color={BRAND.onHoney} weight="duotone" />
        )}
      </View>
      <Text style={[type.overline, { color: colors.muted, marginTop: space.md }]}>Story 2 of 5</Text>
      <Text style={[type.title, { color: colors.text, textAlign: 'center' }]} numberOfLines={2}>
        {sample?.news_card_headline ?? 'Nvidia unveils its next AI chip'}
      </Text>
      <View style={[styles.track, { backgroundColor: colors.border }]}>
        <View style={[styles.trackFill, { backgroundColor: colors.text }]} />
      </View>
      <View style={styles.times}>
        <Text style={[type.caption, { color: colors.muted }]}>1:12</Text>
        <Text style={[type.caption, { color: colors.muted }]}>4:48</Text>
      </View>
      <View style={styles.transport}>
        <RotateCcw size={24} color={colors.text} />
        <View style={[styles.play, { backgroundColor: colors.text }]}>
          <Play size={26} color={colors.bg} fill={colors.bg} style={{ marginLeft: 3 }} />
        </View>
        <RotateCw size={24} color={colors.text} />
      </View>
      <View style={[styles.chip, { borderColor: colors.border }]}>
        <Text style={[type.caption, { color: colors.text }]}>1.25×</Text>
      </View>
    </View>
  );
}

function AskMock() {
  const { colors, isDark } = useTheme();
  return (
    <View style={[styles.mock, { backgroundColor: colors.card, borderColor: colors.border, alignItems: 'stretch' }]}>
      <Text style={[type.overline, { color: colors.muted }]}>Nvidia unveils its next AI chip</Text>
      <View style={[styles.bubble, styles.mine, { backgroundColor: colors.text }]}>
        <Text style={[type.bodySm, { color: colors.bg }]}>Why does this matter for me?</Text>
      </View>
      <View style={[styles.bubble, styles.theirs, { backgroundColor: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)' }]}>
        <View style={styles.aiRow}>
          <Image source={require('../../assets/mascot-happy.png')} style={styles.avatar} />
          <Text style={[type.label, { color: colors.brand }]}>HiveMind</Text>
        </View>
        <Text style={[type.bodySm, { color: colors.text }]}>
          It’s a chip for data centres, not for your PC. Faster chips there can make the AI apps you use quicker and cheaper to run.
        </Text>
      </View>
      <View style={[styles.bubble, styles.mine, { backgroundColor: colors.text }]}>
        <Text style={[type.bodySm, { color: colors.bg }]}>Who buys these chips?</Text>
      </View>
    </View>
  );
}

/** Onboarding step 3: two quick slides for the features people miss. */
export default function TourScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const pageW = width - space.lg * 2;
  const scroller = useRef<ScrollView>(null);
  const [page, setPage] = useState(0);
  const last = page === SLIDES.length - 1;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPage(Math.round(e.nativeEvent.contentOffset.x / pageW));
  };
  const next = () => {
    if (last) router.push({ pathname: '/(auth)/sign-up', params: { from: 'onboarding' } });
    else scroller.current?.scrollTo({ x: pageW * (page + 1), animated: true });
  };

  return (
    <OnboardingShell
      step={4}
      total={5}
      title={SLIDES[page].title}
      subtitle={SLIDES[page].body}
      cta={last ? 'Continue' : 'Next'}
      onCta={next}
      scroll={false}
    >
      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        style={{ flexGrow: 0 }}
      >
        {SLIDES.map((s) => (
          <View key={s.key} style={{ width: pageW }}>
            {s.key === 'listen' ? <ListenMock /> : <AskMock />}
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots} accessibilityLabel={`Page ${page + 1} of ${SLIDES.length}`}>
        {SLIDES.map((s, i) => (
          <View key={s.key} style={[styles.pageDot, { backgroundColor: i === page ? colors.text : colors.border, width: i === page ? 18 : 6 }]} />
        ))}
      </View>
    </OnboardingShell>
  );
}

const styles = StyleSheet.create({
  mock: { borderRadius: radius.xl, borderWidth: 1, padding: space.lg, alignItems: 'center', gap: space.xs },
  art: { width: 150, height: 150, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  track: { alignSelf: 'stretch', height: 4, borderRadius: 2, marginTop: space.md, overflow: 'hidden' },
  trackFill: { width: '26%', height: '100%' },
  times: { alignSelf: 'stretch', flexDirection: 'row', justifyContent: 'space-between' },
  transport: { flexDirection: 'row', alignItems: 'center', gap: space.xxl, marginTop: space.xs },
  play: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center' },
  chip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 5, marginTop: space.sm },
  bubble: { borderRadius: radius.lg, paddingHorizontal: space.md, paddingVertical: space.sm, maxWidth: '88%', marginTop: space.sm },
  mine: { alignSelf: 'flex-end', borderBottomRightRadius: radius.xs },
  theirs: { alignSelf: 'flex-start', borderBottomLeftRadius: radius.xs, gap: 4 },
  aiRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  avatar: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: space.lg },
  pageDot: { height: 6, borderRadius: 3 },
});
