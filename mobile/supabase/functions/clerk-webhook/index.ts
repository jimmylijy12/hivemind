// Clerk → Supabase user sync.
//
// Clerk calls this on user.created / user.updated / user.deleted (Dashboard → Webhooks).
// It stores each user's username in profiles.username (which the app can't change), so
// comments always show the real username, and deletes a user's data when their Clerk
// account is deleted.
//
// Deploy:   supabase functions deploy clerk-webhook --no-verify-jwt
// Secrets:  CLERK_WEBHOOK_SECRET  (Clerk → Webhooks → endpoint → Signing secret, "whsec_…")
//           CLERK_SECRET_KEY      (only for the one-off backfill below; Clerk → API keys)
//
// Backfill existing users once (server key only):
//   POST /functions/v1/clerk-webhook?backfill=1   Authorization: Bearer <service role key>

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(Deno.env.get('SUPABASE_URL')!, SERVICE_KEY);
const WEBHOOK_SECRET = Deno.env.get('CLERK_WEBHOOK_SECRET');
const CLERK_SECRET_KEY = Deno.env.get('CLERK_SECRET_KEY');

// Tables holding a user's data, deleted on user.deleted (same list as the app's
// deleteUserData, so deletion also happens if the app never got the chance).
const USER_TABLES = [
  'comments', 'likes', 'bookmarks', 'user_responses', 'card_history',
  'user_interests', 'streak_days', 'feedback', 'story_questions', 'idea_saves', 'idea_likes',
  'profiles',
];

const text = (body: string, status = 200) => new Response(body, { status });

function b64ToBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

/** Verify a Svix-signed request (Clerk uses Svix). Rejects bad signatures and anything
 * older than 5 minutes (replay protection). */
async function verifySvix(req: Request, body: string): Promise<boolean> {
  if (!WEBHOOK_SECRET) return false;
  const id = req.headers.get('svix-id');
  const ts = req.headers.get('svix-timestamp');
  const sigHeader = req.headers.get('svix-signature');
  if (!id || !ts || !sigHeader) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    b64ToBytes(WEBHOOK_SECRET.replace(/^whsec_/, '')),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  const expected = btoa(String.fromCharCode(...mac));
  // Header holds space-separated "v1,<base64>" entries (several during secret rotation).
  return sigHeader.split(' ').some((part) => {
    const [, sig] = part.split(',');
    if (!sig || sig.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < sig.length; i++) diff |= sig.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
  });
}

/** Same fallback chain the app uses (username → first name → user_xxxxx), so every user
 * gets a server-owned name and nothing changes visually. */
function displayName(u: any): string {
  const name = u.username || u.first_name || `user_${String(u.id).slice(-5)}`;
  return String(name).slice(0, 40);
}

/** Set the default profiles.username, creating the profile row if the app hasn't yet.
 * A username the user picked in the app (username_custom) is never overwritten. */
async function syncUsername(userId: string, username: string) {
  const { data: row } = await admin.from('profiles').select('username_custom').eq('user_id', userId).maybeSingle();
  if (!row) {
    await admin.from('profiles').insert({ user_id: userId, username });
  } else if (row.username_custom) {
    return;
  } else {
    await admin.from('profiles').update({ username }).eq('user_id', userId);
  }
  // Comments store the name at posting time; keep old comments in step with a rename.
  const { error } = await admin.from('comments').update({ username }).eq('user_id', userId).neq('username', username);
  if (error) console.error(`comment rename failed for ${userId}:`, error.message);
}

async function deleteUser(userId: string) {
  for (const t of USER_TABLES) {
    const { error } = await admin.from(t).delete().eq('user_id', userId);
    if (error) console.error(`delete ${t} failed for ${userId}:`, error.message);
  }
}

/** True if the bearer token is a service-role key (legacy JWT or new secret key): only
 * the service role can see rows in processed_links (RLS hides them from everyone else). */
async function isServiceKey(req: Request): Promise<boolean> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return false;
  if (token === SERVICE_KEY) return true;
  const probe = createClient(Deno.env.get('SUPABASE_URL')!, token, { auth: { persistSession: false } });
  const { count, error } = await probe.from('processed_links').select('*', { count: 'exact', head: true });
  return !error && (count ?? 0) > 0;
}

/** One-off: copy usernames for every existing Clerk user. */
async function backfill(): Promise<Response> {
  if (!CLERK_SECRET_KEY) return text('CLERK_SECRET_KEY not set', 500);
  let offset = 0;
  let synced = 0;
  for (;;) {
    const res = await fetch(`https://api.clerk.com/v1/users?limit=100&offset=${offset}&order_by=created_at`, {
      headers: { Authorization: `Bearer ${CLERK_SECRET_KEY}` },
    });
    if (!res.ok) return text(`Clerk API error ${res.status}`, 502);
    const users = await res.json();
    if (!Array.isArray(users) || users.length === 0) break;
    for (const u of users) {
      await syncUsername(u.id, displayName(u));
      synced++;
    }
    if (users.length < 100) break;
    offset += 100;
  }
  return text(JSON.stringify({ synced }));
}

serve(async (req) => {
  if (req.method !== 'POST') return text('POST only', 405);

  const url = new URL(req.url);
  if (url.searchParams.get('backfill') === '1') {
    if (!(await isServiceKey(req))) return text('Unauthorized', 401);
    return backfill();
  }

  if (!WEBHOOK_SECRET) {
    console.error('CLERK_WEBHOOK_SECRET is not set; rejecting webhook');
    return text('Webhook not configured', 500);
  }
  const body = await req.text();
  if (!(await verifySvix(req, body))) return text('Invalid signature', 401);

  let evt: any;
  try { evt = JSON.parse(body); } catch { return text('Bad JSON', 400); }
  const user = evt?.data;
  if (!user?.id) return text('ok');

  switch (evt.type) {
    case 'user.created':
    case 'user.updated':
      await syncUsername(user.id, displayName(user));
      break;
    case 'user.deleted':
      await deleteUser(user.id);
      break;
  }
  return text('ok');
});
