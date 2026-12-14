import { assertEquals } from 'jsr:@std/assert@1';
import { classifyLocation, evaluate } from './filters.ts';
import { DEFAULT_SETTINGS } from './default_settings.ts';
import type { NormalizedJob, Settings } from './types.ts';

const NOW = new Date('2026-12-15T12:00:00Z');

function job(o: Partial<NormalizedJob> = {}): NormalizedJob {
  return {
    source: 'greenhouse',
    externalId: 'x:1',
    title: 'Product Designer',
    company: 'Acme',
    listingUrl: 'https://boards.greenhouse.io/acme/jobs/1',
    location: 'Worldwide',
    publishedAt: '2026-12-15T08:00:00Z',
    description: 'We build tools.',
    ...o,
  };
}

const ev = (o: Partial<NormalizedJob>, s: Settings = DEFAULT_SETTINGS) => evaluate(job(o), s, NOW);

Deno.test('strong match: worldwide B2B SaaS dashboard', () => {
  const r = ev({ title: 'Senior Product Designer', description: 'B2B SaaS analytics dashboard for finance teams' });
  assertEquals(r.status, 'passed');
  assertEquals(r.locationClass, 'eligible');
  assertEquals(r.strong, true);
});

Deno.test('bare "Remote" is unclear and never strong', () => {
  const r = ev({ location: 'Remote', description: 'B2B SaaS analytics dashboard' });
  assertEquals(r.status, 'passed');
  assertEquals(r.locationClass, 'unclear');
  assertEquals(r.strong, false);
});

Deno.test('"Remote - US" is rejected for residency', () => {
  const r = ev({ location: 'Remote - US' });
  assertEquals([r.status, r.rejectReason], ['rejected', 'residency']);
});

Deno.test('Europe is eligible, also when listed next to US', () => {
  assertEquals(classifyLocation(job({ location: 'Remote, Europe' })), 'eligible');
  assertEquals(classifyLocation(job({ location: 'United States; Europe' })), 'eligible');
});

Deno.test('structured location restrictions', () => {
  assertEquals(classifyLocation(job({ location: '', locationRestrictions: [] })), 'eligible');
  assertEquals(classifyLocation(job({ locationRestrictions: ['United States', 'Canada'] })), 'restricted');
  assertEquals(classifyLocation(job({ locationRestrictions: ['Georgia', 'Armenia'] })), 'eligible');
});

Deno.test('US work authorization in description restricts a bare Remote', () => {
  assertEquals(
    classifyLocation(job({ location: 'Remote', description: 'You must be authorized to work in the US.' })),
    'restricted',
  );
});

Deno.test('a specific non-eligible country is restricted', () => {
  assertEquals(classifyLocation(job({ location: 'Remote, Spain' })), 'restricted');
  assertEquals(classifyLocation(job({ location: 'New York, NY' })), 'restricted');
});

Deno.test('Georgia and Tbilisi are eligible', () => {
  assertEquals(classifyLocation(job({ location: 'Tbilisi, Georgia' })), 'eligible');
});

Deno.test('management roles are title_excluded by default', () => {
  assertEquals(ev({ title: 'Manager, Product Design' }).rejectReason, 'title_excluded');
  assertEquals(ev({ title: 'Director of Product Design' }).rejectReason, 'title_excluded');
  assertEquals(ev({ title: 'Head of Product Design' }).rejectReason, 'title_excluded');
  assertEquals(ev({ title: 'VP, Product Design' }).rejectReason, 'title_excluded');
  assertEquals(ev({ title: 'Staff Product Designer' }).status, 'passed');
});

Deno.test('a matching title with an excluded word is title_excluded', () => {
  assertEquals(ev({ title: 'Junior Product Designer' }).rejectReason, 'title_excluded');
  assertEquals(ev({ title: 'Product Designer, Brand' }).rejectReason, 'title_excluded');
});

Deno.test('brand designer never matches a role', () => {
  assertEquals(ev({ title: 'Senior Brand Designer' }).status, 'rejected');
});

Deno.test('non-design role is rejected for role', () => {
  assertEquals(ev({ title: 'Account Executive, Benelux' }).rejectReason, 'role');
});

Deno.test('hh.ru link is rejected as hh', () => {
  assertEquals(ev({ applyUrl: 'https://hh.ru/vacancy/1' }).rejectReason, 'hh');
});

Deno.test('djinni link is rejected as ukraine', () => {
  assertEquals(ev({ applyUrl: 'https://djinni.co/jobs/1' }).rejectReason, 'ukraine');
});

Deno.test('Kyiv location is rejected as ukraine', () => {
  assertEquals(ev({ location: 'Kyiv' }).rejectReason, 'ukraine');
});

Deno.test('Ukrainian-language text is rejected as ukraine', () => {
  assertEquals(ev({ description: 'Шукаємо дизайнера в команду' }).rejectReason, 'ukraine');
});

Deno.test('Russian text without Ukrainian letters is not flagged', () => {
  assertEquals(ev({ title: 'Продуктовый дизайнер', description: 'Ищем дизайнера в команду', location: 'Удалённо, весь мир' }).status, 'passed');
});

Deno.test('Russia-only is rejected as ru_cis', () => {
  assertEquals(ev({ description: 'Только РФ, удалённо' }).rejectReason, 'ru_cis');
});

Deno.test('mobile consumer focus is rejected', () => {
  const d = 'Design our consumer app used by millions of users on iOS and Android.';
  assertEquals(ev({ title: 'Senior Product Designer, Mobile', description: d }).rejectReason, 'mobile_b2c');
});

Deno.test('mobile with B2B signal passes', () => {
  const d = 'Design our consumer-grade B2B mobile app used by millions of users.';
  assertEquals(ev({ title: 'Senior Product Designer, Mobile', description: d }).status, 'passed');
});

Deno.test('older than 30 days is stale', () => {
  assertEquals(ev({ publishedAt: '2026-11-14T11:00:00Z' }).rejectReason, 'stale');
});

Deno.test('blocked company', () => {
  const s = { ...DEFAULT_SETTINGS, companyBlocklist: ['acme'] };
  assertEquals(ev({ company: 'Acme Ltd' }, s).rejectReason, 'blocked_company');
});

Deno.test('score: title keyword counts 2, description keyword counts 1', () => {
  assertEquals(ev({ title: 'Product Designer, Fintech', description: 'dashboard' }).score, 3);
});

Deno.test('US state Georgia is not the country Georgia', () => {
  assertEquals(classifyLocation(job({ location: 'Atlanta, Georgia' })), 'restricted');
  assertEquals(classifyLocation(job({ location: 'Georgia, United States' })), 'restricted');
});

Deno.test('UTC+4 is eligible but UTC-4 is not', () => {
  assertEquals(classifyLocation(job({ location: 'Remote (UTC+4)' })), 'eligible');
  assertEquals(classifyLocation(job({ location: 'Remote (UTC-4)' })), 'unclear');
});

Deno.test('a US-only sentence in the description beats an "Anywhere" label', () => {
  const d = 'Please note: we are only considering candidates who are currently based in the United States.';
  assertEquals(classifyLocation(job({ location: 'Anywhere in the World', description: d })), 'restricted');
});
