import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import ShareNewsCard from '../ShareNewsCard';
import AskSheet from '../AskSheet';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Heart, MessageCircle, Share2, Bookmark, ArrowUpRight, Sparkles, Headphones, Pause } from 'lucide-react-native';
import { useAuth } from '@clerk/clerk-expo';
import { briefingPlayer, useBriefingPlayer } from '../../services/briefingPlayer';
import { ideaAudio } from '../../services/ideaAudio';
import { useRcPremium } from '../../services/dailyLimit';
import { CATEGORY_COLORS, CATEGORY_ICONS } from '../../constants/categories';
import { motion, radius, scaledLineHeight, space, type } from '../../constants/design';
import { NewsCard } from '../../types';
import { fmtCount, displaySource, timeAgo, catLabel } from '../../lib/format';
import PressableScale from '../ui/PressableScale';

/** Space a card leaves at the bottom for UI drawn over it: the tab bar on the main feed
 * (which provides TAB_BAR_HEIGHT), nothing on the full-screen category/search feeds. */
export const CardBottomSpace = React.createContext(0);

/** Card hero image. expo-image caches to disk and fades in, unlike RN's Image. A top
 * scrim keeps the status bar and category tabs readable on bright photos. */
export function CardImage({ news }: { news: NewsCard }) {
  const color = CATEGORY_COLORS[news.category] ?? '#7B61FF';
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const failed = !news.image_url || failedUri === news.image_url;
  return (
    <View style={StyleSheet.absoluteFillObject}>
      {failed ? (
        <View style={[StyleSheet.absoluteFillObject, styles.fallback, { backgroundColor: color + '2A' }]}>
          <Text maxFontSizeMultiplier={1.2} style={styles.fallbackEmoji}>{CATEGORY_ICONS[news.category] ?? '📰'}</Text>
        </View>
      ) : (
        <Image
          source={{ uri: news.image_url! }}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
          transition={220}
          cachePolicy="memory-disk"
          recyclingKey={news.id}
          placeholder={{ blurhash: 'L03+~p-;00of~qj[00of00ay~qj[' }}
          accessible
          accessibilityLabel={`Photo for: ${news.headline}`}
          onError={() => setFailedUri(news.image_url)}
        />
      )}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.18)', 'rgba(0,0,0,0)']}
        locations={[0, 0.45, 1]}
        style={styles.topScrim}
      />
    </View>
  );
}

/** "● CRYPTO   decrypt.co · 2h" — an editorial kicker instead of a filled badge. */
export function MetaRow({ news, muted }: { news: NewsCard; muted: string }) {
  const color = CATEGORY_COLORS[news.category] ?? '#888888';
  return (
    <View style={styles.metaRow}>
      <View style={[styles.metaDot, { backgroundColor: color }]} />
      <Text maxFontSizeMultiplier={1.3} style={[type.overline, { color }]}>{catLabel(news.category)}</Text>
      {/* Source truncates; the time always shows. */}
      <View style={styles.metaSource}>
        <Text maxFontSizeMultiplier={1.3} style={[type.caption, { color: muted, flexShrink: 1 }]} numberOfLines={1}>
          {displaySource(news.source_name)}
        </Text>
        <Text maxFontSizeMultiplier={1.3} style={[type.caption, { color: muted }]} numberOfLines={1}>
          {' · '}{timeAgo(news.published_at)}
        </Text>
      </View>
      {/* The card text is written by AI from the original article; saying so builds trust. */}
      <View style={styles.aiLabel} accessible accessibilityLabel="Summary written by AI from the original article">
        <Sparkles size={11} color={muted} strokeWidth={2} />
        <Text style={[type.caption, { color: muted }]} maxFontSizeMultiplier={1.2}>AI summary</Text>
      </View>
    </View>
  );
}

/** Transparent layer over the image: double-tap likes and plays a heart burst. The burst
 * runs on the UI thread. */
export function DoubleTapLayer({ onDoubleTap, style }: { onDoubleTap: () => void; style: any }) {
  const lastTap = useRef(0);
  const scale = useSharedValue(0);
  const opacity = useSharedValue(0);
  const rotate = useSharedValue(0);

  const burstStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }, { rotate: `${rotate.value}deg` }],
  }));

  const burst = () => {
    rotate.value = Math.random() * 24 - 12;
    scale.value = 0.3;
    opacity.value = 1;
    scale.value = withSequence(
      withSpring(1.05, motion.springPop),
      withDelay(140, withTiming(1.35, { duration: 320 }))
    );
    opacity.value = withDelay(320, withTiming(0, { duration: 260 }));
  };

  const onPress = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      burst();
      onDoubleTap();
      lastTap.current = 0;
    } else {
      lastTap.current = now;
    }
  };

  return (
    <Pressable style={style} onPress={onPress} accessible={false}>
      <View style={styles.burstWrap} pointerEvents="none">
        <Animated.View style={burstStyle}>
          <Heart size={104} color="#FFFFFF" fill="#FF3B5C" strokeWidth={1.4} />
        </Animated.View>
      </View>
    </Pressable>
  );
}

interface ActionRowProps {
  news: NewsCard;
  isDark: boolean;
  liked: boolean;
  likeCount: number;
  bookmarked: boolean;
  commentCount: number;
  onLike: () => void;
  onBookmark: () => void;
  onComments: () => void;
}

/** Text-only share (fallback when the image can't be captured). */
export async function shareNews(news: NewsCard) {
  try {
    await Share.share({ message: `${news.headline}\n\n${news.source_url}\n\nvia HiveMind` });
  } catch {}
}

/**
 * Share button that renders a branded image of the story off-screen, waits for its photo
 * to load (max ~2.5s), captures it and opens the share sheet with the image and the link.
 */
function ShareStoryButton({ news, color }: { news: NewsCard; color: string }) {
  const [sharing, setSharing] = useState(false);
  const ref = useRef<View>(null);
  const done = useRef(false);

  const capture = async () => {
    if (done.current) return;
    done.current = true;
    try {
      const uri = await captureRef(ref, { format: 'jpg', quality: 0.92, result: 'tmpfile' });
      await Share.share({ url: uri, message: `${news.headline}\n${news.source_url}` });
    } catch {
      await shareNews(news);
    }
    setSharing(false);
  };

  useEffect(() => {
    if (!sharing) return;
    done.current = false;
    // No photo, or it's slow: capture anyway after a short wait.
    const t = setTimeout(capture, news.image_url ? 2500 : 80);
    return () => clearTimeout(t);
  }, [sharing]);

  return (
    <>
      <PressableScale
        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSharing(true); }}
        disabled={sharing}
        scaleTo={0.88}
        style={styles.action}
        hitSlop={HIT}
        accessibilityRole="button"
        accessibilityLabel="Share"
      >
        <Share2 size={20} color={color} strokeWidth={1.9} />
      </PressableScale>
      {sharing && (
        <View style={styles.offscreen} pointerEvents="none">
          <ShareNewsCard ref={ref} news={news} onImageReady={() => setTimeout(capture, 50)} />
        </View>
      )}
    </>
  );
}

/** Icon that pops when it becomes active (liked / saved). */
function PopIcon({ active, children }: { active: boolean; children: React.ReactNode }) {
  const scale = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (active) scale.value = withSequence(withTiming(0.8, { duration: 70 }), withSpring(1, motion.springPop));
  }, [active]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/**
 * One row at the foot of the card: like / comment / save / share on the left, "Read" on
 * the right. Sits on the solid sheet (always legible, in thumb reach) instead of a
 * TikTok-style column floating over the photo, which only suits full-bleed video.
 */
/** Listen to this one story with the Today in 5 narrator (AI voice for recent stories,
 * the phone's voice otherwise). Tapping again pauses. */
function ListenStoryButton({ news, color, border }: { news: NewsCard; color: string; border: string }) {
  const { getToken } = useAuth();
  const premium = useRcPremium();
  const p = useBriefingPlayer();
  const mine = p.stories.length === 1 && p.stories[0]?.id === news.id;
  const playing = mine && (p.status === 'playing' || p.status === 'loading');
  const onPress = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (mine && p.status !== 'idle' && p.status !== 'done') { briefingPlayer.toggle(); return; }
    ideaAudio.stop();
    await briefingPlayer.load([news], () => getToken({ template: 'supabase' }), premium);
    briefingPlayer.play();
  };
  return (
    <PressableScale
      style={[styles.listenBtn, { borderColor: border }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Pause' : 'Listen to this story'}
    >
      {playing ? <Pause size={15} color={color} strokeWidth={2.4} /> : <Headphones size={15} color={color} strokeWidth={2.2} />}
    </PressableScale>
  );
}

export function ActionRow({
  news, isDark, liked, likeCount, bookmarked, commentCount, onLike, onBookmark, onComments,
}: ActionRowProps) {
  const [askOpen, setAskOpen] = useState(false);
  const icon = isDark ? 'rgba(255,255,255,0.78)' : 'rgba(0,0,0,0.62)';
  const count = isDark ? 'rgba(255,255,255,0.6)' : 'rgba(0,0,0,0.5)';
  const primary = isDark ? '#FFFFFF' : '#111111';
  const tap = (fn: () => void) => () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    fn();
  };
  return (
    <View style={styles.actionRow}>
      <View style={styles.actionGroup}>
        <PressableScale
          onPress={tap(onLike)} scaleTo={0.88} style={styles.action} hitSlop={HIT}
          accessibilityRole="button" accessibilityLabel={liked ? 'Unlike' : 'Like'}
          accessibilityState={{ selected: liked }} accessibilityValue={{ text: `${likeCount} likes` }}
        >
          <PopIcon active={liked}>
            <Heart size={22} color={liked ? '#FF3B5C' : icon} fill={liked ? '#FF3B5C' : 'none'} strokeWidth={1.9} />
          </PopIcon>
          {likeCount > 0 && (
            <Text maxFontSizeMultiplier={1.2} style={[styles.actionCount, { color: liked ? '#FF3B5C' : count }]}>
              {fmtCount(likeCount)}
            </Text>
          )}
        </PressableScale>

        <PressableScale
          onPress={tap(onComments)} scaleTo={0.88} style={styles.action} hitSlop={HIT}
          accessibilityRole="button" accessibilityLabel={`Comments, ${commentCount}`}
        >
          <MessageCircle size={22} color={icon} strokeWidth={1.9} />
          {commentCount > 0 && (
            <Text maxFontSizeMultiplier={1.2} style={[styles.actionCount, { color: count }]}>{fmtCount(commentCount)}</Text>
          )}
        </PressableScale>

        <PressableScale
          onPress={tap(onBookmark)} scaleTo={0.88} style={styles.action} hitSlop={HIT}
          accessibilityRole="button" accessibilityLabel={bookmarked ? 'Remove from saved' : 'Save'}
          accessibilityState={{ selected: bookmarked }}
        >
          <PopIcon active={bookmarked}>
            <Bookmark size={21} color={bookmarked ? '#F5A524' : icon} fill={bookmarked ? '#F5A524' : 'none'} strokeWidth={1.9} />
          </PopIcon>
        </PressableScale>

        <ShareStoryButton news={news} color={icon} />
      </View>

      <View style={styles.actionGroupRight}>
        <ListenStoryButton news={news} color={primary} border={isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)'} />
        <PressableScale
          style={[styles.askBtn, { borderColor: isDark ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.12)' }]}
          onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setAskOpen(true); }}
          accessibilityRole="button"
          accessibilityLabel="Ask about this story"
        >
          <Sparkles size={14} color={primary} strokeWidth={2.2} />
          <Text style={[type.label, { color: primary }]} maxFontSizeMultiplier={1.2}>Ask</Text>
        </PressableScale>
        <PressableScale
          style={[styles.readBtn, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)' }]}
          onPress={() => WebBrowser.openBrowserAsync(news.source_url)}
          accessibilityRole="link"
          accessibilityLabel={`Read full story on ${displaySource(news.source_name)}`}
        >
          <Text style={[type.label, { color: primary }]} maxFontSizeMultiplier={1.2}>Read</Text>
          <ArrowUpRight size={15} color={primary} strokeWidth={2.2} />
        </PressableScale>
      </View>
      {askOpen && <AskSheet news={news} open={askOpen} onClose={() => setAskOpen(false)} />}
    </View>
  );
}

const HIT = { top: 8, bottom: 8, left: 4, right: 4 };

/** Shared geometry for full-screen cards: image on top, a rounded text sheet below. */
export const cardLayout = StyleSheet.create({
  card: { flex: 1, overflow: 'hidden', backgroundColor: '#0B0B0C' },
  imageArea: { position: 'absolute', top: 0, left: 0, right: 0, bottom: '52%', overflow: 'hidden' },
  imageTouchLayer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: '52%' },
  textPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: '45%',
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    borderTopLeftRadius: radius.xxl,
    borderTopRightRadius: radius.xxl,
    overflow: 'hidden',
  },
});

const styles = StyleSheet.create({
  summaryWrap: { flex: 1, overflow: 'hidden' },
  measure: { position: 'absolute', left: 0, right: 0, opacity: 0 },
  moreTag: { position: 'absolute', right: 0, flexDirection: 'row', alignItems: 'center' },
  moreFade: { width: 48, alignSelf: 'stretch' },
  topScrim: { position: 'absolute', top: 0, left: 0, right: 0, height: 170 },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginBottom: space.sm },
  metaDot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  metaSource: { marginLeft: space.xs, flex: 1, flexDirection: 'row', marginRight: space.xs },
  readBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    minHeight: 40,
  },
  aiLabel: { flexDirection: 'row', alignItems: 'center', gap: 3, marginLeft: space.xs },
  offscreen: { position: 'absolute', left: -10000, top: 0 },
  actionGroupRight: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  listenBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  askBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: space.sm, minHeight: 40 },
  actionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  actionGroup: { flexDirection: 'row', alignItems: 'center', gap: space.md + 2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 36 },
  actionCount: { fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  fallback: { alignItems: 'center', justifyContent: 'center' },
  fallbackEmoji: { fontSize: 72, opacity: 0.9 },
  burstWrap: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
});

/**
 * Summary text that fills the space it is given and ends on a whole line. When the text
 * doesn't fit, a "More" tag shows and tapping calls onToggle so the card can slide its
 * text panel up over the photo (expanded), which shows the whole summary.
 */
export function SummaryBody({
  text, color, bg, accent, textStyle, expanded, onToggle,
}: {
  text: string; color: string; bg: string; accent: string; textStyle: any;
  expanded: boolean; onToggle: () => void;
}) {
  const [fitLines, setFitLines] = useState<number | undefined>(undefined);
  const [totalLines, setTotalLines] = useState(0);
  const lineH = scaledLineHeight(textStyle.lineHeight);
  const truncated = fitLines !== undefined && totalLines > fitLines;

  return (
    <Pressable
      style={styles.summaryWrap}
      onLayout={(e) => setFitLines(Math.max(1, Math.floor(e.nativeEvent.layout.height / lineH)))}
      onPress={truncated || expanded ? () => { Haptics.selectionAsync(); onToggle(); } : undefined}
      accessibilityRole={truncated || expanded ? 'button' : undefined}
      accessibilityHint={truncated ? 'Shows the full summary' : expanded ? 'Shows the photo again' : undefined}
    >
      {/* Invisible copy, measured without a line limit, to know if the text is cut. */}
      <Text
        style={[textStyle, styles.measure]}
        maxFontSizeMultiplier={1.25}
        onTextLayout={(e) => setTotalLines(e.nativeEvent.lines.length)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {text}
      </Text>
      <Text maxFontSizeMultiplier={1.25} style={[textStyle, { color }]} numberOfLines={fitLines} ellipsizeMode="tail">
        {text}
      </Text>
      {truncated && !expanded && (
        <View style={[styles.moreTag, { top: (fitLines! - 1) * lineH, height: lineH }]} pointerEvents="none">
          {/* Fade the cut-off words into the tag instead of chopping them mid-letter. */}
          <LinearGradient colors={[bg + '00', bg]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.moreFade} />
          <Text style={[textStyle, { color: accent, fontWeight: '700', backgroundColor: bg }]} maxFontSizeMultiplier={1.25}>
            More
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** Panel slide when a summary expands/collapses: a calm ease, no bounce. */
export const PANEL_TRANSITION = LinearTransition.duration(300).easing(Easing.bezier(0.22, 1, 0.36, 1));

/** Where an expanded text panel stops: below the category tabs / back button that the
 * feeds draw over the top of every card. */
export const EXPANDED_TOP = 64;
