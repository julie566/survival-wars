import { assertEquals } from 'jsr:@std/assert@1';
import { verifyInitData } from './webapp_auth.ts';

const TOKEN = '123:TEST';
const NOW = new Date('2026-12-15T12:00:00Z');
const nowSec = Math.floor(NOW.getTime() / 1000);

async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data));
}
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** Signs fields the way Telegram does and returns the URL-encoded initData string. */
async function sign(fields: Record<string, string>, token = TOKEN): Promise<string> {
  const check = Object.keys(fields).sort().map((k) => `${k}=${fields[k]}`).join('\n');
  const secret = await hmac(new TextEncoder().encode('WebAppData'), token);
  const hash = hex(await hmac(secret, check));
  return new URLSearchParams({ ...fields, hash }).toString();
}

const fields = (userId = 42, authDate = nowSec - 60) => ({
  auth_date: String(authDate),
  query_id: 'AAE',
  user: JSON.stringify({ id: userId, first_name: 'Y', language_code: 'en' }),
});

Deno.test('valid init data passes', async () => {
  assertEquals(await verifyInitData(await sign(fields()), TOKEN, '42', NOW), { ok: true, userId: '42' });
});

Deno.test('a changed field fails the hash', async () => {
  const p = new URLSearchParams(await sign(fields()));
  p.set('query_id', 'AAF');
  assertEquals(await verifyInitData(p.toString(), TOKEN, '42', NOW), { ok: false, reason: 'bad_hash' });
});

Deno.test('data signed by another bot fails the hash', async () => {
  const data = await sign(fields(), '456:OTHER');
  assertEquals(await verifyInitData(data, TOKEN, '42', NOW), { ok: false, reason: 'bad_hash' });
});

Deno.test('init data older than a day is expired', async () => {
  const data = await sign(fields(42, nowSec - 25 * 3600));
  assertEquals(await verifyInitData(data, TOKEN, '42', NOW), { ok: false, reason: 'expired' });
});

Deno.test('another user is forbidden', async () => {
  assertEquals(await verifyInitData(await sign(fields(43)), TOKEN, '42', NOW), {
    ok: false,
    reason: 'forbidden',
  });
});

Deno.test('empty data or no hash is missing', async () => {
  assertEquals(await verifyInitData('', TOKEN, '42', NOW), { ok: false, reason: 'missing' });
  const noHash = new URLSearchParams(fields()).toString();
  assertEquals(await verifyInitData(noHash, TOKEN, '42', NOW), { ok: false, reason: 'missing' });
});

Deno.test('an empty allowed id or token never passes', async () => {
  const data = await sign(fields());
  assertEquals((await verifyInitData(data, TOKEN, '', NOW)).ok, false);
  assertEquals((await verifyInitData(data, '', '42', NOW)).ok, false);
});

Deno.test('field order in the query string does not matter', async () => {
  const p = new URLSearchParams(await sign(fields()));
  const reordered = new URLSearchParams([...p.entries()].reverse()).toString();
  assertEquals(await verifyInitData(reordered, TOKEN, '42', NOW), { ok: true, userId: '42' });
});
