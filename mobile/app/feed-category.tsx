import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Text, View, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Dimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useTheme } from '../theme';
import { Category, FeedCard, Profile } from '../types';
import { CATEGORY_ICONS } from '../constants/categories';
import { getProfile, getSeenCardIds, incrementCardCount, recordCardSeen, effectiveDailyCount } from '../services/profile';
import { getCategoryFeed } from '../services/search';
import CombinedCard from '../components/cards/CombinedCard';
import NewsCardComponent from '../components/cards/NewsCard';
import SponsoredCard from '../components/cards/SponsoredCard';
import PaywallModal from '../components/PaywallModal';
import { FREE_DAILY_LIMIT, isPremium, loadCountedIds, markCounted, unmarkCounted, isCountedSync } from '../services/dailyLimit';
import { prefetchEngagement } from '../services/engagement';
import CommentsSheet from '../components/CommentsSheet';

const SCREEN_H = Dimensions.get('window').height;

function catLabel(cat: string): string {
  return cat === 'ai' ? 'AI' : cat.charAt(0).toUpperCase() + cat.slice(1);
}

export default function FeedCategoryScreen() {
  const { category } = useLocalSearchParams<{ category: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { getToken, userId, isLoaded } = useAuth();

  const [cards, setCards] = useState<FeedCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [commentsCardId, setCommentsCardId] = useState<string | null>(null);
  const onCommentAddedRef = useRef<(() => void) | null>(null);

  const profileRef = useRef<Profile | null>(null);
  const paywallLockedRef = useRef(false);
  const paywallCardIndexRef = useRef(0);
  const currentCardIndexRef = useRef(0);
  const cardsRef = useRef<FeedCard[]>([]);
  const lastSeenIndexRef = useRef(0);
  const feedRef = useRef<FlatList>(null);
  const userIdRef = useRef<string | null | undefined>(userId);
  const getTokenRef = useRef(getToken);

  useEffect(() => { userIdRef.current = userId; }, [userId]);
  useEffect(() => { getTokenRef.current = getToken; }, [getToken]);
  useEffect(() => { cardsRef.current = cards; }, [cards]);

  useEffect(() => {
    if (!isLoaded || !userId || !category) return;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const [seenIds, profile] = await Promise.all([
          getSeenCardIds(token, userId),
          getProfile(token, userId),
        ]);
        profileRef.current = profile;
        const fetched = await getCategoryFeed(token, category as Category, seenIds, !isPremium(profile));
        await Promise.all([prefetchEngagement(token, userId, fetched), loadCountedIds(userId)]);
        setCards(fetched);
        if (profile && !isPremium(profile) && effectiveDailyCount(profile) >= FREE_DAILY_LIMIT) {
          paywallLockedRef.current = true;
          setPaywallOpen(true);
        }
      } catch {}
      setLoading(false);
    })();
  }, [isLoaded, userId, category]);

  const onViewableChanged = useRef(({ viewableItems }: { viewableItems: any[] }) => {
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

  const handleMomentumScrollEnd = useCallback(async () => {
    const profile = profileRef.current;
    const uid = userIdRef.current;
    if (!profile || !uid || isPremium(profile)) return;
    const idx = currentCardIndexRef.current;
    const card = cardsRef.current[idx];
    const cardId = card
      ? (card.type === 'combined' ? card.data.news.id
        : card.type === 'news' ? card.data.id
        : null)
      : null;

    if (paywallLockedRef.current) {
      // Already-seen (counted) cards and sponsored slots are free to browse;
      // only advancing to a new/unseen card triggers the paywall.
      const isSeen = cardId == null || isCountedSync(uid, cardId);
      if (isSeen) { lastSeenIndexRef.current = idx; return; }
      feedRef.current?.scrollToIndex({ index: lastSeenIndexRef.current, animated: true });
      setPaywallOpen(true);
      return;
    }

    lastSeenIndexRef.current = idx;
    // Sponsored slots and already-counted cards don't consume the daily allowance.
    if (cardId == null || isCountedSync(uid, cardId)) return;
    await markCounted(uid, cardId);
    try {
      const token = await getTokenRef.current({ template: 'supabase' });
      const updated = await incrementCardCount(token, uid, profile);
      profileRef.current = updated;
      if (updated.daily_card_count >= FREE_DAILY_LIMIT) {
        paywallLockedRef.current = true;
        paywallCardIndexRef.current = currentCardIndexRef.current;
        setPaywallOpen(true);
      }
    } catch {
      unmarkCounted(uid, cardId);
    }
  }, []);

  const titleLabel = category
    ? `${CATEGORY_ICONS[category as Category] ?? ''} ${catLabel(category)}`
    : 'Category';

  if (loading) {
    return (
      <View style={[styles.container, styles.centered, { backgroundColor: colors.bg }]}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.bg }]}>
      {cards.length > 0 ? (
        <FlatList
          ref={feedRef}
          data={cards}
          keyExtractor={(item, i) => (item.type === 'combined' ? item.data.news.id : item.type === 'news' ? item.data.id : `sp-${i}`)}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          getItemLayout={(_, index) => ({ length: SCREEN_H, offset: SCREEN_H * index, index })}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={5}
          removeClippedSubviews
          onViewableItemsChanged={onViewableChanged.current}
          viewabilityConfig={viewabilityConfig.current}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          renderItem={({ item }) => (
            <View style={{ height: SCREEN_H }}>
              {item.type === 'combined' ? (
                <CombinedCard card={item.data} onOpenComments={(id, cb) => { onCommentAddedRef.current = cb; setCommentsCardId(id); }} />
              ) : item.type === 'sponsored' ? (
                <SponsoredCard card={item.data} />
              ) : (
                <NewsCardComponent card={item.data} onOpenComments={(id, cb) => { onCommentAddedRef.current = cb; setCommentsCardId(id); }} />
              )}
            </View>
          )}
        />
      ) : (
        <View style={[styles.centered, { flex: 1 }]}>
          {category && (
            <Text style={{ fontSize: 36, marginBottom: 12 }}>
              {CATEGORY_ICONS[category as Category]}
            </Text>
          )}
          <Text style={{ color: colors.muted, fontSize: 15 }}>No unread articles yet</Text>
        </View>
      )}
      <View style={[styles.overlayControls, { top: insets.top + 8 }]} pointerEvents="box-none">
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.8}>
          <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2.2} />
        </TouchableOpacity>
        <View style={styles.titlePill}>
          <Text style={styles.titleText}>{titleLabel}</Text>
        </View>
      </View>
      <PaywallModal open={paywallOpen} onDismiss={() => setPaywallOpen(false)} />
      {commentsCardId && (
        <CommentsSheet cardId={commentsCardId} onClose={() => setCommentsCardId(null)} onCommentAdded={() => onCommentAddedRef.current?.()} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { alignItems: 'center', justifyContent: 'center' },
  overlayControls: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 100,
    pointerEvents: 'box-none',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titlePill: {
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  titleText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
