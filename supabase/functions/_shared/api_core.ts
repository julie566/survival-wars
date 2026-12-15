import { errorText } from './auth.ts';
import { parseBoardUrl } from './company_url.ts';
import { parseChannelInput } from './sources/telegram.ts';
import type { AtsCode, Settings } from './types.ts';
import type { VerifyResult } from './webapp_auth.ts';

export type JobState = 'saved' | 'hidden' | 'applied' | null;

export interface ApiDeps {
  verify(initData: string): Promise<VerifyResult>;
  feed(): Promise<unknown[]>;
  lastUpdate(): Promise<string | null>;
  /** false when the job does not exist */
  setAction(jobId: number, state: JobState): Promise<boolean>;
  setOpened(jobId: number): Promise<boolean>;
  getSettings(): Promise<Settings>;
  patchSettings(patch: Partial<Settings>): Promise<Settings>;
  listCompanies(): Promise<unknown[]>;
  companyExists(ats: AtsCode, slug: string): Promise<boolean>;
  /** Asks the board's public API whether it answers; name when the board reports one. */
  boardExists(ats: AtsCode, slug: string): Promise<{ ok: boolean; name?: string }>;
  addCompany(ats: AtsCode, slug: string, name: string): Promise<unknown>;
  /** false when the company does not exist */
  setCompanyEnabled(id: number, enabled: boolean): Promise<boolean>;
  listChannels(): Promise<unknown[]>;
  /** true when the channel is already in the list */
  channelExists(username: string): Promise<boolean>;
  /** true when t.me/s/<username> shows a public message list */
  channelIsPublic(username: string): Promise<boolean>;
  /** Inserts the channel enabled, with an empty note. */
  addChannel(username: string): Promise<unknown>;
  /** false when the channel does not exist */
  setChannelEnabled(id: number, enabled: boolean): Promise<boolean>;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, x-telegram-init-data',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const MAX_BODY = 16_384;
const STATES = new Set(['saved', 'hidden', 'applied']);
const LIST_KEYS = ['roleInclude', 'roleExclude', 'searchRoles'] as const;
const FLAG_KEYS = ['instant', 'paused'] as const;

const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
const fail = (status: number, error: string) => json({ error }, status);

class HttpError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

async function readBody(req: Request): Promise<any> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw new HttpError(413, 'too_large');
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'bad_json');
  }
}

function settingsView(s: Settings) {
  return {
    roleInclude: s.roleInclude,
    roleExclude: s.roleExclude,
    searchRoles: s.searchRoles,
    instant: s.instant,
    paused: s.paused,
    digestTimes: s.digestTimes,
    quietStart: s.quietStart,
    quietEnd: s.quietEnd,
  };
}

/** Keeps only the keys the app may change; lists are trimmed, lowercased and de-duplicated. */
function validPatch(body: unknown): Partial<Settings> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_settings');
  const b = body as Record<string, unknown>;
  const patch: Partial<Settings> = {};
  for (const k of LIST_KEYS) {
    if (!(k in b)) continue;
    const v = b[k];
    if (!Array.isArray(v) || v.length > 100 || v.some((x) => typeof x !== 'string')) {
      throw new HttpError(400, 'bad_settings');
    }
    const items = [...new Set((v as string[]).map((x) => x.trim().toLowerCase()).filter(Boolean))];
    if (items.some((x) => x.length > 60)) throw new HttpError(400, 'bad_settings');
    if (k === 'roleInclude' && items.length === 0) throw new HttpError(400, 'bad_settings');
    patch[k] = items;
  }
  for (const k of FLAG_KEYS) {
    if (!(k in b)) continue;
    if (typeof b[k] !== 'boolean') throw new HttpError(400, 'bad_settings');
    patch[k] = b[k] as boolean;
  }
  return patch;
}

const nameFromSlug = (slug: string) => slug.charAt(0).toUpperCase() + slug.slice(1);

async function addCompany(body: any, d: ApiDeps): Promise<Response> {
  const board = typeof body?.url === 'string' ? parseBoardUrl(body.url) : null;
  if (!board) return fail(400, 'unknown_board_link');
  if (await d.companyExists(board.ats, board.slug)) return fail(409, 'already_added');
  const found = await d.boardExists(board.ats, board.slug);
  if (!found.ok) return fail(422, 'board_not_found');
  const given = typeof body?.name === 'string' ? body.name.trim().slice(0, 80) : '';
  const name = given || found.name?.trim() || nameFromSlug(board.slug);
  return json(await d.addCompany(board.ats, board.slug, name), 201);
}

async function addChannel(body: any, d: ApiDeps): Promise<Response> {
  const username = typeof body?.input === 'string' ? parseChannelInput(body.input) : null;
  if (!username) return fail(400, 'unknown_channel_link');
  if (await d.channelExists(username)) return fail(409, 'already_added');
  if (!(await d.channelIsPublic(username))) return fail(422, 'channel_not_public');
  return json(await d.addChannel(username), 201);
}

async function setEnabled(req: Request, id: string, set: (id: number, on: boolean) => Promise<boolean>) {
  const body = await readBody(req);
  if (typeof body?.enabled !== 'boolean') return fail(400, 'bad_enabled');
  return (await set(Number(id), body.enabled)) ? json({ ok: true }) : fail(404, 'not_found');
}

async function route(req: Request, path: string, d: ApiDeps): Promise<Response> {
  const m = req.method;
  if (m === 'GET' && path === '/feed') {
    const [jobs, updatedAt] = await Promise.all([d.feed(), d.lastUpdate()]);
    return json({ jobs, updatedAt });
  }

  const job = /^\/jobs\/([^/]+)\/(state|opened)$/.exec(path);
  if (job && m === 'POST') {
    const id = /^\d{1,15}$/.test(job[1]) ? Number(job[1]) : NaN;
    if (!Number.isSafeInteger(id)) return fail(404, 'not_found');
    if (job[2] === 'opened') return (await d.setOpened(id)) ? json({ ok: true }) : fail(404, 'not_found');
    const body = await readBody(req);
    const state = body?.state;
    if (!(state === null || (typeof state === 'string' && STATES.has(state)))) return fail(400, 'bad_state');
    return (await d.setAction(id, state)) ? json({ ok: true }) : fail(404, 'not_found');
  }

  if (path === '/settings') {
    if (m === 'GET') return json(settingsView(await d.getSettings()));
    if (m === 'PATCH') return json(settingsView(await d.patchSettings(validPatch(await readBody(req)))));
  }

  if (path === '/companies') {
    if (m === 'GET') return json(await d.listCompanies());
    if (m === 'POST') return addCompany(await readBody(req), d);
  }

  const company = /^\/companies\/(\d{1,15})$/.exec(path);
  if (company && m === 'PATCH') return setEnabled(req, company[1], d.setCompanyEnabled);

  if (path === '/channels') {
    if (m === 'GET') return json(await d.listChannels());
    if (m === 'POST') return addChannel(await readBody(req), d);
  }

  const channel = /^\/channels\/(\d{1,15})$/.exec(path);
  if (channel && m === 'PATCH') return setEnabled(req, channel[1], d.setChannelEnabled);

  return fail(404, 'not_found');
}

/** The Mini App API. Every route but the CORS preflight needs valid Telegram init data. */
export async function handleApi(req: Request, d: ApiDeps): Promise<Response> {
  if (req.method === 'OPTIONS') return json(null, 204);
  const pathname = new URL(req.url).pathname;
  const at = pathname.indexOf('/api');
  const path = (at >= 0 ? pathname.slice(at + 4) : pathname).replace(/\/+$/, '') || '/';

  try {
    const auth = await d.verify(req.headers.get('x-telegram-init-data') ?? '');
    if (!auth.ok) return fail(401, 'unauthorized');
    return await route(req, path, d);
  } catch (e) {
    if (e instanceof HttpError) return fail(e.status, e.code);
    console.error('api failed', errorText(e));
    return fail(500, 'internal');
  }
}
