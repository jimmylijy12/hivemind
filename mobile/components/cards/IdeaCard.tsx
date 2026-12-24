import React, { memo, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Share, useWindowDimensions, NativeSyntheticEvent, NativeScrollEvent, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { maybeAskForNotifications } from '../../services/notifications';
import { Bookmark, Share2, ArrowRight, BookOpen, Cpu, Building2, Lightbulb, UserRound, ExternalLink, Headphones, Pause } from 'lucide-react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ideaAudio, useIdeaAudio } from '../../services/ideaAudio';
import { Idea, IdeaImage, IdeaKind } from '../../types';
import { IDEA_KIND_LABEL, isIdeaSaved, saveIdea, unsaveIdea, markIdeaSeen } from '../../services/ideas';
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

/** Credit line the picture's licence requires; tapping opens the file's page. */
function Credit({ image, color }: { image: IdeaImage; color: string }) {
  return (
    <Pressable onPress={() => image.page && WebBrowser.openBrowserAsync(image.page)} hitSlop={6} accessibilityRole="link" accessibilityLabel={`Picture credit: ${image.credit}`}>
      <Text style={[styles.credit, { color }]} numberOfLines={1}>{image.credit}</Text>
    </Pressable>
  );
}

function fmt(sec: number) {
  const m = Math.floor(sec / 60);
  return `${m}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
}

/** Play / pause the Idea's narration (hidden when it has none). */
function ListenButton({ slug, onDark }: { slug: string; onDark: boolean }) {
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

interface Props {
  idea: Idea;
  /** Top padding for UI drawn over the card (the feed's category tabs). */
  topInset?: number;
  /** Page to open on (0 = cover); used by hivemind://idea?id=…&page=N. */
  initialPage?: number;
  /** Dark strip behind the feed's white category tabs. Off in the full-screen reader. */
  band?: boolean;
}

/**
 * An Idea in the vertical feed: a cover, its five cards and a closing page, swiped
 * sideways. Swiping up or down moves to the next story as usual.
 */
function IdeaCard({ idea, topInset = 0, initialPage = 0, band = true }: Props) {
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(CardBottomSpace);
  const { width } = useWindowDimensions();
  const { getToken, userId } = useAuth();
  const [page, setPage] = useState(initialPage);
  const [saved, setSaved] = useState(false);
  const scroller = useRef<ScrollView>(null);
  const pages = idea.cards.length + 2; // cover + cards + end

  const ink = colors.text;
  const body = isDark ? 'rgba(255,255,255,0.84)' : 'rgba(28,25,23,0.82)';
  const muted = colors.muted;
  const Icon = KIND_ICON[idea.kind] ?? Lightbulb;
  const coverImg = idea.cards[0]?.cover;

  useEffect(() => {
    if (!userId) return;
    let live = true;
    getToken({ template: 'supabase' })
      .then((t) => isIdeaSaved(t, userId, idea.id))
      .then((s) => { if (live) setSaved(s); })
      .catch(() => {});
    return () => { live = false; };
  }, [idea.id, userId]);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / width);
    if (p !== page) {
      setPage(p);
      Haptics.selectionAsync();
      // Reading past the cover counts as seen, so the feed moves on to new ideas.
      if (p >= 1 && userId) markIdeaSeen(userId, idea.id).catch(() => {});
      // Reaching the end of an Idea is the moment to offer notifications (asked once).
      if (p === pages - 1) maybeAskForNotifications().catch(() => {});
    }
  }, [page, width, userId, idea.id, pages]);

  // Narration stops when this Idea leaves the screen.
  useEffect(() => () => { ideaAudio.stopIf(idea.slug); }, [idea.slug]);

  const goTo = (p: number) => scroller.current?.scrollTo({ x: p * width, animated: true });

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

  const share = () => {
    const first = idea.cards[0];
    Share.share({ message: `${idea.title}\n\n${first ? `${first.body}\n\n` : ''}Read the rest on HiveMind` }).catch(() => {});
  };

  const padTop = insets.top + topInset + space.lg;
  const padBottom = insets.bottom + barSpace + space.lg;

  return (
    <View style={[styles.card, { backgroundColor: colors.bg }]}>
      {/* The feed's category tabs are white text made for photos: give them a dark band. */}
      {band && topInset > 0 && (
        <View style={[styles.band, { height: insets.top + topInset, backgroundColor: isDark ? '#161616' : '#1C1917' }]} pointerEvents="none" />
      )}
      {/* Progress: one segment per page, like stories. */}
      <View style={[styles.progress, { top: insets.top + topInset + space.xs }]} pointerEvents="none">
        {Array.from({ length: pages }).map((_, i) => (
          <View key={i} style={[styles.segment, { backgroundColor: i <= page ? BRAND.honey : (page === 0 && coverImg ? 'rgba(255,255,255,0.35)' : colors.border) }]} />
        ))}
      </View>

      <ScrollView
        ref={scroller}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        contentOffset={{ x: initialPage * width, y: 0 }}
        scrollEventThrottle={16}
        style={StyleSheet.absoluteFill}
      >
        {/* Cover: full-bleed picture when there is one, otherwise type on paper. */}
        {coverImg ? (
          <Pressable onPress={() => goTo(1)} style={{ width }} accessibilityRole="button" accessibilityLabel={`${idea.title}. Swipe to read.`}>
            <Image source={{ uri: coverImg.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} recyclingKey={coverImg.url} />
            <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.25)', 'rgba(0,0,0,0.92)']} locations={[0, 0.22, 0.45, 0.85]} style={StyleSheet.absoluteFill} />
            <View style={[styles.page, { flex: 1, paddingTop: padTop + space.xxl, paddingBottom: padBottom }]}>
              <View style={{ flex: 1 }} />
              <View style={styles.kindRow}>
                <Icon size={16} color={BRAND.honey} strokeWidth={2.2} />
                <Text style={[type.overline, { color: BRAND.honey }]}>Idea · {IDEA_KIND_LABEL[idea.kind]}</Text>
              </View>
              <Text maxFontSizeMultiplier={1.2} style={[styles.coverTitle, { color: '#FFFFFF' }]} accessibilityRole="header">{idea.title}</Text>
              <Text maxFontSizeMultiplier={1.25} style={[styles.coverLead, { color: 'rgba(255,255,255,0.82)', marginTop: space.md }]} numberOfLines={3}>
                {idea.cards[0]?.body}
              </Text>
              <View style={[styles.coverFoot, { marginTop: space.lg }]}>
                <ListenButton slug={idea.slug} onDark />
                <View style={{ flex: 1 }} />
                <View style={[styles.swipeHint, { backgroundColor: BRAND.honey }]}>
                  <Text style={[type.label, { color: BRAND.onHoney }]}>Swipe to read</Text>
                  <ArrowRight size={16} color={BRAND.onHoney} strokeWidth={2.4} />
                </View>
              </View>
              <View style={{ marginTop: space.sm }}><Credit image={coverImg} color="rgba(255,255,255,0.5)" /></View>
            </View>
          </Pressable>
        ) : (
        <Pressable onPress={() => goTo(1)} style={[styles.page, { width, paddingTop: padTop + space.xxl, paddingBottom: padBottom }]} accessibilityRole="button" accessibilityLabel={`${idea.title}. Swipe to read.`}>
          <View style={styles.kindRow}>
            <View style={[styles.kindIcon, { backgroundColor: isDark ? 'rgba(247,178,59,0.14)' : 'rgba(245,165,36,0.16)' }]}>
              <Icon size={16} color={colors.brand} strokeWidth={2.2} />
            </View>
            <Text style={[type.overline, { color: colors.brand }]}>Idea · {IDEA_KIND_LABEL[idea.kind]}</Text>
          </View>
          <Text maxFontSizeMultiplier={1.2} style={[styles.coverTitle, { color: ink }]} accessibilityRole="header">
            {idea.title}
          </Text>
          <View style={[styles.rule, { backgroundColor: BRAND.honey }]} />
          <Text maxFontSizeMultiplier={1.25} style={[styles.coverLead, { color: body }]} numberOfLines={5}>
            {idea.cards[0]?.body}
          </Text>
          <View style={{ flex: 1 }} />
          <View style={styles.coverFoot}>
            <ListenButton slug={idea.slug} onDark={false} />
            <View style={{ flex: 1 }} />
            <View style={[styles.swipeHint, { backgroundColor: BRAND.honey }]}>
              <Text style={[type.label, { color: BRAND.onHoney }]}>Swipe to read</Text>
              <ArrowRight size={16} color={BRAND.onHoney} strokeWidth={2.4} />
            </View>
          </View>
        </Pressable>
        )}

        {/* The cards */}
        {idea.cards.map((c, i) => (
          <View key={i} style={[styles.page, { width, paddingTop: padTop + (c.image ? space.lg : space.xxl), paddingBottom: padBottom }]}>
            <Text style={[type.overline, { color: muted, marginBottom: space.md }]}>
              {i + 1} / {idea.cards.length} · {IDEA_KIND_LABEL[idea.kind]}
            </Text>
            {c.image && (
              <View style={styles.figure}>
                <Image source={{ uri: c.image.url }} style={[styles.cardImage, { height: Math.round(width * 0.62), backgroundColor: colors.card }]} contentFit="cover" transition={200} recyclingKey={c.image.url} accessibilityIgnoresInvertColors />
                <Credit image={c.image} color={muted} />
              </View>
            )}
            <Text maxFontSizeMultiplier={1.2} style={[styles.cardHeading, c.image && styles.cardHeadingSm, { color: ink }]} accessibilityRole="header">{c.heading}</Text>
            <Text maxFontSizeMultiplier={1.3} style={[styles.cardBody, c.image && styles.cardBodySm, { color: body }]}>{c.body}</Text>
            <View style={{ flex: 1 }} />
            <Text style={[type.caption, { color: muted }]} numberOfLines={1}>{idea.title}</Text>
          </View>
        ))}

        {/* End: why it matters, sources, save */}
        <ScrollView style={{ width }} contentContainerStyle={[styles.page, { width, paddingTop: padTop + space.xxl, paddingBottom: padBottom }]} showsVerticalScrollIndicator={false}>
          <Text style={[type.overline, { color: colors.brand, marginBottom: space.md }]}>Why it matters today</Text>
          <Text maxFontSizeMultiplier={1.3} style={[styles.whyText, { color: ink }]}>{idea.why_today}</Text>

          <View style={styles.actions}>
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
            Written by AI from the sources above and fact-checked against them.
          </Text>
        </ScrollView>
      </ScrollView>
    </View>
  );
}

export default memo(IdeaCard);

const styles = StyleSheet.create({
  card: { flex: 1, overflow: 'hidden' },
  band: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 1 },
  progress: { position: 'absolute', left: space.lg, right: space.lg, flexDirection: 'row', gap: 4, zIndex: 2 },
  segment: { flex: 1, height: 3, borderRadius: 2 },
  page: { paddingHorizontal: space.xl, flexGrow: 1 },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginBottom: space.lg },
  kindIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  coverTitle: { fontFamily: fonts.serifBold, fontSize: 36, lineHeight: 42, letterSpacing: -0.7 },
  rule: { width: 44, height: 3, borderRadius: 2, marginVertical: space.xl },
  coverLead: { fontSize: 17, lineHeight: 26 },
  coverFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  swipeHint: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.pill },
  cardHeading: { fontFamily: fonts.serifBold, fontSize: 30, lineHeight: 36, letterSpacing: -0.5, marginBottom: space.lg },
  cardBody: { fontSize: 19, lineHeight: 30 },
  whyText: { fontFamily: fonts.serifMedium, fontSize: 24, lineHeight: 32, letterSpacing: -0.2 },
  actions: { flexDirection: 'row', gap: space.sm, marginTop: space.xxl },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.lg, paddingVertical: 12, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
  source: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingVertical: space.xs },
  credit: { fontSize: 10.5, lineHeight: 14 },
  listen: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, paddingVertical: 10, borderRadius: radius.pill },
  figure: { gap: 6, marginBottom: space.lg },
  cardImage: { width: '100%', borderRadius: radius.lg },
  cardHeadingSm: { fontSize: 26, lineHeight: 31, marginBottom: space.sm },
  cardBodySm: { fontSize: 17, lineHeight: 26 },
});
