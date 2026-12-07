import React, { useState, useEffect, useRef, useCallback } from 'react';
import { type, space, radius } from '../../constants/design';
import { Text, View, FlatList, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Animated } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useFocusEffect } from 'expo-router';
import { useTabEntranceAnimation } from './_layout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { ALL_CATEGORIES } from '../../constants/categories';
import { Category } from '../../types';
import { getLivePredictions, LivePrediction } from '../../services/predictions';
import { recordChoiceAndGetResults } from '../../services/feed';
import { rememberVote } from '../../services/engagement';
import * as Haptics from 'expo-haptics';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import PressableScale from '../../components/ui/PressableScale';
import { timeAgo, displaySource } from '../../lib/format';

// One brand colour for every question kicker; the label text says which kind it is.
const PRED_COLORS: Record<string, string> = {
  prediction: '#E8960F',
  versus: '#E8960F',
  opinion: '#E8960F',
};

function catLabel(cat: string): string {
  return cat === 'ai' ? 'AI' : cat.charAt(0).toUpperCase() + cat.slice(1);
}

function getLabels(type: string, a: string, b: string): { a: string; b: string } {
  if (type === 'prediction') return { a: 'Yes', b: 'No' };
  return { a, b };
}

// ─── Option row: label, thin bar, plain percentage (not a button) ─────────────
function OptionRow({ label, pct, color, isDark, show }: {
  label: string; pct: number; color: string; isDark: boolean; show: boolean;
}) {
  const textColor = isDark ? '#FFFFFF' : '#111111';
  const barBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
  return (
    <View style={optStyles.row}>
      <View style={optStyles.labelWrap}>
        <Text style={[optStyles.label, { color: textColor }]} numberOfLines={1}>{label}</Text>
        <View style={[optStyles.barTrack, { backgroundColor: barBg }]}>
          {show && <View style={[optStyles.barFill, { width: `${pct}%` as any, backgroundColor: color }]} />}
        </View>
      </View>
      <Text style={[optStyles.pct, { color: show ? color : barBg }]}>{show ? `${pct}%` : '–'}</Text>
    </View>
  );
}

const optStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  labelWrap: { flex: 1, gap: 6 },
  label: { fontSize: 15, fontWeight: '600' },
  barTrack: { height: 4, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },
  pct: { fontSize: 17, fontWeight: '800', minWidth: 48, textAlign: 'right', fontVariant: ['tabular-nums'] },
});

// ─── Prediction card: vote inline, then see the split (same rule as the feed) ──
function PredictionCard({ pred, isDark }: { pred: LivePrediction; isDark: boolean }) {
  const { getToken, userId } = useAuth();
  const { a: labelA, b: labelB } = getLabels(pred.type, pred.option_a, pred.option_b);
  const predColor = PRED_COLORS[pred.type] ?? '#E8960F';
  const optColor = pred.type === 'prediction' ? { a: '#22C55E', b: '#F43F5E' } : { a: '#38BDF8', b: '#A78BFA' };
  const cardBg = isDark ? 'rgba(255,255,255,0.05)' : '#FFFFFF';
  const cardBorder = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.06)';
  const primaryText = isDark ? '#FFFFFF' : '#111111';
  const mutedColor = isDark ? 'rgba(255,255,255,0.45)' : 'rgba(0,0,0,0.45)';

  const [chosen, setChosen] = useState<'a' | 'b' | null>(pred.myChoice ?? null);
  const [res, setRes] = useState({ a: pred.pctA, b: pred.pctB, total: pred.totalVotes });
  const [voting, setVoting] = useState<'a' | 'b' | null>(null);

  const vote = async (choice: 'a' | 'b') => {
    if (chosen || voting || !userId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setVoting(choice);
    try {
      const token = await getToken({ template: 'supabase' });
      const r = await recordChoiceAndGetResults(token, userId, pred.id, choice);
      rememberVote(pred.id, r.effectiveChoice);
      setRes({ a: r.pctA, b: r.pctB, total: r.total });
      setChosen(r.effectiveChoice);
      // Keep the tab's cached list in step, so switching tabs doesn't "un-vote" it.
      Object.assign(pred, { myChoice: r.effectiveChoice, pctA: r.pctA, pctB: r.pctB, totalVotes: r.total });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
    setVoting(null);
  };

  const leaderA = res.a >= res.b;
  const voted = chosen !== null;

  return (
    <View style={[cardStyles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      <View style={cardStyles.kicker}>
        <View style={[cardStyles.dot, { backgroundColor: predColor }]} />
        <Text style={[type.overline, { color: predColor }]}>{pred.type === 'opinion' ? 'Your take' : pred.type === 'prediction' ? 'Poll' : 'Versus'}</Text>
      </View>

      <View style={cardStyles.headRow}>
        <Text style={[type.title, cardStyles.question, { color: primaryText }]}>{pred.question}</Text>
        {voted && res.total > 0 && (
          <Reanimated.View entering={FadeIn.duration(250)} style={cardStyles.lead}>
            <Text style={[cardStyles.leadPct, { color: leaderA ? optColor.a : optColor.b }]}>{leaderA ? res.a : res.b}%</Text>
            <Text style={[type.caption, { color: mutedColor }]} numberOfLines={1}>{leaderA ? labelA : labelB}</Text>
          </Reanimated.View>
        )}
      </View>

      {voted ? (
        <Reanimated.View entering={FadeIn.duration(250)} style={cardStyles.options}>
          <OptionRow label={(chosen === 'a' ? '✓ ' : '') + labelA} pct={res.a} color={optColor.a} isDark={isDark} show />
          <OptionRow label={(chosen === 'b' ? '✓ ' : '') + labelB} pct={res.b} color={optColor.b} isDark={isDark} show />
        </Reanimated.View>
      ) : (
        <View style={cardStyles.voteRow}>
          {(['a', 'b'] as const).map((k) => (
            <PressableScale
              key={k}
              scaleTo={0.98}
              style={[cardStyles.votePill, { borderColor: optColor[k] + '80' }]}
              onPress={() => vote(k)}
              disabled={!!voting}
              accessibilityRole="button"
              accessibilityLabel={`Vote ${k === 'a' ? labelA : labelB}`}
            >
              {voting === k
                ? <ActivityIndicator size="small" color={optColor[k]} />
                : <Text style={[type.callout, { color: primaryText, textAlign: 'center' }]} numberOfLines={2}>{k === 'a' ? labelA : labelB}</Text>}
            </PressableScale>
          ))}
        </View>
      )}

      <View style={cardStyles.footer}>
        <Text style={[type.caption, { color: mutedColor }]}>
          {displaySource(pred.news_card_source)} · {timeAgo(pred.news_card_published_at)}
        </Text>
        <Text style={[type.caption, { color: mutedColor }]}>
          {voted
            ? `${res.total.toLocaleString()} ${res.total === 1 ? 'vote' : 'votes'}`
            : res.total > 0 ? 'Vote to see the split' : 'Be the first to vote'}
        </Text>
      </View>
    </View>
  );
}

const cardStyles = StyleSheet.create({
  card: { borderRadius: radius.xl, borderWidth: 1, padding: space.lg, marginBottom: space.sm, gap: space.md },
  kicker: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, marginRight: 6 },
  headRow: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, marginTop: -space.xs },
  question: { flex: 1, fontSize: 19, lineHeight: 24 },
  lead: { alignItems: 'flex-end', maxWidth: 90 },
  leadPct: { fontSize: 26, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  options: { gap: space.sm },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  voteRow: { flexDirection: 'row', gap: space.xs },
  votePill: { flex: 1, borderWidth: 1.5, borderRadius: radius.pill, minHeight: 46, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
});

// ─── Main screen ──────────────────────────────────────────────────────────────
type Tab = 'all' | Category;

const TABS: { id: Tab; label: string }[] = [
  { id: 'all', label: 'ALL' },
  ...ALL_CATEGORIES.map((c) => ({ id: c as Tab, label: catLabel(c).toUpperCase() })),
];

export default function NotificationsScreen() {
  const { getToken, userId, isLoaded } = useAuth();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const tabEntranceX = useTabEntranceAnimation();

  const [activeTab, setActiveTab] = useState<Tab>('all');
  const [predictions, setPredictions] = useState<LivePrediction[]>([]);
  const [loading, setLoading] = useState(true);
  const cache = useRef<Map<string, LivePrediction[]>>(new Map());

  useEffect(() => {
    if (!isLoaded || !userId) return;

    // Show cached data instantly — no spinner flash on revisited tabs
    if (cache.current.has(activeTab)) {
      setPredictions(cache.current.get(activeTab)!);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setPredictions([]);

    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const data = await getLivePredictions(token, activeTab === 'all' ? null : activeTab, userId);
        if (cancelled) return;
        cache.current.set(activeTab, data);
        setPredictions(data);
      } catch {}
      if (!cancelled) setLoading(false);
    })();

    return () => { cancelled = true; };
  }, [activeTab, isLoaded, userId]);

  // Silently refresh the current tab when returning to this screen so
  // vote counts are always up-to-date after voting in the main feed.
  useFocusEffect(
    useCallback(() => {
      if (!isLoaded || !userId) return;
      let cancelled = false;
      (async () => {
        try {
          const token = await getToken({ template: 'supabase' });
          const data = await getLivePredictions(token, activeTab === 'all' ? null : activeTab, userId);
          if (cancelled) return;
          cache.current.set(activeTab, data);
          setPredictions(data);
        } catch {}
      })();
      return () => { cancelled = true; };
    }, [activeTab, isLoaded, userId, getToken])
  );

  const bg = isDark ? '#0D0D0D' : '#FAF8F5';
  const activeColor = isDark ? '#FFFFFF' : '#000000';
  const inactiveColor = isDark ? 'rgba(255,255,255,0.32)' : 'rgba(0,0,0,0.32)';
  const tabBorderColor = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';

  return (
    <Animated.View style={[styles.screen, { backgroundColor: bg, paddingTop: insets.top, transform: [{ translateX: tabEntranceX }] }]}>
      {/* Header */}
      <View style={styles.headerWrap}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>predictions.</Text>
        <Text style={[styles.pageSubtitle, { color: colors.muted }]}>
          See what everyone thinks
        </Text>
      </View>

      {/* Category tabs */}
      <View style={[styles.tabBorder, { borderBottomColor: tabBorderColor }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabRow}
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                style={styles.tab}
                onPress={() => setActiveTab(tab.id)}
                activeOpacity={0.7}
              >
                <Text
                  style={[
                    styles.tabLabel,
                    { color: active ? activeColor : inactiveColor },
                    active && styles.tabLabelActive,
                  ]}
                >
                  {tab.label}
                </Text>
                {active && (
                  <View style={[styles.tabUnderline, { backgroundColor: activeColor }]} />
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Content */}
      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      ) : predictions.length === 0 ? (
        <View style={styles.centered}>
          <Text style={styles.emptyEmoji}>🔮</Text>
          <Text style={[styles.emptyTitle, { color: colors.text }]}>No live predictions</Text>
          <Text style={[styles.emptySubtitle, { color: colors.muted }]}>
            Check back soon — predictions appear here when news cards have active votes.
          </Text>
        </View>
      ) : (
        <FlatList
          data={predictions}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.list, { paddingBottom: insets.bottom + 90 }]}
          renderItem={({ item }) => <PredictionCard pred={item} isDark={isDark} />}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },

  headerWrap: {
    paddingHorizontal: 18,
    paddingTop: 28,
    paddingBottom: 4,
  },
  pageTitle: {
    ...type.display,
    marginBottom: 4,
  },
  pageSubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },

  tabBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginTop: 18,
  },
  tabRow: {
    paddingHorizontal: 14,
    flexDirection: 'row',
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 14,
    alignItems: 'center',
    position: 'relative',
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.4,
  },
  tabLabelActive: {
    fontWeight: '800',
  },
  tabUnderline: {
    position: 'absolute',
    bottom: 0,
    left: 14,
    right: 14,
    height: 2,
    borderRadius: 1,
  },

  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 40,
  },
  emptyEmoji: { fontSize: 40, marginBottom: 4 },
  emptyTitle: { fontSize: 17, fontWeight: '700' },
  emptySubtitle: { fontSize: 14, textAlign: 'center', lineHeight: 20 },

  list: {
    paddingHorizontal: 18,
    paddingTop: 18,
  },
});
