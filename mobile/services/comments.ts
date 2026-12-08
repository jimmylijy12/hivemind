import { db } from './supabase';

export interface Comment {
  id: string;
  user_id: string;
  username: string;
  content: string;
  created_at: string;
}

export async function fetchComments(
  token: string | null,
  cardId: string
): Promise<Comment[]> {
  const { data } = await db(token)
    .from('comments')
    .select('id, user_id, username, content, created_at')
    .eq('news_card_id', cardId)
    .order('created_at', { ascending: false })
    .limit(100);
  return (data ?? []) as Comment[];
}

export async function addComment(
  token: string | null,
  userId: string,
  username: string,
  cardId: string,
  content: string
): Promise<Comment | null> {
  const { data, error } = await db(token)
    .from('comments')
    .insert({ news_card_id: cardId, user_id: userId, username, content })
    .select('id, user_id, username, content, created_at')
    .single();
  if (error) return null;
  return data as Comment;
}

export async function getCommentCount(
  token: string | null,
  cardId: string
): Promise<number> {
  const { count } = await db(token)
    .from('comments')
    .select('*', { count: 'exact', head: true })
    .eq('news_card_id', cardId);
  return count ?? 0;
}

export async function deleteComment(token: string | null, userId: string, commentId: string): Promise<boolean> {
  const { error } = await db(token).from('comments').delete().eq('id', commentId).eq('user_id', userId);
  return !error;
}

/**
 * Report a comment (App Store Guideline 1.2). Stored in the existing `feedback` table
 * with type "report" so it works without a schema change; review these within 24 hours.
 */
export async function reportComment(
  token: string | null,
  reporterId: string,
  comment: Comment,
  cardId: string,
  reason: string
): Promise<boolean> {
  const { error } = await db(token).from('feedback').insert({
    user_id: reporterId,
    type: 'report',
    content: JSON.stringify({
      reason,
      comment_id: comment.id,
      news_card_id: cardId,
      reported_user_id: comment.user_id,
      reported_username: comment.username,
      text: comment.content,
    }),
  });
  return !error;
}

// Minimal objectionable-content filter (Guideline 1.2 requires "a method for filtering
// objectionable material"). Extend this list or replace it with a server-side check.
const BLOCKED_TERMS = [
  'fuck', 'cunt', 'nigger', 'nigga', 'faggot', 'retard', 'kys', 'kill yourself', 'rape',
];

export function containsObjectionable(text: string): boolean {
  const normalized = text.toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ');
  return BLOCKED_TERMS.some((t) => new RegExp(`(^|\\s)${t}`).test(normalized));
}
