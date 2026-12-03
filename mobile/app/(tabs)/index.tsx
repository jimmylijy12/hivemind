import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Text, View, FlatList, StyleSheet, ActivityIndicator, TouchableOpacity, ScrollView, Animated } from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useTabEntranceAnimation } from './_layout';
import { SlidersHorizontal } from 'lucide-react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getProfile, getInterests, incrementCardCount, recordCardSeen, getSeenCardIds, effectiveDailyCount } from '../../services/profile';
import { fetchAndAssembleFeed } from '../../services/feed';
import { checkAndUpdateStreak, StreakData } from '../../services/streak';
import { FeedCard, Profile, Category } from '../../types';
import { useTheme } from '../../theme';
import CombinedCard from '../../components/cards/CombinedCard';
import NewsCard from '../../components/cards/NewsCard';
import SponsoredCard from '../../components/cards/SponsoredCard';
import PaywallModal from '../../components/PaywallModal';
import CommentsSheet from '../../components/CommentsSheet';
import StreakBanner from '../../components/StreakBanner';

const FREE_DAILY_LIMIT = 10;
const EMPTY_IMG = require('../../assets/empty-state.png');

function seenKey(uid: string) { return `hivemind-seen-${uid}`; }

async function loadSeenIds(uid: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(seenKey(uid));
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {}
  return new Set();
}

async function persistSeenIds(uid: string, ids: Set<string>) {
  try {
    await AsyncStorage.setItem(seenKey(uid), JSON.stringify(Array.from(ids)));
  } catch {}
}

function localDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function countedKey(uid: string) { return `hivemind-counted-${uid}`; }

// Card IDs already counted toward the daily limit today, persisted across
// sessions. Stored with the local date so it self-resets on a new day.
async function loadCountedIds(uid: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(countedKey(uid));
    if (raw) {
      const parsed = JSON.parse(raw) as { date: string; ids: string[] };
      if (parsed.date === localDateStr()) return new Set(parsed.ids);
    }
  } catch {}
  return new Set();
}

async function persistCountedIds(uid: string, ids: Set<string>) {
  try {
    await AsyncStorage.setItem(countedKey(uid), JSON.stringify({ date: localDateStr(), ids: Array.from(ids) }));
  } catch {}
}

export default function FeedScreen() {
  const { getToken, userId, isLoaded } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const [cards, setCards] = useState<FeedCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);

  // Strip sponsored slots for premium users so no blank full-height card appears
  const displayCards = useMemo(() =>
    profile?.is_subscribed ? cards.filter(c => c.type !== 'sponsored') : cards,
  [cards, profile?.is_subscribed]);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [feedHeight, setFeedHeight] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeTab, setActiveTab] = useState<'all' | Category>('all');
  const [commentsCardId, setCommentsCardId] = useState<string | null>(null);
  const [streakData, setStreakData] = useState<StreakData | null>(null);
  const [showStreakBanner, setShowStreakBanner] = useState(false);

  const feedScaleAnim = useRef(new Animated.Value(1)).current;
  const feedTranslateAnim = useRef(new Animated.Value(0)).current;
  const tabEntranceX = useTabEntranceAnimation();

  const pillX = useRef(new Animated.Value(0)).current;
  const pillWidth = useRef(new Animated.Value(80)).current;
  const tabLayouts = useRef<{ x: number; width: number }[]>([]);
  const isPillAnimating = useRef(false);

  const categoriesRef = useRef<Category[]>([]);
  const activeTabRef = useRef<'all' | Category>('all');
  const seenIds = useRef<Set<string>>(new Set());
  const fetchingMore = useRef(false);
  const cardCache = useRef<Map<string, FeedCard[]>>(new Map());
  const cardsRef = useRef<FeedCard[]>([]);
  const userIdRef = useRef<string | null>(null);
  const getTokenRef = useRef(getToken);
  const feedRef = useRef<FlatList>(null);
  const paywallLockedRef = useRef(false);
  const paywallCardIndexRef = useRef(0);
  const currentCardIndexRef = useRef(0);
  // Card IDs already counted toward the daily limit this session. Prevents
  // re-viewing a card (scrolling back up, switching tabs and returning) from
  // decrementing the free allowance again — only genuinely new cards count.
  const countedIds = useRef<Set<string>>(new Set());
  // Last index the user is allowed to rest on while the paywall is locked —
  // used to bounce them back only when they try to advance to an unseen card.
  const lastSeenIndexRef = useRef(0);
  useEffect(() => { cardsRef.current = cards; }, [cards]);
  useEffect(() => { userIdRef.current = userId ?? null; }, [userId]);
  useEffect(() => { getTokenRef.current = getToken; }, [getToken]);

  // Animate feed when comments open/close
  useEffect(() => {
    if (commentsCardId !== null) {
      Animated.parallel([
        Animated.timing(feedScaleAnim, { toValue: 0.9, duration: 320, useNativeDriver: true }),
        Animated.timing(feedTranslateAnim, { toValue: -40, duration: 320, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(feedScaleAnim, { toValue: 1, duration: 260, useNativeDriver: true }),
        Animated.timing(feedTranslateAnim, { toValue: 0, duration: 260, useNativeDriver: true }),
      ]).start();
    }
  }, [commentsCardId]);

  const onCommentAddedRef = useRef<(() => void) | null>(null);
  const openComments = useCallback((cardId: string, onCommentAdded: () => void) => {
    onCommentAddedRef.current = onCommentAdded;
    setCommentsCardId(cardId);
  }, []);

  const closeComments = useCallback(() => {
    setCommentsCardId(null);
  }, []);

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    viewableItems.forEach((vi) => {
      if (!vi.isViewable) return;
      if (vi.index != null) currentCardIndexRef.current = vi.index;
      const item = vi.item as FeedCard;
      const cardId =
        item.type === 'combined' ? item.data.news.id
        : item.type === 'news' ? item.data.id
        : null;
      const uid = userIdRef.current;
      if (cardId && uid) {
        getTokenRef.current({ template: 'supabase' })
          .then((tok) => recordCardSeen(tok, uid, cardId))
          .catch(() => {});
      }
    });
  });
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 });

  const loadMoreCards = useCallback(async (uid: string) => {
    if (fetchingMore.current) return;
    fetchingMore.current = true;
    try {
      const token = await getToken({ template: 'supabase' });
      const tab = activeTabRef.current;
      const cats = tab === 'all'
        ? (categoriesRef.current.length ? categoriesRef.current : ['tech', 'ai'] as Category[])
        : [tab];
      const seen = Array.from(seenIds.current);

      let batch = await fetchAndAssembleFeed(token, cats, seen);
      if (batch.length === 0 && tab === 'all' && seenIds.current.size > 0) {
        seenIds.current = new Set();
        await persistSeenIds(uid, seenIds.current);
        batch = await fetchAndAssembleFeed(token, cats, []);
      }
      batch.forEach((c) => {
        if (c.type === 'news') seenIds.current.add(c.data.id);
        if (c.type === 'combined') seenIds.current.add(c.data.news.id);
      });
      if (tab === 'all') await persistSeenIds(uid, seenIds.current);
      setCards((prev) => [...prev, ...batch]);
    } catch (e) {
      console.error('Feed load error:', e);
    } finally {
      fetchingMore.current = false;
    }
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded || !userId) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const p = await getProfile(token, userId);
        if (cancelled) return;
        if (!p || !p.onboarding_complete) { router.replace('/onboarding-age'); return; }
        setProfile(p);
        const [asyncSeenSet, dbSeenIds, countedSet] = await Promise.all([
          loadSeenIds(userId),
          getSeenCardIds(token, userId),
          loadCountedIds(userId),
        ]);
        seenIds.current = new Set([...asyncSeenSet, ...dbSeenIds]);
        countedIds.current = countedSet;
        const cats = await getInterests(token, userId);
        if (cancelled) return;
        const resolved = cats.length ? cats : ['tech', 'ai'] as Category[];
        categoriesRef.current = resolved;
        setCategories(resolved);

        // Check and update daily streak (fire-and-forget UI side-effect)
        checkAndUpdateStreak(token, userId).then((streak) => {
          if (cancelled) return;
          setStreakData(streak);
          if (streak.isNewDay) setShowStreakBanner(true);
        }).catch(() => {});

        await loadMoreCards(userId);
      } catch (e) {
        console.error('Feed init error:', e);
        setError('Something went wrong loading the feed.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isLoaded, userId]);

  useFocusEffect(
    useCallback(() => {
      if (!isLoaded || !userId || loading) return;
      let cancelled = false;
      (async () => {
        try {
          const token = await getToken({ template: 'supabase' });
          const [p, cats, dbSeen] = await Promise.all([
            getProfile(token, userId),
            getInterests(token, userId),
            getSeenCardIds(token, userId),
          ]);
          if (cancelled) return;
          if (p) {
            setProfile(p);
            if (p.is_subscribed) {
              paywallLockedRef.current = false;
            } else if (effectiveDailyCount(p) >= FREE_DAILY_LIMIT) {
              // Only pop the modal if we weren't already locked (e.g. subscription just reverted)
              if (!paywallLockedRef.current) setPaywallOpen(true);
              paywallLockedRef.current = true;
            } else {
              paywallLockedRef.current = false;
            }
          }
          seenIds.current = new Set([...seenIds.current, ...dbSeen]);
          const resolved = (cats.length ? cats : ['tech', 'ai']) as Category[];
          const currentCats = categoriesRef.current;
          const categoriesChanged =
            resolved.length !== currentCats.length ||
            resolved.some((c) => !currentCats.includes(c));
          if (categoriesChanged) {
            categoriesRef.current = resolved;
            setCategories(resolved);
            activeTabRef.current = 'all';
            setActiveTab('all');
            cardCache.current.clear();
            fetchingMore.current = false;
            setCards([]);
            if (!cancelled) await loadMoreCards(userId);
          }
        } catch {}
      })();
      return () => { cancelled = true; };
    }, [isLoaded, userId, loading, getToken, loadMoreCards])
  );

  const movePill = useCallback((index: number, animate = true) => {
    const layout = tabLayouts.current[index];
    if (!layout) return;
    if (animate) {
      isPillAnimating.current = true;
      Animated.parallel([
        Animated.spring(pillX, { toValue: layout.x, useNativeDriver: false, tension: 55, friction: 13, restDisplacementThreshold: 0.3, restSpeedThreshold: 0.3 }),
        Animated.spring(pillWidth, { toValue: layout.width, useNativeDriver: false, tension: 55, friction: 13, restDisplacementThreshold: 0.3, restSpeedThreshold: 0.3 }),
      ]).start(() => { isPillAnimating.current = false; });
    } else {
      pillX.setValue(layout.x);
      pillWidth.setValue(layout.width);
    }
  }, [pillX, pillWidth]);

  const scrollIndexCache = useRef<Map<string, number>>(new Map());

  const handleTabChange = useCallback((tab: 'all' | Category) => {
    if (tab === activeTabRef.current) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const allKeys = ['all', ...categoriesRef.current] as string[];
    const toIdx = allKeys.indexOf(tab as string);

    movePill(toIdx);

    // Save current cards and scroll position for the tab we're leaving
    cardCache.current.set(activeTabRef.current, cardsRef.current);
    scrollIndexCache.current.set(activeTabRef.current, currentCardIndexRef.current);

    activeTabRef.current = tab;
    setActiveTab(tab);
    fetchingMore.current = false;

    const cached = cardCache.current.get(tab);
    if (cached && cached.length > 0) {
      setCards(cached);
      const savedIndex = scrollIndexCache.current.get(tab) ?? 0;
      // Restore scroll position after the list has rendered
      setTimeout(() => {
        feedRef.current?.scrollToIndex({ index: savedIndex, animated: false });
      }, 50);
    } else {
      setCards([]);
      if (userId) loadMoreCards(userId);
    }
  }, [userId, loadMoreCards, movePill]);

  const handleCardSeen = useCallback(async () => {
    if (!profile || profile.is_subscribed || !userId) return;
    const currentCard = cardsRef.current[currentCardIndexRef.current];
    if (!currentCard || currentCard.type === 'sponsored') return;
    // Only new cards count — re-viewing an already-counted card is free.
    const cardId = currentCard.type === 'combined' ? currentCard.data.news.id : currentCard.data.id;
    if (countedIds.current.has(cardId)) return;
    countedIds.current.add(cardId);
    try {
      const token = await getToken({ template: 'supabase' });
      const updated = await incrementCardCount(token, userId, profile);
      setProfile(updated);
      persistCountedIds(userId, countedIds.current);
      if (updated.daily_card_count >= FREE_DAILY_LIMIT) {
        paywallLockedRef.current = true;
        paywallCardIndexRef.current = currentCardIndexRef.current;
        setPaywallOpen(true);
      }
    } catch {
      // Write failed — allow this card to be retried on a later settle.
      countedIds.current.delete(cardId);
    }
  }, [profile, userId, getToken]);

  const handleMomentumScrollEnd = useCallback(() => {
    const idx = currentCardIndexRef.current;
    if (paywallLockedRef.current && !profile?.is_subscribed) {
      const card = cardsRef.current[idx];
      const cardId = card
        ? (card.type === 'combined' ? card.data.news.id
          : card.type === 'news' ? card.data.id
          : null)
        : null;
      // Already-seen (counted) cards and sponsored slots are free to browse.
      const isSeen = cardId == null || countedIds.current.has(cardId);
      if (isSeen) {
        lastSeenIndexRef.current = idx;
        return;
      }
      // Tried to advance to a new/unseen card while over the limit — bounce back.
      feedRef.current?.scrollToIndex({ index: lastSeenIndexRef.current, animated: true });
      setPaywallOpen(true);
      return;
    }
    lastSeenIndexRef.current = idx;
    handleCardSeen();
  }, [profile, handleCardSeen]);

  const renderCard = useCallback(({ item }: { item: FeedCard }) => (
    <View style={{ height: feedHeight }}>
      {item.type === 'combined' && (
        <CombinedCard card={item.data} onOpenComments={openComments} />
      )}
      {item.type === 'news' && (
        <NewsCard card={item.data} onOpenComments={openComments} />
      )}
      {item.type === 'sponsored' && <SponsoredCard card={item.data} />}
    </View>
  ), [feedHeight, openComments]);

  const keyExtractor = useCallback((item: FeedCard, index: number) => {
    if (item.type === 'combined') return `combined-${item.data.news.id}`;
    if (item.type === 'news') return `news-${item.data.id}`;
    return `sponsored-${item.data.id}-${index}`;
  }, []);

  const allTabs: { key: 'all' | Category; label: string }[] = [
    { key: 'all', label: 'For You' },
    ...categories.map((c) => ({
      key: c as Category,
      label: c === 'ai' ? 'AI' : c.charAt(0).toUpperCase() + c.slice(1),
    })),
  ];

  if (!isLoaded || loading) {
    return (
      <View style={styles.container}>
        <View style={[styles.centered, { paddingTop: insets.top }]}>
          <ActivityIndicator color={colors.accent} size="large" />
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <View style={[styles.centered, { paddingTop: insets.top }]}>
          <Text style={[styles.errorText, { color: 'rgba(255,255,255,0.6)' }]}>{error}</Text>
          <TouchableOpacity onPress={() => { setError(''); setLoading(true); }}>
            <Text style={[styles.retryText, { color: colors.accent }]}>Try again</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <Animated.View style={[styles.container, { transform: [{ translateX: tabEntranceX }] }]}>
      {/* Feed — scales down when comments open */}
      <Animated.View
        style={[
          styles.feedWrapper,
          {
            transform: [
              { scale: feedScaleAnim },
              { translateY: feedTranslateAnim },
            ],
            borderRadius: commentsCardId ? 20 : 0,
            overflow: 'hidden',
          },
        ]}
      >
        <View
          style={styles.feedContainer}
          onLayout={(e) => setFeedHeight(e.nativeEvent.layout.height)}
        >
          {feedHeight > 0 && (
            <FlatList
              ref={feedRef}
              data={displayCards}
              renderItem={renderCard}
              keyExtractor={keyExtractor}
              pagingEnabled
              showsVerticalScrollIndicator={false}
              onViewableItemsChanged={onViewableItemsChanged.current}
              viewabilityConfig={viewabilityConfig.current}
              onEndReached={() => userId && loadMoreCards(userId)}
              onEndReachedThreshold={0.3}
              onMomentumScrollEnd={handleMomentumScrollEnd}
              getItemLayout={(_data, index) => ({
                length: feedHeight,
                offset: feedHeight * index,
                index,
              })}
              ListEmptyComponent={
                <View style={[styles.emptyContainer, { height: feedHeight }]}>
                  <Image
                    source={EMPTY_IMG}
                    style={styles.emptyImage}
                    contentFit="contain"
                    cachePolicy="memory"
                  />
                  <Text style={styles.emptyTitle}>We're on it!</Text>
                  <Text style={styles.emptyText}>
                    Our team is working hard to bring you the latest news. Check back in a little while.
                  </Text>
                </View>
              }
            />
          )}
        </View>

        {/* Category tabs overlaid on top */}
        <View style={[styles.tabsOverlay, { top: insets.top }]} pointerEvents="box-none">
          <View style={styles.tabsRow} pointerEvents="auto">
            <TouchableOpacity
              style={styles.filterBtn}
              activeOpacity={0.7}
              onPress={() => router.push('/(tabs)/curate')}
            >
              <SlidersHorizontal size={20} color="rgba(255,255,255,0.7)" strokeWidth={1.8} />
            </TouchableOpacity>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabsContent}
            >
              <View style={styles.tabsInner}>
                {/* Sliding pill — absolutely positioned behind tab labels */}
                <Animated.View
                  pointerEvents="none"
                  style={[styles.slidingPill, { left: pillX, width: pillWidth }]}
                />
                {allTabs.map(({ key, label }, index) => (
                  <TouchableOpacity
                    key={key}
                    onPress={() => handleTabChange(key)}
                    onLayout={(e) => {
                      const { x, width } = e.nativeEvent.layout;
                      tabLayouts.current[index] = { x, width };
                      // Only snap if no animation is in flight — prevents onLayout from
                      // overriding a running spring when font-weight changes cause re-layout
                      if (key === activeTabRef.current && !isPillAnimating.current) {
                        movePill(index, false);
                      }
                    }}
                    style={styles.tab}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.tabLabel, activeTab === key ? styles.tabLabelActive : styles.tabLabelInactive]}>
                      {label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Animated.View>

      {/* Pre-decode empty state image at mount so it's instant if the feed is empty */}
      <View style={styles.prewarm} pointerEvents="none">
        <Image source={EMPTY_IMG} style={{ width: 1, height: 1 }} cachePolicy="memory" />
      </View>

      <PaywallModal open={paywallOpen} onDismiss={() => setPaywallOpen(false)} />

      {/* Comments sheet — rendered outside feed so it's above the tab bar */}
      <CommentsSheet cardId={commentsCardId} onClose={closeComments} onCommentAdded={() => onCommentAddedRef.current?.()} />

      {showStreakBanner && streakData && (
        <StreakBanner
          streakCount={streakData.streakCount}
          visitedDates={streakData.visitedDates}
          onDismiss={() => setShowStreakBanner(false)}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedWrapper: {
    flex: 1,
  },
  feedContainer: {
    flex: 1,
  },
  tabsOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  filterBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  tabsContent: {
    alignItems: 'center',
  },
  tabsInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  slidingPill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  tabLabel: {
    fontSize: 14,
  },
  tabLabelActive: {
    color: '#000000',
    fontWeight: '700',
  },
  tabLabelInactive: {
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '700',
  },
  errorText: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 12,
    paddingHorizontal: 32,
  },
  retryText: {
    fontSize: 14,
    fontWeight: '600',
  },
  prewarm: {
    position: 'absolute',
    width: 0,
    height: 0,
    overflow: 'hidden',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyImage: {
    width: 220,
    height: 160,
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    color: 'rgba(255,255,255,0.85)',
  },
  emptyText: {
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 22,
    color: 'rgba(255,255,255,0.5)',
  },
});
