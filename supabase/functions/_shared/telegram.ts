import { type SourceCode, sourceLabel } from './types.ts';

export interface JobForMessage {
  id: number;
  title: string;
  company: string;
  location: string;
  published_at: string;
  sources: { source: SourceCode; listing_url: string }[];
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function relativeTime(iso: string, now: Date): string {
  const min = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(min) || min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? '1 day ago' : `${d} days ago`;
}

const link = (url: string, text: string) => `<a href="${escapeHtml(url)}">${escapeHtml(text)}</a>`;
const label = (s: SourceCode) => sourceLabel(s);
/** Every source by name, each linked to its own listing (aggregator terms ask for attribution and a link back). */
const sourceLinks = (j: JobForMessage) =>
  j.sources.map((s) => link(s.listing_url, label(s.source))).join(', ');

export function formatJob(j: JobForMessage, now: Date): { text: string; reply_markup: unknown } {
  const url = j.sources[0]?.listing_url ?? '';
  // Instant alerts are only sent for strong matches.
  const text = [
    'strong match, looks like your type',
    '',
    `<b>${link(url, j.title)}</b>`,
    `${escapeHtml(j.company)}, ${escapeHtml(j.location || 'location not set')}`,
    `published ${relativeTime(j.published_at, now)} via ${sourceLinks(j)}`,
  ].join('\n');
  const actions = [{ text: 'save', callback_data: `save:${j.id}` }, {
    text: 'hide',
    callback_data: `hide:${j.id}`,
  }];
  return {
    text,
    reply_markup: { inline_keyboard: url ? [[{ text: 'open job', url }], actions] : [actions] },
  };
}

export const APP_BUTTON_TEXT = 'open survival wars';

/** Inline button that opens the Mini App; undefined until the app has a URL. */
export function appButton(appUrl: string) {
  return appUrl ? { inline_keyboard: [[{ text: APP_BUTTON_TEXT, web_app: { url: appUrl } }]] } : undefined;
}

export const digestMarkup = appButton;

export const DIGEST_LIMIT = 15;

export function formatDigest(jobs: JobForMessage[], _now: Date, total: number): string {
  const lines = [`<b>${total} new job${total === 1 ? '' : 's'}, filtered and judged</b>`];
  for (const j of jobs.slice(0, DIGEST_LIMIT)) {
    const first = j.sources[0];
    lines.push(
      `• ${link(first?.listing_url ?? '', j.title)} at ${escapeHtml(j.company)}, via ${sourceLinks(j)}`,
    );
  }
  if (total > DIGEST_LIMIT) lines.push(`and ${total - DIGEST_LIMIT} more in the app`);
  return lines.join('\n');
}

/** Calls the Bot API. Errors never carry the request URL (it contains the token) or the original cause. */
export async function tgCall(
  token: string,
  method: string,
  payload: unknown,
  fetchFn: typeof fetch = fetch,
): Promise<any> {
  let r: Response;
  try {
    r = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new Error(`telegram ${method} network error: ${(e as Error)?.name ?? 'Error'}`);
  }
  const data = await r.json().catch(() => ({}));
  if (!data?.ok) throw new Error(`telegram ${method} failed: ${data?.description ?? r.status}`);
  return data.result;
}

export function tg(method: string, payload: unknown): Promise<any> {
  const token = Deno.env.get('TELEGRAM_BOT_TOKEN');
  if (!token) throw new Error('TELEGRAM_BOT_TOKEN missing');
  return tgCall(token, method, payload);
}
