export type VerifyResult =
  | { ok: true; userId: string }
  | { ok: false; reason: 'missing' | 'bad_hash' | 'expired' | 'forbidden' };

const enc = new TextEncoder();

async function hmac(key: BufferSource, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return crypto.subtle.sign('HMAC', k, enc.encode(data));
}

const toHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Checks Telegram Mini App init data (https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app):
 * the hash, its age and that it belongs to the one allowed user.
 */
export async function verifyInitData(
  initData: string,
  botToken: string,
  allowedUserId: string,
  now: Date,
  maxAgeSec = 86400,
): Promise<VerifyResult> {
  if (!initData || !botToken || !allowedUserId) return { ok: false, reason: 'missing' };
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return { ok: false, reason: 'missing' };
  params.delete('hash');

  const check = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join('\n');
  const secret = await hmac(enc.encode('WebAppData'), botToken);
  if (!sameText(toHex(await hmac(secret, check)), hash.toLowerCase())) {
    return { ok: false, reason: 'bad_hash' };
  }

  const authDate = Number(params.get('auth_date'));
  if (!Number.isFinite(authDate) || now.getTime() / 1000 - authDate > maxAgeSec) {
    return { ok: false, reason: 'expired' };
  }

  let userId = '';
  try {
    userId = String(JSON.parse(params.get('user') ?? '{}')?.id ?? '');
  } catch {
    userId = '';
  }
  if (!userId || userId !== allowedUserId) return { ok: false, reason: 'forbidden' };
  return { ok: true, userId };
}
