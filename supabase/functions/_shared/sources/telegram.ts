import { htmlToText } from '../text.ts';
import type { NormalizedJob } from '../types.ts';
import { cleanTitle, collect, MAX_DESCRIPTION, type SourceSpec, toIso } from './common.ts';

/**
 * Public Telegram channels, read only through their web preview t.me/s/<username> (no login, no API).
 * Posts are free text, so title, company and location come from a few common shapes:
 *   "Title — Company" · "Title в Company: <url>" · "TITLE | LOCATION | COMPANY" · "Title / Company / 📍City".
 */

const NAME = /^[a-z][a-z0-9_]{4,31}$/;
/** t.me paths that are never channels. */
const RESERVED = new Set(['joinchat', 'addstickers', 'addemoji', 'share', 'proxy', 'socks', 'login', 'iv']);
const TG_HOSTS = new Set(['t.me', 'www.t.me', 'telegram.me', 'www.telegram.me']);
const ATS_HOST = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com)$/i;
const TITLE_MAX = 120;

/** "@name", "name", "t.me/name", "https://t.me/s/name", "telegram.me/name/123" → "name"; anything else → null. */
export function parseChannelInput(input: string): string | null {
  const raw = String(input ?? '').trim();
  const bare = raw.replace(/^@/, '').toLowerCase();
  if (NAME.test(bare)) return bare;
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || !TG_HOSTS.has(u.hostname.toLowerCase())) return null;
  const parts = u.pathname.split('/').filter(Boolean);
  const name = (parts[0] === 's' ? parts[1] : parts[0])?.toLowerCase() ?? '';
  return NAME.test(name) && !RESERVED.has(name) ? name : null;
}

export function telegramChannel(username: string): SourceSpec {
  return {
    url: `https://t.me/s/${encodeURIComponent(username)}`,
    parse: (body) => parseChannelPage(body, username),
  };
}

const host = (u: string) => {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return '';
  }
};

const decodeAttr = (s: string) => htmlToText(s).trim();

/** The first useful outside link: an ATS board first, then any other non-Telegram link. */
function pickApplyUrl(hrefs: string[]): string | undefined {
  const outside = hrefs.filter((h) => /^https?:\/\//i.test(h) && host(h) && !TG_HOSTS.has(host(h)));
  return outside.find((h) => ATS_HOST.test(host(h))) ?? outside[0];
}

const LOCATION_WORD =
  /^(remote|fully remote|remote global|worldwide|anywhere|hybrid|on-?site|office|удал[её]нно|удал[её]нка|гибрид|офис)(?![\p{L}\p{N}])/iu;
const LOCATION_LABEL =
  /^(?:📍|локация\s*[:—–-]|location\s*[:—–-]|формат(?: работы)?\s*[:—–-]|format\s*[:—–-])\s*/i;

const stripTags = (s: string) =>
  s.replace(/https?:\/\/\S+/g, ' ').replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(/\s+/g, ' ').trim();

/** Leading emoji and symbols off, cut at the first sentence end, at most 120 chars on a word boundary. */
function tidyTitle(s: string): string {
  let t = stripTags(s).replace(/^[^\p{L}\p{N}(«"]+/u, '').replace(/[\s:,;—–-]+$/u, '');
  const end = /[.!?…](?=\s|$)/u.exec(t);
  if (end && end.index >= 10) t = t.slice(0, end.index);
  t = t.replace(/[^\p{L}\p{N})\]»"]+$/u, '').trim();
  if (t.length > TITLE_MAX) {
    const cut = t.slice(0, TITLE_MAX - 1);
    const space = cut.lastIndexOf(' ');
    t = (space > 60 ? cut.slice(0, space) : cut).replace(/[\s,;:—–-]+$/u, '') + '…';
  }
  return cleanTitle(t);
}

/** A company line without its "Company:" label or links emptied to "( )". */
const tidyCompany = (s: string) =>
  cleanTitle(stripTags(s).replace(/^(?:компания|company)\s*[:—–-]\s*/i, '').replace(/\(\s*\)/g, ''));

const short = (s: string, max = 40) => s.length >= 2 && s.length <= max && s.split(' ').length <= 6;

interface Head {
  title: string;
  company: string;
  location: string;
}

const B = '(?![\\p{L}\\p{N}])';
/** An opening greeting or announcement with no role in it: "Всем привет.", "Держите свежую вакансию!". */
const GREETING = new RegExp(
  `^(?:всем привет|привет(?:ствуем)?|здравствуйте|добрый (?:день|вечер)|доброе утро|hi(?: all| everyone| there)?|hello|hey|` +
    `держите[^.!?\\n]{0,30}|(?:свежая|новая|горячая) ваканси[яи]|new (?:job|vacancy|role))${B}[\\s.!?:,)]*`,
  'iu',
);
/** A label in front of the role: "Вакансия: UX/UI-дизайнер". */
const ROLE_LABEL = /^(?:ваканси[яи]|позиция|должность|vacancy|position)\s*[:—–-]\s*/iu;
/** Any design word; a head line without one is not the role, so the role is looked for further on. */
const DESIGN_HINT = /(?<![\p{L}\p{N}])(design\p{L}*|дизайн\p{L}*|ux|ui)(?![\p{L}\p{N}])/iu;
/** A role noun, the anchor of the sentence taken as the title. */
const ROLE_NOUN = /(?<![\p{L}\p{N}])(дизайнер\p{L}*|designers?)(?![\p{L}\p{N}])/iu;
/** What follows "Title —" when it is not a company: a level, a salary or a number. */
const NOT_COMPANY =
  /^(?:senior|middle|junior|lead|staff|principal|sr|jr|синьор|сеньор|мидл|джун\p{L}*|от|до|[$€₽£]|\d)(?![\p{L}])/iu;

/** Lines with words only, the opening greeting and a "Vacancy:" label removed. */
function headLines(lines: string[]): string[] {
  const out = lines.filter((l) => /[\p{L}\p{N}]/u.test(stripTags(l)));
  while (out.length) {
    const first = out[0].replace(GREETING, '').replace(ROLE_LABEL, '').trim();
    if (first) {
      out[0] = first;
      break;
    }
    out.shift();
  }
  return out;
}

/** A hiring verb; a sentence naming a designer becomes the title only with one, so articles keep their own. */
const HIRING =
  /(?<![\p{L}\p{N}])(ищем|ищет|ищу|нужен|нужна|требуется|ваканси\p{L}*|hiring|looking for)(?![\p{L}\p{N}])/iu;

/** The first hiring sentence in the first lines that names a designer, cut after the role: "ищем UX/UI-дизайнера". */
function roleSentence(lines: string[]): string {
  for (const line of lines.slice(0, 8)) {
    for (const s of stripTags(line).split(/(?<=[.!?…])\s+/u)) {
      const m = ROLE_NOUN.exec(s);
      if (!m || !HIRING.test(s)) continue;
      const end = m.index + m[0].length;
      const cut = /,|;|\s(?:для|for|to|в команд\p{L}*)\s/iu.exec(s.slice(end));
      return tidyTitle(cut ? s.slice(0, end + cut.index) : s);
    }
  }
  return '';
}

/** Title, company and location from the first lines of a post. */
export function readHead(raw: string[]): Head {
  const lines = headLines(raw);
  const head = readShape(lines);
  if (!DESIGN_HINT.test(head.title)) head.title = roleSentence(lines) || head.title;
  return head;
}

function readShape(lines: string[]): Head {
  const locIndex = lines.findIndex((l, i) => i <= 3 && LOCATION_LABEL.test(l));
  let location = locIndex >= 0 ? stripTags(lines[locIndex].replace(LOCATION_LABEL, '')) : '';
  const first = lines[0] ?? '';

  const dash = /^(.{3,100}?)\s*[—–]\s+(.+)$/u.exec(stripTags(first));
  if (dash && short(dash[2])) {
    const second = cleanTitle(dash[2]);
    if (LOCATION_WORD.test(second)) {
      return { title: tidyTitle(dash[1]), company: '', location: location || second };
    }
    if (NOT_COMPANY.test(second)) return { title: tidyTitle(dash[1]), company: '', location };
    return { title: tidyTitle(dash[1]), company: second, location };
  }

  const at = /^(.{3,100}?)\s+в\s+(.{2,40}?):\s*https?:\/\//u.exec(first) ??
    /^(.{3,100}?)\s+at\s+([^,]{2,40})$/u.exec(stripTags(first));
  if (at && short(at[2])) return { title: tidyTitle(at[1]), company: cleanTitle(at[2]), location };

  const pipes = stripTags(first).split(/\s+\|\s+/).map((p) => p.trim()).filter(Boolean);
  if (pipes.length >= 3) {
    return {
      title: tidyTitle(pipes[0]),
      company: cleanTitle(pipes[pipes.length - 1]),
      location: location || pipes.slice(1, -1).join(', '),
    };
  }
  if (pipes.length === 2) {
    const second = pipes[1];
    if (LOCATION_WORD.test(second)) {
      return { title: tidyTitle(pipes[0]), company: '', location: location || second };
    }
    if (short(second)) return { title: tidyTitle(pipes[0]), company: cleanTitle(second), location };
  }

  if (locIndex === 2 || locIndex === 1) {
    const second = locIndex === 2 ? stripTags(lines[1]) : '';
    const company = second && !LOCATION_WORD.test(second) && short(tidyCompany(second))
      ? tidyCompany(second)
      : '';
    if (!location && second && LOCATION_WORD.test(second)) location = second;
    return { title: tidyTitle(first), company, location };
  }
  return { title: tidyTitle(first), company: '', location };
}

const POST = /<div class="tgme_widget_message_wrap[^"]*"[\s\S]*?(?=<div class="tgme_widget_message_wrap|$)/g;

/** One t.me/s page → one job per post with text. Throws when the page has no public channel preview. */
export function parseChannelPage(html: string, username: string): NormalizedJob[] {
  if (!/class="tgme_channel_info[\s"]/.test(html)) throw new Error('parse: telegram');
  const name = username.toLowerCase();
  const posts = html.match(POST) ?? [];
  return collect(posts, (p) => {
    const id = /data-post="([^"]+)"/.exec(p)?.[1];
    const textHtml = /<div class="tgme_widget_message_text js-message_text"[^>]*>([\s\S]*?)<\/div>/.exec(p)
      ?.[1];
    const time = /<time datetime="([^"]+)"/.exec(p)?.[1];
    if (!id || !textHtml || !time) return null;
    const text = htmlToText(textHtml);
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) return null;
    const head = readHead(lines);
    if (!head.title) return null;

    const textLinks = [...textHtml.matchAll(/<a[^>]*\shref="([^"]+)"/g)].map((m) => decodeAttr(m[1]));
    const buttons = [...p.matchAll(/class="tgme_widget_message_inline_button[^"]*"[^>]*\shref="([^"]+)"/g)]
      .map((m) => decodeAttr(m[1]));
    const post = id.toLowerCase();
    return {
      source: `tg:${name}`,
      externalId: post,
      title: head.title,
      company: head.company,
      listingUrl: `https://t.me/${post}`,
      applyUrl: pickApplyUrl([...textLinks, ...buttons]),
      location: head.location,
      publishedAt: toIso(time),
      description: text.slice(0, MAX_DESCRIPTION),
    };
  });
}
