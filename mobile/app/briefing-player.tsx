import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { ChevronDown, Pause, Play, RotateCcw, RotateCw, SkipBack, SkipForward, Check, Mic, Lock } from 'lucide-react-native';
import { useRcPremium } from '../services/dailyLimit';
import { AI_VOICES, briefingPlayer, captionOf, effRate, fmtTime, positionOf, SPEEDS, useBriefingPlayer } from '../services/briefingPlayer';
import { catLabel, displaySource } from '../lib/format';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '../constants/categories';
import { NewsCard } from '../types';
import { radius, space, type } from '../constants/design';
import { BRAND, useTheme } from '../theme';
import PressableScale from '../components/ui/PressableScale';

/** Story photo, Apple Music–style: full size while playing, eases smaller when paused.
 * Cross-fades between stories; falls back to a category tile without a photo. */
function Artwork({ story, playing, size, fallbackBg }: { story: NewsCard | null; playing: boolean; size: number; fallbackBg: string }) {
  const scale = useSharedValue(playing ? 1 : 0.88);
  useEffect(() => {
    scale.value = withSpring(playing ? 1 : 0.88, { damping: 18, stiffness: 160 });
  }, [playing]);
  const st = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const [failed, setFailed] = useState<string | null>(null);
  const uri = story?.image_url && failed !== story.image_url ? story.image_url : null;
  const cat = story?.category;
  return (
    <Animated.View style={[styles.art, { width: size, height: size }, st]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={300}
          onError={() => setFailed(story!.image_url!)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.artFallback, { backgroundColor: cat ? (CATEGORY_COLORS[cat] ?? BRAND.honey) + '33' : fallbackBg }]}>
          <Text style={{ fontSize: 64 }}>{cat ? CATEGORY_ICONS[cat] ?? '📰' : '🐝'}</Text>
        </View>
      )}
    </Animated.View>
  );
}

/**
 * Timeline. The gesture is created once (recreating it on every re-render cut drags off),
 * and the thumb/fill follow a shared value on the UI thread. The label updates on whole
 * seconds only; the seek happens when the finger lifts.
 */
function Scrubber({ pos, total, rate, ticks, fg, trackBg, dim, onSeek }: {
  pos: number; total: number; rate: number; ticks: number[]; fg: string; trackBg: string; dim: string;
  onSeek: (sec: number) => void;
}) {
  const [w, setW] = useState(0);
  const width = useSharedValue(0);
  const progress = useSharedValue(0);
  const dragging = useSharedValue(false);
  const [dragSec, setDragSec] = useState<number | null>(null);
  const totalSV = useSharedValue(total);
  useEffect(() => { totalSV.value = total; }, [total]);
  useEffect(() => {
    if (!dragging.value && total > 0) progress.value = withTiming(Math.min(1, pos / total), { duration: 250, easing: Easing.linear });
  }, [pos, total]);

  const lastLabel = useSharedValue(-1);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .minDistance(0)
        .hitSlop({ top: 20, bottom: 20, left: 10, right: 10 })
        .onBegin((e) => {
          dragging.value = true;
          progress.value = Math.max(0, Math.min(1, e.x / Math.max(1, width.value)));
        })
        .onUpdate((e) => {
          progress.value = Math.max(0, Math.min(1, e.x / Math.max(1, width.value)));
          const sec = Math.round(progress.value * totalSV.value);
          if (sec !== lastLabel.value) {
            lastLabel.value = sec;
            runOnJS(setDragSec)(sec);
          }
        })
        .onFinalize(() => {
          if (!dragging.value) return;
          dragging.value = false;
          lastLabel.value = -1;
          runOnJS(onSeekJS)(progress.value * totalSV.value);
        }),
    [],
  );
  function onSeekJS(sec: number) {
    setDragSec(null);
    onSeek(sec);
  }

  const fillStyle = useAnimatedStyle(() => ({ width: progress.value * width.value }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: progress.value * width.value - 7 }, { scale: withTiming(dragging.value ? 1.6 : 1, { duration: 120 }) }],
  }));
  const shown = dragSec ?? pos;

  return (
    <View>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.track}
          onLayout={(e) => { setW(e.nativeEvent.layout.width); width.value = e.nativeEvent.layout.width; }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Briefing position"
          accessibilityValue={{ text: `${fmtTime(shown / rate)} of ${fmtTime(total / rate)}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => onSeek(pos + (e.nativeEvent.actionName === 'increment' ? 15 : -15))}
        >
          <View style={[styles.trackLine, { backgroundColor: trackBg }]} />
          <Animated.View style={[styles.trackFill, { backgroundColor: fg }, fillStyle]} />
          {w > 0 && ticks.slice(1).map((t, i) => (
            <View key={i} style={[styles.tick, { left: t * w - 1 }]} />
          ))}
          <Animated.View style={[styles.thumb, { backgroundColor: fg }, thumbStyle]} />
        </View>
      </GestureDetector>
      <View style={styles.times}>
        <Text style={[styles.time, { color: dim }]}>{fmtTime(shown / rate)}</Text>
        <Text style={[styles.time, { color: dim }]}>-{fmtTime(Math.max(0, total - shown) / rate)}</Text>
      </View>
    </View>
  );
}

/** Full-screen "Today in 5" player. */
export default function BriefingPlayerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { width } = useWindowDimensions();
  const p = useBriefingPlayer();
  const playing = p.status === 'playing';
  const loading = p.status === 'loading';
  const [artSpace, setArtSpace] = useState(340);

  // Tick the clock while playing.
  const [, tick] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [playing]);

  const pos = positionOf(p);
  const seg = p.segments[p.index];
  const storyIdx = seg?.story ?? -1;
  const story = storyIdx >= 0 ? p.stories[storyIdx] : null;

  // Chapter ticks: where each story starts on the timeline.
  const ticks = useMemo(
    () => p.stories.map((_, i) => p.segments.find((s) => s.story === i)?.start ?? 0).map((t) => (p.total ? t / p.total : 0)),
    [p.segments, p.total],
  );

  const [voiceOpen, setVoiceOpen] = useState(false);
  const premium = useRcPremium();
  // Free accounts: picking anything but the default opens the paywall.
  const choose = (fn: () => void) => {
    Haptics.selectionAsync();
    if (premium) { fn(); return; }
    setVoiceOpen(false);
    setTimeout(() => router.push('/upgrade'), 250);
  };
  const [voices, setVoices] = useState<{ identifier: string; name: string; quality: string; language: string }[]>([]);
  useEffect(() => { if (voiceOpen) briefingPlayer.phoneVoices().then(setVoices).catch(() => setVoices([])); }, [voiceOpen]);
  const voiceLabel = p.engine === 'phone'
    ? 'Phone voice'
    : p.voice.startsWith('ai:')
    ? AI_VOICES.find((v) => `ai:${v.id}` === p.voice)?.label ?? 'AI'
    : 'Phone';

  const nextSpeed = () => {
    Haptics.selectionAsync();
    const i = SPEEDS.indexOf(p.rate as any);
    briefingPlayer.setRate(SPEEDS[(i + 1) % SPEEDS.length]);
  };

  const fg = colors.text;
  const dim = colors.muted;
  const trackBg = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.1)';

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
    <View style={[styles.screen, { backgroundColor: colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom + space.md }]}>
      {/* Top bar */}
      <View style={styles.top}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close player">
          <ChevronDown size={28} color={fg} strokeWidth={2} />
        </Pressable>
        <View style={{ alignItems: 'center' }}>
          <Text style={[type.overline, { color: dim }]}>TODAY IN 5</Text>
          <Text style={[type.caption, { color: fg, fontWeight: '700' }]}>
            {storyIdx < 0 ? 'Intro' : storyIdx >= p.stories.length ? 'Outro' : `Story ${storyIdx + 1} of ${p.stories.length}`}
          </Text>
        </View>
        <View style={{ width: 28 }} />
      </View>

      {/* Artwork */}
      {/* Sized to the space actually available, so it never grows over the text below. */}
      <View style={styles.artWrap} onLayout={(e) => setArtSpace(e.nativeEvent.layout.height)}>
        <Artwork
          story={story ?? (storyIdx < 0 ? p.stories[0] : p.stories[p.stories.length - 1]) ?? null}
          playing={playing}
          size={Math.max(120, Math.min(width - space.lg * 2, 340, artSpace - space.md * 2))}
          fallbackBg={colors.card}
        />
      </View>

      {/* Now playing */}
      <View style={styles.meta}>
        <Text style={[type.overline, { color: colors.brand }]} numberOfLines={1}>
          {story ? `${catLabel(story.category)} · ${displaySource(story.source_name)}` : 'HiveMind'}
        </Text>
        <Text style={[type.title, styles.headline, { color: fg }]} numberOfLines={3}>
          {story?.headline ?? (storyIdx < 0 ? 'Your briefing' : 'That’s everything for today')}
        </Text>
        {/* Live caption: the sentence being read */}
        <Text style={[type.bodySm, { color: dim }]} numberOfLines={2}>{loading ? 'Preparing narration…' : captionOf(p)}</Text>
        {!!p.notice && <Text style={[type.caption, { color: colors.brand }]} numberOfLines={2}>{p.notice}</Text>}
      </View>

      {/* Scrubber */}
      <View style={styles.scrubArea}>
        <Scrubber
          pos={pos}
          total={p.total}
          rate={effRate(p)}
          ticks={ticks}
          fg={fg}
          dim={dim}
          trackBg={trackBg}
          onSeek={(sec) => { Haptics.selectionAsync(); briefingPlayer.seek(sec); }}
        />
      </View>

      {/* Transport */}
      <View style={styles.transport}>
        <PressableScale onPress={() => briefingPlayer.story(-1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Previous story">
          <SkipBack size={26} color={fg} fill={fg} />
        </PressableScale>
        <PressableScale onPress={() => briefingPlayer.skip(-15)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back 15 seconds">
          <View><RotateCcw size={30} color={fg} strokeWidth={1.8} /><Text style={[styles.skipNum, { color: fg }]}>15</Text></View>
        </PressableScale>
        <PressableScale
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); briefingPlayer.toggle(); }}
          style={[styles.playBtn, { backgroundColor: BRAND.honey }]}
          accessibilityRole="button"
          accessibilityLabel={playing || loading ? 'Pause' : 'Play'}
        >
          {loading
            ? <ActivityIndicator color={BRAND.onHoney} />
            : playing
            ? <Pause size={32} color={BRAND.onHoney} fill={BRAND.onHoney} />
            : <Play size={32} color={BRAND.onHoney} fill={BRAND.onHoney} style={{ marginLeft: 4 }} />}
        </PressableScale>
        <PressableScale onPress={() => briefingPlayer.skip(15)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Forward 15 seconds">
          <View><RotateCw size={30} color={fg} strokeWidth={1.8} /><Text style={[styles.skipNum, { color: fg }]}>15</Text></View>
        </PressableScale>
        <PressableScale onPress={() => briefingPlayer.story(1)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Next story">
          <SkipForward size={26} color={fg} fill={fg} />
        </PressableScale>
      </View>

      {/* Options */}
      <View style={styles.options}>
        <PressableScale onPress={nextSpeed} style={[styles.chip, { borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel={`Speed ${p.rate}x`}>
          <Text style={[styles.chipText, { color: fg }]}>{p.rate}×</Text>
        </PressableScale>
        <PressableScale onPress={() => setVoiceOpen(true)} style={[styles.chip, { borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel="Choose voice">
          <Mic size={14} color={fg} strokeWidth={2.2} />
          <Text style={[styles.chipText, { color: fg }]} numberOfLines={1}>{voiceLabel}</Text>
        </PressableScale>
      </View>

      {p.engine === 'ai' && (
        <Text style={[type.caption, styles.aiNote, { color: dim }]}>AI-generated voice</Text>
      )}

      {/* Voice picker */}
      <Modal visible={voiceOpen} transparent animationType="slide" onRequestClose={() => setVoiceOpen(false)}>
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setVoiceOpen(false)} />
          <View style={[styles.sheet, { backgroundColor: colors.card, paddingBottom: insets.bottom + space.md }]}>
            <View style={styles.handle} />
            <Text style={[type.title, { color: fg, fontSize: 19 }]}>Voice</Text>
            {!premium && (
              <Pressable onPress={() => choose(() => {})} style={[styles.premiumNote, { backgroundColor: isDark ? 'rgba(245,165,36,0.14)' : 'rgba(245,165,36,0.16)' }]}>
                <Lock size={14} color={colors.brand} strokeWidth={2.4} />
                <Text style={[type.caption, { color: fg, flex: 1 }]}>
                  You’re listening to Marin, our default narrator. <Text style={{ fontWeight: '700', color: colors.brand }}>Premium</Text> unlocks 13 voices, Hype and Calm styles, and the sped-up voice.
                </Text>
              </Pressable>
            )}
            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingVertical: space.sm, gap: space.sm }}>
              <Text style={[type.overline, { color: dim }]}>AI NARRATOR</Text>
              {/* Delivery style */}
              <View style={[styles.segmented, { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.05)' }]}>
                {(['energetic', 'hype', 'calm'] as const).map((st) => {
                  const on = p.style === st;
                  return (
                    <Pressable
                      key={st}
                      onPress={() => choose(() => briefingPlayer.setVoice(p.voice.startsWith('ai:') ? p.voice : 'ai:marin', st))}
                      style={[styles.segment, on && { backgroundColor: colors.bg }]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.segmentText, { color: on ? fg : dim }]}>{st === 'energetic' ? 'Energetic' : st === 'hype' ? 'Hype 🔥' : 'Calm'}</Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.voiceGrid}>
                {AI_VOICES.map((v) => {
                  const on = p.voice === `ai:${v.id}`;
                  return (
                    <Pressable
                      key={v.id}
                      onPress={() => choose(() => briefingPlayer.setVoice(`ai:${v.id}`))}
                      style={[styles.voiceChip, { borderColor: on ? BRAND.honey : colors.border, backgroundColor: on ? BRAND.honey : 'transparent', opacity: premium || on ? 1 : 0.55 }]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                    >
                      <View style={styles.voiceChipInner}>
                        {!premium && !on && <Lock size={11} color={fg} strokeWidth={2.4} />}
                        <Text style={[styles.voiceChipText, { color: on ? BRAND.onHoney : fg }]}>{v.label}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                onPress={() => choose(() => briefingPlayer.setSpedUp(!p.spedUp))}
                style={[styles.toggleRow, { borderColor: colors.border, opacity: premium ? 1 : 0.55 }]}
                accessibilityRole="switch"
                accessibilityState={{ checked: p.spedUp }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[type.callout, { color: fg }]}>Sped-up voice ⚡</Text>
                  <Text style={[type.caption, { color: dim }]}>Faster and higher, like a sped-up clip</Text>
                </View>
                {!premium ? <Lock size={16} color={dim} strokeWidth={2.4} /> : (
                  <View style={[styles.switchTrack, { backgroundColor: p.spedUp ? BRAND.honey : colors.border }]}>
                    <View style={[styles.switchKnob, { alignSelf: p.spedUp ? 'flex-end' : 'flex-start' }]} />
                  </View>
                )}
              </Pressable>

              <Text style={[type.overline, { color: dim, marginTop: space.md }]}>PHONE VOICE · WORKS OFFLINE</Text>
              {[{ identifier: '', name: 'Default', quality: '', language: '' }, ...voices].map((v) => {
                const id = v.identifier ? `phone:${v.identifier}` : 'phone';
                const on = p.voice === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => choose(() => briefingPlayer.setVoice(id))}
                    style={[styles.voiceRow, { borderBottomColor: colors.border, opacity: premium || on ? 1 : 0.55 }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[type.callout, { color: fg }]}>{v.name}</Text>
                      {!!v.language && (
                        <Text style={[type.caption, { color: dim }]}>{v.language}{v.quality === 'Enhanced' ? ' · Enhanced' : ''}</Text>
                      )}
                    </View>
                    {on && <Check size={18} color={colors.brand} strokeWidth={2.6} />}
                  </Pressable>
                );
              })}
              <Text style={[type.caption, { color: dim }]}>
                More natural phone voices: Settings › Accessibility › Spoken Content › Voices › English.
              </Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.lg, paddingVertical: space.sm },
  artWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: space.md },
  art: { borderRadius: radius.xl, overflow: 'hidden', shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
  artFallback: { alignItems: 'center', justifyContent: 'center' },
  meta: { paddingHorizontal: space.lg, gap: space.xs, minHeight: 128 },
  headline: { fontSize: 22, lineHeight: 28 },
  scrubArea: { paddingHorizontal: space.lg, marginTop: space.md },
  track: { height: 28, justifyContent: 'center' },
  trackLine: { height: 4, borderRadius: 2 },
  trackFill: { position: 'absolute', left: 0, height: 4, borderRadius: 2 },
  tick: { position: 'absolute', width: 2, height: 4, backgroundColor: 'rgba(128,128,128,0.6)' },
  thumb: { position: 'absolute', left: 0, width: 14, height: 14, borderRadius: 7 },
  times: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  time: { fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xl, marginTop: space.lg },
  skipNum: { position: 'absolute', top: 9, left: 0, right: 0, textAlign: 'center', fontSize: 9, fontWeight: '800' },
  playBtn: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  options: { flexDirection: 'row', justifyContent: 'center', gap: space.sm, marginTop: space.xl },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs + 2, minWidth: 64, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '700' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.xs },
  handle: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, backgroundColor: 'rgba(128,128,128,0.35)', marginBottom: space.xs },
  aiNote: { textAlign: 'center', marginTop: space.sm },
  segmented: { flexDirection: 'row', borderRadius: radius.pill, padding: 3 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.pill },
  segmentText: { fontSize: 14, fontWeight: '700' },
  voiceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  voiceChip: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.md, paddingVertical: space.xs + 2 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, borderWidth: 1, borderRadius: radius.md, padding: space.md, marginTop: space.xs },
  switchTrack: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: 'center' },
  switchKnob: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' },
  voiceChipInner: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  premiumNote: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start', borderRadius: radius.md, padding: space.sm },
  voiceChipText: { fontSize: 14, fontWeight: '700' },
  voiceRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
});
