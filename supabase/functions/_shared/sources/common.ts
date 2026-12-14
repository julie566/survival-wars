import { htmlToText } from '../text.ts';
import type { NormalizedJob } from '../types.ts';

export interface SourceSpec {
  url: string;
  parse(body: string): NormalizedJob[];
}

export const MAX_DESCRIPTION = 4000;

export function parseJson(body: string, source: string): any {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`parse: ${source}`);
  }
}

/** Any date input → ISO UTC string, or throws. Strings without a timezone are treated as UTC. */
export function toIso(v: string | number): string {
  let d: Date;
  if (typeof v === 'number' || /^\d+$/.test(String(v))) {
    const n = Number(v);
    d = new Date(n < 1e12 ? n * 1000 : n);
  } else {
    const s = String(v).trim();
    const hasTz = /(z|[+-]\d\d:?\d\d)$/i.test(s) || /\b(gmt|utc)\b|[+-]\d{4}$/i.test(s);
    d = new Date(hasTz || !/^\d{4}-\d\d-\d\dT/.test(s) ? s : s + 'Z');
  }
  if (!Number.isFinite(d.getTime())) throw new Error(`bad date: ${v}`);
  return d.toISOString();
}

export const plain = (html: string | undefined | null) => htmlToText(html ?? '').slice(0, MAX_DESCRIPTION);
export const cleanTitle = (t: string | undefined | null) => htmlToText(t ?? '').replace(/\s+/g, ' ').trim();

export const joinLocations = (parts: (string | undefined | null)[]) =>
  [...new Set(parts.map((p) => (p ?? '').trim()).filter(Boolean))].join('; ');

/** Map items, skipping ones that are missing essentials or have bad dates. */
export function collect<T>(items: T[], map: (i: T) => NormalizedJob | null): NormalizedJob[] {
  const out: NormalizedJob[] = [];
  for (const i of items) {
    try {
      const j = map(i);
      if (j && j.title && j.listingUrl) out.push(j);
    } catch {
      // skip malformed item
    }
  }
  return out;
}
