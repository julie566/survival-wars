import { adminClient } from './db.ts';

/** Constant-time comparison of a request header against the expected secret. */
export function verifySecret(req: Request, expected: string, header: string): boolean {
  const got = req.headers.get(header) ?? '';
  if (!expected || !got || got.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

const cache = new Map<string, string>();

/** Reads a random internal secret from Vault (generated inside the database). Cached per isolate. */
export async function internalSecret(name: 'cron_secret' | 'telegram_webhook_secret'): Promise<string> {
  const hit = cache.get(name);
  if (hit) return hit;
  const { data, error } = await adminClient().rpc('internal_secret', { p_name: name });
  if (error || typeof data !== 'string' || !data) throw new Error(`internal secret ${name} unavailable`);
  cache.set(name, data);
  return data;
}

/** Log-safe error text: the message only, never the stack, cause or request URL. */
export const errorText = (
  e: unknown,
) => (e instanceof Error
  ? e.message
  : typeof e === 'object' && e && 'message' in e
  ? String((e as { message: unknown }).message)
  : String(e));
