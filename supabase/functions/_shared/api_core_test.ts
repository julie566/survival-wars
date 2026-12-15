import { assert, assertEquals } from 'jsr:@std/assert@1';
import { type ApiDeps, handleApi } from './api_core.ts';
import { DEFAULT_SETTINGS } from './default_settings.ts';
import type { Settings } from './types.ts';

const BASE = 'https://x.supabase.co/functions/v1/api';

function fakeDeps(over: Partial<ApiDeps> = {}) {
  const calls: [string, ...unknown[]][] = [];
  let settings: Settings = { ...DEFAULT_SETTINGS };
  const d: ApiDeps = {
    verify: (initData) =>
      Promise.resolve(initData === 'good' ? { ok: true, userId: '42' } : { ok: false, reason: 'bad_hash' }),
    feed: () => Promise.resolve([{ id: 1, title: 'Product Designer' }]),
    lastUpdate: () => Promise.resolve('2026-12-15T10:00:00Z'),
    setAction: (id, state) => (calls.push(['setAction', id, state]), Promise.resolve(true)),
    setOpened: (id) => (calls.push(['setOpened', id]), Promise.resolve(true)),
    getSettings: () => Promise.resolve(settings),
    patchSettings: (p) => {
      calls.push(['patchSettings', p]);
      settings = { ...settings, ...p };
      return Promise.resolve(settings);
    },
    listCompanies: () => Promise.resolve([{ id: 1, name: 'Linear' }]),
    companyExists: (ats, slug) => Promise.resolve(ats === 'ashby' && slug === 'linear'),
    boardExists: (_ats, slug) => Promise.resolve(slug === 'nope' ? { ok: false } : { ok: true, name: 'Hex' }),
    addCompany: (
      ats,
      slug,
      name,
    ) => (calls.push(['addCompany', ats, slug, name]),
      Promise.resolve({ id: 9, ats, slug, name, enabled: true })),
    setCompanyEnabled: (id, on) => (calls.push(['setCompanyEnabled', id, on]), Promise.resolve(id !== 404)),
    listChannels: () => Promise.resolve([{ id: 1, username: 'ux_jobs', note: 'english', enabled: false }]),
    channelExists: (u) => Promise.resolve(u === 'ux_jobs'),
    channelIsPublic: (u) => Promise.resolve(u !== 'private_room'),
    addChannel: (
      u,
    ) => (calls.push(['addChannel', u]), Promise.resolve({ id: 8, username: u, note: '', enabled: true })),
    setChannelEnabled: (id, on) => (calls.push(['setChannelEnabled', id, on]), Promise.resolve(id !== 404)),
    ...over,
  };
  return { d, calls };
}

const req = (method: string, path: string, body?: unknown, initData: string | null = 'good') =>
  new Request(BASE + path, {
    method,
    headers: {
      ...(initData === null ? {} : { 'x-telegram-init-data': initData }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

Deno.test('OPTIONS answers the CORS preflight without auth', async () => {
  const { d } = fakeDeps();
  const r = await handleApi(req('OPTIONS', '/feed', undefined, null), d);
  assertEquals(r.status, 204);
  assertEquals(r.headers.get('access-control-allow-origin'), '*');
  assert(r.headers.get('access-control-allow-headers')!.includes('x-telegram-init-data'));
});

Deno.test('no init data is unauthorized and touches nothing', async () => {
  let fed = false;
  const { d, calls } = fakeDeps({ feed: () => ((fed = true), Promise.resolve([])) });
  for (const initData of [null, 'bad']) {
    const r = await handleApi(req('GET', '/feed', undefined, initData), d);
    assertEquals(r.status, 401);
    assertEquals(await r.json(), { error: 'unauthorized' });
    assertEquals(r.headers.get('access-control-allow-origin'), '*');
  }
  assertEquals(fed, false);
  assertEquals(calls, []);
});

Deno.test('feed returns jobs and the last update time', async () => {
  const { d } = fakeDeps();
  const r = await handleApi(req('GET', '/feed'), d);
  assertEquals(r.status, 200);
  assertEquals(await r.json(), {
    jobs: [{ id: 1, title: 'Product Designer' }],
    updatedAt: '2026-12-15T10:00:00Z',
  });
});

Deno.test('job state: valid states, null, bad state, bad id, missing job', async () => {
  const { d, calls } = fakeDeps({
    setAction: (id, s) => Promise.resolve(id !== 77 && (calls.push(['setAction', id, s]), true)),
  });
  assertEquals((await handleApi(req('POST', '/jobs/12/state', { state: 'saved' }), d)).status, 200);
  assertEquals((await handleApi(req('POST', '/jobs/12/state', { state: null }), d)).status, 200);
  assertEquals((await handleApi(req('POST', '/jobs/12/state', { state: 'archived' }), d)).status, 400);
  assertEquals((await handleApi(req('POST', '/jobs/12/state', {}), d)).status, 400);
  assertEquals((await handleApi(req('POST', '/jobs/abc/state', { state: 'saved' }), d)).status, 404);
  assertEquals((await handleApi(req('POST', '/jobs/77/state', { state: 'saved' }), d)).status, 404);
  assertEquals(calls, [['setAction', 12, 'saved'], ['setAction', 12, null]]);
});

Deno.test('opened marks the job', async () => {
  const { d, calls } = fakeDeps();
  assertEquals((await handleApi(req('POST', '/jobs/5/opened'), d)).status, 200);
  assertEquals(calls, [['setOpened', 5]]);
});

Deno.test('broken JSON is a bad request', async () => {
  const { d } = fakeDeps();
  const r = await handleApi(req('POST', '/jobs/12/state', '{nope'), d);
  assertEquals(r.status, 400);
  assertEquals(await r.json(), { error: 'bad_json' });
});

Deno.test('settings view has only the app keys', async () => {
  const { d } = fakeDeps();
  const body = await (await handleApi(req('GET', '/settings'), d)).json();
  assertEquals(Object.keys(body).sort(), [
    'digestTimes',
    'instant',
    'paused',
    'quietEnd',
    'quietStart',
    'roleExclude',
    'roleInclude',
    'searchRoles',
  ]);
});

Deno.test('settings patch passes only editable keys, tidied', async () => {
  const { d, calls } = fakeDeps();
  const r = await handleApi(
    req('PATCH', '/settings', {
      paused: true,
      evil: 1,
      strongThreshold: 0,
      roleExclude: ['  Brand ', 'brand', 'motion'],
    }),
    d,
  );
  assertEquals(r.status, 200);
  assertEquals(calls, [['patchSettings', { paused: true, roleExclude: ['brand', 'motion'] }]]);
  assertEquals((await r.json()).paused, true);
});

Deno.test('settings patch refuses bad values', async () => {
  const { d, calls } = fakeDeps();
  for (
    const bad of [
      { roleInclude: [] },
      { roleInclude: ['   '] },
      { paused: 'yes' },
      { searchRoles: 'designer' },
      { roleExclude: ['x'.repeat(61)] },
      { roleExclude: Array.from({ length: 101 }, (_, i) => `w${i}`) },
      [],
    ]
  ) {
    assertEquals((await handleApi(req('PATCH', '/settings', bad), d)).status, 400, JSON.stringify(bad));
  }
  assertEquals(calls, []);
});

Deno.test('companies: list, bad link, duplicate, missing board, added', async () => {
  const { d, calls } = fakeDeps();
  assertEquals(await (await handleApi(req('GET', '/companies'), d)).json(), [{ id: 1, name: 'Linear' }]);

  const bad = await handleApi(req('POST', '/companies', { url: 'https://linkedin.com/company/x' }), d);
  assertEquals([bad.status, await bad.json()], [400, { error: 'unknown_board_link' }]);

  const dup = await handleApi(req('POST', '/companies', { url: 'https://jobs.ashbyhq.com/linear' }), d);
  assertEquals([dup.status, await dup.json()], [409, { error: 'already_added' }]);

  const none = await handleApi(req('POST', '/companies', { url: 'https://jobs.lever.co/nope' }), d);
  assertEquals([none.status, await none.json()], [422, { error: 'board_not_found' }]);

  const ok = await handleApi(req('POST', '/companies', { url: 'https://jobs.ashbyhq.com/hex' }), d);
  assertEquals(ok.status, 201);
  const named = await handleApi(
    req('POST', '/companies', { url: 'jobs.lever.co/acme', name: ' Acme Inc ' }),
    d,
  );
  assertEquals(named.status, 201);
  assertEquals(calls, [['addCompany', 'ashby', 'hex', 'Hex'], ['addCompany', 'lever', 'acme', 'Acme Inc']]);
});

Deno.test('company with no name from the board gets one from its slug', async () => {
  const { d, calls } = fakeDeps({ boardExists: () => Promise.resolve({ ok: true }) });
  await handleApi(req('POST', '/companies', { url: 'https://boards.greenhouse.io/grafanalabs' }), d);
  assertEquals(calls, [['addCompany', 'greenhouse', 'grafanalabs', 'Grafanalabs']]);
});

Deno.test('company pause and resume', async () => {
  const { d, calls } = fakeDeps();
  assertEquals((await handleApi(req('PATCH', '/companies/3', { enabled: false }), d)).status, 200);
  assertEquals((await handleApi(req('PATCH', '/companies/3', { enabled: 'no' }), d)).status, 400);
  assertEquals((await handleApi(req('PATCH', '/companies/404', { enabled: true }), d)).status, 404);
  assertEquals(calls, [['setCompanyEnabled', 3, false], ['setCompanyEnabled', 404, true]]);
});

Deno.test('unknown routes and methods are 404', async () => {
  const { d } = fakeDeps();
  assertEquals((await handleApi(req('GET', '/nothing'), d)).status, 404);
  assertEquals((await handleApi(req('DELETE', '/feed'), d)).status, 404);
});

Deno.test('a failing dependency is a 500 without details', async () => {
  const { d } = fakeDeps({ feed: () => Promise.reject(new Error('db down: secret stuff')) });
  const r = await handleApi(req('GET', '/feed'), d);
  assertEquals(r.status, 500);
  assertEquals(await r.json(), { error: 'internal' });
});

Deno.test('a huge body is refused', async () => {
  const { d, calls } = fakeDeps();
  const r = await handleApi(req('PATCH', '/settings', { roleExclude: ['a'], pad: 'x'.repeat(40_000) }), d);
  assertEquals(r.status, 413);
  assertEquals(calls, []);
});

Deno.test('channels: list, bad link, duplicate, not public, added', async () => {
  const { d, calls } = fakeDeps();
  const list = await handleApi(req('GET', '/channels'), d);
  assertEquals(list.status, 200);
  assertEquals((await list.json())[0].username, 'ux_jobs');

  const bad = await handleApi(req('POST', '/channels', { input: 't.me/+secretinvite' }), d);
  assertEquals([bad.status, (await bad.json()).error], [400, 'unknown_channel_link']);
  const missing = await handleApi(req('POST', '/channels', {}), d);
  assertEquals(missing.status, 400);
  const dup = await handleApi(req('POST', '/channels', { input: '@UX_Jobs' }), d);
  assertEquals([dup.status, (await dup.json()).error], [409, 'already_added']);
  const closed = await handleApi(req('POST', '/channels', { input: 'https://t.me/private_room' }), d);
  assertEquals([closed.status, (await closed.json()).error], [422, 'channel_not_public']);

  const ok = await handleApi(req('POST', '/channels', { input: 'https://t.me/s/new_design_jobs' }), d);
  assertEquals(ok.status, 201);
  assertEquals((await ok.json()).username, 'new_design_jobs');
  assertEquals(calls.filter((c) => c[0] === 'addChannel'), [['addChannel', 'new_design_jobs']]);
});

Deno.test('channel on and off', async () => {
  const { d, calls } = fakeDeps();
  assertEquals((await handleApi(req('PATCH', '/channels/3', { enabled: true }), d)).status, 200);
  assertEquals((await handleApi(req('PATCH', '/channels/3', { enabled: 'yes' }), d)).status, 400);
  assertEquals((await handleApi(req('PATCH', '/channels/404', { enabled: false }), d)).status, 404);
  assertEquals((await handleApi(req('PATCH', '/channels/abc', { enabled: false }), d)).status, 404);
  assertEquals(calls.filter((c) => c[0] === 'setChannelEnabled'), [['setChannelEnabled', 3, true], [
    'setChannelEnabled',
    404,
    false,
  ]]);
});

Deno.test('channels need auth', async () => {
  const { d, calls } = fakeDeps();
  assertEquals((await handleApi(req('GET', '/channels', undefined, null), d)).status, 401);
  assertEquals(
    (await handleApi(req('POST', '/channels', { input: 'new_design_jobs' }, 'bad'), d)).status,
    401,
  );
  assertEquals(calls, []);
});
