import { ServiceUnavailableError } from 'app-domain';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env, isSupabaseConfigured } from './env';

let client: SupabaseClient | null = null;
let anonClient: SupabaseClient | null = null;

/**
 * Service-role client used for auth administration and result persistence.
 * Created lazily so health checks and the offline practice mode still boot
 * without credentials.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new ServiceUnavailableError(
      'Supabase is not configured with a service-role key. Set SUPABASE_URL and SUPABASE_SECRET_KEY.',
    );
  }
  if (!client) {
    client = createClient(env.supabaseUrl, env.supabaseSecretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return client;
}

/**
 * Publishable-key client for token operations. Refreshing on the service-role
 * client would replace its in-memory auth session and make later database
 * queries run as that user instead of the service role.
 */
export function getSupabaseAnon(): SupabaseClient {
  if (!env.supabaseAnonKey) {
    throw new ServiceUnavailableError(
      'Supabase publishable key is not configured. Set SUPABASE_ANON_KEY.',
    );
  }
  if (!anonClient) {
    anonClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return anonClient;
}
