/** Lowercase, `&` → "and", every run of non-letter/non-digit chars → one space. Unicode-aware. */
export function normalizePhrase(s: string): string {
  return s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Whole-word phrase match that works for Latin and Cyrillic alike. */
export function containsPhrase(text: string, phrase: string): boolean {
  const p = normalizePhrase(phrase);
  if (!p) return false;
  return (' ' + normalizePhrase(text) + ' ').includes(' ' + p + ' ');
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
  bull: '•',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

const BLOCK_TAG = /<\/?(p|br|div|li|ul|ol|h[1-6]|tr|section|article|blockquote)\b[^>]*>/gi;

/** HTML (possibly entity-escaped, as Greenhouse returns it) → plain text with line breaks. */
export function htmlToText(html: string): string {
  const unescaped = decodeEntities(html);
  const stripped = unescaped
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(BLOCK_TAG, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(stripped)
    .split('\n')
    .map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

const TRACKING_PARAM = /^(utm_|ref$|source$|gh_src$|lever-|src$)/i;

export function canonicalUrl(url: string): string {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return url.trim().toLowerCase();
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const kept = [...u.searchParams.entries()].filter(([k]) => !TRACKING_PARAM.test(k));
  const query = kept.length ? '?' + new URLSearchParams(kept).toString() : '';
  const path = u.pathname.replace(/\/+$/, '');
  return `${u.protocol}//${host}${u.port ? ':' + u.port : ''}${path}${query}`;
}

const COMPANY_SUFFIX = new Set([
  'inc',
  'llc',
  'ltd',
  'gmbh',
  'corp',
  'co',
  'limited',
  'plc',
  'bv',
  'sa',
  'ag',
]);

export function normCompany(name: string): string {
  const tokens = normalizePhrase(name).split(' ').filter(Boolean);
  while (tokens.length > 1 && COMPANY_SUFFIX.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(' ');
}

const TITLE_NOISE = new Set([
  'senior',
  'sr',
  'staff',
  'principal',
  'lead',
  'junior',
  'jr',
  'mid',
  'middle',
  'i',
  'ii',
  'iii',
  'remote',
]);

/** Key for cross-source duplicate detection: same company + same role, seniority ignored. */
export function titleKey(company: string, title: string): string {
  const t = normalizePhrase(title.replace(/\([^)]*\)|\[[^\]]*\]/g, ' '))
    .split(' ')
    .filter((w) => w && !TITLE_NOISE.has(w))
    .join(' ');
  return normCompany(company) + '|' + t;
}

/** Hostnames of all URLs in the text, lowercased, without `www.`. */
export function textDomains(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/https?:\/\/([^\/\s?#:"'<>)]+)/gi)) {
    out.push(m[1].toLowerCase().replace(/^www\./, '').replace(/\.+$/, ''));
  }
  return out;
}
