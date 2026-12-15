export type Period = 'h' | 'd' | 'w';
export type Engine = 'linkedin' | 'google';

const LINKEDIN_TPR: Record<Period, string> = { h: 'r3600', d: 'r86400', w: 'r604800' };
const GOOGLE_TBS: Record<Period, string> = { h: 'qdr:h', d: 'qdr:d', w: 'qdr:w' };
const BOARDS = '(site:jobs.ashbyhq.com OR site:boards.greenhouse.io OR site:jobs.lever.co)';

function roleGroup(roles: string[]): string {
  const clean = roles.map((r) => r.replace(/"/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (clean.length === 0) throw new Error('pick at least one role');
  const quoted = clean.map((r) => `"${r}"`).join(' OR ');
  return clean.length > 1 ? `(${quoted})` : quoted;
}

export const linkedinQuery = (roles: string[]) => `${roleGroup(roles)} NOT junior NOT intern`;
export const googleQuery = (roles: string[]) => `${BOARDS} ${roleGroup(roles)} remote`;

/** LinkedIn job search: remote only (f_WT=2), posted within the period, newest first. Opened by Yuliya, never fetched. */
export function linkedinUrl(roles: string[], period: Period): string {
  const p = new URLSearchParams({
    keywords: linkedinQuery(roles),
    f_WT: '2',
    f_TPR: LINKEDIN_TPR[period],
    sortBy: 'DD',
  });
  return `https://www.linkedin.com/jobs/search/?${p}`;
}

/** Google search over the three ATS board hosts, limited to the period. Opened by Yuliya, never fetched. */
export function googleUrl(roles: string[], period: Period): string {
  const p = new URLSearchParams({ q: googleQuery(roles), tbs: GOOGLE_TBS[period] });
  return `https://www.google.com/search?${p}`;
}

export const searchUrl = (engine: Engine, roles: string[], period: Period) =>
  engine === 'linkedin' ? linkedinUrl(roles, period) : googleUrl(roles, period);
export const searchQuery = (engine: Engine, roles: string[]) =>
  engine === 'linkedin' ? linkedinQuery(roles) : googleQuery(roles);
