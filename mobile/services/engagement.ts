import { useCallback, useEffect, useState } from 'react';
import { db } from './supabase';
import { likeCounts } from './counts';
import { addLike, removeLike, getLikeCount, checkLike } from './likes';
import { addBookmark, removeBookmark, checkBookmark } from './bookmarks';
import { getCommentCount } from './comments';
import { FeedCard } from '../types';

/**
 * Per-card engagement (likes, comments, bookmarks, the user's own vote) used to be fetched
 * by every card on mount: ~6 requests per card, and FlatList mounts many cards at once.
 * Feeds now prefetch it for a whole batch in 4 queries and cards read from this cache,
 * falling back to per-card requests only for cards that weren't prefetched.
 */

export interface Engagement {
  likeCount: number;
  liked: boolean;
  bookmarked: boolean;
  commentCount: number;
}

const engagementCache = new Map<string, Engagement>();
/** prediction id -> the user's own choice (null = not voted). */
const voteCache = new Map<string, 'a' | 'b' | null>();
const subscribers = new Map<string, Set<(e: Engagement) => void>>();

const ROW_LIMIT = 10000;

function publish(newsId: string, e: Engagement) {
  engagementCache.set(newsId, e);
  subscribers.get(newsId)?.forEach((fn) => fn(e));
}

export function newsIdsOf(cards: FeedCard[]): string[] {
  return cards.flatMap((c) =>
    c.type === 'combined' ? [c.data.news.id] : c.type === 'news' ? [c.data.id] : []
  );
}

export function predictionIdsOf(cards: FeedCard[]): string[] {
  return cards.flatMap((c) => (c.type === 'combined' ? [c.data.prediction.id] : []));
}

export async function prefetchEngagement(
  token: string | null,
  userId: string | null | undefined,
  cards: FeedCard[]
): Promise<void> {
  const newsIds = newsIdsOf(cards).filter((id) => !engagementCache.has(id));
  const predIds = predictionIdsOf(cards).filter((id) => !voteCache.has(id));
  if (newsIds.length === 0 && predIds.length === 0) return;
  const client = db(token);

  try {
    const [likeTotals, myLikes, comments, bookmarks, votes] = await Promise.all([
      likeCounts(client, newsIds),
      newsIds.length && userId
        ? client.from('likes').select('news_card_id').eq('user_id', userId).in('news_card_id', newsIds)
        : Promise.resolve({ data: [], error: null }),
      newsIds.length
        ? client.from('comments').select('news_card_id').in('news_card_id', newsIds).limit(ROW_LIMIT)
        : Promise.resolve({ data: [], error: null }),
      newsIds.length && userId
        ? client.from('bookmarks').select('news_card_id').eq('user_id', userId).in('news_card_id', newsIds)
        : Promise.resolve({ data: [], error: null }),
      predIds.length && userId
        ? client.from('user_responses').select('prediction_id, choice').eq('user_id', userId).in('prediction_id', predIds)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (!myLikes.error && !comments.error && !bookmarks.error) {
      const likeCount = likeTotals;
      const liked = new Set((myLikes.data ?? []).map((r: any) => r.news_card_id as string));
      const commentCount = new Map<string, number>();
      (comments.data ?? []).forEach((r: any) =>
        commentCount.set(r.news_card_id, (commentCount.get(r.news_card_id) ?? 0) + 1));
      const bookmarked = new Set((bookmarks.data ?? []).map((r: any) => r.news_card_id as string));
      newsIds.forEach((id) => {
        if (engagementCache.has(id)) return; // a card already fetched/changed it
        publish(id, {
          likeCount: likeCount.get(id) ?? 0,
          liked: liked.has(id),
          bookmarked: bookmarked.has(id),
          commentCount: commentCount.get(id) ?? 0,
        });
      });
    }
    if (!votes.error && userId) {
      const chosen = new Map((votes.data ?? []).map((r: any) => [r.prediction_id, r.choice]));
      predIds.forEach((id) => voteCache.set(id, (chosen.get(id) as 'a' | 'b') ?? null));
    }
  } catch {
    // Cards fall back to fetching their own data.
  }
}

/** The user's cached vote: undefined = unknown (fetch it), null = not voted. */
export function cachedVote(predictionId: string): 'a' | 'b' | null | undefined {
  return voteCache.get(predictionId);
}

export function rememberVote(predictionId: string, choice: 'a' | 'b') {
  voteCache.set(predictionId, choice);
}

/** Forget cached engagement (e.g. on sign-out) so another account doesn't see it. */
export function clearEngagementCache() {
  engagementCache.clear();
  voteCache.clear();
}

const EMPTY: Engagement = { likeCount: 0, liked: false, bookmarked: false, commentCount: 0 };

export function useCardEngagement(
  newsId: string,
  userId: string | null | undefined,
  getToken: (opts: { template: string }) => Promise<string | null>
) {
  const [state, setState] = useState<Engagement>(() => engagementCache.get(newsId) ?? EMPTY);

  useEffect(() => {
    const set = subscribers.get(newsId) ?? new Set();
    set.add(setState);
    subscribers.set(newsId, set);

    const cached = engagementCache.get(newsId);
    if (cached) {
      setState(cached);
    } else {
      // Not prefetched (e.g. a card opened from Saved): fetch just this card.
      let cancelled = false;
      (async () => {
        try {
          const tok = userId ? await getToken({ template: 'supabase' }) : null;
          const [likeCount, commentCount, liked, bookmarked] = await Promise.all([
            getLikeCount(newsId),
            getCommentCount(null, newsId),
            userId ? checkLike(tok, userId, newsId) : Promise.resolve(false),
            userId ? checkBookmark(tok, userId, newsId) : Promise.resolve(false),
          ]);
          if (!cancelled && !engagementCache.has(newsId)) {
            publish(newsId, { likeCount, commentCount, liked, bookmarked });
          }
        } catch {}
      })();
      return () => { cancelled = true; set.delete(setState); };
    }
    return () => { set.delete(setState); };
  }, [newsId, userId]);

  const update = useCallback((patch: Partial<Engagement>) => {
    publish(newsId, { ...(engagementCache.get(newsId) ?? EMPTY), ...patch });
  }, [newsId]);

  const toggleLike = useCallback(async () => {
    if (!userId) return;
    const prev = engagementCache.get(newsId) ?? EMPTY;
    const next = !prev.liked;
    update({ liked: next, likeCount: Math.max(0, prev.likeCount + (next ? 1 : -1)) });
    try {
      const tok = await getToken({ template: 'supabase' });
      if (next) await addLike(tok, userId, newsId);
      else await removeLike(tok, userId, newsId);
    } catch {
      update({ liked: prev.liked, likeCount: prev.likeCount });
    }
  }, [newsId, userId, getToken, update]);

  /** Double-tap: only ever likes (never un-likes), like Instagram/TikTok. */
  const like = useCallback(async () => {
    if (!(engagementCache.get(newsId) ?? EMPTY).liked) await toggleLike();
  }, [newsId, toggleLike]);

  const toggleBookmark = useCallback(async () => {
    if (!userId) return;
    const prev = engagementCache.get(newsId) ?? EMPTY;
    const next = !prev.bookmarked;
    update({ bookmarked: next });
    try {
      const tok = await getToken({ template: 'supabase' });
      if (next) await addBookmark(tok, userId, newsId);
      else await removeBookmark(tok, userId, newsId);
    } catch {
      update({ bookmarked: prev.bookmarked });
    }
  }, [newsId, userId, getToken, update]);

  const commentAdded = useCallback(() => {
    const prev = engagementCache.get(newsId) ?? EMPTY;
    update({ commentCount: prev.commentCount + 1 });
  }, [newsId, update]);

  return { ...state, toggleLike, like, toggleBookmark, commentAdded };
}
