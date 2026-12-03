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
  const { data } = await client
    .from('card_history')
    .select('news_card_id')
    .eq('user_id', userId);
  return (data ?? []).map((d: any) => d.news_card_id as string);
}

export async function getProfile(
  token: string | null,
  userId: string
): Promise<Profile | null> {
  if (!userId) return null;

  const client = db(token);
  const { data } = await client
    .from('profiles')
    .select('*')
    .eq('user_id', userId)
    .single();

  if (!data) {
    const newProfile: Profile = {
      user_id: userId,
      daily_card_count: 0,
      is_subscribed: false,
      last_reset_at: new Date().toISOString(),
      onboarding_complete: false,
    };
    await client.from('profiles').insert(newProfile);
    return newProfile;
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

  return (data ?? []).map((d: { category: string }) => d.category as Category);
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
export function effectiveDailyCount(
  profile: Pick<Profile, 'daily_card_count' | 'last_reset_at'> | null | undefined
): number {
  if (!profile) return 0;
  const lastReset = profile.last_reset_at ? new Date(profile.last_reset_at) : null;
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
  const lastReset = profile.last_reset_at ? new Date(profile.last_reset_at) : null;
  const sameDay =
    lastReset &&
    lastReset.getFullYear() === now.getFullYear() &&
    lastReset.getMonth() === now.getMonth() &&
    lastReset.getDate() === now.getDate();

  const newCount = sameDay ? profile.daily_card_count + 1 : 1;
  const updates = {
    daily_card_count: newCount,
    last_reset_at: sameDay ? profile.last_reset_at : now.toISOString(),
  };

  await client.from('profiles').update(updates).eq('user_id', userId);
  return { ...profile, ...updates };
}

export async function resetOnboarding(
  token: string | null,
  userId: string
): Promise<void> {
  if (!userId) return;
  const client = db(token);
  await Promise.all([
    client.from('profiles').update({ onboarding_complete: false }).eq('user_id', userId),
    client.from('user_interests').delete().eq('user_id', userId),
  ]);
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

export async function resetDailyLimit(
  token: string | null,
  userId: string
): Promise<void> {
  if (!userId) return;
  const client = db(token);
  await client
    .from('profiles')
    .update({ daily_card_count: 0, last_reset_at: new Date().toISOString() })
    .eq('user_id', userId);
}

export async function seedTestData(
  token: string | null,
  userId: string
): Promise<{ error?: string; message?: string }> {
  if (!userId) return { error: 'Not authenticated' };

  const client = db(token);

  const n1 = generateUUID();
  const n2 = generateUUID();
  const n3 = generateUUID();
  const n4 = generateUUID();
  const now = new Date();

  const newsRows = [
    {
      id: n1,
      category: 'ai',
      headline: 'OpenAI announces next frontier model with unprecedented reasoning',
      body: 'The new model dramatically outperforms predecessors on multi-step logic, coding, and scientific reasoning benchmarks.',
      image_url: null,
      source_name: 'TechCrunch',
      source_url: 'https://techcrunch.com',
      published_at: now.toISOString(),
    },
    {
      id: n2,
      category: 'tech',
      headline: 'Apple Vision Pro 2 unveiled with 40% thinner design and all-day battery',
      body: 'The second generation headset features 4K micro-OLED displays and a completely revamped comfort system.',
      image_url: null,
      source_name: 'The Verge',
      source_url: 'https://theverge.com',
      published_at: new Date(now.getTime() - 3_600_000).toISOString(),
    },
    {
      id: n3,
      category: 'crypto',
      headline: 'Bitcoin surpasses $120,000 as institutional demand hits record levels',
      body: 'Major asset managers reported net inflows of $4.2B into Bitcoin ETFs in a single week.',
      image_url: null,
      source_name: 'CoinDesk',
      source_url: 'https://coindesk.com',
      published_at: new Date(now.getTime() - 7_200_000).toISOString(),
    },
    {
      id: n4,
      category: 'politics',
      headline: '150 nations sign landmark climate treaty with binding 2040 net-zero target',
      body: 'The agreement includes enforcement mechanisms and a $500B fund for developing nations.',
      image_url: null,
      source_name: 'Reuters',
      source_url: 'https://reuters.com',
      published_at: new Date(now.getTime() - 10_800_000).toISOString(),
    },
  ];

  const { error: newsErr } = await client
    .from('news_cards')
    .upsert(newsRows, { onConflict: 'id' });
  if (newsErr) return { error: `News insert failed: ${newsErr.message}` };

  const future30 = new Date(now.getTime() + 30 * 86_400_000).toISOString().split('T')[0];
  const future90 = new Date(now.getTime() + 90 * 86_400_000).toISOString().split('T')[0];
  const future365 = new Date(now.getTime() + 365 * 86_400_000).toISOString().split('T')[0];

  const predRows = [
    {
      id: generateUUID(),
      news_card_id: n1,
      type: 'versus',
      question: 'Which AI lab will ship the most capable model by the end of 2025?',
      option_a: 'OpenAI',
      option_b: 'Anthropic',
      resolution_criteria: 'Based on leading public benchmark scores (MMLU, HumanEval).',
      resolution_source_url: '',
      resolves_at: future30,
      status: 'live',
    },
    {
      id: generateUUID(),
      news_card_id: n2,
      type: 'prediction',
      question: 'Will Apple Vision Pro 2 sell more than 500,000 units in its launch year?',
      option_a: 'Yes',
      option_b: 'No',
      resolution_criteria: 'Based on official Apple figures or credible analyst consensus.',
      resolution_source_url: '',
      resolves_at: future365,
      status: 'live',
    },
    {
      id: generateUUID(),
      news_card_id: n3,
      type: 'opinion',
      question: 'Is Bitcoin hitting $120K a sign of healthy market maturity?',
      option_a: 'Yes — institutions validate it',
      option_b: "No — it's speculative froth",
      resolution_criteria: '',
      resolution_source_url: '',
      resolves_at: future90,
      status: 'live',
    },
  ];

  const { error: predErr } = await client.from('predictions').insert(predRows);
  if (predErr) return { error: `Predictions insert failed: ${predErr.message}` };

  return { message: `Inserted ${newsRows.length} news cards + ${predRows.length} predictions` };
}

function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
