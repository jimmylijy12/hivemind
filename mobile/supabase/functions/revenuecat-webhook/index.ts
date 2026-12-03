import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const WEBHOOK_SECRET = Deno.env.get('RC_WEBHOOK_SECRET');
const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

// Events that grant access
const GRANT = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION']);
// Events that revoke access (CANCELLATION keeps access until period end — only EXPIRATION revokes)
const REVOKE = new Set(['EXPIRATION', 'BILLING_ISSUE']);

serve(async (req) => {
  // Verify shared secret sent by RevenueCat
  if (WEBHOOK_SECRET) {
    const auth = req.headers.get('Authorization');
    if (auth !== WEBHOOK_SECRET) {
      return new Response('Unauthorized', { status: 401 });
    }
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return new Response('Bad request', { status: 400 });
  }

  const event = body?.event;
  if (!event) return new Response('No event', { status: 400 });

  const { type: eventType, app_user_id: userId, entitlement_ids: entitlements = [] } = event;

  // Only act on events that involve the premium entitlement
  if (!entitlements.includes('premium')) {
    return new Response('OK', { status: 200 });
  }

  if (GRANT.has(eventType)) {
    await supabase
      .from('profiles')
      .upsert({ user_id: userId, is_subscribed: true }, { onConflict: 'user_id' });
  } else if (REVOKE.has(eventType)) {
    await supabase
      .from('profiles')
      .upsert({ user_id: userId, is_subscribed: false }, { onConflict: 'user_id' });
  }

  return new Response('OK', { status: 200 });
});
