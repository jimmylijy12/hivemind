/**
 * The story shown during onboarding: the most-voted live poll in the user's topics
 * (any topic if none has one), with its news card. Fetched once and shared by the
 * "story" and "poll" steps so both show the same article.
 */
import { db } from './supabase';
import { getLivePredictions, LivePrediction } from './predictions';
import { loadDraft } from './onboardingDraft';

export type OnboardingSample = LivePrediction & {
  image_url: string | null;
  body: string;
};

let pending: Promise<OnboardingSample | null> | null = null;
let forTopics = '';

export function getOnboardingSample(): Promise<OnboardingSample | null> {
  const p = (async () => {
    const draft = await loadDraft();
    const key = (draft?.topics ?? []).slice().sort().join(',');
    if (pending && key === forTopics) return pending;
    forTopics = key;
    pending = (async () => {
      const all = await getLivePredictions(null, null);
      const topics = new Set<string>(draft?.topics ?? []);
      const pick = all.find((x) => topics.has(x.news_card_category)) ?? all[0];
      if (!pick) return null;
      const { data } = await db(null)
        .from('news_cards').select('image_url, body').eq('id', pick.news_card_id).maybeSingle();
      return { ...pick, image_url: data?.image_url ?? null, body: data?.body ?? '' };
    })();
    pending.catch(() => { pending = null; });
    return pending;
  })();
  return p;
}

export type ShowcaseItem = OnboardingSample;

let showcase: Promise<ShowcaseItem[]> | null = null;

/** Today's most-voted live polls that have a photo, for the welcome screen. */
export function getShowcase(limit = 6): Promise<ShowcaseItem[]> {
  if (showcase) return showcase;
  showcase = (async () => {
    const all = await getLivePredictions(null, null);
    const top = all.slice(0, 30);
    if (top.length === 0) return [];
    const { data } = await db(null)
      .from('news_cards').select('id, image_url, body')
      .in('id', top.map((p) => p.news_card_id))
      .not('image_url', 'is', null);
    const byId = new Map((data ?? []).map((c: any) => [c.id, c]));
    const seenCats = new Set<string>();
    const out: ShowcaseItem[] = [];
    // Prefer the core topics (AI, tech, markets, crypto) across a mix of topics, then any
    // core-topic poll, then World stories.
    for (const pass of [0, 1, 2]) {
      for (const p of top) {
        const c = byId.get(p.news_card_id);
        if (!c || out.some((o) => o.id === p.id)) continue;
        if (pass < 2 && p.news_card_category === 'politics') continue;
        if (pass === 0 && seenCats.has(p.news_card_category)) continue;
        seenCats.add(p.news_card_category);
        out.push({ ...p, image_url: c.image_url, body: c.body ?? '' });
        if (out.length >= limit) return out;
      }
    }
    return out;
  })();
  showcase.catch(() => { showcase = null; });
  return showcase;
}
