import { db } from './supabase';

// Likes on Ideas (table idea_likes, migration 20261227000000_idea_likes.sql).
// Rows are owner-only; totals come from the idea_like_counts() function.

export async function getIdeaLikeCount(ideaId: string): Promise<number> {
  const { data, error } = await db(null).rpc('idea_like_counts', { p_ids: [ideaId] });
  if (error) return 0; // migration not run yet: show no count rather than fail
  return Number((data ?? [])[0]?.likes ?? 0);
}

export async function isIdeaLiked(token: string | null, userId: string, ideaId: string): Promise<boolean> {
  if (!userId) return false;
  const { data } = await db(token)
    .from('idea_likes')
    .select('idea_id')
    .eq('user_id', userId)
    .eq('idea_id', ideaId)
    .maybeSingle();
  return !!data;
}

export async function likeIdea(token: string | null, userId: string, ideaId: string): Promise<void> {
  const { error } = await db(token)
    .from('idea_likes')
    .upsert({ user_id: userId, idea_id: ideaId }, { onConflict: 'user_id,idea_id' });
  if (error) throw new Error(error.message);
}

export async function unlikeIdea(token: string | null, userId: string, ideaId: string): Promise<void> {
  const { error } = await db(token).from('idea_likes').delete().eq('user_id', userId).eq('idea_id', ideaId);
  if (error) throw new Error(error.message);
}
