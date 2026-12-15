import { assertEquals, assertRejects } from 'jsr:@std/assert@1';
import { apiClient, ApiError, sessionEnded } from './api.ts';

function fakeFetch(status: number, body: unknown) {
  const seen: { url: string; init: RequestInit }[] = [];
  const f = ((url: string, init: RequestInit) => {
    seen.push({ url, init });
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  }) as unknown as typeof fetch;
  return { f, seen };
}

Deno.test('sends init data and parses the feed', async () => {
  const { f, seen } = fakeFetch(200, { jobs: [], updatedAt: null });
  const api = apiClient('https://x/functions/v1/api', 'q=1&hash=2', f);
  assertEquals(await api.feed(), { jobs: [], updatedAt: null });
  assertEquals(seen[0].url, 'https://x/functions/v1/api/feed');
  assertEquals(new Headers(seen[0].init.headers).get('x-telegram-init-data'), 'q=1&hash=2');
});

Deno.test('posts a state change as JSON', async () => {
  const { f, seen } = fakeFetch(200, { ok: true });
  await apiClient('https://x/api/', 'd', f).setState(7, 'saved');
  assertEquals(seen[0].url, 'https://x/api/jobs/7/state');
  assertEquals(seen[0].init.method, 'POST');
  assertEquals(seen[0].init.body, '{"state":"saved"}');
});

Deno.test('maps error responses to ApiError', async () => {
  const { f } = fakeFetch(401, { error: 'unauthorized' });
  const e = await assertRejects(() => apiClient('https://x/api', 'd', f).feed(), ApiError);
  assertEquals([e.status, e.code], [401, 'unauthorized']);
});

Deno.test('a network failure is ApiError 0 network', async () => {
  const f = (() => Promise.reject(new TypeError('offline'))) as unknown as typeof fetch;
  const e = await assertRejects(() => apiClient('https://x/api', 'd', f).settings(), ApiError);
  assertEquals([e.status, e.code], [0, 'network']);
});

Deno.test('never calls the API without Telegram init data', async () => {
  const { f, seen } = fakeFetch(200, {});
  const e = await assertRejects(() => apiClient('https://x/api', '', f).feed(), ApiError);
  assertEquals([e.status, e.code], [0, 'no_telegram']);
  assertEquals(seen.length, 0);
});

Deno.test('only a 401 means the Telegram session has ended', () => {
  assertEquals(sessionEnded(new ApiError(401, 'unauthorized')), true);
  assertEquals(sessionEnded(new ApiError(0, 'network')), false);
  assertEquals(sessionEnded(new ApiError(500, 'internal')), false);
  assertEquals(sessionEnded(new Error('x')), false);
});

Deno.test('channels: list, add by link, switch on and off', async () => {
  const { f, seen } = fakeFetch(200, { ok: true });
  const api = apiClient('https://x/api', 'd', f);
  await api.channels();
  await api.addChannel('@ux_jobs');
  await api.setChannelEnabled(3, false);
  assertEquals(seen.map((s) => [s.init.method, s.url, s.init.body ?? null]), [
    ['GET', 'https://x/api/channels', null],
    ['POST', 'https://x/api/channels', '{"input":"@ux_jobs"}'],
    ['PATCH', 'https://x/api/channels/3', '{"enabled":false}'],
  ]);
});
