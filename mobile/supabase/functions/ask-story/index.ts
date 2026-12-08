// "Ask about this story": answers a reader's question about one news card.
//
// Deploy:   supabase functions deploy ask-story --no-verify-jwt
// Secrets:  supabase secrets set ANTHROPIC_API_KEY=...   (SUPABASE_URL / SERVICE_ROLE_KEY / ANON_KEY are built in)
//
// --no-verify-jwt because the app sends Clerk-issued tokens; the function checks them
// itself: PostgREST validates the token's signature when the function reads the
// caller's profile with it.
//
// Model: Claude Haiku 5.5 ($0.10 / $0.50 per million tokens), thinking off, effort low.
// A typical question costs a few hundredths of a cent.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import Anthropic from 'npm:@anthropic-ai/sdk';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY

const MODEL = 'claude-haiku-5-5';
const FREE_PER_DAY = 5;
const PREMIUM_PER_DAY = 50;
const MAX_QUESTION_CHARS = 300;
const ARTICLE_CHARS = 8000;

const SYSTEM = `You answer readers' questions about one news story inside a news app.

Rules:
- Base the answer on the story text provided. If the answer isn't there, say so plainly, then (if useful) give brief general background clearly marked as background, not as part of the story.
- Never invent facts, numbers, quotes or names.
- Be neutral on contested political questions: describe the positions, don't take one.
- 2-5 short sentences, plain language, no headings or bullet lists. No preamble like "Great question".`;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Visible text of the original article (best effort, short timeout). */
async function articleText(url: string): Promise<string> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HiveMindBot/1.0; news aggregator)' },
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return '';
    const html = await res.text();
    const paras = [...html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
      .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim())
      .filter((t) => t.length > 60);
    return paras.join('\n').slice(0, ARTICLE_CHARS);
  } catch {
    return '';
  }
}

serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  // 1. Who is asking?
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Not signed in' }, 401);
  const asUser = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false },
  });
  // The user id comes from the token; PostgREST checks the token's signature and rejects
  // the query if it's invalid or expired, so the id can be trusted once this succeeds.
  let sub = '';
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
    sub = String(payload.sub ?? '');
  } catch { /* malformed */ }
  if (!sub) return json({ error: 'Not signed in' }, 401);
  const { data: me, error: authError } = await asUser
    .from('profiles').select('user_id, is_subscribed').eq('user_id', sub).maybeSingle();
  if (authError || !me?.user_id) return json({ error: 'Not signed in' }, 401);

  // 2. Input.
  let body: { newsCardId?: string; question?: string; history?: { q: string; a: string }[] };
  try { body = await req.json(); } catch { return json({ error: 'Bad JSON' }, 400); }
  const question = (body.question ?? '').trim().slice(0, MAX_QUESTION_CHARS);
  if (!body.newsCardId || question.length < 3) return json({ error: 'Missing question' }, 400);

  // 3. Daily limit.
  const limit = me.is_subscribed ? PREMIUM_PER_DAY : FREE_PER_DAY;
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const { count } = await admin
    .from('story_questions')
    .select('*', { count: 'exact', head: true })
    .eq('user_id', me.user_id)
    .gte('created_at', since);
  if ((count ?? 0) >= limit) {
    return json({ error: 'limit', message: `You've asked ${limit} questions today. More tomorrow${me.is_subscribed ? '' : ', or go Premium for 50 a day'}.`, remaining: 0 }, 429);
  }

  // 4. The story.
  const { data: card } = await admin
    .from('news_cards')
    .select('headline, body, source_name, source_url, published_at')
    .eq('id', body.newsCardId)
    .maybeSingle();
  if (!card) return json({ error: 'Story not found' }, 404);
  const fullText = await articleText(card.source_url);

  const story = [
    `Headline: ${card.headline}`,
    `Source: ${card.source_name} (${card.published_at?.slice(0, 10)})`,
    `Summary: ${card.body}`,
    fullText ? `Article text:\n${fullText}` : 'Article text: (unavailable; use the summary)',
  ].join('\n');

  // Short follow-up context: the last few Q&As in this sheet.
  const messages: Anthropic.MessageParam[] = [];
  for (const turn of (body.history ?? []).slice(-3)) {
    messages.push({ role: 'user', content: turn.q.slice(0, MAX_QUESTION_CHARS) });
    messages.push({ role: 'assistant', content: turn.a.slice(0, 1200) });
  }
  messages.push({ role: 'user', content: question });

  // 5. Ask Claude. The story goes in the system prompt so follow-ups reuse it.
  let answer = '';
  try {
    const msg = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 500,
      system: [{ type: 'text', text: SYSTEM }, { type: 'text', text: story }],
      messages,
      thinking: { type: 'disabled' },
      output_config: { effort: 'low' },
    } as any);
    if (msg.stop_reason === 'refusal') {
      answer = "I can't help with that question about this story.";
    } else {
      answer = msg.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
    }
  } catch (e) {
    console.error('Claude error', e);
    return json({ error: 'Something went wrong. Try again in a moment.' }, 502);
  }

  await admin.from('story_questions').insert({
    user_id: me.user_id,
    news_card_id: body.newsCardId,
    question,
    answer,
  });

  return json({ answer, remaining: Math.max(0, limit - (count ?? 0) - 1) });
});
