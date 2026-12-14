import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { DEFAULT_SETTINGS } from './default_settings.ts';
import type { Settings } from './types.ts';

let client: SupabaseClient | null = null;

/** Service-role client. New secret keys first; the legacy service_role key is deprecated. */
export function adminClient(): SupabaseClient {
  if (client) return client;
  const url = Deno.env.get('SUPABASE_URL');
  let key = '';
  try {
    key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ?? '';
  } catch {
    key = '';
  }
  key ||= Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !key) throw new Error('Supabase URL or secret key missing');
  client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return client;
}

export async function loadSettings(db: SupabaseClient): Promise<Settings> {
  const { data, error } = await db.from('settings').select('data').eq('id', 1).single();
  if (error) throw error;
  return { ...DEFAULT_SETTINGS, ...(data?.data ?? {}) };
}
