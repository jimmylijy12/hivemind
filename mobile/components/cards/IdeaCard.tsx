import React, { memo, useContext, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, Share, useWindowDimensions, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { useAnimatedStyle, useSharedValue, runOnJS, useAnimatedScrollHandler } from 'react-native-reanimated';
import { Bookmark, Heart, Share2, ArrowRight, BookOpen, Cpu, Building2, Lightbulb, UserRound, ExternalLink, Headphones, Pause } from 'lucide-react-native';
import { maybeAskForNotifications } from '../../services/notifications';
import { ideaAudio, useIdeaAudio } from '../../services/ideaAudio';
import { Idea, IdeaImage, IdeaKind } from '../../types';
import { IDEA_KIND_LABEL, isIdeaSaved, saveIdea, unsaveIdea, markIdeaSeen } from '../../services/ideas';
import { getIdeaLikeCount, isIdeaLiked, likeIdea, unlikeIdea } from '../../services/ideaLikes';
import { fmtCount } from '../../lib/format';
import { fonts, radius, space, type } from '../../constants/design';
import { BRAND, useTheme } from '../../theme';
import PressableScale from '../ui/PressableScale';
import { CardBottomSpace } from './CardParts';

export const KIND_ICON: Record<IdeaKind, typeof BookOpen> = {
  history: BookOpen,
  how: Cpu,
  company: Building2,
  idea: Lightbulb,
  people: UserRound,
};

export const coverOf = (idea: Idea): IdeaImage | undefined =>
  idea.cards[0]?.cover ?? idea.cards.find((c) => c.image)?.image;

/** Credit line the picture's licence requires; tapping opens the file's page. */
function Credit({ image, color }: { image: IdeaImage; color: string }) {
  return (
    <Pressable onPress={() => image.page && WebBrowser.openBrowserAsync(image.page)} hitSlop={6} accessibilityRole="link" accessibilityLabel={`Picture credit: ${image.credit}`}>
      <Text style={[styles.credit, { color }]} numberOfLines={1}>{image.credit}</Text>
    </Pressable>
  );
}

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

/** Play / pause the Idea's narration (hidden when it has none). */
export function ListenButton({ slug, onDark }: { slug: string; onDark: boolean }) {
  const a = useIdeaAudio(slug);
  if (!a.available) return null;
  const playing = a.status === 'playing' || a.status === 'loading';
  const label = a.status === 'loading' ? 'Loading…' : playing ? fmt(a.time) : a.status === 'paused' ? 'Resume' : 'Listen';
  const fg = onDark ? '#FFFFFF' : '#1C1917';
  return (
    <PressableScale
      haptic
      onPress={() => ideaAudio.toggle(slug)}
      style={[styles.listen, { backgroundColor: onDark ? 'rgba(255,255,255,0.18)' : 'rgba(28,25,23,0.07)' }]}
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Pause narration' : 'Listen to this idea'}
    >
      {playing ? <Pause size={16} color={fg} strokeWidth={2.4} /> : <Headphones size={16} color={fg} strokeWidth={2.2} />}
      <Text style={[type.label, { color: fg }]}>{label}</Text>
    </PressableScale>
  );
}

// ─── Feed card: a full-screen cover; tapping opens the article ─────────────────

/** An Idea in the vertical feed: photo cover, title and lead. Tap to read the whole thing. */
function IdeaCard({ idea, topInset = 0 }: { idea: Idea; topInset?: number }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(CardBottomSpace);
  const { colors } = useTheme();
  const cover = coverOf(idea);
  const Icon = KIND_ICON[idea.kind] ?? Lightbulb;
  const open = () => { Haptics.selectionAsync(); router.push({ pathname: '/idea', params: { id: idea.id } }); };
  // Narration started from the feed stops when the card scrolls away.
  useEffect(() => () => { ideaAudio.stopIf(idea.slug); }, [idea.slug]);

  return (
    <Pressable onPress={open} style={[styles.card, { backgroundColor: '#1C1917' }]} accessibilityRole="button" accessibilityLabel={`Idea: ${idea.title}. Tap to read.`}>
      {cover && <Image source={{ uri: cover.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} recyclingKey={cover.url} />}
      <LinearGradient
        colors={['rgba(0,0,0,0.6)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.94)']}
        locations={[0, 0.2, 0.42, 0.82]}
        style={StyleSheet.absoluteFill}
      />
      <View style={[styles.coverBody, { paddingTop: insets.top + topInset, paddingBottom: insets.bottom + barSpace + space.lg }]}>
        <View style={{ flex: 1 }} />
        <View style={styles.kindRow}>
          <Icon size={15} color={BRAND.honey} strokeWidth={2.2} />
          <Text style={[type.overline, { color: BRAND.honey }]}>Idea · {IDEA_KIND_LABEL[idea.kind]} · {idea.read_minutes} min</Text>
        </View>
        <Text maxFontSizeMultiplier={1.2} style={[styles.coverTitle, { color: '#FFFFFF' }]}>{idea.title}</Text>
        <Text maxFontSizeMultiplier={1.25} style={[styles.coverLead, { color: 'rgba(255,255,255,0.82)' }]} numberOfLines={3}>{idea.cards[0]?.body}</Text>
        <View style={styles.coverFoot}>
          <ListenButton slug={idea.slug} onDark />
          <View style={{ flex: 1 }} />
          <View style={[styles.readPill, { backgroundColor: BRAND.honey }]}>
            <Text style={[type.label, { color: BRAND.onHoney }]}>Read</Text>
            <ArrowRight size={16} color={BRAND.onHoney} strokeWidth={2.4} />
          </View>
        </View>
        {cover && <View style={{ marginTop: space.sm }}><Credit image={cover} color="rgba(255,255,255,0.45)" /></View>}
      </View>
      {!cover && <View style={[styles.noPhotoRule, { backgroundColor: colors.brand }]} />}
    </Pressable>
  );
}

export default memo(IdeaCard);

// ─── Article: the full Idea, scrolled downwards ───────────────────────────────

/** The full Idea as one scrolling article: photo header, then each section with its
 * picture, then why it matters, Save/Share and sources. */
export function IdeaArticle({ idea }: { idea: Idea }) {
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { getToken, userId } = useAuth();
  const [saved, setSaved] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(0);
  const marked = useRef(false);
  const asked = useRef(false);
  const cover = coverOf(idea);
  const Icon = KIND_ICON[idea.kind] ?? Lightbulb;
  const ink = colors.text;
  const body = isDark ? 'rgba(255,255,255,0.86)' : 'rgba(28,25,23,0.84)';
  const muted = colors.muted;
  const heroH = Math.round(width * 1.12);

  useEffect(() => {
    if (!userId) return;
    let live = true;
    getToken({ template: 'supabase' })
      .then((t) => isIdeaSaved(t, userId, idea.id))
      .then((s) => { if (live) setSaved(s); })
      .catch(() => {});
    getToken({ template: 'supabase' })
      .then((t) => isIdeaLiked(t, userId, idea.id))
      .then((l) => { if (live) setLiked(l); })
      .catch(() => {});
    return () => { live = false; };
  }, [idea.id, userId]);
  useEffect(() => {
    let live = true;
    getIdeaLikeCount(idea.id).then((n) => { if (live) setLikes(n); }).catch(() => {});
    return () => { live = false; };
  }, [idea.id]);
  useEffect(() => () => { ideaAudio.stopIf(idea.slug); }, [idea.slug]);

  // Scroll position lives on the UI thread: the progress bar and status shade update
  // without re-rendering the article. JS only hears about the two reading milestones.
  const progress = useSharedValue(0);
  const onMilestone = (p: number) => {
    // Reading a third counts as seen (the feed then moves on to other Ideas).
    if (p > 0.33 && !marked.current && userId) { marked.current = true; markIdeaSeen(userId, idea.id).catch(() => {}); }
    // Finishing an Idea is the moment to offer notifications (asked once, ever).
    if (p > 0.97 && !asked.current) { asked.current = true; maybeAskForNotifications().catch(() => {}); }
  };
  const fired = useSharedValue(0); // 0 none, 1 third, 2 end
  const onScroll = useAnimatedScrollHandler((e) => {
    const max = Math.max(1, e.contentSize.height - e.layoutMeasurement.height);
    const p = Math.min(1, Math.max(0, e.contentOffset.y / max));
    progress.value = p;
    const step = p > 0.97 ? 2 : p > 0.33 ? 1 : 0;
    if (step > fired.value) { fired.value = step; runOnJS(onMilestone)(p); }
  });
  const hasCover = !!cover;
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));
  const trackStyle = useAnimatedStyle(() => ({ opacity: hasCover && progress.value < 0.02 ? 0.35 : 1 }));
  const shadeStyle = useAnimatedStyle(() => ({ opacity: !hasCover || progress.value > 0.02 ? 1 : 0 }));

  const toggleSave = async () => {
    if (!userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !saved;
    setSaved(next);
    try {
      const t = await getToken({ template: 'supabase' });
      await (next ? saveIdea(t, userId, idea.id) : unsaveIdea(t, userId, idea.id));
    } catch {
      setSaved(!next);
    }
  };
  const toggleLike = async () => {
    if (!userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !liked;
    setLiked(next);
    setLikes((n) => Math.max(0, n + (next ? 1 : -1)));
    try {
      const t = await getToken({ template: 'supabase' });
      await (next ? likeIdea(t, userId, idea.id) : unlikeIdea(t, userId, idea.id));
    } catch {
      setLiked(!next);
      setLikes((n) => Math.max(0, n + (next ? -1 : 1)));
    }
  };
  const share = () => {
    const first = idea.cards[0];
    Share.share({ message: `${idea.title}\n\n${first ? `${first.body}\n\n` : ''}Read the rest on HiveMind` }).catch(() => {});
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: insets.bottom + space.xxxl }}>
        {/* Header: photo with the title over it, or type on paper without one. */}
        {cover ? (
          <View style={{ height: heroH, backgroundColor: '#1C1917' }}>
            <Image source={{ uri: cover.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
            <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.88)']} locations={[0, 0.3, 1]} style={StyleSheet.absoluteFill} />
            <View style={[styles.heroText, { paddingBottom: space.lg }]}>
              <View style={styles.kindRow}>
                <Icon size={15} color={BRAND.honey} strokeWidth={2.2} />
                <Text style={[type.overline, { color: BRAND.honey }]}>Idea · {IDEA_KIND_LABEL[idea.kind]} · {idea.read_minutes} min</Text>
              </View>
              <Text maxFontSizeMultiplier={1.2} style={[styles.articleTitle, { color: '#FFFFFF' }]} accessibilityRole="header">{idea.title}</Text>
              <View style={styles.heroFoot}>
                <ListenButton slug={idea.slug} onDark />
                <View style={{ flex: 1 }} />
                <PressableScale onPress={toggleLike} style={styles.heroIcon} accessibilityRole="button" accessibilityState={{ selected: liked }} accessibilityLabel={liked ? 'Liked' : 'Like idea'}>
                  <Heart size={20} color={liked ? '#FF3B5C' : '#FFFFFF'} fill={liked ? '#FF3B5C' : 'transparent'} strokeWidth={2} />
                </PressableScale>
                <PressableScale onPress={toggleSave} style={styles.heroIcon} accessibilityRole="button" accessibilityState={{ selected: saved }} accessibilityLabel={saved ? 'Saved' : 'Save idea'}>
                  <Bookmark size={20} color={saved ? BRAND.honey : '#FFFFFF'} fill={saved ? BRAND.honey : 'transparent'} strokeWidth={2} />
                </PressableScale>
              </View>
              <View style={{ marginTop: space.sm }}><Credit image={cover} color="rgba(255,255,255,0.5)" /></View>
            </View>
          </View>
        ) : (
          <View style={{ paddingTop: insets.top + 64, paddingHorizontal: space.xl }}>
            <View style={styles.kindRow}>
              <Icon size={15} color={colors.brand} strokeWidth={2.2} />
              <Text style={[type.overline, { color: colors.brand }]}>Idea · {IDEA_KIND_LABEL[idea.kind]} · {idea.read_minutes} min</Text>
            </View>
            <Text maxFontSizeMultiplier={1.2} style={[styles.articleTitle, { color: ink }]} accessibilityRole="header">{idea.title}</Text>
            <View style={styles.heroFoot}><ListenButton slug={idea.slug} onDark={isDark} /></View>
          </View>
        )}

        {/* Sections */}
        <View style={styles.article}>
          {idea.cards.map((c, i) => (
            <View key={i} style={styles.section}>
              <View style={styles.sectionHead}>
                <Text style={[styles.sectionNum, { color: colors.brand }]}>{String(i + 1).padStart(2, '0')}</Text>
                <Text maxFontSizeMultiplier={1.2} style={[styles.sectionHeading, { color: ink }]} accessibilityRole="header">{c.heading}</Text>
              </View>
              <Text maxFontSizeMultiplier={1.35} style={[styles.sectionBody, { color: body }]}>{c.body}</Text>
              {c.image && (
                <View style={styles.figure}>
                  <Image
                    source={{ uri: c.image.url }}
                    style={[styles.figureImage, { height: Math.round((width - space.xl * 2) * 0.66), backgroundColor: colors.card }]}
                    contentFit="cover"
                    transition={200}
                    accessibilityIgnoresInvertColors
                  />
                  <Credit image={c.image} color={muted} />
                </View>
              )}
            </View>
          ))}

          {/* Why it matters */}
          {/* Editorial pull quote between two rules, like a magazine's closing line. */}
          <View style={styles.why}>
            <View style={[styles.whyRule, { backgroundColor: colors.border }]} />
            <View style={styles.whyLabelRow}>
              <View style={[styles.whyDot, { backgroundColor: BRAND.honey }]} />
              <Text style={[type.overline, { color: muted }]}>Why it matters today</Text>
              <View style={[styles.whyDot, { backgroundColor: BRAND.honey }]} />
            </View>
            <Text maxFontSizeMultiplier={1.3} style={[styles.whyText, { color: ink }]}>{idea.why_today}</Text>
            <View style={[styles.whyRule, { backgroundColor: colors.border }]} />
          </View>

          <View style={styles.actions}>
            <PressableScale onPress={toggleLike} style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: liked ? '#FF3B5C' : colors.border }]} accessibilityRole="button" accessibilityState={{ selected: liked }} accessibilityLabel={liked ? `Liked, ${likes} likes` : `Like idea, ${likes} likes`}>
              <Heart size={18} color={liked ? '#FF3B5C' : ink} fill={liked ? '#FF3B5C' : 'transparent'} strokeWidth={2} />
              <Text style={[type.callout, { color: ink }]}>{likes > 0 ? fmtCount(likes) : 'Like'}</Text>
            </PressableScale>
            <PressableScale onPress={toggleSave} style={[styles.actionBtn, { backgroundColor: saved ? BRAND.honey : colors.card, borderColor: saved ? BRAND.honey : colors.border }]} accessibilityRole="button" accessibilityLabel={saved ? 'Saved' : 'Save idea'}>
              <Bookmark size={18} color={saved ? BRAND.onHoney : ink} fill={saved ? BRAND.onHoney : 'transparent'} strokeWidth={2} />
              <Text style={[type.callout, { color: saved ? BRAND.onHoney : ink }]}>{saved ? 'Saved' : 'Save'}</Text>
            </PressableScale>
            <PressableScale onPress={share} style={[styles.actionBtn, { backgroundColor: colors.card, borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel="Share idea">
              <Share2 size={18} color={ink} strokeWidth={2} />
              <Text style={[type.callout, { color: ink }]}>Share</Text>
            </PressableScale>
          </View>

          <Text style={[type.overline, { color: muted, marginTop: space.xxl, marginBottom: space.xs }]}>Sources</Text>
          {idea.sources.map((s) => (
            <Pressable key={s.url} onPress={() => WebBrowser.openBrowserAsync(s.url)} style={styles.source} accessibilityRole="link">
              <Text style={[type.bodySm, { color: body, flex: 1 }]} numberOfLines={2}>{s.title}</Text>
              <ExternalLink size={14} color={muted} />
            </Pressable>
          ))}
          <Text style={[type.caption, { color: muted, marginTop: space.md }]}>
            Written by AI from the sources above and fact-checked against them. Pictures from Wikimedia Commons, credited under each one.
          </Text>
        </View>
      </Animated.ScrollView>

      {/* Once past the photo, a solid strip keeps text from running under the status bar. */}
      <Animated.View style={[styles.statusShade, { height: insets.top, backgroundColor: colors.bg }, shadeStyle]} pointerEvents="none" />
      {/* Reading progress */}
      <Animated.View style={[styles.progressTrack, { top: insets.top, backgroundColor: colors.border }, trackStyle]} pointerEvents="none">
        <Animated.View style={[styles.progressFill, { backgroundColor: BRAND.honey }, fillStyle]} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, overflow: 'hidden' },
  coverBody: { flex: 1, paddingHorizontal: space.xl },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.sm },
  coverTitle: { fontFamily: fonts.serifBold, fontSize: 34, lineHeight: 40, letterSpacing: -0.6 },
  coverLead: { fontSize: 16, lineHeight: 24, marginTop: space.md },
  coverFoot: { flexDirection: 'row', alignItems: 'center', marginTop: space.lg },
  readPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.lg, paddingVertical: 10, borderRadius: radius.pill },
  noPhotoRule: { position: 'absolute', top: '38%', left: space.xl, width: 44, height: 3, borderRadius: 2 },
  credit: { fontSize: 10.5, lineHeight: 14 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.pill },
  heroText: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: space.xl },
  heroIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.18)', marginLeft: space.xs },
  heroFoot: { flexDirection: 'row', alignItems: 'center', marginTop: space.md },
  articleTitle: { fontFamily: fonts.serifBold, fontSize: 32, lineHeight: 38, letterSpacing: -0.6 },
  article: { paddingHorizontal: space.xl, paddingTop: space.xl },
  section: { marginBottom: space.xl },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', gap: space.sm, marginBottom: space.sm },
  sectionNum: { fontFamily: fonts.serifSemiBold, fontSize: 15, letterSpacing: 0.5 },
  sectionHeading: { flex: 1, fontFamily: fonts.serifBold, fontSize: 24, lineHeight: 29, letterSpacing: -0.3 },
  sectionBody: { fontSize: 17.5, lineHeight: 28 },
  figure: { gap: 6, marginTop: space.lg },
  figureImage: { width: '100%', borderRadius: radius.lg },
  why: { marginTop: space.lg, alignItems: 'center' },
  whyRule: { alignSelf: 'stretch', height: StyleSheet.hairlineWidth },
  whyLabelRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.xl },
  whyDot: { width: 4, height: 4, borderRadius: 2 },
  whyText: { fontFamily: fonts.serifItalic, fontSize: 22, lineHeight: 31, letterSpacing: -0.2, textAlign: 'center', marginTop: space.md, marginBottom: space.xl, paddingHorizontal: space.sm },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xl },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg, paddingVertical: 12, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  source: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingVertical: space.xs },
  statusShade: { position: 'absolute', top: 0, left: 0, right: 0 },
  progressTrack: { position: 'absolute', left: 0, right: 0, height: 3 },
  progressFill: { height: 3, width: '100%', transformOrigin: 'left' },
});
