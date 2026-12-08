import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import Reanimated, { FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { ArrowUpRight, ChevronLeft, ChevronUp, Pause, Play } from 'lucide-react-native';
import { getBriefing } from '../services/search';
import { useRcPremium } from '../services/dailyLimit';
import { briefingPlayer, effRate, fmtTime, positionOf, useBriefingPlayer } from '../services/briefingPlayer';
import { getInterests } from '../services/profile';
import { NewsCard } from '../types';
import { catLabel, displaySource } from '../lib/format';
import { radius, space, type } from '../constants/design';
import { BRAND, useTheme } from '../theme';
import PressableScale from '../components/ui/PressableScale';


/** Animated "now playing" bars next to the story being read. */
function Equalizer({ color }: { color: string }) {
  const bars = [useSharedValue(0.4), useSharedValue(0.8), useSharedValue(0.55)];
  useEffect(() => {
    bars.forEach((b, i) => {
      b.value = withRepeat(withSequence(withTiming(1, { duration: 280 + i * 90 }), withTiming(0.3, { duration: 280 + i * 90 })), -1, true);
    });
  }, []);
  const styles3 = bars.map((b) => useAnimatedStyle(() => ({ transform: [{ scaleY: b.value }] })));
  return (
    <View style={{ flexDirection: 'row', gap: 2, height: 14, alignItems: 'flex-end' }}>
      {styles3.map((st, i) => (
        <Reanimated.View key={i} style={[{ width: 3, height: 14, borderRadius: 2, backgroundColor: color }, st]} />
      ))}
    </View>
  );
}

/**
 * "Today in 5": the day's top stories in your topics, readable or played aloud with the
 * phone's built-in voice (expo-speech, free, works offline).
 */
export default function BriefingScreen() {
  const { getToken, userId } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [stories, setStories] = useState<NewsCard[] | null>(null);
  const p = useBriefingPlayer();
  const isPlaying = p.status === 'playing' || p.status === 'loading';
  const active = p.status !== 'idle';
  const current = active ? p.segments[p.index]?.story ?? null : null;
  const paused = !isPlaying;

  useEffect(() => {
    if (!userId) return;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const cats = await getInterests(token, userId);
        setStories(await getBriefing(token, cats));
      } catch {
        setStories([]);
      }
    })();
  }, [userId]);

  // Hand the stories to the shared player; stop talking when this screen goes away.
  const premium = useRcPremium();
  useEffect(() => { if (stories?.length) briefingPlayer.load(stories, () => getToken({ template: 'supabase' }), premium); }, [stories]);
  useEffect(() => { briefingPlayer.setPremium(premium); }, [premium]);
  useEffect(() => () => briefingPlayer.stop(), []);

  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <PressableScale onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
          <ChevronLeft size={26} color={colors.text} strokeWidth={2} />
        </PressableScale>
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 120 }]} showsVerticalScrollIndicator={false}>
        <Text style={[type.overline, { color: colors.brand }]}>{today}</Text>
        <Text style={[type.display, { color: colors.text }]}>Today in 5.</Text>
        <Text style={[type.bodySm, { color: colors.muted, marginBottom: space.md }]}>
          The biggest stories in your topics. Read them, or press play and listen.
        </Text>

        {stories === null ? (
          <ActivityIndicator color={colors.muted} style={{ marginTop: space.xxl }} />
        ) : stories.length === 0 ? (
          <Text style={[type.body, { color: colors.muted, marginTop: space.xl }]}>No new stories yet today. Check back soon.</Text>
        ) : (
          stories.map((s, i) => (
            <Reanimated.View
              key={s.id}
              entering={FadeInDown.delay(i * 60).duration(260)}
              style={[styles.item, { borderBottomColor: colors.border }, current === i && { backgroundColor: colors.card }]}
            >
              <View style={styles.itemHead}>
                <Text style={[styles.num, { color: colors.brand }]}>{i + 1}</Text>
                <Text style={[type.overline, { color: colors.muted, flex: 1 }]}>
                  {catLabel(s.category)} · {displaySource(s.source_name)}
                </Text>
                {current === i && !paused && <Equalizer color={colors.brand} />}
              </View>
              <Text style={[type.title, { color: colors.text }]}>{s.headline}</Text>
              <Text style={[type.bodySm, { color: colors.muted }]}>{s.body}</Text>
              <View style={styles.itemLinks}>
                <PressableScale
                  style={styles.readLink}
                  onPress={() => { briefingPlayer.playStory(i); }}
                  accessibilityRole="button"
                  accessibilityLabel={`Listen from story ${i + 1}`}
                >
                  <Play size={12} color={colors.brand} fill={colors.brand} />
                  <Text style={[type.label, { color: colors.brand }]}>Listen</Text>
                </PressableScale>
                <PressableScale
                  style={styles.readLink}
                  onPress={() => WebBrowser.openBrowserAsync(s.source_url)}
                  accessibilityRole="link"
                >
                  <Text style={[type.label, { color: colors.text }]}>Read full story</Text>
                  <ArrowUpRight size={14} color={colors.text} strokeWidth={2.2} />
                </PressableScale>
              </View>
            </Reanimated.View>
          ))
        )}
      </ScrollView>

      {!!stories?.length && (
        <Pressable
          onPress={() => { Haptics.selectionAsync(); router.push('/briefing-player'); }}
          style={[styles.player, { bottom: insets.bottom + space.md, backgroundColor: colors.text }]}
          accessibilityRole="button"
          accessibilityLabel="Open player"
        >
          <PressableScale
            style={[styles.playBtn, { backgroundColor: BRAND.honey }]}
            onPress={() => briefingPlayer.toggle()}
            haptic
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? 'Pause briefing' : 'Play briefing'}
          >
            {isPlaying ? <Pause size={20} color={BRAND.onHoney} fill={BRAND.onHoney} /> : <Play size={20} color={BRAND.onHoney} fill={BRAND.onHoney} />}
          </PressableScale>
          <View style={{ flex: 1 }}>
            <Text style={[type.callout, { color: colors.bg }]} numberOfLines={1}>
              {current === null ? 'Listen to your briefing' : current < 0 ? 'Intro' : current >= stories.length ? 'Wrapping up' : `Story ${current + 1} of ${stories.length}`}
            </Text>
            <Text style={[type.caption, { color: colors.bg, opacity: 0.6 }]}>
              {active ? `${fmtTime(positionOf(p) / effRate(p))} / ${fmtTime(p.total / effRate(p))}` : `About ${Math.max(1, Math.round(p.total / 60))} min`} · {p.engine === 'ai' ? 'AI voice' : 'phone voice'}
            </Text>
          </View>
          <ChevronUp size={20} color={colors.bg} strokeWidth={2.4} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  topBar: { paddingHorizontal: space.md, paddingVertical: space.xs },
  content: { paddingHorizontal: space.lg },
  item: { paddingVertical: space.lg, paddingHorizontal: space.xs, gap: space.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderRadius: radius.md },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  num: { fontSize: 22, fontWeight: '800', width: 22 },
  itemLinks: { flexDirection: 'row', gap: space.lg, marginTop: 2 },
  readLink: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 2 },
  player: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingLeft: 6,
    paddingRight: space.lg,
    paddingVertical: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  playBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});
