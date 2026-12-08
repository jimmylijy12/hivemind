import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Text, View, FlatList, TouchableOpacity, StyleSheet, ActivityIndicator, Dimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useTheme } from '../theme';
import { NewsCard, Profile } from '../types';
import { getProfile, incrementCardCount, recordCardSeen, effectiveDailyCount } from '../services/profile';
import { getAllTrendingCards } from '../services/search';
import NewsCardComponent from '../components/cards/NewsCard';
import PaywallModal from '../components/PaywallModal';
import { FREE_DAILY_LIMIT, isPremium, loadCountedIds, markCounted, unmarkCounted, isCountedSync } from '../services/dailyLimit';
import { prefetchEngagement } from '../services/engagement';
import CommentsSheet from '../components/CommentsSheet';

const SCREEN_H = Dimensions.get('window').height;

export default function FeedTrendingScreen() {
  const { cardId } = useLocalSearchParams<{ cardId?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { getToken, userId, isLoaded } = useAuth();

  const [cards, setCards] = useState<NewsCard[]>([]);
  const [initialIndex, setInitialIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [paywallOpen, setPaywallOpen] = useState(false);
  const [commentsCardId, setCommentsCardId] = useState<string | null>(null);
  const onCommentAddedRef = useRef<(() => void) | null>(null);

  const profileRef = useRef<Profile | null>(null);
  const paywallLockedRef = useRef(false);
  const paywallCardIndexRef = useRef(0);
  const currentCardIndexRef = useRef(0);
  const cardsRef = useRef<NewsCard[]>([]);
  const lastSeenIndexRef = useRef(0);
  const feedRef = useRef<FlatList>(null);
  const userIdRef = useRef<string | null | undefined>(userId);
  const getTokenRef = useRef(getToken);

  useEffect(() => { userIdRef.current = userId; }, [userId]);
  useEffect(() => { getTokenRef.current = getToken; }, [getToken]);
  useEffect(() => { cardsRef.current = cards; }, [cards]);

  useEffect(() => {
    if (!isLoaded || !userId) return;
    (async () => {
      try {
        const token = await getToken({ template: 'supabase' });
        const profile = await getProfile(token, userId);
        profileRef.current = profile;
        const fetched = await getAllTrendingCards(token);
        let idx = 0;
        if (cardId) {
          const found = fetched.findIndex((c) => c.id === cardId);
          if (found >= 0) idx = found;
        }
        await Promise.all([
          prefetchEngagement(token, userId, fetched.map((n) => ({ type: 'news' as const, data: n }))),
          loadCountedIds(userId),
        ]);
        setCards(fetched);
        setInitialIndex(idx);
        if (profile && !isPremium(profile) && effectiveDailyCount(profile) >= FREE_DAILY_LIMIT) {
          paywallLockedRef.current = true;
          setPaywallOpen(true);
        }
      } catch {}
      setLoading(false);
    })();
  }, [isLoaded, userId]);

  const onViewableChanged = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    viewableItems.forEach((vi) => {
      if (!vi.isViewable) return;
      if (vi.index != null) currentCardIndexRef.current = vi.index;
      const card = vi.item as NewsCard;
      const uid = userIdRef.current;
      if (card?.id && uid) {
        getTokenRef.current({ template: 'supabase' })
          .then((tok) => recordCardSeen(tok, uid, card.id))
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
    const cardId = cardsRef.current[idx]?.id ?? null;

    if (paywallLockedRef.current) {
      // Already-seen (counted) cards are free to browse; only advancing to a
      // new/unseen card triggers the paywall.
      const isSeen = cardId == null || isCountedSync(uid, cardId);
      if (isSeen) { lastSeenIndexRef.current = idx; return; }
      feedRef.current?.scrollToIndex({ index: lastSeenIndexRef.current, animated: true });
      setPaywallOpen(true);
      return;
    }

    lastSeenIndexRef.current = idx;
    // Already-counted cards don't consume the daily allowance again.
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
          keyExtractor={(item) => item.id}
          pagingEnabled
          showsVerticalScrollIndicator={false}
          initialScrollIndex={initialIndex}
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
              <NewsCardComponent card={item} onOpenComments={(id, cb) => { onCommentAddedRef.current = cb; setCommentsCardId(id); }} />
            </View>
          )}
        />
      ) : (
        <View style={[styles.centered, { flex: 1 }]}>
          <Text style={{ color: colors.muted, fontSize: 15 }}>No trending articles</Text>
        </View>
      )}
      <View style={[styles.overlayControls, { top: insets.top + 8 }]} pointerEvents="box-none">
        <TouchableOpacity style={styles.backBtn} onPress={() => router.back()} activeOpacity={0.8}>
          <ArrowLeft size={20} color="#FFFFFF" strokeWidth={2.2} />
        </TouchableOpacity>
        <View style={styles.titlePill}>
          <Text style={styles.titleText}>🔥 Trending</Text>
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
