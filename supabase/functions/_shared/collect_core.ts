import { evaluate } from './filters.ts';
import { AGGREGATORS } from './sources/aggregators.ts';
import {
  ashbyBoard,
  greenhouseApplyDescription,
  greenhouseJobUrl,
  greenhouseList,
  leverBoard,
} from './sources/ats.ts';
import type { SourceSpec } from './sources/common.ts';
import { telegramChannel } from './sources/telegram.ts';
import { canonicalUrl, containsPhrase, normCompany, titleKey } from './text.ts';
import type { AggregatorCode, AtsCode, Evaluation, NormalizedJob, Settings, SourceCode } from './types.ts';

export interface CollectDeps {
  fetchText(url: string): Promise<{ status: number; body: string }>;
  ingest(row: Record<string, unknown>): Promise<{ seen?: boolean; job_id?: number; merged?: boolean }>;
  isSeen(source: SourceCode, externalId: string): Promise<boolean>;
  loadSettings(): Promise<Settings>;
  /** last_ok_at: the last run that fetched and parsed successfully (null = never; that run is silent). */
  loadSource(code: SourceCode): Promise<{ enabled: boolean; last_ok_at: string | null }>;
  saveSourceRun(code: SourceCode, status: string, count: number): Promise<void>;
  staleCompanies(limit: number): Promise<
    {
      id: number;
      name: string;
      ats: AtsCode;
      slug: string;
      last_checked_at: string | null;
      last_ok_at: string | null;
    }[]
  >;
  saveCompanyRun(id: number, status: string): Promise<void>;
  /** Enabled Telegram channels; last_ok_at null = never read successfully (that run is silent). */
  enabledChannels(): Promise<{ id: number; username: string; last_ok_at: string | null }[]>;
  saveChannelRun(id: number, status: string): Promise<void>;
  now(): Date;
}

const ATS_HOST = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com)$/i;

function host(u: string): string {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
}

/** Cross-source key: prefer the company's own ATS URL when any copy carries one. */
export function urlKey(job: NormalizedJob): string {
  const pick = [job.applyUrl, job.listingUrl].find((u) => u && ATS_HOST.test(host(u))) ?? job.listingUrl;
  return canonicalUrl(pick)
    .replace('//job-boards.greenhouse.io/', '//boards.greenhouse.io/')
    .replace(/\/(apply|application)$/, '');
}

export function toRow(job: NormalizedJob, ev: Evaluation, allowNotify: boolean): Record<string, unknown> {
  return {
    source: job.source,
    external_id: job.externalId,
    title: job.title,
    company: job.company,
    listing_url: job.listingUrl,
    apply_url: job.applyUrl ?? null,
    location: job.location,
    employment_type: job.employmentType ?? null,
    published_at: job.publishedAt,
    description: job.description,
    status: ev.status,
    reject_reason: ev.rejectReason ?? null,
    location_class: ev.locationClass,
    score: ev.score,
    strong: ev.strong,
    url_key: urlKey(job),
    // Without a company name a title alone would merge unrelated jobs: give the posting its own key.
    title_key: normCompany(job.company)
      ? titleKey(job.company, job.title)
      : `~${job.source}:${job.externalId}`,
    allow_notify: allowNotify,
  };
}

class HttpError extends Error {
  constructor(public status: number) {
    super(`http_${status}`);
  }
}

async function fetchAndParse(spec: SourceSpec, url: string, d: CollectDeps): Promise<NormalizedJob[]> {
  let res: { status: number; body: string };
  try {
    res = await d.fetchText(url);
  } catch {
    throw new Error('fetch_error');
  }
  if (res.status !== 200) throw new HttpError(res.status);
  try {
    return spec.parse(res.body);
  } catch {
    throw new Error('parse_error');
  }
}

const statusOf = (e: unknown) =>
  e instanceof HttpError
    ? e.message
    : e instanceof Error && /^(fetch|parse)_error$/.test(e.message)
    ? e.message
    : 'error';

const roleMatches = (title: string, s: Settings) =>
  s.roleInclude.some((p) => containsPhrase(title, p)) && !s.roleExclude.some((p) => containsPhrase(title, p));

export async function collectAggregator(
  code: AggregatorCode,
  d: CollectDeps,
): Promise<{ status: string; fetched: number; fresh: number }> {
  const src = await d.loadSource(code);
  if (!src.enabled) return { status: 'disabled', fetched: 0, fresh: 0 };
  const settings = await d.loadSettings();
  const spec = AGGREGATORS[code];
  let jobs: NormalizedJob[];
  try {
    jobs = await fetchAndParse(spec, spec.url, d);
  } catch (e) {
    const status = statusOf(e);
    await d.saveSourceRun(code, status, 0);
    return { status, fetched: 0, fresh: 0 };
  }
  const allowNotify = src.last_ok_at !== null;
  let fresh = 0;
  for (const job of jobs) {
    if (await d.isSeen(job.source, job.externalId)) continue;
    const res = await d.ingest(toRow(job, evaluate(job, settings, d.now()), allowNotify));
    if (!res.seen) fresh++;
  }
  await d.saveSourceRun(code, 'ok', fresh);
  return { status: 'ok', fetched: jobs.length, fresh };
}

function atsSpec(c: { ats: AtsCode; slug: string; name: string }): SourceSpec {
  if (c.ats === 'greenhouse') return greenhouseList(c.slug, c.name);
  if (c.ats === 'lever') return leverBoard(c.slug, c.name);
  return ashbyBoard(c.slug, c.name);
}

export async function collectAts(
  d: CollectDeps,
  batchSize = 10,
): Promise<{ companies: number; fresh: number }> {
  const settings = await d.loadSettings();
  const companies = await d.staleCompanies(batchSize);
  let fresh = 0;
  for (const c of companies) {
    try {
      const spec = atsSpec(c);
      const jobs = await fetchAndParse(spec, spec.url, d);
      const allowNotify = c.last_ok_at !== null;
      for (let job of jobs) {
        // Boards list every role in the company; only design roles are worth storing.
        if (!roleMatches(job.title, settings)) continue;
        if (await d.isSeen(job.source, job.externalId)) continue;
        if (c.ats === 'greenhouse') {
          const id = job.externalId.slice(c.slug.length + 1);
          const r = await d.fetchText(greenhouseJobUrl(c.slug, id));
          if (r.status === 200) job = greenhouseApplyDescription(job, r.body);
        }
        const res = await d.ingest(toRow(job, evaluate(job, settings, d.now()), allowNotify));
        if (!res.seen) fresh++;
      }
      await d.saveCompanyRun(c.id, 'ok');
    } catch (e) {
      await d.saveCompanyRun(c.id, statusOf(e));
    }
  }
  return { companies: companies.length, fresh };
}

/** Any form of design / designer / UX / UI, in English or Russian, as a whole word. */
const DESIGN_WORD = /(?<![\p{L}\p{N}])(design\p{L}*|ux|ui|дизайн\p{L}*)(?![\p{L}\p{N}])/iu;

/** Course and webinar ads; checked on channel post titles only, since real posts may offer courses as a perk. */
const AD_WORD =
  /(?<![\p{L}\p{N}])(курс(?:а|е|ы|ов|ом)?|професси[яию]|скидк\p{L}*|вебинар\p{L}*|интенсив\p{L}*|промокод\p{L}*|courses?|webinars?|bootcamps?)(?![\p{L}\p{N}])/iu;

/**
 * Every enabled channel in one run. Posts are kept when the title is a role or the text talks about
 * design (so a near-miss stays auditable as a rejected row); course ads and everything else are not stored.
 */
export async function collectChannels(d: CollectDeps): Promise<{ channels: number; fresh: number }> {
  const settings = await d.loadSettings();
  const channels = await d.enabledChannels();
  let fresh = 0;
  for (const c of channels) {
    try {
      const spec = telegramChannel(c.username);
      const jobs = await fetchAndParse(spec, spec.url, d);
      const allowNotify = c.last_ok_at !== null;
      for (const job of jobs) {
        if (AD_WORD.test(job.title)) continue;
        if (!roleMatches(job.title, settings) && !DESIGN_WORD.test(`${job.title}\n${job.description}`)) {
          continue;
        }
        if (await d.isSeen(job.source, job.externalId)) continue;
        const res = await d.ingest(toRow(job, evaluate(job, settings, d.now()), allowNotify));
        if (!res.seen) fresh++;
      }
      await d.saveChannelRun(c.id, 'ok');
    } catch (e) {
      await d.saveChannelRun(c.id, statusOf(e));
    }
  }
  return { channels: channels.length, fresh };
}
