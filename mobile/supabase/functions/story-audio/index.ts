// AI narration for "Today in 5" (OpenAI gpt-4o-mini-tts).
//
// POST { newsCardId } or { kind: 'intro' | 'outro' }, plus { voice, style }
//   → { url }  public MP3 in the `briefing-audio` bucket
//
// Each story is narrated once per voice + style and cached; later requests return the
// cached file without calling OpenAI. Only news text is sent to OpenAI (no user data).
//
// Deploy:   supabase functions deploy story-audio --no-verify-jwt
// Secrets:  supabase secrets set OPENAI_API_KEY=sk-...
//
// --no-verify-jwt because the app sends Clerk tokens; like ask-story, the function checks
// the token by reading the caller's profile with it (PostgREST verifies the signature).
//
// Cost: ~$0.015 per minute of speech; a story (~45 s) is about a cent, paid once.
// Free accounts get the default narrator (marin, energetic); other voices and styles are
// Premium (profiles.is_subscribed, written by the RevenueCat webhook).
// Abuse guard: only recent stories, fixed voices/styles, and at most
// NEW_PER_USER_PER_DAY fresh narrations per account per day (cached plays are free).

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');

const BUCKET = 'briefing-audio';
const MODEL = 'gpt-4o-mini-tts';
const NEW_PER_USER_PER_DAY = 40;
const MAX_STORY_AGE_DAYS = 7;
const MAX_CHARS = 3000; // model input cap is 2,000 tokens; summaries are ~600 chars

const DEFAULT_VOICE = 'marin';
const DEFAULT_STYLE = 'energetic';
export const VOICES = ['marin', 'cedar', 'coral', 'nova', 'shimmer', 'sage', 'alloy', 'ash', 'ballad', 'echo', 'fable', 'onyx', 'verse'];

// Delivery instructions (gpt-4o-mini-tts follows a natural-language style prompt).
const STYLES: Record<string, string> = {
  energetic:
    'You narrate news for a short-form social video feed. Upbeat, confident and warm, with a slight smile in the voice. ' +
    'Brisk but always clear. Hook the listener on the headline, then keep momentum: crisp phrasing, natural pauses between ' +
    'ideas, light emphasis on names, numbers and the key twist. Sound like a real person talking to a friend, not a newsreader. ' +
    'If the story involves death, disaster, violence or tragedy, drop the energy and speak with calm respect.',
  hype:
    'You are a fast, funny, high-energy narrator for viral short-form videos. Quick pace, playful and expressive, ' +
    'big reactions in your tone, punchy comedic timing, a grin you can hear, little dramatic pauses before the twist, ' +
    'rising excitement on surprising numbers. Read the words exactly as written; only the delivery is playful. ' +
    'If the story involves death, disaster, violence or tragedy, drop the jokes completely and speak with calm respect.',
  calm:
    'You are a calm, warm public-radio host reading a morning news briefing. Unhurried, steady pace, clear diction, ' +
    'gentle emphasis on key facts, and a short natural pause between sentences. Friendly and reassuring, never dramatic.',
};

const INTRO = 'Here’s your HiveMind briefing. Five stories, about five minutes.';
const OUTRO = 'That’s your briefing. See you tomorrow.';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function caller(req: Request): Promise<{ id: string; premium: boolean } | null> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return null;
  let sub = '';
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    sub = String(JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))).sub ?? '');
  } catch { return null; }
  if (!sub) return null;
  const asUser = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  const { data, error } = await asUser.from('profiles').select('user_id, is_subscribed').eq('user_id', sub).maybeSingle();
  return error || !data?.user_id ? null : { id: sub, premium: !!data.is_subscribed };
}

serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  if (!OPENAI_API_KEY) return json({ error: 'Narration isn’t set up yet (OPENAI_API_KEY missing).' }, 503);

  const me = await caller(req);
  if (!me) return json({ error: 'Not signed in' }, 401);
  const userId = me.id;

  let body: { newsCardId?: string; kind?: string; voice?: string; style?: string };
  try { body = await req.json(); } catch { return json({ error: 'Bad JSON' }, 400); }
  const voice = VOICES.includes(body.voice ?? '') ? body.voice! : DEFAULT_VOICE;
  const style = STYLES[body.style ?? ''] ? body.style! : DEFAULT_STYLE;
  if (!me.premium && (voice !== DEFAULT_VOICE || style !== DEFAULT_STYLE)) {
    return json({ error: 'Choosing a narrator is part of Premium.', code: 'premium' }, 403);
  }

  // What to narrate, and where it's cached.
  let text: string;
  let key: string;
  let cardId: string | null = null;
  if (body.kind === 'intro' || body.kind === 'outro') {
    text = body.kind === 'intro' ? INTRO : OUTRO;
    key = `_${body.kind}`;
  } else {
    if (!body.newsCardId || !/^[0-9a-f-]{36}$/i.test(body.newsCardId)) return json({ error: 'newsCardId required' }, 400);
    cardId = body.newsCardId;
    key = cardId;
    text = '';
  }
  const path = `${style}/${voice}/${key}.mp3`;
  const url = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

  // Cached already?
  const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
  if (head?.ok) return json({ url, cached: true });

  if (cardId) {
    const { data: card } = await admin
      .from('news_cards').select('headline, body, published_at').eq('id', cardId).maybeSingle();
    if (!card) return json({ error: 'Story not found' }, 404);
    const age = Date.now() - new Date(card.published_at + (String(card.published_at).endsWith('Z') ? '' : 'Z')).getTime();
    if (age > MAX_STORY_AGE_DAYS * 86400e3) return json({ error: 'Only recent stories can be narrated' }, 400);
    text = `${card.headline}.\n\n${card.body}`.slice(0, MAX_CHARS);
  }

  // Per-account cap on fresh (paid) narrations.
  const since = new Date(Date.now() - 86400e3).toISOString();
  const { count } = await admin
    .from('audio_generations').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).gte('created_at', since);
  if ((count ?? 0) >= NEW_PER_USER_PER_DAY) {
    return json({ error: 'Daily narration limit reached. The phone voice still works.' }, 429);
  }

  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, voice, input: text, instructions: STYLES[style], response_format: 'mp3' }),
  });
  if (!res.ok) {
    console.error('openai tts failed', res.status, await res.text().catch(() => ''));
    return json({ error: 'Narration failed. Try again or use the phone voice.' }, 502);
  }
  const audio = new Uint8Array(await res.arrayBuffer());

  const { error: upErr } = await admin.storage.from(BUCKET).upload(path, audio, {
    contentType: 'audio/mpeg',
    cacheControl: '31536000',
    upsert: true,
  });
  if (upErr) {
    console.error('upload failed', upErr.message);
    return json({ error: 'Couldn’t save the narration' }, 500);
  }
  await admin.from('audio_generations').insert({ user_id: userId, news_card_id: cardId, voice: `${style}/${voice}`, chars: text.length });
  return json({ url, cached: false });
});
