import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Creating a client is not free (it sets up auth/realtime/storage helpers), and the app
// calls db() hundreds of times per session. Clerk tokens are short-lived, so keep a tiny
// cache keyed by token instead of building a new client on every call.
const MAX_CLIENTS = 4;
const clients = new Map<string, SupabaseClient>();

export function db(token?: string | null): SupabaseClient {
  const key = token ?? '';
  const cached = clients.get(key);
  if (cached) return cached;

  const client = createClient(
    process.env.EXPO_PUBLIC_SUPABASE_URL!,
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }
  );
  clients.set(key, client);
  if (clients.size > MAX_CLIENTS) {
    const oldest = clients.keys().next().value;
    if (oldest !== undefined) clients.delete(oldest);
  }
  return client;
}
