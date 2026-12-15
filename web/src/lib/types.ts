export type JobState = 'saved' | 'hidden' | 'applied' | null;

export interface FeedJob {
  id: number;
  title: string;
  company: string;
  location: string;
  location_class: 'eligible' | 'unclear' | 'restricted';
  strong: boolean;
  score: number;
  published_at: string;
  first_seen_at: string;
  state: JobState;
  opened_at: string | null;
  /** When the state last changed. */
  acted_at?: string | null;
  sources: { source: string; listing_url: string }[];
}

export interface AppSettings {
  roleInclude: string[];
  roleExclude: string[];
  searchRoles: string[];
  instant: boolean;
  paused: boolean;
  digestTimes: string[];
  quietStart: string;
  quietEnd: string;
}

export interface Company {
  id: number;
  name: string;
  ats: 'greenhouse' | 'lever' | 'ashby';
  slug: string;
  enabled: boolean;
  last_checked_at: string | null;
  last_status: string | null;
}

export const SOURCE_LABEL: Record<string, string> = {
  remotive: 'Remotive',
  remoteok: 'Remote OK',
  himalayas: 'Himalayas',
  wwr: 'We Work Remotely',
  jobicy: 'Jobicy',
  greenhouse: 'Greenhouse',
  lever: 'Lever',
  ashby: 'Ashby',
  telegram: 'Telegram',
};

/** Display name of a source: `tg:<name>` → `t.me/<name>`, the same rule as the server. */
export function sourceLabel(code: string): string {
  if (code.startsWith('tg:')) return `t.me/${code.slice(3)}`;
  return SOURCE_LABEL[code] ?? code;
}

export interface Channel {
  id: number;
  username: string;
  note: string;
  enabled: boolean;
  last_checked_at: string | null;
  last_status: string | null;
}
