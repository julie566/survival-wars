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
  const r = ev({
    title: 'Senior Product Designer',
    description: 'B2B SaaS analytics dashboard for finance teams',
  });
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
  assertEquals(
    ev({
      title: 'Продуктовый дизайнер',
      description: 'Ищем дизайнера в команду',
      location: 'Удалённо, весь мир',
    }).status,
    'passed',
  );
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

Deno.test('posted more than 4 days ago is stale', () => {
  assertEquals(ev({ publishedAt: '2026-11-14T11:00:00Z' }).rejectReason, 'stale');
  assertEquals(ev({ publishedAt: '2026-12-11T11:00:00Z' }).rejectReason, 'stale');
});

Deno.test('posted 3 days ago is still fresh enough', () => {
  assertEquals(ev({ publishedAt: '2026-12-12T13:00:00Z' }).status, 'passed');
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

// Residency phrases are judged by the sentence they appear in.
Deno.test('a base requirement naming an eligible region is not a residency restriction', () => {
  const a = ev({
    location: 'Remote - EMEA',
    description: 'You must be based in Europe or within UTC+0 to UTC+4.',
  });
  assertEquals([a.status, a.locationClass], ['passed', 'eligible']);
  const b = ev({ location: 'Remote, Europe', description: 'You must reside in a CET-compatible time zone.' });
  assertEquals([b.status, b.locationClass], ['passed', 'eligible']);
});

Deno.test('generic work-authorization boilerplate is not a residency restriction', () => {
  const r = ev({
    location: 'Worldwide',
    description: 'Candidates must be legally authorized to work in the country where they reside.',
  });
  assertEquals([r.status, r.locationClass], ['passed', 'eligible']);
});

Deno.test('a residency phrase in a sentence that also allows Georgia does not reject', () => {
  const r = ev({
    location: 'Remote',
    description: 'This role is open to EU residents and candidates from Georgia.',
  });
  assertEquals(r.status, 'passed');
});

Deno.test('a base requirement naming a non-eligible country still rejects', () => {
  const r = ev({ location: 'Remote', description: 'You must be based in Canada. We offer great benefits.' });
  assertEquals(r.rejectReason, 'residency');
});

Deno.test('an unrelated eligible word in another sentence does not cancel a residency phrase', () => {
  const r = ev({ location: 'Remote', description: 'We are a worldwide team. US residents only, please.' });
  assertEquals(r.rejectReason, 'residency');
});

Deno.test('boilerplate words do not make a job strong', () => {
  const r = ev({
    location: 'Remote - EMEA',
    description:
      'We are a SaaS company. Your personal data is processed per GDPR. We solve complex problems.',
  });
  assertEquals([r.status, r.strong], ['passed', false]);
});

Deno.test('data-heavy product signals still count', () => {
  const r = ev({
    location: 'Remote - EMEA',
    description: 'Design data visualization for our B2B analytics product.',
  });
  assertEquals(r.strong, true);
});

Deno.test('Russian role names in other cases match the role', () => {
  for (
    const title of [
      'Ищем дизайнера продукта для ML-платформы',
      'Ищем продуктового дизайнера в финтех',
      'Нужен UX/UI-дизайнера',
      'Ищем продуктовых дизайнеров в команду платформы',
      'Ищем дизайнеров интерфейсов',
      'Стать продуктовым дизайнером в финтехе',
      'Работа UX/UI-дизайнером',
    ]
  ) {
    assertEquals(ev({ title, location: 'Удалённо, весь мир' }).status, 'passed', title);
  }
});

Deno.test('a graphic designer in Russian is title_excluded', () => {
  assertEquals(ev({ title: 'Графический и продуктовый дизайнер' }).rejectReason, 'title_excluded');
});

Deno.test('a channel post written in Ukrainian is rejected as ukraine', () => {
  assertEquals(
    ev({
      source: 'tg:designhunters',
      title: 'Product Designer',
      description: 'Шукаємо дизайнера, який любить складні інтерфейси',
    })
      .rejectReason,
    'ukraine',
  );
});

Deno.test('Benelux still does not match ux', () => {
  assertEquals(ev({ title: 'Benelux designer' }).rejectReason, 'role');
});
