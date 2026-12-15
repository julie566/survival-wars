import type { FeedJob } from './types.ts';

export interface Triage {
  fresh: { strong: FeedJob[]; matches: FeedJob[]; check: FeedJob[] };
  saved: FeedJob[];
  applied: FeedJob[];
}

/** new = no state yet; hidden jobs are dropped. Order is kept (the API sends newest first). */
export function triage(jobs: FeedJob[]): Triage {
  const t: Triage = { fresh: { strong: [], matches: [], check: [] }, saved: [], applied: [] };
  for (const j of jobs) {
    if (j.state === 'hidden') continue;
    if (j.state === 'saved') t.saved.push(j);
    else if (j.state === 'applied') t.applied.push(j);
    else if (j.location_class !== 'eligible') t.fresh.check.push(j);
    else if (j.strong) t.fresh.strong.push(j);
    else t.fresh.matches.push(j);
  }
  return t;
}

export const ATS_SOURCES = new Set(['greenhouse', 'lever', 'ashby']);

export type SourceGroup = 'job boards' | 'companies' | 'telegram';

export function sourceGroup(j: FeedJob): SourceGroup {
  const s = j.sources.map((x) => x.source);
  if (s.some((x) => ATS_SOURCES.has(x))) return 'companies';
  if (s.some((x) => x === 'telegram' || x.startsWith('tg:'))) return 'telegram';
  return 'job boards';
}

export const LOCATION_OPTIONS = ['works from georgia', 'needs checking'] as const;
export const SOURCE_OPTIONS: SourceGroup[] = ['job boards', 'companies', 'telegram'];

export interface Filters {
  loc: string[];
  src: string[];
  role: string[];
  strongOnly: boolean;
}

export const EMPTY_FILTERS: Filters = { loc: [], src: [], role: [], strongOnly: false };

export const isDefault = (f: Filters) => !f.strongOnly && !f.loc.length && !f.src.length && !f.role.length;
export const activeCount = (f: Filters) =>
  f.loc.length + f.src.length + f.role.length + (f.strongOnly ? 1 : 0);

/** Lowercase words only, with "ui ux" read as "ux ui" so both spellings of the role match. */
const words = (s: string) =>
  ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\bui ux\b/g, 'ux ui')} `;

const locationOf = (
  j: FeedJob,
) => (j.location_class === 'eligible' ? 'works from georgia' : 'needs checking');

/** A group with nothing picked means any. */
export function applyFilters(jobs: FeedJob[], f: Filters): FeedJob[] {
  return jobs.filter((j) =>
    (!f.strongOnly || j.strong) &&
    (!f.loc.length || f.loc.includes(locationOf(j))) &&
    (!f.src.length || f.src.includes(sourceGroup(j))) &&
    (!f.role.length || f.role.some((r) => words(j.title).includes(words(r))))
  );
}

export const filterCount = (jobs: FeedJob[], f: Filters) => applyFilters(jobs, f).length;

export function ageText(iso: string, now: Date): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '';
  const min = Math.floor((now.getTime() - t) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return h === 1 ? '1 hour ago' : `${h} hours ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? '1 day ago' : `${d} days ago`;
}

/** Calendar day in Tbilisi (UTC+4, no DST). */
const tbilisiDay = (ms: number) => Math.floor((ms + 4 * 3600_000) / 86400_000);

export function appliedText(iso: string | null | undefined, now: Date): string {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return 'applied';
  const days = tbilisiDay(now.getTime()) - tbilisiDay(t);
  if (days <= 0) return 'applied today';
  if (days === 1) return 'applied yesterday';
  return `applied ${days} days ago`;
}
