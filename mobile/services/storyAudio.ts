/** Client for the story-audio Edge Function (OpenAI narration, cached per story). */

export type NarrationStyle = 'energetic' | 'calm' | 'hype';

const FN_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/story-audio`;

// Same story + voice + style → same URL for the life of the app session.
const cache = new Map<string, Promise<string>>();

export function narrationUrl(
  getToken: () => Promise<string | null>,
  req: { newsCardId?: string; kind?: 'intro' | 'outro'; voice: string; style: NarrationStyle },
): Promise<string> {
  const key = `${req.style}/${req.voice}/${req.newsCardId ?? req.kind}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const p = (async () => {
    const token = await getToken();
    const res = await fetch(FN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token ?? ''}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '',
      },
      body: JSON.stringify(req),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body.url) {
      if (res.status === 404 && !body.error) throw new Error('Narration isn’t set up yet.');
      throw Object.assign(new Error(body.error ?? 'Narration unavailable.'), { code: body.code });
    }
    return body.url as string;
  })();
  cache.set(key, p);
  p.catch(() => cache.delete(key)); // let a later attempt retry
  return p;
}
