import React, { useState, useRef, useEffect } from 'react';
import { Text, View, TouchableOpacity, Image, StyleSheet, ActivityIndicator, Share, Animated, Easing, Pressable, Dimensions } from 'react-native';

const SCREEN_H = Dimensions.get('window').height;
// textPanel spans top:'44%' → bottom:0, so its height is 56% of screen height
const PANEL_H = SCREEN_H * 0.56;
const BODY_LINE_H = 20; // matches lineHeight in styles.body
import { Heart, MessageCircle, Share2, Bookmark } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@clerk/clerk-expo';
import * as WebBrowser from 'expo-web-browser';
import * as Haptics from 'expo-haptics';
import { NewsCard, Prediction } from '../../types';
import { CATEGORY_COLORS } from '../../constants/categories';
import { recordChoiceAndGetResults, getExistingVote } from '../../services/feed';
import { getCommentCount } from '../../services/comments';
import { checkBookmark, addBookmark, removeBookmark } from '../../services/bookmarks';
import { getLikeCount, checkLike, addLike, removeLike } from '../../services/likes';
import { useTheme } from '../../theme';

const PRED_COLORS: Record<string, string> = {
  prediction: '#7B61FF',
  versus: '#FF6B6B',
  opinion: '#FFB347',
};

function timeAgo(dateStr: string): string {
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 60) return `${Math.floor(diff)}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function fmtCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function getLabels(type: string, a: string, b: string) {
  if (type === 'prediction') return { a: 'Yes', b: 'No' };
  return { a, b };
}

interface Props {
  card: { news: NewsCard; prediction: Prediction & { news_card: NewsCard } };
  onOpenComments: (cardId: string, onCommentAdded: () => void) => void;
}

export default function CombinedCard({ card, onOpenComments }: Props) {
  const { news, prediction } = card;
  const { isDark, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { getToken, userId } = useAuth();

  const [chosen, setChosen] = useState<'a' | 'b' | null>(null);
  const [pctA, setPctA] = useState(50);
  const [pctB, setPctB] = useState(50);
  const [loadingChoice, setLoadingChoice] = useState<'a' | 'b' | null>(null);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [bookmarked, setBookmarked] = useState(false);
  const [commentCount, setCommentCount] = useState(0);
  const [displayA, setDisplayA] = useState(0);
  const [displayB, setDisplayB] = useState(0);
  const [barWidth, setBarWidth] = useState(0);
  const [aboveBodyH, setAboveBodyH] = useState(0);
  const [belowBodyH, setBelowBodyH] = useState(0);

  const fillWidthA = useRef(new Animated.Value(0)).current;
  const fillWidthB = useRef(new Animated.Value(0)).current;
  const progressAnim = useRef(new Animated.Value(0)).current;
  const barWidthRef = useRef(0);
  const pendingFillRestore = useRef<{ a: number; b: number } | null>(null);

  const newsColor = CATEGORY_COLORS[news.category];
  const predColor = PRED_COLORS[prediction.type] ?? '#F97316';
  const { a: labelA, b: labelB } = getLabels(prediction.type, prediction.option_a, prediction.option_b);

  const panelBg = colors.bg;
  const primaryText = isDark ? '#FFFFFF' : '#000000';
  const secondaryText = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.5)';
  const bodyText = isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.75)';
  const stripBg = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.04)';
  const stripBorder = predColor + '55';
  const voteBg = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.04)';
  const readBtnBorder = isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.15)';

  useEffect(() => {
    getCommentCount(null, news.id).then(setCommentCount).catch(() => {});
    getLikeCount(news.id).then(setLikeCount).catch(() => {});
  }, [news.id]);

  useEffect(() => {
    if (!userId) return;
    getToken({ template: 'supabase' }).then((tok) => {
      checkBookmark(tok, userId, news.id).then(setBookmarked).catch(() => {});
      checkLike(tok, userId, news.id).then(setLiked).catch(() => {});
    });
  }, [news.id, userId]);

  // Restore prior vote when card mounts so the result state persists across swipes
  useEffect(() => {
    if (!userId) return;
    getToken({ template: 'supabase' })
      .then((tok) => getExistingVote(tok, userId, prediction.id))
      .then(({ choice, pctA: a, pctB: b }) => {
        if (!choice) return;
        setChosen(choice);
        setPctA(a);
        setPctB(b);
        setDisplayA(a);
        setDisplayB(b);
        // If the vote row is already measured, set fills now; else defer to onLayout
        const pillW = Math.max(0, (barWidthRef.current - 8) / 2);
        if (pillW > 0) {
          fillWidthA.setValue(pillW * a / 100);
          fillWidthB.setValue(pillW * b / 100);
        } else {
          pendingFillRestore.current = { a, b };
        }
      })
      .catch(() => {});
  }, [prediction.id, userId]);

  const handleBookmark = async () => {
    if (!userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !bookmarked;
    setBookmarked(next);
    try {
      const token = await getToken({ template: 'supabase' });
      if (next) await addBookmark(token, userId, news.id);
      else await removeBookmark(token, userId, news.id);
    } catch {
      setBookmarked(!next);
    }
  };

  const handleChoice = async (choice: 'a' | 'b') => {
    if (chosen !== null || loadingChoice !== null) return;
    if (!userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setLoadingChoice(choice);
    try {
      const token = await getToken({ template: 'supabase' });
      const { pctA: a, pctB: b, effectiveChoice } = await recordChoiceAndGetResults(
        token, userId, prediction.id, choice
      );
      setPctA(a);
      setPctB(b);
      setChosen(effectiveChoice);

      // Each pill is half the row width minus half the gap
      const pillW = Math.max(0, (barWidth - 8) / 2);

      // Attach counter listener before starting animation
      const listenerId = progressAnim.addListener(({ value }) => {
        setDisplayA(Math.round(value * a));
        setDisplayB(Math.round(value * b));
      });

      Animated.parallel([
        Animated.timing(fillWidthA, {
          toValue: pillW * a / 100,
          duration: 900,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(fillWidthB, {
          toValue: pillW * b / 100,
          duration: 900,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(progressAnim, {
          toValue: 1,
          duration: 900,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
      ]).start(() => {
        progressAnim.removeListener(listenerId);
        setDisplayA(a);
        setDisplayB(b);
      });
    } catch (e) {
      console.error('Vote failed:', e);
    }
    setLoadingChoice(null);
  };

  const lastTapRef = useRef<number>(0);

  const handleLike = async () => {
    if (!userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const next = !liked;
    setLiked(next);
    setLikeCount((c) => (next ? c + 1 : c - 1));
    try {
      const token = await getToken({ template: 'supabase' });
      if (next) await addLike(token, userId, news.id);
      else await removeLike(token, userId, news.id);
    } catch {
      setLiked(!next);
      setLikeCount((c) => (next ? c - 1 : c + 1));
    }
  };

  const handleImageTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 300) handleLike();
    lastTapRef.current = now;
  };

  const handleShare = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try { await Share.share({ message: `${news.headline}\n\n${news.source_url}` }); } catch {}
  };

  // paddingTop=16, paddingBottom=insets.bottom+80, marginTop=10 on bottomSection
  const panelContentH = PANEL_H - 16 - (insets.bottom + 80);
  const bodyAvailH = aboveBodyH > 0 && belowBodyH > 0
    ? panelContentH - aboveBodyH - 10 - belowBodyH
    : 0;
  const bodyMaxLines = bodyAvailH > 0 ? Math.max(1, Math.floor(bodyAvailH / BODY_LINE_H)) : undefined;

  return (
    <View style={styles.card}>
      {/* Image area — top 46% of the card */}
      <View style={styles.imageArea}>
        {news.image_url ? (
          <Image source={{ uri: news.image_url }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: newsColor + '33', alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={{ color: newsColor, fontSize: 28, fontWeight: '900', letterSpacing: 6 }}>
              {news.category.toUpperCase()}
            </Text>
          </View>
        )}
      </View>

      {/* Transparent touch layer over image for double-tap to like */}
      <Pressable style={styles.imageTouchLayer} onPress={handleImageTap} />

      {/* Right action bar — floats over the image area, shifted up so all icons sit within the image zone */}
      <View style={[styles.rightBar, { top: insets.top + 56 }]}>
        <View style={styles.actionItem}>
          <TouchableOpacity onPress={handleLike} activeOpacity={0.8} style={styles.actionBtn}>
            <Heart size={28} color={liked ? '#EF4444' : '#FFFFFF'} fill={liked ? '#EF4444' : 'none'} strokeWidth={1.8} />
          </TouchableOpacity>
          <Text style={styles.actionCount}>{fmtCount(likeCount)}</Text>
        </View>

        <View style={styles.actionItem}>
          <TouchableOpacity onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onOpenComments(news.id, () => setCommentCount(c => c + 1)); }} activeOpacity={0.8} style={styles.actionBtn}>
            <MessageCircle size={28} color="#FFFFFF" strokeWidth={1.8} />
          </TouchableOpacity>
          <Text style={styles.actionCount}>{fmtCount(commentCount)}</Text>
        </View>

        <View style={styles.actionItem}>
          <TouchableOpacity onPress={handleBookmark} activeOpacity={0.8} style={styles.actionBtn}>
            <Bookmark size={26} color={bookmarked ? '#F5C518' : '#FFFFFF'} fill={bookmarked ? '#F5C518' : 'none'} strokeWidth={1.8} />
          </TouchableOpacity>
        </View>

        <View style={styles.actionItem}>
          <TouchableOpacity onPress={handleShare} activeOpacity={0.8} style={styles.actionBtn}>
            <Share2 size={26} color="#FFFFFF" strokeWidth={1.8} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Text panel — starts at 44% from top (2% overlap with 46% image) */}
      <View style={[styles.textPanel, { backgroundColor: panelBg, paddingBottom: insets.bottom + 80 }]}>
        {/* Measure metaRow + headline so we know how much space they take */}
        <View onLayout={(e) => setAboveBodyH(e.nativeEvent.layout.height)}>
          <View style={styles.metaRow}>
            <View style={[styles.categoryBadge, { backgroundColor: newsColor }]}>
              <Text style={styles.categoryBadgeText}>{news.category.toUpperCase()}</Text>
            </View>
            <Text style={[styles.sourceMeta, { color: secondaryText }]} numberOfLines={1}>
              {news.source_name} · {timeAgo(news.published_at)}
            </Text>
          </View>
          <Text style={[styles.headline, { color: primaryText }]}>{news.headline}</Text>
        </View>

        <Text
          style={[styles.body, { color: bodyText }]}
          numberOfLines={bodyMaxLines}
          ellipsizeMode="tail"
        >
          {news.body}
        </Text>

        <View style={styles.bottomSection} onLayout={(e) => setBelowBodyH(e.nativeEvent.layout.height)}>
          <TouchableOpacity
            style={[styles.readMoreBtn, { borderColor: readBtnBorder }]}
            onPress={() => WebBrowser.openBrowserAsync(news.source_url)}
            activeOpacity={0.7}
          >
            <Text style={[styles.readMoreText, { color: primaryText }]}>Read Full Story →</Text>
          </TouchableOpacity>

          <View style={[styles.predStrip, { backgroundColor: stripBg, borderColor: stripBorder }]}>
            <View style={styles.predTop}>
              <View style={[styles.predBadge, { backgroundColor: predColor }]}>
                <Text style={styles.predBadgeText}>{prediction.type.toUpperCase()}</Text>
              </View>
              <Text style={[styles.predQuestion, { color: primaryText }]}>
                {prediction.question}
              </Text>
            </View>

            {/* Vote row: always mounted so barWidth is measured; contents switch on chosen */}
            <View
              style={styles.voteRow}
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                setBarWidth(w);
                barWidthRef.current = w;
                if (pendingFillRestore.current) {
                  const { a, b } = pendingFillRestore.current;
                  const pillW = Math.max(0, (w - 8) / 2);
                  fillWidthA.setValue(pillW * a / 100);
                  fillWidthB.setValue(pillW * b / 100);
                  pendingFillRestore.current = null;
                }
              }}
            >
              {/* Option B (left, red) */}
              <TouchableOpacity
                style={[styles.votePill, { borderColor: '#EF4444', backgroundColor: voteBg, overflow: 'hidden' }]}
                onPress={() => handleChoice('b')}
                disabled={chosen !== null || loadingChoice !== null}
                activeOpacity={0.75}
              >
                {chosen !== null && (
                  <Animated.View style={[
                    styles.resultFill,
                    { width: fillWidthB, backgroundColor: chosen === 'b' ? 'rgba(239,68,68,0.22)' : 'rgba(239,68,68,0.1)' },
                  ]} />
                )}
                {loadingChoice === 'b' ? (
                  <ActivityIndicator size="small" color="#EF4444" />
                ) : chosen !== null ? (
                  <View style={styles.resultPillInner}>
                    <Text style={[styles.votePillText, { color: bodyText, flexShrink: 1 }]} numberOfLines={1}>
                      {chosen === 'b' ? '✓ ' : ''}{labelB}
                    </Text>
                    <Text style={[styles.resultPillPct, { color: '#EF4444' }]}>{displayB}%</Text>
                  </View>
                ) : (
                  <Text style={[styles.votePillText, { color: loadingChoice === 'a' ? secondaryText : bodyText }]}>{labelB}</Text>
                )}
              </TouchableOpacity>

              {/* Option A (right, green) */}
              <TouchableOpacity
                style={[styles.votePill, { borderColor: '#22C55E', backgroundColor: voteBg, overflow: 'hidden' }]}
                onPress={() => handleChoice('a')}
                disabled={chosen !== null || loadingChoice !== null}
                activeOpacity={0.75}
              >
                {chosen !== null && (
                  <Animated.View style={[
                    styles.resultFill,
                    { width: fillWidthA, backgroundColor: chosen === 'a' ? 'rgba(34,197,94,0.22)' : 'rgba(34,197,94,0.1)' },
                  ]} />
                )}
                {loadingChoice === 'a' ? (
                  <ActivityIndicator size="small" color="#22C55E" />
                ) : chosen !== null ? (
                  <View style={styles.resultPillInner}>
                    <Text style={[styles.votePillText, { color: bodyText, flexShrink: 1 }]} numberOfLines={1}>
                      {chosen === 'a' ? '✓ ' : ''}{labelA}
                    </Text>
                    <Text style={[styles.resultPillPct, { color: '#22C55E' }]}>{displayA}%</Text>
                  </View>
                ) : (
                  <Text style={[styles.votePillText, { color: loadingChoice === 'b' ? secondaryText : bodyText }]}>{labelA}</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#111',
  },
  // Image occupies the top 46% of the card
  imageArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: '54%',
    overflow: 'hidden',
  },
  imageTouchLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: '54%',
  },
  // Action bar sits in the image zone with extra bottom margin so all icons clear the text panel
  rightBar: {
    position: 'absolute',
    right: 14,
    bottom: '60%',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  actionItem: {
    alignItems: 'center',
    gap: 3,
    marginBottom: 10,
  },
  actionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.5,
    shadowRadius: 3,
  },
  actionCount: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  // Text panel: 56% from bottom, starts at 44% — 2% overlap with the 46% image
  textPanel: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    top: '44%',
    paddingHorizontal: 18,
    paddingTop: 16,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    overflow: 'hidden',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  categoryBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    flexShrink: 0,
  },
  categoryBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  sourceMeta: {
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },
  headline: {
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 25,
    marginBottom: 6,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
  bottomSection: {
    gap: 10,
    marginTop: 10,
  },
  readMoreBtn: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  readMoreText: {
    fontSize: 13,
    fontWeight: '600',
  },
  predStrip: {
    borderWidth: 1,
    borderRadius: 20,
    padding: 12,
    gap: 10,
  },
  predTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  predBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 5,
    flexShrink: 0,
    marginTop: 1,
  },
  predBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  predQuestion: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  voteRow: {
    flexDirection: 'row',
    gap: 8,
  },
  votePill: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 42,
  },
  votePillText: {
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  // Absolute fill that grows from left inside each result pill
  resultFill: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
  },
  resultPillInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    gap: 4,
  },
  resultPillPct: {
    fontSize: 14,
    fontWeight: '800',
    flexShrink: 0,
  },
});
