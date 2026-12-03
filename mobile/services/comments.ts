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
