import { CardBottomSpace } from '../../components/cards/CardParts';
import { TAB_BAR_HEIGHT } from '../../constants/design';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Text, View, FlatList, StyleSheet, TouchableOpacity, ScrollView, Animated, RefreshControl } from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import Reanimated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { motion } from '../../constants/design';
import { useTabEntranceAnimation } from './_layout';
import { SlidersHorizontal } from 'lucide-react-native';
import { useAuth } from '@clerk/clerk-expo';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getProfile, getInterests, incrementCardCount, recordCardSeen, getSeenCardIds, effectiveDailyCount } from '../../services/profile';
import { fetchAndAssembleFeed } from '../../services/feed';
import { prefetchEngagement } from '../../services/engagement';
import { FREE_DAILY_LIMIT, isPremium, useRcPremium, loadCountedIds, markCounted, unmarkCounted, isCountedSync } from '../../services/dailyLimit';
import { checkAndUpdateStreak, StreakData } from '../../services/streak';
import { FeedCard, Profile, Category } from '../../types';
import { useTheme } from '../../theme';
import CombinedCard from '../../components/cards/CombinedCard';
import { ALL_CATEGORIES, TECH_SUBTOPICS } from '../../constants/categories';
import NewsCard from '../../components/cards/NewsCard';
import IdeaCard from '../../components/cards/IdeaCard';
import { pickFeedIdeas, markIdeaSeen } from '../../services/ideas';

const IDEA_EVERY = 3; // one Idea after every 3 stories on For You

/** For You also shows older cards filed under the retired catch-all "tech" topic when the
 * user follows any non-AI tech topic (those cards predate the finer topics). */
function withLegacyTech(cats: Category[]): Category[] {
  return cats.some((c) => TECH_SUBTOPICS.includes(c)) ? [...cats, 'tech'] : cats;
}
import SponsoredCard from '../../components/cards/SponsoredCard';
import NoticeCard from '../../components/cards/NoticeCard';
import { catLabel } from '../../lib/format';
import FeedSkeleton from '../../components/cards/FeedSkeleton';
import PaywallModal from '../../components/PaywallModal';
import CommentsSheet from '../../components/CommentsSheet';
import StreakBanner from '../../components/StreakBanner';
import { useIsFocused } from '@react-navigation/native';
import { scheduleDailyNotifications } from '../../services/notifications';
import { applyOnboardingDraft } from '../../services/onboardingDraft';

const EMPTY_IMG = require('../../assets/empty-state.png');

function seenKey(uid: string) { return `hivemind-seen-${uid}`; }

async function loadSeenIds(uid: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(seenKey(uid));
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {}
  return new Set();
}

// Keep only the most recent ids: the list used to grow forever in AsyncStorage.
const MAX_PERSISTED_SEEN = 2000;

async function persistSeenIds(uid: string, ids: Set<string>) {
  try {
    const arr = Array.from(ids);
    await AsyncStorage.setItem(seenKey(uid), JSON.stringify(arr.slice(-MAX_PERSISTED_SEEN)));
  } catch {}
}

/** Warm the image cache for the next cards so they appear instantly on swipe. */
function prefetchImages(batch: FeedCard[]) {
  const urls = batch
    .slice(0, 6)
    .map((c) => (c.type === 'combined' ? c.data.news.image_url : c.type === 'news' ? c.data.image_url : null))
    .filter((u): u is string => !!u);
  if (urls.length) Image.prefetch(urls, 'memory-disk').catch(() => {});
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
  const [reloadKey, setReloadKey] = useState(0);
  const [isFetching, setIsFetching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const rcPremium = useRcPremium();
  const premium = rcPremium || !!profile?.is_subscribed;
  const premiumRef = useRef(premium);
  useEffect(() => {
    premiumRef.current = premium;
    // A purchase or restore unlocks the feed immediately, not on the next focus.
    if (premium) {
      paywallLockedRef.current = false;
      setPaywallOpen(false);
    }
  }, [premium]);

  // Strip sponsored slots for premium users (also covers cards loaded before they upgraded)
  const displayCards = useMemo(() =>
    premium ? cards.filter(c => c.type !== 'sponsored') : cards,
  [cards, premium]);
  const [paywallOpen, setPaywallOpen] = useState(false);
  // The paywall is an app-wide Modal; only show it while this tab is on screen.
  const isFocused = useIsFocused();
  const [feedHeight, setFeedHeight] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [activeTab, setActiveTab] = useState<'all' | Category>('all');
  const [commentsCardId, setCommentsCardId] = useState<string | null>(null);
  const [streakData, setStreakData] = useState<StreakData | null>(null);
  const [showStreakBanner, setShowStreakBanner] = useState(false);

  const feedScaleAnim = useRef(new Animated.Value(1)).current;
  const feedTranslateAnim = useRef(new Animated.Value(0)).current;
  const tabEntranceX = useTabEntranceAnimation();

  // Category pill: animated on the UI thread (it used to run a JS-driven spring on
  // left/width, which stuttered while the next batch of cards was loading).
  const pillX = useSharedValue(0);
  const pillWidth = useSharedValue(0);
  const pillStyle = useAnimatedStyle(() => ({ left: pillX.value, width: pillWidth.value }));
  const tabsScrollRef = useRef<ScrollView>(null);
  const tabLayouts = useRef<{ x: number; width: number }[]>([]);
  const isPillAnimating = useRef(false);

  const categoriesRef = useRef<Category[]>([]);
  const activeTabRef = useRef<'all' | Category>('all');
  // Ideas already placed in this session's feed, so each appears once per session.
  const feedIdeaIds = useRef<Set<string>>(new Set());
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
  // Last index the user is allowed to rest on while the paywall is locked —
  // used to bounce them back only when they try to advance to an unseen card.
  const lastSeenIndexRef = useRef(0);
  useEffect(() => { cardsRef.current = cards; }, [cards]);
  // FlatList indices refer to displayCards (sponsored filtered for premium users).
  const displayCardsRef = useRef<FeedCard[]>([]);
  useEffect(() => { displayCardsRef.current = displayCards; }, [displayCards]);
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
      // An Idea whose cover was on screen counts as seen, so the feed moves on to others.
      if (item.type === 'idea' && uid) markIdeaSeen(uid, item.data.id).catch(() => {});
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
    setIsFetching(true);
    try {
      const token = await getToken({ template: 'supabase' });
      const tab = activeTabRef.current;
      const cats = tab === 'all'
        ? withLegacyTech(categoriesRef.current.length ? categoriesRef.current : ALL_CATEGORIES)
        : [tab];
      const seen = Array.from(seenIds.current);

      const opts = { includeSponsored: !premiumRef.current };
      let batch = await fetchAndAssembleFeed(token, cats, seen, 30, opts);
      let looped = false;
      if (batch.length === 0 && seenIds.current.size > 0) {
        looped = true;
        // Everything new has been read: loop back through older stories instead of
        // showing an empty screen. (Category tabs used to get stuck on "We're on it!"
        // because only the For You tab did this.)
        if (tab === 'all') {
          seenIds.current = new Set();
          await persistSeenIds(uid, seenIds.current);
        }
        batch = await fetchAndAssembleFeed(token, cats, [], 30, opts);
      }
      // The user may have switched tabs while this was loading; don't append another
      // category's stories to the new tab.
      if (activeTabRef.current !== tab) return;
      batch.forEach((c) => {
        if (c.type === 'news') seenIds.current.add(c.data.id);
        if (c.type === 'combined') seenIds.current.add(c.data.news.id);
      });
      if (tab === 'all') await persistSeenIds(uid, seenIds.current);
      prefetchImages(batch);
      // Fetch likes/comments/bookmarks/votes for the whole batch in 4 queries before
      // the cards render, instead of ~6 requests per card.
      await prefetchEngagement(token, uid, batch);
      if (activeTabRef.current !== tab) return;
      // For You mixes in an Idea after every 3 stories (unseen ideas first).
      let leadIdeas: FeedCard[] = [];
      if (tab === 'all') {
        const slots = Math.floor(batch.length / IDEA_EVERY) || (batch.length === 0 ? 3 : 1);
        // Out of new stories: lead with a few unread Ideas before the stories they've seen.
        const ideas = await pickFeedIdeas(token, uid, looped ? Math.max(slots, 3) : slots, feedIdeaIds.current);
        ideas.forEach((i) => feedIdeaIds.current.add(i.id));
        if (looped && ideas.length) {
          leadIdeas = ideas.slice(0, 3).map((i) => ({ type: 'idea', data: i } as FeedCard));
          ideas.splice(0, 3);
        }
        if (ideas.length) {
          const mixed: FeedCard[] = [];
          let k = 0;
          batch.forEach((c, i) => {
            mixed.push(c);
            if ((i + 1) % IDEA_EVERY === 0 && k < ideas.length) mixed.push({ type: 'idea', data: ideas[k++] });
          });
          while (k < ideas.length) mixed.push({ type: 'idea', data: ideas[k++] });
          batch = mixed;
        }
      }
      if (activeTabRef.current !== tab) return;
      if (looped && (batch.length > 0 || leadIdeas.length > 0)) {
        // Tell people they're now seeing stories they've read before.
        const where = tab === 'all' ? 'For You' : catLabel(tab);
        batch = [
          {
            type: 'notice',
            data: {
              id: `caughtup-${tab}-${Date.now()}`,
              emoji: '✅',
              title: 'You’re all caught up',
              body: leadIdeas.length
                ? `You’ve seen every new story in ${where}. Swipe for a few Ideas, then earlier stories. Pull down later for fresh news.`
                : `You’ve seen every new story in ${where}. Keep swiping for earlier ones, or pull down later for fresh news.`,
            },
          },
          ...leadIdeas,
          ...batch,
        ];
      }
      setCards((prev) => [...prev, ...batch]);
    } catch (e) {
      console.error('Feed load error:', e);
    } finally {
      fetchingMore.current = false;
      setIsFetching(false);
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
        // Topics and the sample vote picked before sign-up are saved to the account here.
        const fromDraft = await applyOnboardingDraft(token, userId, !!p?.onboarding_complete).catch(() => false);
        if (cancelled) return;
        if (fromDraft) { router.replace('/onboarding-about'); return; }
        if (!p || !p.onboarding_complete) { router.replace('/onboarding'); return; }
        setProfile(p);
        const [asyncSeenSet, dbSeenIds] = await Promise.all([
          loadSeenIds(userId),
          getSeenCardIds(token, userId),
          loadCountedIds(userId),
        ]);
        seenIds.current = new Set([...asyncSeenSet, ...dbSeenIds]);
        const cats = await getInterests(token, userId);
        if (cancelled) return;
        const resolved = cats.length ? cats : ALL_CATEGORIES;
        categoriesRef.current = resolved;
        setCategories(resolved);

        // Check and update daily streak (fire-and-forget UI side-effect)
        const streakPromise = checkAndUpdateStreak(token, userId).then((streak) => {
          if (cancelled) return null;
          setStreakData(streak);
          if (streak.isNewDay) setShowStreakBanner(true);
          return streak;
        }).catch(() => null);

        await loadMoreCards(userId);

        // Reschedule tomorrow's local reminders (streak + morning headline).
        streakPromise.then((streak) => {
          const first = cardsRef.current.find((c) => c.type === 'news' || c.type === 'combined');
          const headline = first
            ? first.type === 'combined' ? first.data.news.headline : (first.data as any).headline
            : null;
          if (streak) scheduleDailyNotifications(streak.streakCount, headline);
        });
      } catch (e) {
        console.error('Feed init error:', e);
        setError('Something went wrong loading the feed.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isLoaded, userId, reloadKey]);

  useFocusEffect(
    useCallback(() => {
      if (!isLoaded || !userId || loading) return;
      let cancelled = false;
      (async () => {
        try {
          const token = await getToken({ template: 'supabase' });
          const [p, cats] = await Promise.all([
            getProfile(token, userId),
            getInterests(token, userId),
          ]);
          if (cancelled) return;
          if (p) {
            setProfile(p);
            if (isPremium(p)) {
              paywallLockedRef.current = false;
            } else if (effectiveDailyCount(p) >= FREE_DAILY_LIMIT) {
              // Only pop the modal if we weren't already locked (e.g. subscription just reverted)
              if (!paywallLockedRef.current) setPaywallOpen(true);
              paywallLockedRef.current = true;
            } else {
              paywallLockedRef.current = false;
            }
          }
          const resolved = cats.length ? cats : ALL_CATEGORIES;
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
      return () => {
        cancelled = true;
      };
    }, [isLoaded, userId, loading, getToken, loadMoreCards])
  );

  const movePill = useCallback((index: number, animate = true) => {
    const layout = tabLayouts.current[index];
    if (!layout) return;
    if (animate) {
      isPillAnimating.current = true;
      pillX.value = withSpring(layout.x, motion.springGentle);
      pillWidth.value = withSpring(layout.width, motion.springGentle);
      setTimeout(() => { isPillAnimating.current = false; }, 450);
      // Keep the selected tab in view when the row is wider than the screen.
      tabsScrollRef.current?.scrollTo({ x: Math.max(0, layout.x - 80), animated: true });
    } else {
      pillX.value = layout.x;
      pillWidth.value = layout.width;
    }
  }, []);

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
    if (!profile || premiumRef.current || !userId) return;
    const currentCard = displayCardsRef.current[currentCardIndexRef.current];
    if (!currentCard || currentCard.type === 'sponsored' || currentCard.type === 'notice' || currentCard.type === 'idea') return;
    // Only new cards count — re-viewing an already-counted card (here or in any other
    // feed screen, today) is free.
    const cardId = currentCard.type === 'combined' ? currentCard.data.news.id : (currentCard.data as { id: string }).id;
    if (isCountedSync(userId, cardId)) return;
    await markCounted(userId, cardId);
    try {
      const token = await getToken({ template: 'supabase' });
      const updated = await incrementCardCount(token, userId, profile);
      setProfile(updated);
      if (updated.daily_card_count >= FREE_DAILY_LIMIT) {
        paywallLockedRef.current = true;
        paywallCardIndexRef.current = currentCardIndexRef.current;
        setPaywallOpen(true);
      }
    } catch {
      // Write failed — allow this card to be retried on a later settle.
      unmarkCounted(userId, cardId);
    }
  }, [profile, userId, getToken]);

  const handleMomentumScrollEnd = useCallback(() => {
    const idx = currentCardIndexRef.current;
    if (paywallLockedRef.current && !premiumRef.current) {
      const card = displayCardsRef.current[idx];
      const cardId = card
        ? (card.type === 'combined' ? card.data.news.id
          : card.type === 'news' ? card.data.id
          : null)
        : null;
      // Already-seen (counted) cards and sponsored slots are free to browse.
      const isSeen = cardId == null || (!!userId && isCountedSync(userId, cardId));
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
  }, [userId, handleCardSeen]);

  const renderCard = useCallback(({ item }: { item: FeedCard }) => (
    <CardBottomSpace.Provider value={TAB_BAR_HEIGHT}>
    <View style={{ height: feedHeight }}>
      {item.type === 'combined' && (
        <CombinedCard card={item.data} onOpenComments={openComments} />
      )}
      {item.type === 'news' && (
        <NewsCard card={item.data} onOpenComments={openComments} />
      )}
      {item.type === 'sponsored' && <SponsoredCard card={item.data} />}
      {item.type === 'notice' && <NoticeCard {...item.data} />}
      {item.type === 'idea' && <IdeaCard idea={item.data} topInset={56} />}
    </View>
    </CardBottomSpace.Provider>
  ), [feedHeight, openComments]);

  const keyExtractor = useCallback((item: FeedCard, index: number) => {
    if (item.type === 'combined') return `combined-${item.data.news.id}`;
    if (item.type === 'news') return `news-${item.data.id}`;
    if (item.type === 'notice') return item.data.id;
    if (item.type === 'idea') return `idea-${item.data.id}`;
    return `sponsored-${item.data.id}-${index}`;
  }, []);

  // Pull down at the top of the feed for a fresh batch of unseen stories.
  const onRefresh = useCallback(async () => {
    if (!userId || fetchingMore.current) return;
    setRefreshing(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    cardCache.current.delete(activeTabRef.current);
    setCards([]);
    await loadMoreCards(userId);
    setRefreshing(false);
  }, [userId, loadMoreCards]);

  const allTabs: { key: 'all' | Category; label: string }[] = [
    { key: 'all', label: 'For You' },
    ...categories.map((c) => ({
      key: c as Category,
      label: catLabel(c),
    })),
  ];

  if (!isLoaded || loading) {
    return (
      <View style={styles.container}>
        <FeedSkeleton />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <View style={[styles.centered, { paddingTop: insets.top }]}>
          <Text style={[styles.errorText, { color: 'rgba(255,255,255,0.6)' }]}>{error}</Text>
          <TouchableOpacity
            onPress={() => { setError(''); setLoading(true); setReloadKey((k) => k + 1); }}
            accessibilityRole="button"
          >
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
              // Each card is full-screen and heavy: keep only the neighbours mounted.
              // (Defaults mount ~21 screens of cards, each loading images and data.)
              initialNumToRender={2}
              maxToRenderPerBatch={2}
              windowSize={5}
              removeClippedSubviews
              getItemLayout={(_data, index) => ({
                length: feedHeight,
                offset: feedHeight * index,
                index,
              })}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.text}
                  progressViewOffset={insets.top + 60}
                />
              }
              ListEmptyComponent={
                isFetching || refreshing ? <FeedSkeleton height={feedHeight} /> : <View style={[styles.emptyContainer, { height: feedHeight }]}>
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
              accessibilityRole="button"
              accessibilityLabel="Choose topics"
            >
              <SlidersHorizontal size={20} color="rgba(255,255,255,0.7)" strokeWidth={1.8} />
            </TouchableOpacity>
            <ScrollView
              ref={tabsScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabsContent}
            >
              <View style={styles.tabsInner}>
                {/* Sliding pill — absolutely positioned behind tab labels */}
                <Reanimated.View pointerEvents="none" style={[styles.slidingPill, pillStyle]} />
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
                    style={[styles.tab, activeTab !== key && styles.tabIdle]}
                    activeOpacity={0.75}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: activeTab === key }}
                  >
                    <Text maxFontSizeMultiplier={1.2} style={[styles.tabLabel, activeTab === key ? styles.tabLabelActive : styles.tabLabelInactive]}>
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

      <PaywallModal open={paywallOpen && isFocused} onDismiss={() => setPaywallOpen(false)} />

      {/* Comments sheet — rendered outside feed so it's above the tab bar */}
      <CommentsSheet cardId={commentsCardId} onClose={closeComments} onCommentAdded={() => onCommentAddedRef.current?.()} />

      {showStreakBanner && streakData && (
        <StreakBanner
          streakCount={streakData.streakCount}
          visitedDates={streakData.visitedDates}
          frozenDates={streakData.frozenDates}
          note={
            streakData.usedFreezes > 0
              ? `❄️ A streak freeze saved your streak`
              : streakData.earnedFreeze
              ? `❄️ You earned a streak freeze`
              : null
          }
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
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: 'rgba(0,0,0,0.28)',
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
    paddingVertical: 8,
    borderRadius: 999,
  },
  // Inactive tabs sit on a soft dark pill so the white label reads over light cards too.
  tabIdle: {
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  tabLabel: {
    fontSize: 15,
    letterSpacing: -0.1,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  tabLabelActive: {
    color: '#000000',
    fontWeight: '700',
    textShadowColor: 'transparent',
  },
  tabLabelInactive: {
    color: 'rgba(255,255,255,0.82)',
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
