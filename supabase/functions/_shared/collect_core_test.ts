import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  collectAggregator,
  collectAts,
  collectChannels,
  type CollectDeps,
  toRow,
  urlKey,
} from './collect_core.ts';
import { verifySecret } from './auth.ts';
import { DEFAULT_SETTINGS } from './default_settings.ts';
import type { NormalizedJob } from './types.ts';

const fx = (name: string) => Deno.readTextFileSync(new URL(`./sources/fixtures/${name}`, import.meta.url));

type Company = Awaited<ReturnType<CollectDeps['staleCompanies']>>[number];

function fakeDeps(opts: {
  routes: Record<string, () => { status: number; body: string }>;
  lastOkAt?: string | null;
  companies?: Company[];
  channels?: { id: number; username: string; last_ok_at: string | null }[];
  now?: string;
}) {
  const ingested: Record<string, unknown>[] = [];
  const fetched: string[] = [];
  const sourceRuns: [string, string, number][] = [];
  const companyRuns: [number, string][] = [];
  const channelRuns: [number, string][] = [];
  const deps: CollectDeps = {
    fetchText(url) {
      fetched.push(url);
      const route = opts.routes[url] ??
        Object.entries(opts.routes).find(([k]) => k.endsWith('*') && url.startsWith(k.slice(0, -1)))?.[1];
      if (!route) return Promise.reject(new Error('no route ' + url));
      return Promise.resolve(route());
    },
    ingest(row) {
      ingested.push(row);
      return Promise.resolve({ job_id: ingested.length, merged: false });
    },
    isSeen: () => Promise.resolve(false),
    loadSettings: () => Promise.resolve(DEFAULT_SETTINGS),
    loadSource: () => Promise.resolve({ enabled: true, last_ok_at: opts.lastOkAt ?? null }),
    saveSourceRun(code, status, count) {
      sourceRuns.push([code, status, count]);
      return Promise.resolve();
    },
    staleCompanies: () => Promise.resolve(opts.companies ?? []),
    saveCompanyRun(id, status) {
      companyRuns.push([id, status]);
      return Promise.resolve();
    },
    enabledChannels: () => Promise.resolve(opts.channels ?? []),
    saveChannelRun(id, status) {
      channelRuns.push([id, status]);
      return Promise.resolve();
    },
    now: () => new Date(opts.now ?? '2026-12-15T12:00:00Z'),
  };
  return { deps, ingested, fetched, sourceRuns, companyRuns, channelRuns };
}

const REMOTEOK = 'https://remoteok.com/api?tag=design';

Deno.test('first run of a source ingests silently', async () => {
  const f = fakeDeps({
    routes: { [REMOTEOK]: () => ({ status: 200, body: fx('remoteok.json') }) },
    lastOkAt: null,
  });
  const r = await collectAggregator('remoteok', f.deps);
  assertEquals(r.status, 'ok');
  assert(f.ingested.length > 0);
  assert(f.ingested.every((row) => row.allow_notify === false));
});

Deno.test('later runs may notify', async () => {
  const f = fakeDeps({
    routes: { [REMOTEOK]: () => ({ status: 200, body: fx('remoteok.json') }) },
    lastOkAt: '2026-12-15T10:00:00Z',
  });
  await collectAggregator('remoteok', f.deps);
  assert(f.ingested.every((row) => row.allow_notify === true));
});

Deno.test('HTTP 429 is recorded and does not throw', async () => {
  const f = fakeDeps({ routes: { [REMOTEOK]: () => ({ status: 429, body: 'slow down' }) } });
  const r = await collectAggregator('remoteok', f.deps);
  assertEquals(r.status, 'http_429');
  assertEquals(f.sourceRuns, [['remoteok', 'http_429', 0]]);
  assertEquals(f.ingested.length, 0);
});

Deno.test('an HTML body is a parse_error', async () => {
  const f = fakeDeps({ routes: { [REMOTEOK]: () => ({ status: 200, body: '<html>oops</html>' }) } });
  const r = await collectAggregator('remoteok', f.deps);
  assertEquals(r.status, 'parse_error');
  assertEquals(f.sourceRuns[0][1], 'parse_error');
});

Deno.test('a network failure is a fetch_error', async () => {
  const f = fakeDeps({ routes: {} });
  const r = await collectAggregator('remoteok', f.deps);
  assertEquals(r.status, 'fetch_error');
});

Deno.test('rows carry evaluation, keys and snake_case fields', async () => {
  const f = fakeDeps({ routes: { [REMOTEOK]: () => ({ status: 200, body: fx('remoteok.json') }) } });
  await collectAggregator('remoteok', f.deps);
  const row = f.ingested[0];
  for (
    const k of [
      'source',
      'external_id',
      'listing_url',
      'published_at',
      'status',
      'location_class',
      'url_key',
      'title_key',
    ]
  ) {
    assert(row[k] !== undefined && row[k] !== '', `missing ${k}`);
  }
});

const companies: Company[] = [
  {
    id: 1,
    name: 'Linear',
    ats: 'ashby',
    slug: 'linear',
    last_checked_at: '2026-12-15T11:00:00Z',
    last_ok_at: '2026-12-15T11:00:00Z',
  },
  {
    id: 2,
    name: 'Broken',
    ats: 'lever',
    slug: 'broken',
    last_checked_at: '2026-12-15T11:00:00Z',
    last_ok_at: '2026-12-15T11:00:00Z',
  },
  { id: 3, name: 'Metabase', ats: 'lever', slug: 'metabase', last_checked_at: null, last_ok_at: null },
];

Deno.test('one failing company does not stop the others', async () => {
  const f = fakeDeps({
    companies,
    routes: {
      'https://api.ashbyhq.com/posting-api/job-board/linear': () => ({ status: 200, body: fx('ashby.json') }),
      'https://api.lever.co/v0/postings/metabase?mode=json': () => ({ status: 200, body: fx('lever.json') }),
    },
  });
  const r = await collectAts(f.deps);
  assertEquals(r.companies, 3);
  assertEquals(f.companyRuns, [[1, 'ok'], [2, 'fetch_error'], [3, 'ok']]);
  const sources = new Set(f.ingested.map((row) => row.external_id as string).map((id) => id.split(':')[0]));
  assert(sources.has('linear'));
  // Metabase is checked for the first time: silent.
  assert(
    f.ingested.filter((row) => String(row.external_id).startsWith('metabase:')).every((row) =>
      row.allow_notify === false
    ),
  );
});

Deno.test('ATS jobs outside the role are not stored', async () => {
  const f = fakeDeps({
    companies: [companies[0]],
    routes: {
      'https://api.ashbyhq.com/posting-api/job-board/linear': () => ({ status: 200, body: fx('ashby.json') }),
    },
  });
  await collectAts(f.deps);
  assert(f.ingested.length > 0);
  assert(f.ingested.every((row) => /design/i.test(String(row.title))));
});

Deno.test('greenhouse: content is fetched only for design roles', async () => {
  const f = fakeDeps({
    companies: [{
      id: 9,
      name: 'Mercury',
      ats: 'greenhouse',
      slug: 'mercury',
      last_checked_at: null,
      last_ok_at: null,
    }],
    routes: {
      'https://boards-api.greenhouse.io/v1/boards/mercury/jobs': () => ({
        status: 200,
        body: fx('greenhouse_list.json'),
      }),
      'https://boards-api.greenhouse.io/v1/boards/mercury/jobs/*': () => ({
        status: 200,
        body: fx('greenhouse_job.json'),
      }),
    },
  });
  await collectAts(f.deps);
  const contentFetches = f.fetched.filter((u) => /\/jobs\/\d+$/.test(u));
  assertEquals(contentFetches.length, 3); // the fixture has 3 product designer roles and 3 others
  assert(f.ingested.every((row) => String(row.description).length > 0));
});

Deno.test('urlKey unifies Greenhouse hosts and strips apply suffixes', () => {
  const base: NormalizedJob = {
    source: 'himalayas',
    externalId: 'x',
    title: 't',
    company: 'c',
    location: '',
    publishedAt: '',
    description: '',
    listingUrl: 'https://himalayas.app/companies/x/jobs/y',
  };
  assertEquals(
    urlKey({ ...base, listingUrl: 'https://job-boards.greenhouse.io/mercury/jobs/1?gh_src=x' }),
    'https://boards.greenhouse.io/mercury/jobs/1',
  );
  assertEquals(
    urlKey({ ...base, applyUrl: 'https://jobs.lever.co/metabase/abc/apply' }),
    'https://jobs.lever.co/metabase/abc',
  );
  assertEquals(urlKey(base), 'https://himalayas.app/companies/x/jobs/y');
});

Deno.test('verifySecret', () => {
  const req = (h?: string) => new Request('https://x', { headers: h ? { 'x-cron-secret': h } : {} });
  assertEquals(verifySecret(req(), 'abc', 'x-cron-secret'), false);
  assertEquals(verifySecret(req('abd'), 'abc', 'x-cron-secret'), false);
  assertEquals(verifySecret(req('abc'), '', 'x-cron-secret'), false);
  assertEquals(verifySecret(req('abc'), 'abc', 'x-cron-secret'), true);
});

Deno.test('a company whose earlier checks all failed is still treated as a first run', async () => {
  const f = fakeDeps({
    companies: [{
      id: 4,
      name: 'Linear',
      ats: 'ashby',
      slug: 'linear',
      last_checked_at: '2026-12-15T11:00:00Z',
      last_ok_at: null,
    }],
    routes: {
      'https://api.ashbyhq.com/posting-api/job-board/linear': () => ({ status: 200, body: fx('ashby.json') }),
    },
  });
  await collectAts(f.deps);
  assert(f.ingested.length > 0);
  assert(f.ingested.every((row) => row.allow_notify === false));
});

Deno.test('jobs without a company never share a title key', () => {
  const base: NormalizedJob = {
    source: 'remotive',
    externalId: '1',
    title: 'Product Designer',
    company: '',
    listingUrl: 'https://remotive.com/1',
    location: '',
    publishedAt: '2026-12-15T10:00:00Z',
    description: '',
  };
  const ev = { status: 'passed' as const, locationClass: 'unclear' as const, score: 0, strong: false };
  const a = toRow(base, ev, true).title_key;
  const b = toRow({ ...base, externalId: '2', listingUrl: 'https://remotive.com/2' }, ev, true).title_key;
  assert(a !== b);
  assertEquals(toRow({ ...base, company: 'Acme' }, ev, true).title_key, 'acme|product designer');
});

const TG = (name: string) => `https://t.me/s/${name}`;
const page = (name: string) => () => ({ status: 200, body: fx(`tg_${name}.html`) });

Deno.test('first run of a channel ingests silently', async () => {
  const f = fakeDeps({
    channels: [{ id: 1, username: 'ux_jobs', last_ok_at: null }],
    routes: { [TG('ux_jobs')]: page('ux_jobs') },
  });
  const r = await collectChannels(f.deps);
  assertEquals(r.channels, 1);
  assert(f.ingested.length > 0);
  assert(f.ingested.every((row) => row.allow_notify === false));
  assertEquals(f.channelRuns, [[1, 'ok']]);
});

Deno.test('later channel runs may notify', async () => {
  const f = fakeDeps({
    channels: [{ id: 1, username: 'ux_jobs', last_ok_at: '2026-12-15T10:00:00Z' }],
    routes: { [TG('ux_jobs')]: page('ux_jobs') },
  });
  await collectChannels(f.deps);
  assert(f.ingested.every((row) => row.allow_notify === true));
});

Deno.test('a channel that is not public is recorded and the next one still runs', async () => {
  const f = fakeDeps({
    channels: [
      { id: 1, username: 'gone_channel', last_ok_at: null },
      { id: 2, username: 'ux_jobs', last_ok_at: null },
    ],
    routes: { [TG('gone_channel')]: page('not_public'), [TG('ux_jobs')]: page('ux_jobs') },
  });
  await collectChannels(f.deps);
  assertEquals(f.channelRuns, [[1, 'parse_error'], [2, 'ok']]);
  assert(f.ingested.some((row) => row.source === 'tg:ux_jobs'));
});

Deno.test('channel posts with no design words are not stored', async () => {
  const f = fakeDeps({
    channels: [{ id: 3, username: 'remoteit', last_ok_at: null }],
    routes: { [TG('remoteit')]: page('remoteit') },
  });
  await collectChannels(f.deps);
  for (const row of f.ingested) {
    assert(/design|ux|ui|дизайн/i.test(`${row.title}\n${row.description}`), `stored ${row.title}`);
  }
  assert(!f.ingested.some((row) => row.title === 'FRONTEND DEVELOPER (REACT)'));
});

Deno.test('a channel post row carries source tg:<name> and the post link', async () => {
  const f = fakeDeps({
    channels: [{ id: 1, username: 'ux_jobs', last_ok_at: null }],
    routes: { [TG('ux_jobs')]: page('ux_jobs') },
    now: '2026-12-11T12:00:00Z', // the post is from 10 December
  });
  await collectChannels(f.deps);
  const row = f.ingested.find((r) => r.external_id === 'ux_jobs/657');
  assert(row, 'post 657 not stored');
  assertEquals(row.source, 'tg:ux_jobs');
  assertEquals(row.listing_url, 'https://t.me/ux_jobs/657');
  assertEquals(row.status, 'passed');
  assertEquals(row.title_key, 'elastic|product designer search');
});

Deno.test('course ads in a channel are not stored as jobs', async () => {
  const body = `<div class="tgme_channel_info">` + [
    'Курс «Продуктовый дизайнер» со скидкой 50%',
    'Профессия UX/UI-дизайнер: обучение с нуля',
    'Бесплатный вебинар для продуктовых дизайнеров',
    'UX Design course for beginners',
    'Продуктовый дизайнер — Acme<br/>Удалённо<br/>Оплата курсов английского',
  ].map((text, i) =>
    `<div class="tgme_widget_message_wrap"><div class="tgme_widget_message" data-post="ads_chan/${i + 1}">` +
    `<div class="tgme_widget_message_text js-message_text" dir="auto">${text}</div>` +
    `<time datetime="2026-12-14T09:00:00+00:00"></time></div></div>`
  ).join('');
  const f = fakeDeps({
    channels: [{ id: 5, username: 'ads_chan', last_ok_at: null }],
    routes: { [TG('ads_chan')]: () => ({ status: 200, body }) },
  });
  await collectChannels(f.deps);
  assertEquals(f.ingested.map((r) => r.external_id), ['ads_chan/5']);
});
