import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const WEBHOOK_SECRET = Deno.env.get('RC_WEBHOOK_SECRET');
const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

// Events that grant access
const GRANT = new Set(['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE', 'SUBSCRIPTION_EXTENDED']);
// Events that revoke access (CANCELLATION keeps access until period end — only EXPIRATION revokes)
// BILLING_ISSUE is not a revoke: during the store's grace period the user keeps access,
// and RevenueCat sends EXPIRATION if the payment never recovers.
const REVOKE = new Set(['EXPIRATION']);

serve(async (req) => {
  // Verify the shared secret sent by RevenueCat. Fail closed: if the secret isn't
  // configured, reject everything rather than letting anyone grant themselves Premium.
  if (!WEBHOOK_SECRET) {
    console.error('RC_WEBHOOK_SECRET is not set; rejecting webhook');
    return new Response('Webhook not configured', { status: 500 });
  }
  const auth = req.headers.get('Authorization') ?? '';
  if (auth !== WEBHOOK_SECRET && auth !== `Bearer ${WEBHOOK_SECRET}`) {
    return new Response('Unauthorized', { status: 401 });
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

  // A subscription moved between app users (e.g. restore on a different account):
  // revoke it from the old users and grant it to the new ones.
  if (eventType === 'TRANSFER') {
    const from: string[] = event.transferred_from ?? [];
    const to: string[] = event.transferred_to ?? [];
    for (const id of from) {
      await supabase.from('profiles').upsert({ user_id: id, is_subscribed: false }, { onConflict: 'user_id' });
    }
    for (const id of to) {
      await supabase.from('profiles').upsert({ user_id: id, is_subscribed: true }, { onConflict: 'user_id' });
    }
    return new Response('OK', { status: 200 });
  }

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
