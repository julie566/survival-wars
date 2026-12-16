import { containsPhrase, normCompany, textDomains } from './text.ts';
import type { Evaluation, LocationClass, NormalizedJob, RejectReason, Settings } from './types.ts';

const DAY_MS = 86_400_000;
/** Jobs posted longer ago than this are stale: they never reach the feed or an alert. */
export const MAX_AGE_DAYS = 4;

const anyPhrase = (text: string, phrases: string[]) => phrases.some((p) => containsPhrase(text, p));

// ---- Location ---------------------------------------------------------------

const ELIGIBLE = [
  'worldwide',
  'anywhere',
  'anywhere in the world',
  'global',
  'globally',
  'emea',
  'europe',
  'georgia',
  'tbilisi',
  'caucasus',
  'cet',
  'cest',
  'eet',
  'international',
  'all countries',
  'весь мир',
  'любая страна',
  'из любой страны',
  'из любой точки мира',
];

/** UTC/GMT +0..+5 covers CET−1 … Tbilisi+1. */
const ELIGIBLE_TZ = /\b(utc|gmt)\s*\+\s*[0-5](:\d\d)?\b/i;

/** "Georgia" next to these means the US state. */
const US_GEORGIA = ['atlanta', 'united states', 'usa', 'us', 'ga'];

const RESIDENCY = [
  'us only',
  'usa only',
  'u s only',
  'united states only',
  'eu residents',
  'eu only',
  'uk only',
  'authorized to work in the us',
  'authorized to work in the united states',
  'us citizens',
  'north america only',
  'americas only',
  'currently based in the united states',
  'currently based in the us',
  'reside in the united states',
  'reside in the us',
  'us residents',
  'residents of the united states',
];

/** Region-agnostic requirements: restrictive only when their sentence names a non-eligible place. */
const RESIDENCY_GENERIC = [
  'must be based in',
  'must reside in',
  'must live in',
  'legally authorized to work',
];

const COUNTRIES = [
  // countries and regions
  'us',
  'usa',
  'u s',
  'united states',
  'america',
  'americas',
  'north america',
  'latam',
  'latin america',
  'canada',
  'uk',
  'united kingdom',
  'england',
  'scotland',
  'ireland',
  'eu',
  'germany',
  'france',
  'spain',
  'portugal',
  'italy',
  'netherlands',
  'belgium',
  'luxembourg',
  'poland',
  'czech republic',
  'czechia',
  'romania',
  'bulgaria',
  'hungary',
  'greece',
  'sweden',
  'norway',
  'denmark',
  'finland',
  'estonia',
  'latvia',
  'lithuania',
  'switzerland',
  'austria',
  'croatia',
  'serbia',
  'armenia',
  'azerbaijan',
  'kazakhstan',
  'russia',
  'россия',
  'рф',
  'india',
  'pakistan',
  'philippines',
  'indonesia',
  'vietnam',
  'thailand',
  'malaysia',
  'singapore',
  'japan',
  'china',
  'korea',
  'south korea',
  'taiwan',
  'hong kong',
  'australia',
  'new zealand',
  'brazil',
  'argentina',
  'mexico',
  'colombia',
  'chile',
  'peru',
  'israel',
  'turkey',
  'türkiye',
  'uae',
  'united arab emirates',
  'saudi arabia',
  'egypt',
  'nigeria',
  'kenya',
  'south africa',
  'apac',
  'asia',
  // US states
  'california',
  'texas',
  'florida',
  'washington',
  'colorado',
  'massachusetts',
  'illinois',
  'oregon',
  'utah',
  'arizona',
  'virginia',
  'north carolina',
  'pennsylvania',
  'ohio',
  'michigan',
  'minnesota',
  // cities
  'new york',
  'nyc',
  'san francisco',
  'sf',
  'bay area',
  'los angeles',
  'seattle',
  'austin',
  'boston',
  'chicago',
  'denver',
  'atlanta',
  'miami',
  'toronto',
  'vancouver',
  'montreal',
  'london',
  'berlin',
  'munich',
  'paris',
  'amsterdam',
  'dublin',
  'warsaw',
  'krakow',
  'prague',
  'lisbon',
  'madrid',
  'barcelona',
  'stockholm',
  'copenhagen',
  'zurich',
  'vienna',
  'bangalore',
  'bengaluru',
  'sydney',
  'melbourne',
  'tel aviv',
  'dubai',
  'москва',
  'санкт петербург',
  // US time zones
  'pst',
  'est',
  'cst',
  'mst',
  'us time zones',
  'us timezones',
];

function eligibleText(location: string): boolean {
  if (ELIGIBLE_TZ.test(location)) return true;
  const hits = ELIGIBLE.filter((p) => containsPhrase(location, p));
  if (hits.length === 0) return false;
  const onlyGeorgia = hits.every((h) => h === 'georgia');
  return !(onlyGeorgia && anyPhrase(location, US_GEORGIA));
}

/**
 * Residency requirements in free text, judged per sentence: a specific phrase ("US residents") restricts
 * unless its sentence also allows an eligible region; a generic one ("must be based in") restricts only
 * when its sentence names a non-eligible place and no eligible one.
 */
function residencyInText(text: string): boolean {
  for (const sentence of text.split(/[.!?;\n]+(?:\s|$)/)) {
    if (anyPhrase(sentence, RESIDENCY) && !eligibleText(sentence)) return true;
    if (
      anyPhrase(sentence, RESIDENCY_GENERIC) && !eligibleText(sentence) &&
      (anyPhrase(sentence, COUNTRIES) || containsPhrase(sentence, 'georgia'))
    ) return true;
  }
  return false;
}

export function classifyLocation(job: NormalizedJob): LocationClass {
  if (Array.isArray(job.locationRestrictions)) {
    if (job.locationRestrictions.length === 0) return 'eligible';
    return job.locationRestrictions.some((r) => eligibleText(r)) ? 'eligible' : 'restricted';
  }
  const loc = job.location ?? '';
  const desc = (job.description ?? '').slice(0, 3000);
  // Aggregator labels like "Anywhere" are often wrong; an explicit residency rule wins.
  if (anyPhrase(loc, RESIDENCY) || residencyInText(desc)) return 'restricted';
  if (eligibleText(loc)) return 'eligible';
  if (anyPhrase(loc, COUNTRIES) || containsPhrase(loc, 'georgia')) return 'restricted';
  return 'unclear';
}

// ---- Hard excludes ----------------------------------------------------------

const UKRAINE_PLACES = [
  'ukraine',
  'україна',
  'украина',
  'kyiv',
  'kiev',
  'київ',
  'киев',
  'lviv',
  'львів',
  'львов',
  'kharkiv',
  'харків',
  'харьков',
  'odesa',
  'odessa',
  'одеса',
  'одесса',
  'dnipro',
  'дніпро',
  'днепр',
];
const UKRAINIAN_LETTERS = /[іїєґІЇЄҐ]/;

const RU_CIS = [
  'только рф',
  'только россия',
  'резидент рф',
  'резиденты рф',
  'граждане рф',
  'гражданство рф',
  'снг',
  'russia only',
  'russian residents',
];

const HH_DOMAINS = ['hh.ru', 'hh.kz', 'headhunter.ru', 'headhunter.kz'];

const MOBILE = ['ios', 'android', 'mobile app', 'mobile apps', 'mobile'];
const CONSUMER = ['consumer', 'b2c', 'app store', 'millions of users'];
const B2B_SIGNAL = ['b2b', 'saas', 'enterprise', 'dashboard'];

const domainMatches = (d: string, b: string) => d === b || d.endsWith('.' + b);

function hardExclude(job: NormalizedJob, s: Settings): RejectReason | undefined {
  const head = `${job.title}\n${(job.description ?? '').slice(0, 1500)}`;
  const domains = [
    ...textDomains(job.listingUrl ?? ''),
    ...textDomains(job.applyUrl ?? ''),
    ...textDomains(job.description ?? ''),
  ];

  if (domains.some((d) => HH_DOMAINS.some((h) => domainMatches(d, h)))) return 'hh';
  const uaDomains = s.blockedDomains.filter((b) => !HH_DOMAINS.includes(b));
  if (domains.some((d) => uaDomains.some((b) => domainMatches(d, b)))) return 'ukraine';
  if (anyPhrase(job.location ?? '', UKRAINE_PLACES) || UKRAINIAN_LETTERS.test(head)) return 'ukraine';

  if (anyPhrase(`${job.location}\n${job.description}`, RU_CIS)) return 'ru_cis';
  return undefined;
}

// ---- Evaluate ---------------------------------------------------------------

export function evaluate(job: NormalizedJob, s: Settings, now: Date): Evaluation {
  const locationClass = classifyLocation(job);
  const reject = (rejectReason: RejectReason): Evaluation => ({
    status: 'rejected',
    rejectReason,
    locationClass,
    score: 0,
    strong: false,
  });

  const published = Date.parse(job.publishedAt);
  if (Number.isFinite(published) && now.getTime() - published > MAX_AGE_DAYS * DAY_MS) return reject('stale');

  if (!anyPhrase(job.title, s.roleInclude)) return reject('role');
  if (anyPhrase(job.title, s.roleExclude)) return reject('title_excluded');

  const company = normCompany(job.company);
  if (s.companyBlocklist.some((b) => normCompany(b) === company)) return reject('blocked_company');

  const hard = hardExclude(job, s);
  if (hard) return reject(hard);

  if (locationClass === 'restricted') return reject('residency');

  const head = `${job.title}\n${(job.description ?? '').slice(0, 1500)}`;
  if (anyPhrase(head, MOBILE) && anyPhrase(head, CONSUMER) && !anyPhrase(head, B2B_SIGNAL)) {
    return reject('mobile_b2c');
  }

  let score = 0;
  for (const k of s.priorityKeywords) {
    if (containsPhrase(job.title, k)) score += 2;
    else if (containsPhrase(job.description ?? '', k)) score += 1;
  }

  return {
    status: 'passed',
    locationClass,
    score,
    strong: locationClass === 'eligible' && score >= s.strongThreshold,
  };
}
