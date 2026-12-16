import { errorText, internalSecret, verifySecret } from '../_shared/auth.ts';
import { adminClient, loadSettings } from '../_shared/db.ts';
import { sendDigest, sendPendingInstant } from '../_shared/digest.ts';
import { dueDigestSlot, instantMode } from '../_shared/schedule.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function handleNotify(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!verifySecret(req, await internalSecret('cron_secret'), 'x-cron-secret')) {
    return json({ error: 'unauthorized' }, 401);
  }

  try {
    const db = adminClient();
    const s = await loadSettings(db);
    if (s.paused) return json({ paused: true });
    const now = new Date();

    const mode = instantMode(now, s);
    if (mode === 'drop') {
      // Instant alerts are off: unsent instants would otherwise block these jobs from the digest.
      const { error } = await db.rpc('drop_pending_instant');
      if (error) throw error;
    }
    const instant = mode === 'send' ? await sendPendingInstant(db, s, now) : 0;

    let digest: number | null = null;
    const slot = dueDigestSlot(now, s);
    if (slot) {
      // Claim the slot first so overlapping runs never send the same digest twice.
      const { data: claimed, error } = await db
        .from('digest_runs')
        .upsert({ slot }, { onConflict: 'slot', ignoreDuplicates: true })
        .select('slot');
      if (error) throw error;
      if (claimed && claimed.length > 0) digest = await sendDigest(db, s, now);
    }
    return json({ instant, digest, slot });
  } catch (e) {
    console.error('notify failed', errorText(e));
    return json({ error: 'internal' }, 500);
  }
}
