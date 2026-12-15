import { errorText, internalSecret, verifySecret } from '../_shared/auth.ts';
import { collectAggregator, collectAts, collectChannels, type CollectDeps } from '../_shared/collect_core.ts';
import { adminClient, loadSettings } from '../_shared/db.ts';
import type { AggregatorCode } from '../_shared/types.ts';

const AGGREGATOR_CODES: AggregatorCode[] = ['remotive', 'remoteok', 'himalayas', 'wwr', 'jobicy'];
const USER_AGENT = 'job-radar/1.0 (personal job alerts)';

function realDeps(): CollectDeps {
  const db = adminClient();
  return {
    async fetchText(url) {
      const r = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json, application/rss+xml, */*' },
        signal: AbortSignal.timeout(15_000),
      });
      return { status: r.status, body: await r.text() };
    },
    async ingest(row) {
      const { data, error } = await db.rpc('ingest_job', { j: row });
      if (error) throw error;
      return data;
    },
    async isSeen(source, externalId) {
      const { count, error } = await db
        .from('raw_jobs')
        .select('id', { count: 'exact', head: true })
        .eq('source', source)
        .eq('external_id', externalId);
      if (error) throw error;
      return (count ?? 0) > 0;
    },
    loadSettings: () => loadSettings(db),
    async loadSource(code) {
      const { data, error } = await db.from('sources').select('enabled, last_ok_at').eq('code', code)
        .single();
      if (error) throw error;
      return data;
    },
    async saveSourceRun(code, status, count) {
      const { error } = await db
        .from('sources')
        .update({
          last_run_at: new Date().toISOString(),
          last_status: status,
          last_count: count,
          ...(status === 'ok' ? { last_ok_at: new Date().toISOString() } : {}),
        })
        .eq('code', code);
      if (error) throw error;
    },
    async staleCompanies(limit) {
      const { data, error } = await db
        .from('companies')
        .select('id, name, ats, slug, last_checked_at, last_ok_at')
        .eq('enabled', true)
        .order('last_checked_at', { ascending: true, nullsFirst: true })
        .limit(limit);
      if (error) throw error;
      return data ?? [];
    },
    async saveCompanyRun(id, status) {
      const { error } = await db
        .from('companies')
        .update({
          last_checked_at: new Date().toISOString(),
          last_status: status,
          ...(status === 'ok' ? { last_ok_at: new Date().toISOString() } : {}),
        })
        .eq('id', id);
      if (error) throw error;
    },
    async enabledChannels() {
      const { data, error } = await db
        .from('channels')
        .select('id, username, last_ok_at')
        .eq('enabled', true)
        .order('id');
      if (error) throw error;
      return data ?? [];
    },
    async saveChannelRun(id, status) {
      const { error } = await db
        .from('channels')
        .update({
          last_checked_at: new Date().toISOString(),
          last_status: status,
          ...(status === 'ok' ? { last_ok_at: new Date().toISOString() } : {}),
        })
        .eq('id', id);
      if (error) throw error;
    },
    now: () => new Date(),
  };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export async function handleCollect(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (!verifySecret(req, await internalSecret('cron_secret'), 'x-cron-secret')) {
    return json({ error: 'unauthorized' }, 401);
  }

  const body = await req.json().catch(() => ({}));
  const source = String(body?.source ?? '');
  try {
    if (source === 'ats') return json(await collectAts(realDeps()));
    if (source === 'telegram') return json(await collectChannels(realDeps()));
    if ((AGGREGATOR_CODES as string[]).includes(source)) {
      return json(await collectAggregator(source as AggregatorCode, realDeps()));
    }
    return json({ error: 'unknown source' }, 400);
  } catch (e) {
    console.error('collect failed', source, errorText(e));
    return json({ error: 'internal' }, 500);
  }
}
