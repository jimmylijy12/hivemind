import React, { memo, useContext, useEffect, useRef, useState } from 'react';
import { Text, View, StyleSheet, ActivityIndicator, Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import ShareResultCard from '../ShareResultCard';
import { Check, Share as ShareIcon } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  FadeIn,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { NewsCard, Prediction } from '../../types';
import { recordChoiceAndGetResults, getExistingVote } from '../../services/feed';
import { useCardEngagement, cachedVote, rememberVote } from '../../services/engagement';
import { motion, radius, space, type } from '../../constants/design';
import { useTheme } from '../../theme';
import { maybeAskForNotifications, schedulePollFollowUp } from '../../services/notifications';
import PressableScale from '../ui/PressableScale';
import { ActionRow, CardImage, DoubleTapLayer, MetaRow, CardBottomSpace, EXPANDED_TOP, PANEL_TRANSITION, SummaryBody, cardLayout } from './CardParts';

// One brand colour for every question kicker; the label text says which kind it is.
const PRED_COLORS: Record<string, string> = {
  prediction: '#E8960F',
  versus: '#E8960F',
  opinion: '#E8960F',
};
export const PRED_LABELS: Record<string, string> = {
  prediction: 'Poll',
  versus: 'Versus',
  opinion: 'Your take',
};

// Yes/No reads naturally as green/red. Versus and opinion options are not "good" vs
// "bad" answers, so they get neutral colours instead of implying a verdict.
export function optionColors(kind: string) {
  return kind === 'prediction'
    ? { a: '#22C55E', b: '#F43F5E' }
    : { a: '#38BDF8', b: '#A78BFA' };
}

export function getLabels(kind: string, a: string, b: string) {
  if (kind === 'prediction') return { a: 'Yes', b: 'No' };
  return { a, b };
}

interface Props {
  card: { news: NewsCard; prediction: Prediction & { news_card: NewsCard } };
  onOpenComments: (cardId: string, onCommentAdded: () => void) => void;
}

/** One vote option. Its result fill animates as a percentage width on the UI thread. */
export function VotePill({
  label, color, pct, chosen, mine, loading, disabled, onPress, voteBg, textColor,
}: {
  label: string; color: string; pct: number; chosen: boolean; mine: boolean; loading: boolean;
  disabled: boolean; onPress: () => void; voteBg: string; textColor: string;
}) {
  const fill = useSharedValue(0);
  useEffect(() => {
    // One calm ease-out fill; numbers fade in alongside it. No bounce, no count-up.
    fill.value = chosen
      ? withTiming(pct, { duration: 450, easing: Easing.bezier(0.22, 1, 0.36, 1) })
      : 0;
  }, [chosen, pct]);
  // Fill the whole pill and scale it from the left. A percentage width on an absolute
  // child is measured inside the padding, so 100% used to stop short of the edge.
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value / 100 }] }));

  return (
    <PressableScale
      scaleTo={0.98}
      style={[
        styles.votePill,
        { borderColor: chosen ? (mine ? color + 'AA' : 'transparent') : color + '80', backgroundColor: voteBg },
      ]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={chosen ? `${label}, ${pct} percent${mine ? ', your vote' : ''}` : `Vote ${label}`}
      accessibilityState={{ disabled, selected: mine }}
    >
      {chosen && (
        <Animated.View style={[styles.resultFill, fillStyle, { backgroundColor: color + (mine ? '2E' : '18') }]} />
      )}
      {loading ? (
        <ActivityIndicator size="small" color={color} />
      ) : chosen ? (
        <View style={styles.resultPillInner}>
          <View style={styles.resultLabelRow}>
            {mine && <Check size={15} color={color} strokeWidth={3} />}
            <Text maxFontSizeMultiplier={1.2} style={[styles.votePillText, { color: textColor }]} numberOfLines={1}>
              {label}
            </Text>
          </View>
          <Animated.Text
            entering={FadeIn.duration(300)}
            maxFontSizeMultiplier={1.2}
            style={[styles.resultPillPct, { color }]}
          >
            {pct}%
          </Animated.Text>
        </View>
      ) : (
        <Text maxFontSizeMultiplier={1.2} style={[styles.votePillText, { color: textColor }]} numberOfLines={2}>
          {label}
        </Text>
      )}
    </PressableScale>
  );
}

function CombinedCard({ card, onOpenComments }: Props) {
  const { news, prediction } = card;
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const barSpace = useContext(CardBottomSpace);
  const { getToken, userId } = useAuth();
  const eng = useCardEngagement(news.id, userId, getToken);

  const [chosen, setChosen] = useState<'a' | 'b' | null>(null);
  const [totalVotes, setTotalVotes] = useState(0);
  const [loadingChoice, setLoadingChoice] = useState<'a' | 'b' | null>(null);
  const [pcts, setPcts] = useState({ a: 0, b: 0 });
  const [expanded, setExpanded] = useState(false);
  const [sharing, setSharing] = useState(false);
  const shareRef = useRef<View>(null);

  const predColor = PRED_COLORS[prediction.type] ?? '#F97316';
  const optColor = optionColors(prediction.type);
  const { a: labelA, b: labelB } = getLabels(prediction.type, prediction.option_a, prediction.option_b);

  const primaryText = isDark ? '#FFFFFF' : '#111111';
  const secondaryText = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.5)';
  const bodyText = isDark ? 'rgba(255,255,255,0.82)' : 'rgba(0,0,0,0.74)';
  const stripBg = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.035)';
  const voteBg = isDark ? 'rgba(255,255,255,0.06)' : '#FFFFFF';

  // Restore a previous vote. The feed prefetches the user's votes for the whole batch,
  // so unvoted cards (the common case) make no request at all.
  useEffect(() => {
    if (!userId) return;
    if (cachedVote(prediction.id) === null) return;
    let cancelled = false;
    getToken({ template: 'supabase' })
      .then((tok) => getExistingVote(tok, userId, prediction.id))
      .then(({ choice, pctA, pctB, total }) => {
        if (cancelled || !choice) return;
        setPcts({ a: pctA, b: pctB });
        setTotalVotes(total);
        setChosen(choice);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [prediction.id, userId]);

  const handleChoice = async (choice: 'a' | 'b') => {
    if (chosen !== null || loadingChoice !== null || !userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setLoadingChoice(choice);
    try {
      const token = await getToken({ template: 'supabase' });
      const { pctA, pctB, total, effectiveChoice } = await recordChoiceAndGetResults(
        token, userId, prediction.id, choice
      );
      rememberVote(prediction.id, effectiveChoice);
      setPcts({ a: pctA, b: pctB });
      setTotalVotes(total);
      setChosen(effectiveChoice);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      schedulePollFollowUp(prediction.question);
      setTimeout(() => { maybeAskForNotifications(); }, 1200);
    } catch (e) {
      console.error('Vote failed:', e);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
    setLoadingChoice(null);
  };

  const votesLabel =
    totalVotes <= 1 ? 'You’re the first to vote' : `${totalVotes.toLocaleString()} votes`;
  // Before voting the split stays hidden (seeing it first anchors the answer); the hint
  // tells people there is something to reveal, as Kalshi/Polymarket lead with the number.
  const footerLeft = chosen !== null ? votesLabel : 'Vote to see what the hive thinks';
  const busy = chosen !== null || loadingChoice !== null;

  // Render the share image off-screen, capture it, open the share sheet, then unmount it.
  useEffect(() => {
    if (!sharing) return;
    const t = setTimeout(async () => {
      try {
        const uri = await captureRef(shareRef, { format: 'png', quality: 1, result: 'tmpfile' });
        await Share.share({ url: uri });
      } catch {
        // Fall back to text if the capture fails.
        const mineLabel = chosen === 'a' ? labelA : labelB;
        await Share.share({
          message: `I said "${mineLabel}" to: ${prediction.question}\nWhat do you think? https://www.hivemindnews.xyz`,
        }).catch(() => {});
      }
      setSharing(false);
    }, 60);
    return () => clearTimeout(t);
  }, [sharing]);

  return (
    <View style={cardLayout.card}>
      <View style={[cardLayout.imageArea, styles.imageShort]}>
        <CardImage news={news} />
      </View>

      <DoubleTapLayer style={[cardLayout.imageTouchLayer, styles.imageShort]} onDoubleTap={eng.like} />


      <Animated.View
        layout={PANEL_TRANSITION}
        style={[cardLayout.textPanel, styles.panelTall, { backgroundColor: colors.bg, paddingBottom: insets.bottom + barSpace + space.md }, expanded && { top: insets.top + EXPANDED_TOP }]}
      >
        <MetaRow news={news} muted={secondaryText} />
        <Text
          maxFontSizeMultiplier={1.25}
          style={[type.headlineSm, styles.headline, { color: primaryText }]}
          numberOfLines={3}
          accessibilityRole="header"
        >
          {news.headline}
        </Text>

        <SummaryBody
          text={news.body}
          color={bodyText}
          bg={colors.bg}
          accent={colors.brand}
          textStyle={type.bodySm}
          expanded={expanded}
          onToggle={() => setExpanded((v) => !v)}
        />

        <View style={styles.bottomSection}>
        <ActionRow
          news={news}
          isDark={isDark}
          liked={eng.liked}
          likeCount={eng.likeCount}
          bookmarked={eng.bookmarked}
          commentCount={eng.commentCount}
          onLike={eng.toggleLike}
          onBookmark={eng.toggleBookmark}
          onComments={() => onOpenComments(news.id, eng.commentAdded)}
        />

          {/* Poll: question, two options, and the split once you've voted. Long summaries
              stay readable through "More" on the summary. */}
          <View style={[styles.predStrip, { backgroundColor: stripBg, borderColor: predColor + '40' }]}>
            <View style={styles.predKicker}>
              <View style={[styles.predDot, { backgroundColor: predColor }]} />
              <Text maxFontSizeMultiplier={1.2} style={[type.overline, { color: predColor }]}>
                {PRED_LABELS[prediction.type] ?? prediction.type}
              </Text>
            </View>
            <Text maxFontSizeMultiplier={1.25} style={[type.question, { color: primaryText }]}>
              {prediction.question}
            </Text>

            <View style={styles.voteRow}>
              {(['a', 'b'] as const).map((key) => (
                <View key={key} style={styles.chipCell}>
                  <VotePill
                    label={key === 'a' ? labelA : labelB}
                    color={optColor[key]}
                    pct={pcts[key]}
                    chosen={chosen !== null}
                    mine={chosen === key}
                    loading={loadingChoice === key}
                    disabled={busy}
                    onPress={() => handleChoice(key)}
                    voteBg={voteBg}
                    textColor={loadingChoice && loadingChoice !== key ? secondaryText : bodyText}
                  />
                </View>
              ))}
            </View>
            <View style={styles.predFooter}>
              <Animated.Text
                key={chosen ? 'voted' : 'open'}
                entering={FadeIn.duration(motion.duration.base)}
                style={[type.caption, styles.footerText, { color: secondaryText }]}
                numberOfLines={1}
                maxFontSizeMultiplier={1.2}
              >
                {footerLeft}
              </Animated.Text>
              {chosen !== null && (
                <Animated.View entering={FadeIn.duration(motion.duration.base)}>
                  <PressableScale
                    style={styles.shareBtn}
                    onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSharing(true); }}
                    disabled={sharing}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel="Share your result"
                  >
                    <ShareIcon size={13} color={secondaryText} strokeWidth={2.2} />
                    <Text style={[type.caption, { color: secondaryText, fontWeight: '700' }]} maxFontSizeMultiplier={1.2}>
                      Share result
                    </Text>
                  </PressableScale>
                </Animated.View>
              )}
            </View>
          </View>
        </View>
      </Animated.View>

      {sharing && chosen && (
        <View style={styles.offscreen} pointerEvents="none">
          <ShareResultCard
            ref={shareRef}
            result={{
              question: prediction.question,
              labelA,
              labelB,
              pctA: pcts.a,
              pctB: pcts.b,
              mine: chosen,
              total: totalVotes,
              colorA: optColor.a,
              colorB: optColor.b,
            }}
          />
        </View>
      )}
    </View>
  );
}

export default memo(CombinedCard);

const styles = StyleSheet.create({
  // Poll cards carry the vote buttons, so the photo gives up some height to the text.
  imageShort: { bottom: '58%' },
  panelTall: { top: '40%' },
  offscreen: { position: 'absolute', left: -10000, top: 0 },
  headline: { marginBottom: space.xs },
  bottomSection: { gap: space.sm, marginTop: space.sm },
  predStrip: { borderWidth: 1, borderRadius: radius.xl, paddingHorizontal: space.md, paddingVertical: space.sm + 2, gap: space.xs },
  predKicker: { flexDirection: 'row', alignItems: 'center' },
  predDot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  votePill: {
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingVertical: space.sm - 2,
    paddingHorizontal: space.sm,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    overflow: 'hidden',
  },
  chipCell: { flex: 1 },
  voteRow: { flexDirection: 'row', gap: space.xs, marginTop: 2 },
  predFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.xs, paddingHorizontal: 4 },
  footerText: { flexShrink: 1 },
  shareBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  votePillText: { fontSize: 15, fontWeight: '700', textAlign: 'center', flexShrink: 1 },
  resultFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'left' },
  resultPillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 4,
  },
  resultLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1 },
  resultPillPct: { fontSize: 15, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
