import { type ApiDeps, handleApi } from '../_shared/api_core.ts';
import { adminClient, loadSettings } from '../_shared/db.ts';
import { ashbyBoard, greenhouseList, leverBoard } from '../_shared/sources/ats.ts';
import type { AtsCode } from '../_shared/types.ts';
import { verifyInitData } from '../_shared/webapp_auth.ts';

const USER_AGENT = 'survival-wars/1.0 (personal job alerts)';
const FK_VIOLATION = '23503';

async function getText(url: string): Promise<{ status: number; body: string }> {
  const r = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  return { status: r.status, body: await r.text() };
}

function realDeps(): ApiDeps {
  const db = adminClient();
  const latest = async (table: 'sources' | 'companies') => {
    const { data, error } = await db.from(table).select('last_ok_at').not('last_ok_at', 'is', null)
      .order('last_ok_at', { ascending: false }).limit(1);
    if (error) throw error;
    return (data?.[0]?.last_ok_at as string | undefined) ?? null;
  };

  return {
    verify: (initData) =>
      verifyInitData(
        initData,
        Deno.env.get('TELEGRAM_BOT_TOKEN') ?? '',
        Deno.env.get('ALLOWED_TELEGRAM_USER_ID') ?? '',
        new Date(),
      ),

    async feed() {
      const { data, error } = await db.rpc('feed_jobs');
      if (error) throw error;
      return (data ?? []) as unknown[];
    },

    async lastUpdate() {
      const [a, b] = await Promise.all([latest('sources'), latest('companies')]);
      return [a, b].filter(Boolean).sort().pop() ?? null;
    },

    async setAction(jobId, state) {
      const now = new Date().toISOString();
      const { error } = await db.from('job_actions').upsert({ job_id: jobId, state, updated_at: now });
      if (error?.code === FK_VIOLATION) return false;
      if (error) throw error;
      if (state === null) {
        // Undo of a job never opened leaves no trace.
        const { error: delErr } = await db.from('job_actions').delete().eq('job_id', jobId)
          .is('state', null).is('opened_at', null);
        if (delErr) throw delErr;
      }
      return true;
    },

    async setOpened(jobId) {
      const now = new Date().toISOString();
      const { data: existing, error: readErr } = await db.from('job_actions').select('job_id')
        .eq('job_id', jobId).maybeSingle();
      if (readErr) throw readErr;
      const { error } = existing
        // updated_at is the triage time ("applied 3 days ago"); opening a job must not move it.
        ? await db.from('job_actions').update({ opened_at: now }).eq('job_id', jobId)
        : await db.from('job_actions').insert({
          job_id: jobId,
          state: null,
          opened_at: now,
          updated_at: now,
        });
      if (error?.code === FK_VIOLATION) return false;
      if (error) throw error;
      return true;
    },

    getSettings: () => loadSettings(db),

    async patchSettings(patch) {
      const next = { ...(await loadSettings(db)), ...patch };
      const { error } = await db.from('settings').update({ data: next, updated_at: new Date().toISOString() })
        .eq('id', 1);
      if (error) throw error;
      return next;
    },

    async listCompanies() {
      const { data, error } = await db.from('companies')
        .select('id, name, ats, slug, enabled, last_checked_at, last_status')
        .order('name', { ascending: true });
      if (error) throw error;
      return data ?? [];
    },

    async companyExists(ats, slug) {
      const { count, error } = await db.from('companies').select('id', { count: 'exact', head: true })
        .eq('ats', ats).eq('slug', slug);
      if (error) throw error;
      return (count ?? 0) > 0;
    },

    async boardExists(ats: AtsCode, slug: string) {
      const spec = ats === 'greenhouse'
        ? greenhouseList(slug, '')
        : ats === 'lever'
        ? leverBoard(slug, '')
        : ashbyBoard(slug, '');
      try {
        const r = await getText(spec.url);
        if (r.status !== 200) return { ok: false };
        spec.parse(r.body);
      } catch {
        return { ok: false };
      }
      if (ats !== 'greenhouse') return { ok: true };
      try {
        const meta = await getText(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}`);
        const name = meta.status === 200 ? JSON.parse(meta.body)?.name : undefined;
        return { ok: true, name: typeof name === 'string' ? name : undefined };
      } catch {
        return { ok: true };
      }
    },

    async addCompany(ats, slug, name) {
      const { data, error } = await db.from('companies').insert({ ats, slug, name, enabled: true })
        .select('id, name, ats, slug, enabled, last_checked_at, last_status').single();
      if (error) throw error;
      return data;
    },

    async setCompanyEnabled(id, enabled) {
      const { data, error } = await db.from('companies').update({ enabled }).eq('id', id).select('id');
      if (error) throw error;
      return (data?.length ?? 0) > 0;
    },
  };
}

let deps: ApiDeps | null = null;

Deno.serve((req) => handleApi(req, deps ??= realDeps()));
