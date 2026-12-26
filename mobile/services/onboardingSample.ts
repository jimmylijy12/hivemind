/**
 * Real content for the signed-out screens: the newest AI/tech story with a photo (shown
 * on the "story" and "tour" steps) and a mix of stories and Ideas for the welcome stack.
 * Everything here is public (no token).
 */
import { db } from './supabase';
import { QUERY_CATEGORIES, NO_OLD_SCIENCE } from '../constants/categories';
import { getAllIdeas } from './ideas';
import { Idea } from '../types';
import { loadDraft } from './onboardingDraft';

export interface OnboardingSample {
  news_card_id: string;
  news_card_headline: string;
  news_card_category: string;
  news_card_source: string;
  news_card_published_at: string;
  image_url: string | null;
  body: string;
}

type Row = { id: string; headline: string; category: string; source_name: string; published_at: string; image_url: string | null; body: string };

function toSample(r: Row): OnboardingSample {
  return {
    news_card_id: r.id,
    news_card_headline: r.headline,
    news_card_category: r.category,
    news_card_source: r.source_name,
    news_card_published_at: r.published_at,
    image_url: r.image_url,
    body: r.body ?? '',
  };
}

let recent: Promise<OnboardingSample[]> | null = null;

/** Newest AI and tech stories that have a photo. */
function recentStories(): Promise<OnboardingSample[]> {
  if (recent) return recent;
  recent = (async () => {
    const { data, error } = await db(null)
      .from('news_cards')
      .select('id, headline, category, source_name, published_at, image_url, body')
      .in('category', QUERY_CATEGORIES)
      .or(NO_OLD_SCIENCE)
      .not('image_url', 'is', null)
      .order('published_at', { ascending: false })
      .limit(40);
    if (error) throw error;
    return ((data ?? []) as Row[]).map(toSample);
  })();
  recent.catch(() => { recent = null; });
  return recent;
}

/** The newest story in the topics picked during onboarding (any topic if none match). */
export async function getOnboardingSample(): Promise<OnboardingSample | null> {
  const [stories, draft] = await Promise.all([recentStories(), loadDraft().catch(() => null)]);
  const picked = new Set<string>(draft?.topics ?? []);
  return stories.find((s) => picked.has(s.news_card_category)) ?? stories[0] ?? null;
}

export type ShowcaseItem =
  | { kind: 'news'; id: string; story: OnboardingSample }
  | { kind: 'idea'; id: string; idea: Idea };

/** Welcome screen stack: today's stories with an Idea after every two. */
export async function getShowcase(limit = 6): Promise<ShowcaseItem[]> {
  const [stories, all] = await Promise.all([recentStories(), getAllIdeas().catch(() => [] as Idea[])]);
  // Best-ranked Ideas with a photo first (the library is already sorted by score).
  const hasPhoto = (i: Idea) => !!(i.cards[0]?.cover ?? i.cards.find((c) => c.image));
  const ideas = [...all.filter(hasPhoto), ...all.filter((i) => !hasPhoto(i))];
  const out: ShowcaseItem[] = [];
  let s = 0, k = 0;
  while (out.length < limit && (s < stories.length || k < ideas.length)) {
    for (let j = 0; j < 2 && s < stories.length && out.length < limit; j++, s++) {
      out.push({ kind: 'news', id: stories[s].news_card_id, story: stories[s] });
    }
    if (k < ideas.length && out.length < limit) { out.push({ kind: 'idea', id: ideas[k].id, idea: ideas[k] }); k++; }
    if (s >= stories.length && k >= ideas.length) break;
  }
  return out;
}
