export interface AskTurn { q: string; a: string }

const FN_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/ask-story`;

/** Ask the ask-story Edge Function a question about one card. Throws with a readable
 * message (including the daily-limit message) on failure. */
export async function askAboutStory(
  token: string | null,
  newsCardId: string,
  question: string,
  history: AskTurn[]
): Promise<{ answer: string; remaining: number }> {
  const res = await fetch(FN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token ?? ''}`,
      apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
    },
    body: JSON.stringify({ newsCardId, question, history }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 404 && !body.error) throw new Error('Ask isn’t set up yet (the ask-story function isn’t deployed).');
    throw new Error(body.message ?? body.error ?? 'Something went wrong.');
  }
  return { answer: body.answer, remaining: body.remaining };
}
