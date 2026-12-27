import { ALL_CATEGORIES, TECH_SUBTOPICS } from '../constants/categories';
import { db } from './supabase';
import { Category, NewsCard, Profile } from '../types';

export interface HistoryItem {
  news_card_id: string;
  seen_at: string;
  user_choice: 'a' | 'b' | null;
  news_cards: {
    headline: string;
    category: string;
    source_name: string;
    source_url: string;
    image_url: string | null;
    predictions: Array<{
      id: string;
      question: string;
      option_a: string;
      option_b: string;
      type: string;
    }> | null;
  } | null;
}

export async function recordCardSeen(
  token: string | null,
  userId: string,
  newsCardId: string
): Promise<void> {
  if (!userId || !newsCardId) return;
  const client = db(token);
  await client
    .from('card_history')
    .upsert(
      { user_id: userId, news_card_id: newsCardId, seen_at: new Date().toISOString() },
      { onConflict: 'user_id,news_card_id' }
    );
}

export async function getCardHistory(
  token: string | null,
  userId: string
): Promise<HistoryItem[]> {
  if (!userId) return [];
  const client = db(token);

  const [{ data: history }, { data: responses }] = await Promise.all([
    client
      .from('card_history')
      .select(`
        news_card_id, seen_at,
        news_cards(
          headline, category, source_name, source_url, image_url,
          predictions(id, question, option_a, option_b, type)
        )
      `)
      .eq('user_id', userId)
      .order('seen_at', { ascending: false })
      .limit(100),
    client
      .from('user_responses')
      .select('prediction_id, choice')
      .eq('user_id', userId),
  ]);

  const choiceMap = new Map<string, 'a' | 'b'>();
  (responses ?? []).forEach((r: any) => choiceMap.set(r.prediction_id, r.choice as 'a' | 'b'));

  return (history ?? []).map((item: any) => {
    const pred = item.news_cards?.predictions?.[0] ?? null;
    return {
      news_card_id: item.news_card_id,
      seen_at: item.seen_at,
      user_choice: pred ? (choiceMap.get(pred.id) ?? null) : null,
      news_cards: item.news_cards
        ? { ...item.news_cards, predictions: item.news_cards.predictions ?? null }
        : null,
    };
  });
}

export async function clearCardHistory(
  token: string | null,
  userId: string
): Promise<void> {
  if (!userId) return;
  const client = db(token);
  await client.from('card_history').delete().eq('user_id', userId);
}

export async function getHistoryCards(
  token: string | null,
  userId: string
): Promise<NewsCard[]> {
  if (!userId) return [];
  const client = db(token);
  const { data: hist } = await client
    .from('card_history')
    .select('news_card_id')
    .eq('user_id', userId)
    .order('seen_at', { ascending: false })
    .limit(100);
  if (!hist || hist.length === 0) return [];
  const ids: string[] = (hist as any[]).map((h) => h.news_card_id);
  const { data: cards } = await client.from('news_cards').select('*').in('id', ids);
  const order = new Map(ids.map((id, i) => [id, i]));
  return ((cards ?? []) as NewsCard[]).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
}

export async function getSeenCardIds(
  token: string | null,
  userId: string
): Promise<string[]> {
  if (!userId) return [];
  const client = db(token);
  // Newest first and bounded: PostgREST silently caps responses at 1,000 rows anyway,
  // and the feed only considers the newest few hundred stories.
  const { data } = await client
    .from('card_history')
    .select('news_card_id')
    .eq('user_id', userId)
    .order('seen_at', { ascending: false })
    .limit(1000);
  return (data ?? []).map((d: any) => d.news_card_id as string);
}

export async function getProfile(
  token: string | null,
  userId: string
): Promise<Profile | null> {
  if (!userId) return null;

  const client = db(token);
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  // A network/RLS error is not "new user": throw so callers show an error instead of
  // sending an existing user back through onboarding.
  if (error) throw error;

  if (!data) {
    // is_subscribed is left to its column default (false): only the RevenueCat webhook
    // may set it.
    const newProfile = {
      user_id: userId,
      daily_card_count: 0,
      last_reset_at: new Date().toISOString(),
      onboarding_complete: false,
    };
    await client.from('profiles').insert(newProfile);
    return { ...newProfile, is_subscribed: false };
  }

  return data as Profile;
}

export async function getInterests(
  token: string | null,
  userId: string
): Promise<Category[]> {
  if (!userId) return [];

  const client = db(token);
  const { data } = await client
    .from('user_interests')
    .select('category')
    .eq('user_id', userId);

  let cats = (data ?? []).map((d: { category: string }) => d.category as Category);

  // "tech" was split into finer topics on 2026-12-24: an account that followed it now
  // follows all of them (saved once, so Curate can change them one by one).
  if (cats.includes('tech')) {
    const add = TECH_SUBTOPICS.filter((c) => !cats.includes(c));
    const { error } = await client
      .from('user_interests')
      .upsert(add.map((category) => ({ user_id: userId, category, weight: 1 })), { onConflict: 'user_id,category' });
    if (!error) {
      await client.from('user_interests').delete().eq('user_id', userId).eq('category', 'tech');
    }
    cats = [...cats.filter((c) => c !== 'tech'), ...add];
  }

  // Retired topics (sports, war, markets, ...) are ignored; callers fall back to the
  // default topics when nothing is left.
  return cats.filter((c) => ALL_CATEGORIES.includes(c));
}

export async function completeOnboarding(
  token: string | null,
  userId: string,
  categories: Category[]
): Promise<{ error?: string }> {
  if (!userId) return { error: 'Not authenticated' };

  const client = db(token);

  const interests = categories.map((category) => ({
    user_id: userId,
    category,
    weight: 1,
  }));

  const { error: interestErr } = await client
    .from('user_interests')
    .upsert(interests, { onConflict: 'user_id,category' });

  if (interestErr) return { error: interestErr.message };

  const { error: profileErr } = await client
    .from('profiles')
    .upsert({ user_id: userId, onboarding_complete: true }, { onConflict: 'user_id' });

  if (profileErr) return { error: profileErr.message };

  return {};
}

export async function updateInterest(
  token: string | null,
  userId: string,
  category: Category,
  action: 'add' | 'remove'
): Promise<{ error?: string }> {
  if (!userId) return { error: 'Not authenticated' };

  const client = db(token);

  if (action === 'remove') {
    const { error } = await client
      .from('user_interests')
      .delete()
      .eq('user_id', userId)
      .eq('category', category);
    if (error) return { error: error.message };
  } else {
    const { error } = await client
      .from('user_interests')
      .upsert({ user_id: userId, category, weight: 1 }, { onConflict: 'user_id,category' });
    if (error) return { error: error.message };
  }

  return {};
}

// Returns the daily card count adjusted for the current day. If the last reset
// was on a previous calendar day, the effective count is 0 — the DB value is
// stale and will be reset on the next increment. Callers must use this (not the
// raw daily_card_count) for paywall gating and display, otherwise a user who
// maxed out on a previous day stays locked and can never trigger the reset.
/** profiles.last_reset_at is a UTC `timestamp` without zone ("2026-12-08T02:00:00").
 * Date() would read that as local time, so mark it as UTC first. */
export function parseUtc(ts: string | null | undefined): Date | null {
  if (!ts) return null;
  const s = String(ts).replace(' ', 'T');
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : s + 'Z');
}

export function effectiveDailyCount(
  profile: Pick<Profile, 'daily_card_count' | 'last_reset_at'> | null | undefined
): number {
  if (!profile) return 0;
  const lastReset = parseUtc(profile.last_reset_at);
  const now = new Date();
  const sameDay =
    !!lastReset &&
    lastReset.getFullYear() === now.getFullYear() &&
    lastReset.getMonth() === now.getMonth() &&
    lastReset.getDate() === now.getDate();
  return sameDay ? profile.daily_card_count : 0;
}

export async function incrementCardCount(
  token: string | null,
  userId: string,
  profile: Profile
): Promise<Profile> {
  if (!userId) return profile;

  const client = db(token);
  const now = new Date();
  const lastReset = parseUtc(profile.last_reset_at);
  const sameDay =
    lastReset &&
    lastReset.getFullYear() === now.getFullYear() &&
    lastReset.getMonth() === now.getMonth() &&
    lastReset.getDate() === now.getDate();

  // Counted on the server (count_card_view), so a modified app can't reset it. The
  // offset makes "today" the user's local day.
  const { data, error } = await client.rpc('count_card_view', {
    p_tz_offset_min: -now.getTimezoneOffset(),
  });
  const row = Array.isArray(data) ? data[0] : data;
  if (!error && row) {
    return { ...profile, daily_card_count: row.daily_card_count, last_reset_at: parseUtc(row.last_reset_at)?.toISOString() ?? null };
  }

  // Fallback while the migration hasn't run: the old client-side update.
  const newCount = sameDay ? profile.daily_card_count + 1 : 1;
  const updates = {
    daily_card_count: newCount,
    last_reset_at: sameDay ? profile.last_reset_at : now.toISOString(),
  };
  await client.from('profiles').update(updates).eq('user_id', userId);
  return { ...profile, ...updates };
}

export async function saveAgeRange(
  token: string | null,
  userId: string,
  ageRange: string
): Promise<void> {
  if (!userId) return;
  await db(token)
    .from('profiles')
    .upsert({ user_id: userId, age_range: ageRange }, { onConflict: 'user_id' });
}

export async function saveReferralSource(
  token: string | null,
  userId: string,
  source: string
): Promise<void> {
  if (!userId) return;
  await db(token)
    .from('profiles')
    .upsert({ user_id: userId, referral_source: source }, { onConflict: 'user_id' });
}

export async function submitFeedback(
  token: string | null,
  userId: string,
  type: string,
  content: string
): Promise<{ error?: string }> {
  if (!userId) return { error: 'Not authenticated' };
  const { error } = await db(token)
    .from('feedback')
    .insert({ user_id: userId, type, content });
  if (error) return { error: error.message };
  return {};
}

/**
 * Delete everything this user owns in Supabase (best effort, one table at a time so a
 * missing table doesn't stop the rest). Called before deleting the Clerk account.
 */
export async function deleteUserData(token: string | null, userId: string): Promise<void> {
  if (!userId) return;
  const client = db(token);
  const tables = [
    'comments', 'likes', 'bookmarks', 'user_responses', 'card_history',
    'user_interests', 'streak_days', 'feedback', 'idea_saves', 'idea_likes', 'profiles',
  ];
  for (const table of tables) {
    try {
      await client.from(table).delete().eq('user_id', userId);
    } catch {}
  }
}

/** Counts for the profile stats row. Head-only count queries: no rows are downloaded. */
export async function getUserStats(
  token: string | null,
  userId: string
): Promise<{ votes: number; read: number }> {
  const client = db(token);
  const [votes, read] = await Promise.all([
    client.from('user_responses').select('*', { count: 'exact', head: true }).eq('user_id', userId),
    client.from('card_history').select('*', { count: 'exact', head: true }).eq('user_id', userId),
  ]);
  return { votes: votes.count ?? 0, read: read.count ?? 0 };
}

/** Pick a username (validated and checked for clashes on the server; also renames the
 * user's past comments). Throws with a readable message. */
export async function setUsername(token: string | null, username: string): Promise<string> {
  const { data, error } = await db(token).rpc('set_username', { p_username: username });
  if (error) throw new Error(error.message || 'Couldn’t save that username.');
  return data as string;
}
