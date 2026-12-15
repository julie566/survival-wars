/** The fixed sources; each Telegram channel is its own source `tg:<username>`. */
export type BuiltinSource =
  | 'remotive'
  | 'remoteok'
  | 'himalayas'
  | 'wwr'
  | 'jobicy'
  | 'greenhouse'
  | 'lever'
  | 'ashby';

export type SourceCode = BuiltinSource | `tg:${string}`;

export type AggregatorCode = 'remotive' | 'remoteok' | 'himalayas' | 'wwr' | 'jobicy';
export type AtsCode = 'greenhouse' | 'lever' | 'ashby';

export const SOURCE_LABEL: Record<BuiltinSource, string> = {
  remotive: 'Remotive',
  remoteok: 'Remote OK',
  himalayas: 'Himalayas',
  wwr: 'We Work Remotely',
  jobicy: 'Jobicy',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
};

/** Display name of a source: `tg:<name>` → `t.me/<name>`, fixed sources by their label. */
export function sourceLabel(code: string): string {
  if (code.startsWith('tg:')) return `t.me/${code.slice(3)}`;
  return SOURCE_LABEL[code as BuiltinSource] ?? code;
}

export interface NormalizedJob {
  source: SourceCode;
  /** Unique within source; ATS: `${slug}:${id}` */
  externalId: string;
  title: string;
  company: string;
  /** The source's own page (attribution link). */
  listingUrl: string;
  applyUrl?: string;
  /** Free text, joined with "; " */
  location: string;
  /** Only when the source gives a structured list (Himalayas). */
  locationRestrictions?: string[];
  employmentType?: string;
  /** ISO 8601 UTC */
  publishedAt: string;
  /** Plain text, max 4000 chars */
  description: string;
}

export type LocationClass = 'eligible' | 'restricted' | 'unclear';

export type RejectReason =
  | 'role'
  | 'title_excluded'
  | 'ukraine'
  | 'hh'
  | 'ru_cis'
  | 'residency'
  | 'mobile_b2c'
  | 'blocked_company'
  | 'stale';

export interface Evaluation {
  status: 'passed' | 'rejected';
  rejectReason?: RejectReason;
  locationClass: LocationClass;
  score: number;
  strong: boolean;
}

export interface Settings {
  roleInclude: string[];
  roleExclude: string[];
  priorityKeywords: string[];
  companyBlocklist: string[];
  blockedDomains: string[];
  strongThreshold: number;
  timezone: string;
  digestTimes: string[];
  quietStart: string;
  quietEnd: string;
  paused: boolean;
  /** Roles used by the Mini App search-link builder. */
  searchRoles: string[];
  /** Send strong matches right away; when off they wait for the digest. */
  instant: boolean;
  /** Public URL of the Mini App; empty until it is deployed. */
  miniAppUrl: string;
}
