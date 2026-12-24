import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { db } from './supabase';
import { Idea, IdeaKind } from '../types';

export const IDEA_KIND_LABEL: Record<IdeaKind, string> = {
  history: 'Tech history',
  how: 'How it works',
  company: 'Company story',
  idea: 'Big idea',
  people: 'People',
};

export const IDEA_KINDS: IdeaKind[] = ['history', 'how', 'company', 'idea', 'people'];

// '*' so the optional score column is picked up once it exists.
const COLUMNS = '*';

// The whole library is small (tens to a few hundred rows), so it is loaded once per session
// and filtered on the device. Published ideas are public: no token needed.
let cache: { at: number; ideas: Idea[] } | null = null;
const CACHE_MS = 10 * 60 * 1000;

export async function getAllIdeas(token: string | null = null, fresh = false): Promise<Idea[]> {
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.ideas;
  const { data, error } = await db(token)
    .from('ideas')
    .select(COLUMNS)
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .limit(1000);
  if (error) {
    // The table may not exist yet on an older database: behave as an empty library.
    if (cache) return cache.ideas;
    return [];
  }
  // Best known and most interesting first (score from the pipeline), newest breaks ties.
  const ideas = ((data ?? []) as Idea[]).slice().sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  cache = { at: Date.now(), ideas };
  return cache.ideas;
}

export async function getIdea(token: string | null, id: string): Promise<Idea | null> {
  const fromCache = cache?.ideas.find((i) => i.id === id || i.slug === id);
  if (fromCache) return fromCache;
  const column = /^[0-9a-f-]{36}$/i.test(id) ? 'id' : 'slug';
  const { data } = await db(token).from('ideas').select(COLUMNS).eq(column, id).maybeSingle();
  return (data as Idea) ?? null;
}

// ---- Seen ideas (on the device), so the feed keeps showing new ones -------------------

const SEEN_KEY = (uid: string) => `hivemind-ideas-seen-${uid}`;

export async function getSeenIdeaIds(uid: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(SEEN_KEY(uid));
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}

export async function markIdeaSeen(uid: string, id: string): Promise<void> {
  const seen = await getSeenIdeaIds(uid);
  if (seen.has(id)) return;
  seen.add(id);
  await AsyncStorage.setItem(SEEN_KEY(uid), JSON.stringify([...seen].slice(-2000)));
}

/** Ideas for the feed: unseen first (newest first), then seen ones once everything has been
 * read, so the feed never runs dry. */
export async function pickFeedIdeas(token: string | null, uid: string, count: number, exclude: Set<string>): Promise<Idea[]> {
  if (count <= 0) return [];
  const [all, seen] = await Promise.all([getAllIdeas(token), getSeenIdeaIds(uid)]);
  const pool = all.filter((i) => !exclude.has(i.id));
  const unseen = pool.filter((i) => !seen.has(i.id));
  const rest = pool.filter((i) => seen.has(i.id));
  return [...unseen, ...rest].slice(0, count);
}

// ---- Linking news to ideas ----------------------------------------------------------

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().replace(/[^a-z0-9\s'.-]/g, ' ').split(/\s+/).filter(Boolean));
}

/** The idea most related to a news story, by keyword match on its headline and summary.
 * Multi-word keywords must appear as a phrase. Returns null when nothing matches well. */
export function relatedIdea(ideas: Idea[], headline: string, body = ''): Idea | null {
  const text = `${headline} ${body}`.toLowerCase();
  const w = words(text);
  let best: Idea | null = null;
  let bestScore = 0;
  for (const idea of ideas) {
    let score = 0;
    for (const k of idea.keywords) {
      const hit = k.includes(' ') ? text.includes(k) : w.has(k);
      // Headline matches count double: they are what the story is about.
      if (hit) score += headline.toLowerCase().includes(k) ? 2 : 1;
    }
    if (score > bestScore) { best = idea; bestScore = score; }
  }
  return bestScore >= 2 ? best : null;
}

// ---- Saves ----------------------------------------------------------------------------

export async function isIdeaSaved(token: string | null, userId: string, ideaId: string): Promise<boolean> {
  if (!userId) return false;
  const { data } = await db(token).from('idea_saves').select('idea_id').eq('user_id', userId).eq('idea_id', ideaId).maybeSingle();
  return !!data;
}

export async function saveIdea(token: string | null, userId: string, ideaId: string): Promise<void> {
  if (!userId) return;
  const { error } = await db(token)
    .from('idea_saves')
    .upsert({ user_id: userId, idea_id: ideaId }, { onConflict: 'user_id,idea_id', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

export async function unsaveIdea(token: string | null, userId: string, ideaId: string): Promise<void> {
  if (!userId) return;
  const { error } = await db(token).from('idea_saves').delete().eq('user_id', userId).eq('idea_id', ideaId);
  if (error) throw new Error(error.message);
}

export async function getSavedIdeas(token: string | null, userId: string): Promise<Idea[]> {
  if (!userId) return [];
  const { data } = await db(token)
    .from('idea_saves')
    .select(`created_at, ideas(${COLUMNS})`)
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  return ((data ?? []) as any[]).map((r) => r.ideas).filter(Boolean) as Idea[];
}

// ---- Hook for news cards ------------------------------------------------------------


/** The idea related to a story, if any (loads the cached library once). */
export function useRelatedIdea(headline: string, body: string): Idea | null {
  const [idea, setIdea] = useState<Idea | null>(() => (cache ? relatedIdea(cache.ideas, headline, body) : null));
  useEffect(() => {
    let live = true;
    getAllIdeas().then((all) => { if (live) setIdea(relatedIdea(all, headline, body)); }).catch(() => {});
    return () => { live = false; };
  }, [headline, body]);
  return idea;
}
