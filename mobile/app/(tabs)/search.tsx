import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Text, View, TextInput, TouchableOpacity, FlatList, ScrollView, Image, StyleSheet, ActivityIndicator, BackHandler, Dimensions, Animated } from 'react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTabEntranceAnimation } from './_layout';
import { X, Search } from 'lucide-react-native';
import { useTheme } from '../../theme';
import { Category, FeedCard, NewsCard } from '../../types';
import { ALL_CATEGORIES, CATEGORY_ICONS, CATEGORY_COLORS } from '../../constants/categories';
import { searchNewsCards, getTrendingCards } from '../../services/search';

const { width: SCREEN_W } = Dimensions.get('window');
const CARD_GAP = 10;
const CARD_W = (SCREEN_W - 18 * 2 - CARD_GAP) / 2;

function timeAgo(dateStr: string): string {
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function catLabel(cat: Category): string {
  return cat === 'ai' ? 'AI' : cat.charAt(0).toUpperCase() + cat.slice(1);
}

function getNewsCard(card: FeedCard): NewsCard {
  return card.type === 'combined' ? card.data.news : (card as any).data as NewsCard;
}

// ─── Trending thumbnail card ─────────────────────────────────────────────────
function TrendingCard({ card, onPress }: { card: NewsCard; onPress: () => void }) {
  const color = CATEGORY_COLORS[card.category];
  return (
    <TouchableOpacity style={styles.trendingCard} onPress={onPress} activeOpacity={0.85}>
      {card.image_url ? (
        <Image source={{ uri: card.image_url }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
      ) : (
        <View style={[StyleSheet.absoluteFillObject, { backgroundColor: color + '55', alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ fontSize: 28 }}>{CATEGORY_ICONS[card.category]}</Text>
        </View>
      )}
      <View style={styles.trendingOverlay} />
      <Text style={styles.trendingHeadline} numberOfLines={3}>{card.headline}</Text>
      <Text style={styles.trendingSource}>{card.source_name}</Text>
    </TouchableOpacity>
  );
}

// ─── Category chip ────────────────────────────────────────────────────────────
function CategoryChip({ cat, onPress }: { cat: Category; onPress: () => void }) {
  const { isDark } = useTheme();
  const chipBg = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
  const chipBorder = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)';
  const chipText = isDark ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.72)';
  return (
    <TouchableOpacity
      style={[styles.catChip, { backgroundColor: chipBg, borderColor: chipBorder }]}
      onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onPress(); }}
      activeOpacity={0.75}
    >
      <Text style={styles.catChipIcon}>{CATEGORY_ICONS[cat]}</Text>
      <Text style={[styles.catChipLabel, { color: chipText }]}>{catLabel(cat)}</Text>
    </TouchableOpacity>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────
export default function SearchScreen() {
  const { getToken, userId, isLoaded } = useAuth();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const tabEntranceX = useTabEntranceAnimation();

  const [view, setView] = useState<'home' | 'results'>('home');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<FeedCard[]>([]);
  const [trendingCards, setTrendingCards] = useState<NewsCard[]>([]);
  const [trendingLoading, setTrendingLoading] = useState(true);

  // Load trending on mount (no seenId filtering — show all trending)
  useEffect(() => {
    if (!isLoaded || !userId) return;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const trending = await getTrendingCards(token, []);
        setTrendingCards(trending);
      } catch {}
      setTrendingLoading(false);
    })();
  }, [isLoaded, userId]);

  // Debounced search
  useEffect(() => {
    if (!query.trim()) {
      setSearchResults([]);
      setView('home');
      return;
    }
    setView('results');
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const token = await getToken({ template: 'supabase' });
        const results = await searchNewsCards(token, query);
        setSearchResults(results);
      } catch {}
      setSearching(false);
    }, 380);
    return () => clearTimeout(timer);
  }, [query]);

  // Android hardware back: results → home
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (view === 'results') { setView('home'); setQuery(''); return true; }
      return false;
    });
    return () => sub.remove();
  }, [view]);

  const bg = isDark ? '#0D0D0D' : '#FAF8F5';
  const inputBg = isDark ? '#1A1A1A' : '#EFEFEF';
  const inputColor = isDark ? '#FFFFFF' : '#111111';
  const placeholderColor = isDark ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.3)';
  const sectionColor = isDark ? '#FFFFFF' : '#111111';
  const mutedColor = colors.muted;

  return (
    <Animated.View style={[styles.screen, { backgroundColor: bg, paddingTop: insets.top, transform: [{ translateX: tabEntranceX }] }]}>
      {/* Header */}
      <View style={styles.headerWrap}>
        <Text style={[styles.pageTitle, { color: colors.text }]}>search.</Text>
        <Text style={[styles.pageSubtitle, { color: colors.muted }]}>
          Find articles and explore topics
        </Text>
      </View>

      {/* Search bar */}
      <View style={styles.searchBarWrap}>
        <View style={[styles.searchBar, { backgroundColor: inputBg }]}>
          <Search size={16} color={placeholderColor} strokeWidth={2} style={{ marginRight: 8 }} />
          <TextInput
            style={[styles.searchInput, { color: inputColor }]}
            placeholder="Search headlines, topics…"
            placeholderTextColor={placeholderColor}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {query.length > 0 && (
            <TouchableOpacity
              onPress={() => { setQuery(''); setView('home'); }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <X size={15} color={placeholderColor} strokeWidth={2.5} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Results — 2-col grid */}
      {view === 'results' ? (
        <FlatList
          key="results-grid"
          data={searchResults}
          keyExtractor={(_, i) => `res-${i}`}
          numColumns={2}
          columnWrapperStyle={styles.resultRow}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 90 }}
          ListHeaderComponent={
            searching ? (
              <View style={{ paddingVertical: 32, alignItems: 'center' }}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : searchResults.length === 0 ? (
              <View style={{ paddingVertical: 48, alignItems: 'center' }}>
                <Text style={[styles.emptyText, { color: mutedColor }]}>No results found</Text>
              </View>
            ) : (
              <View style={styles.showingResultsWrap}>
                <Text style={[styles.showingResults, { color: mutedColor }]}>
                  showing results
                </Text>
              </View>
            )
          }
          renderItem={({ item }) => {
            const news = getNewsCard(item);
            return (
              <TrendingCard
                card={news}
                onPress={() =>
                  router.push(
                    `/feed-results?query=${encodeURIComponent(query)}&cardId=${encodeURIComponent(news.id)}`
                  )
                }
              />
            );
          }}
        />
      ) : (
        // Home view
        <FlatList
          key="home"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: insets.bottom + 90 }}
          data={[]}
          renderItem={null}
          ListHeaderComponent={
            <>
              {/* Explore categories */}
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionTitle, { color: sectionColor }]}>
                  Explore categories
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.catScroll}
                contentContainerStyle={styles.catRow}
              >
                {ALL_CATEGORIES.map((cat) => (
                  <CategoryChip
                    key={cat}
                    cat={cat}
                    onPress={() => router.push(`/feed-category?category=${cat}`)}
                  />
                ))}
              </ScrollView>

              {/* Trending section */}
              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: sectionColor, marginBottom: 14 }]}>
                  Trending on HiveMind
                </Text>
                {trendingLoading ? (
                  <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                    <ActivityIndicator color={colors.accent} />
                  </View>
                ) : trendingCards.length === 0 ? (
                  <Text style={[styles.emptyText, { color: mutedColor, paddingVertical: 20 }]}>
                    No trending articles available
                  </Text>
                ) : (
                  <View style={styles.trendingGrid}>
                    {trendingCards.map((card) => (
                      <TrendingCard
                        key={card.id}
                        card={card}
                        onPress={() =>
                          router.push(
                            `/feed-trending?cardId=${encodeURIComponent(card.id)}`
                          )
                        }
                      />
                    ))}
                  </View>
                )}
              </View>
            </>
          }
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  emptyText: {
    fontSize: 15,
    textAlign: 'center',
  },

  // Header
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
    marginBottom: 4,
  },

  // Search bar
  searchBarWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    padding: 0,
  },

  // Section
  section: {
    paddingHorizontal: 18,
    marginBottom: 28,
  },
  sectionHeaderRow: {
    paddingHorizontal: 18,
    marginTop: 8,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '700',
  },

  // Trending
  trendingGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CARD_GAP,
  },
  trendingCard: {
    width: CARD_W,
    height: 160,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#333',
    justifyContent: 'flex-end',
    padding: 10,
  },
  trendingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  trendingHeadline: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  trendingSource: {
    color: 'rgba(255,255,255,0.65)',
    fontSize: 10,
    fontWeight: '500',
    marginTop: 3,
  },

  // Category chips
  catScroll: {
    marginBottom: 24,
  },
  catRow: {
    paddingHorizontal: 18,
    gap: 8,
    flexDirection: 'row',
    alignItems: 'center',
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  catChipIcon: { fontSize: 15 },
  catChipLabel: { fontSize: 13, fontWeight: '600' },

  // Search results grid
  resultRow: {
    paddingHorizontal: 18,
    gap: CARD_GAP,
    marginBottom: CARD_GAP,
  },
  showingResultsWrap: {
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 12,
  },
  showingResults: {
    fontSize: 12,
    fontWeight: '500',
  },
});
