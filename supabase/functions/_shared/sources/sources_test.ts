import { assert, assertEquals, assertThrows } from 'jsr:@std/assert@1';
import { AGGREGATORS } from './aggregators.ts';
import {
  ashbyBoard,
  greenhouseApplyDescription,
  greenhouseJobUrl,
  greenhouseList,
  leverBoard,
} from './ats.ts';
import type { NormalizedJob } from '../types.ts';

const fx = (name: string) => Deno.readTextFileSync(new URL(`./fixtures/${name}`, import.meta.url));

function assertWellFormed(jobs: NormalizedJob[], source: string) {
  assert(jobs.length > 0, `${source}: no jobs`);
  for (const j of jobs) {
    assertEquals(j.source, source);
    assert(j.externalId, `${source}: externalId`);
    assert(j.title.trim(), `${source}: title`);
    assert(j.company.trim(), `${source}: company for ${j.title}`);
    assert(j.listingUrl.startsWith('https://'), `${source}: listingUrl ${j.listingUrl}`);
    assert(Number.isFinite(Date.parse(j.publishedAt)), `${source}: publishedAt ${j.publishedAt}`);
    assert(j.publishedAt.endsWith('Z'), `${source}: publishedAt is UTC ISO`);
    assert(j.description.length <= 4000, `${source}: description too long`);
  }
}

const CASES: [string, () => NormalizedJob[]][] = [
  ['remotive', () => AGGREGATORS.remotive.parse(fx('remotive.json'))],
  ['remoteok', () => AGGREGATORS.remoteok.parse(fx('remoteok.json'))],
  ['himalayas', () => AGGREGATORS.himalayas.parse(fx('himalayas.json'))],
  ['wwr', () => AGGREGATORS.wwr.parse(fx('wwr.xml'))],
  ['jobicy', () => AGGREGATORS.jobicy.parse(fx('jobicy.json'))],
  ['greenhouse', () => greenhouseList('mercury', 'Mercury').parse(fx('greenhouse_list.json'))],
  ['lever', () => leverBoard('metabase', 'Metabase').parse(fx('lever.json'))],
  ['ashby', () => ashbyBoard('linear', 'Linear').parse(fx('ashby.json'))],
];

for (const [source, run] of CASES) {
  Deno.test(`${source}: parses fixture into well-formed jobs`, () => assertWellFormed(run(), source));
}

const SPECS = {
  remotive: AGGREGATORS.remotive,
  remoteok: AGGREGATORS.remoteok,
  himalayas: AGGREGATORS.himalayas,
  wwr: AGGREGATORS.wwr,
  jobicy: AGGREGATORS.jobicy,
  greenhouse: greenhouseList('mercury', 'Mercury'),
  lever: leverBoard('metabase', 'Metabase'),
  ashby: ashbyBoard('linear', 'Linear'),
};
for (const [source, spec] of Object.entries(SPECS)) {
  Deno.test(`${source}: an HTML error page throws parse error`, () => {
    assertThrows(() => spec.parse('<html><body>502</body></html>'), Error, 'parse:');
  });
}

Deno.test('remoteok: the legal notice is not a job', () => {
  const jobs = AGGREGATORS.remoteok.parse(fx('remoteok.json'));
  assert(jobs.every((j) => !/API Terms of Service/.test(j.title + j.description)));
});

Deno.test('wwr: "Company: Role" title is split; the unreliable "Anywhere" label is dropped', () => {
  const j = AGGREGATORS.wwr.parse(fx('wwr.xml')).find((x) => x.title === 'Senior UX Designer');
  assert(j);
  assertEquals(j.company, 'Seat Geek');
  assertEquals(j.location, '');
  assertEquals(j.publishedAt, '2026-09-30T15:13:43.000Z');
});

Deno.test('himalayas: locationRestrictions is an array and apply link is used', () => {
  const jobs = AGGREGATORS.himalayas.parse(fx('himalayas.json'));
  assert(jobs.every((j) => Array.isArray(j.locationRestrictions)));
  assert(jobs.every((j) => j.listingUrl.startsWith('https://himalayas.app/')));
});

Deno.test('greenhouse: list has no description; job content fills it', () => {
  const list = greenhouseList('mercury', 'Mercury').parse(fx('greenhouse_list.json'));
  const j = list.find((x) => x.externalId === 'mercury:6283895004');
  assert(j);
  assertEquals(j.description, '');
  assertEquals(j.title, 'Senior Product Designer - Invoicing');
  const full = greenhouseApplyDescription(j, fx('greenhouse_job.json'));
  assert(full.description.startsWith('Every business needs to get paid'));
  assert(!full.description.includes('<'));
  assertEquals(
    greenhouseJobUrl('mercury', '6283895004'),
    'https://boards-api.greenhouse.io/v1/boards/mercury/jobs/6283895004',
  );
});

Deno.test('ashby: remote flag is reflected in location', () => {
  const j = ashbyBoard('linear', 'Linear').parse(fx('ashby.json'))[0];
  assert(j.location.includes('Remote'));
});

Deno.test('wwr: a feed with thousands of escaped entities still parses', () => {
  const desc = '&lt;p&gt;Fish &amp;amp; chips&lt;/p&gt;'.repeat(400);
  const item = (n: number) =>
    `<item><title>Acme: Product Designer ${n}</title><region>Anywhere in the World</region>` +
    `<description>${desc}</description><pubDate>Wed, 30 Sep 2026 15:13:43 +0000</pubDate>` +
    `<guid>https://weworkremotely.com/remote-jobs/acme-${n}</guid>` +
    `<link>https://weworkremotely.com/remote-jobs/acme-${n}?utm_source=rss&amp;utm_medium=feed</link></item>`;
  const feed = `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>${item(1)}${
    item(2)
  }</channel></rss>`;
  const jobs = AGGREGATORS.wwr.parse(feed);
  assertEquals(jobs.length, 2);
  assert(jobs[0].description.startsWith('Fish & chips'));
  assertEquals(
    jobs[0].listingUrl,
    'https://weworkremotely.com/remote-jobs/acme-1?utm_source=rss&utm_medium=feed',
  );
});

Deno.test('wwr: a specific region label is kept', () => {
  const feed =
    `<?xml version="1.0"?><rss version="2.0"><channel><item><title>Acme: Product Designer</title>` +
    `<region>USA Only</region><description>x</description><pubDate>Wed, 30 Sep 2026 15:13:43 +0000</pubDate>` +
    `<guid>https://weworkremotely.com/remote-jobs/acme</guid><link>https://weworkremotely.com/remote-jobs/acme</link>` +
    `</item></channel></rss>`;
  assertEquals(AGGREGATORS.wwr.parse(feed)[0].location, 'USA Only');
});
