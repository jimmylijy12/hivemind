import { db } from './supabase';

type Client = ReturnType<typeof db>;

/**
 * Vote and like totals via the vote_counts()/like_counts() database functions, which
 * return only numbers, never who voted or liked. Falls back to counting rows directly if
 * the functions don't exist yet (migration not run), so the app works either way.
 */
export async function voteCounts(client: Client, predictionIds: string[]): Promise<Map<string, { a: number; b: number }>> {
  const out = new Map<string, { a: number; b: number }>();
  if (predictionIds.length === 0) return out;
  const { data, error } = await client.rpc('vote_counts', { p_ids: predictionIds });
  if (!error) {
    (data ?? []).forEach((r: any) => out.set(r.prediction_id, { a: Number(r.a), b: Number(r.b) }));
    return out;
  }
  const { data: rows } = await client.from('user_responses').select('prediction_id, choice').in('prediction_id', predictionIds);
  (rows ?? []).forEach((r: any) => {
    const c = out.get(r.prediction_id) ?? { a: 0, b: 0 };
    if (r.choice === 'a') c.a++; else c.b++;
    out.set(r.prediction_id, c);
  });
  return out;
}

export async function likeCounts(client: Client, newsIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (newsIds.length === 0) return out;
  const { data, error } = await client.rpc('like_counts', { p_ids: newsIds });
  if (!error) {
    (data ?? []).forEach((r: any) => out.set(r.news_card_id, Number(r.likes)));
    return out;
  }
  const { data: rows } = await client.from('likes').select('news_card_id').in('news_card_id', newsIds);
  (rows ?? []).forEach((r: any) => out.set(r.news_card_id, (out.get(r.news_card_id) ?? 0) + 1));
  return out;
}
