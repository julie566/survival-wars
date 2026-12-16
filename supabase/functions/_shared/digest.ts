import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { errorText } from './auth.ts';
import { digestMarkup, formatDigest, formatJob, type JobForMessage, shouldBundle, tg } from './telegram.ts';
import type { Settings } from './types.ts';

const chatId = () => {
  const id = Deno.env.get('ALLOWED_TELEGRAM_USER_ID');
  if (!id) throw new Error('ALLOWED_TELEGRAM_USER_ID missing');
  return id;
};

/** Sends one digest of all candidates and marks them notified. Returns the number of jobs sent. */
export async function sendDigest(db: SupabaseClient, s: Settings, now: Date): Promise<number> {
  const { data, error } = await db.rpc('digest_candidates');
  if (error) throw error;
  const jobs = (data ?? []) as JobForMessage[];
  if (jobs.length === 0) return 0;
  await tg('sendMessage', {
    chat_id: chatId(),
    text: formatDigest(jobs, now, jobs.length),
    parse_mode: 'HTML',
    reply_markup: digestMarkup(s.miniAppUrl),
    link_preview_options: { is_disabled: true },
  });
  const rows = jobs.map((j) => ({ job_id: j.id, kind: 'digest', sent_at: now.toISOString() }));
  const { error: insErr } = await db.from('notifications').upsert(rows, {
    onConflict: 'job_id',
    ignoreDuplicates: true,
  });
  if (insErr) throw insErr;
  return jobs.length;
}

/**
 * Sends queued instant notifications: one message per job, or one list when more than a few are waiting
 * (the night's catch at the end of quiet hours, or a burst from a new source). Returns how many were sent.
 */
export async function sendPendingInstant(
  db: SupabaseClient,
  s: Settings,
  now: Date,
  limit = 50,
): Promise<number> {
  const { data, error } = await db.rpc('pending_instant', { p_limit: limit });
  if (error) throw error;
  const jobs = (data ?? []) as JobForMessage[];
  if (shouldBundle(jobs.length)) {
    await tg('sendMessage', {
      chat_id: chatId(),
      text: formatDigest(jobs, now, jobs.length),
      parse_mode: 'HTML',
      reply_markup: digestMarkup(s.miniAppUrl),
      link_preview_options: { is_disabled: true },
    });
    const { error: upErr } = await db.from('notifications').update({ sent_at: now.toISOString() })
      .in('job_id', jobs.map((j) => j.id));
    if (upErr) throw upErr;
    return jobs.length;
  }
  let sent = 0;
  for (const job of jobs) {
    const m = formatJob(job, now);
    try {
      await tg('sendMessage', {
        chat_id: chatId(),
        text: m.text,
        parse_mode: 'HTML',
        reply_markup: m.reply_markup,
        link_preview_options: { is_disabled: true },
      });
    } catch (e) {
      console.error('send failed for job', job.id, errorText(e));
      continue;
    }
    await db.from('notifications').update({ sent_at: new Date().toISOString() }).eq('job_id', job.id);
    sent++;
  }
  return sent;
}
