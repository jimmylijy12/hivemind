import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Text, View, FlatList, ScrollView, TouchableOpacity, StyleSheet, ActivityIndicator, Animated } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useFocusEffect } from 'expo-router';
import { useTabEntranceAnimation } from './_layout';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme';
import { ALL_CATEGORIES } from '../../constants/categories';
import { Category } from '../../types';
import { getLivePredictions, LivePrediction } from '../../services/predictions';

const PRED_COLORS: Record<string, string> = {
  prediction: '#7B61FF',
  versus: '#FF6B6B',
  opinion: '#FFB347',
};

function catLabel(cat: string): string {
  return cat === 'ai' ? 'AI' : cat.charAt(0).toUpperCase() + cat.slice(1);
}

function getLabels(type: string, a: string, b: string): { a: string; b: string } {
  if (type === 'prediction') return { a: 'Yes', b: 'No' };
  return { a, b };
}

function timeAgo(dateStr: string): string {
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

// ─── Single option row (label + bar + pill) ──────────────────────────────────
function OptionRow({
  label,
  pct,
  barColor,
  isDark,
}: {
  label: string;
  pct: number;
  barColor: string;
  isDark: boolean;
}) {
  const textColor = isDark ? '#FFFFFF' : '#000000';
  const barBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';

  return (
    <View style={optStyles.row}>
      <View style={optStyles.labelWrap}>
        <Text style={[optStyles.label, { color: textColor }]} numberOfLines={1}>
          {label}
        </Text>
        <View style={[optStyles.barTrack, { backgroundColor: barBg }]}>
          <View style={[optStyles.barFill, { width: `${pct}%` as any, backgroundColor: barColor }]} />
        </View>
      </View>
      <View style={[optStyles.pill, { borderColor: barColor }]}>
        <Text style={[optStyles.pillText, { color: barColor }]}>{pct}%</Text>
      </View>
    </View>
  );
}

const optStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  labelWrap: {
    flex: 1,
    gap: 6,
  },
  label: {
    fontSize: 15,
    fontWeight: '700',
  },
  barTrack: {
    height: 3,
    borderRadius: 2,
    overflow: 'hidden',
  },
  barFill: {
    height: 3,
    borderRadius: 2,
  },
  pill: {
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    minWidth: 66,
    alignItems: 'center',
  },
  pillText: {
    fontSize: 14,
    fontWeight: '700',
  },
});

// ─── Prediction card ──────────────────────────────────────────────────────────
function PredictionCard({ pred, isDark }: { pred: LivePrediction; isDark: boolean }) {
  const { a: labelA, b: labelB } = getLabels(pred.type, pred.option_a, pred.option_b);
  const predColor = PRED_COLORS[pred.type] ?? '#7B61FF';
  const cardBg = isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.03)';
  const cardBorder = isDark ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.08)';
  const primaryText = isDark ? '#FFFFFF' : '#000000';
  const mutedColor = isDark ? 'rgba(255,255,255,0.38)' : 'rgba(0,0,0,0.38)';
  const dividerColor = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)';

  return (
    <View style={[cardStyles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
      {/* Type badge */}
      <View style={[cardStyles.badge, { backgroundColor: predColor + '20', borderColor: predColor + '55' }]}>
        <Text style={[cardStyles.badgeText, { color: predColor }]}>{pred.type.toUpperCase()}</Text>
      </View>

      {/* Question */}
      <Text style={[cardStyles.question, { color: primaryText }]}>{pred.question}</Text>

      {/* Options */}
      <View style={cardStyles.options}>
        <OptionRow label={labelA} pct={pred.pctA} barColor="#22C55E" isDark={isDark} />
        <OptionRow label={labelB} pct={pred.pctB} barColor="#EF4444" isDark={isDark} />
      </View>

      {/* Footer */}
      <View style={[cardStyles.footer, { borderTopColor: dividerColor }]}>
        <Text style={[cardStyles.footerText, { color: mutedColor }]}>
          {pred.news_card_source} · {timeAgo(pred.news_card_published_at)}
        </Text>
        <Text style={[cardStyles.footerText, { color: mutedColor }]}>
          {pred.totalVotes.toLocaleString()} {pred.totalVotes === 1 ? 'vote' : 'votes'}
        </Text>
      </View>
    </View>
  );
}

const cardStyles = StyleSheet.create({
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    marginBottom: 12,
    gap: 14,
  },
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  question: {
    fontSize: 17,
    fontWeight: '800',
    lineHeight: 23,
    marginTop: -4,
  },
  options: {
    gap: 14,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: -2,
  },
  footerText: {
    fontSize: 12,
    fontWeight: '500',
  },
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
        const data = await getLivePredictions(token, activeTab === 'all' ? null : activeTab);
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
          const data = await getLivePredictions(token, activeTab === 'all' ? null : activeTab);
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
          Live predictions from the community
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
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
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
