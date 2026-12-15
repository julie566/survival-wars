import type { AtsCode } from './types.ts';

const HOSTS: Record<string, AtsCode> = {
  'boards.greenhouse.io': 'greenhouse',
  'job-boards.greenhouse.io': 'greenhouse',
  'jobs.lever.co': 'lever',
  'jobs.ashbyhq.com': 'ashby',
};

/** Turns a pasted career-board link into its ATS and board slug, or null when it is not one we read. */
export function parseBoardUrl(input: string): { ats: AtsCode; slug: string } | null {
  const raw = input.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const ats = HOSTS[url.hostname.toLowerCase()];
  if (!ats) return null;
  let slug = '';
  try {
    slug = decodeURIComponent(url.pathname.split('/').filter(Boolean)[0] ?? '').toLowerCase();
  } catch {
    return null;
  }
  if (!/^[a-z0-9._-]+$/.test(slug)) return null;
  return { ats, slug };
}
