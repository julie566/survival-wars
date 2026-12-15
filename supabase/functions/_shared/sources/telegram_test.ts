import { assert, assertEquals, assertThrows } from 'jsr:@std/assert@1';
import type { NormalizedJob } from '../types.ts';
import { parseChannelInput, parseChannelPage, readHead, telegramChannel } from './telegram.ts';

const fx = (name: string) => Deno.readTextFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const page = (name: string) => parseChannelPage(fx(`tg_${name}.html`), name);
const post = (jobs: NormalizedJob[], id: string) => {
  const j = jobs.find((x) => x.externalId === id);
  assert(j, `post ${id} missing`);
  return j;
};

Deno.test('every channel page parses into well-formed posts', () => {
  for (
    const name of [
      'ux_jobs',
      'designhunters',
      'uxjob',
      'designer_ru',
      'hireproproduct',
      'remocate',
      'remoteit',
    ]
  ) {
    const jobs = page(name);
    assert(jobs.length > 0, `${name}: no posts`);
    for (const j of jobs) {
      assertEquals(j.source, `tg:${name}`);
      assert(j.title.trim(), `${name}: empty title in ${j.externalId}`);
      assert(j.title.length <= 120, `${name}: long title in ${j.externalId}`);
      assert(!/[<>]|&amp;|&#\d+;/.test(j.title), `${name}: markup in title ${j.title}`);
      assert(!/#\w/.test(j.title), `${name}: hashtag in title ${j.title}`);
      assertEquals(j.listingUrl, `https://t.me/${j.externalId}`);
      assert(j.externalId === j.externalId.toLowerCase());
      assert(j.publishedAt.endsWith('Z') && Number.isFinite(Date.parse(j.publishedAt)));
      assert(j.description.length <= 4000);
      if (j.applyUrl) {
        assert(!/^https?:\/\/(t|telegram)\.me\//.test(j.applyUrl), `t.me apply link ${j.applyUrl}`);
      }
    }
  }
});

Deno.test('ux_jobs: title, company and location lines, link from the inline button', () => {
  const jobs = page('ux_jobs');
  const j = post(jobs, 'ux_jobs/657');
  assertEquals(j.title, 'Senior Product Designer - Search');
  assertEquals(j.company, 'Elastic');
  assertEquals(j.location, 'Remote');
  assert(j.applyUrl && new URL(j.applyUrl).hostname === 'cherrydock.com', `applyUrl ${j.applyUrl}`);
  assertEquals(j.listingUrl, 'https://t.me/ux_jobs/657');
  assertEquals(j.publishedAt, '2026-12-10T10:41:12.000Z');
});

Deno.test('ux_jobs: a location word on line 2 is not a company', () => {
  const j = post(page('ux_jobs'), 'ux_jobs/659');
  assertEquals(j.company, '');
  assertEquals(j.location, 'Remote');
});

Deno.test('remocate: "Title в Company:" posts, served under another channel name', () => {
  const j = post(page('remocate'), 'evacuatejobs/6994');
  assertEquals(j.title, 'Product Manager, Growth');
  assertEquals(j.company, 'ClickHouse');
  assertEquals(j.source, 'tg:remocate');
  assert(j.applyUrl?.startsWith('https://www.remocate.app/jobs/'));
});

Deno.test('remoteit: "TITLE | LOCATION | COMPANY" posts keep their case', () => {
  const j = post(page('remoteit'), 'remoteit/14307');
  assertEquals(j.title, 'FRONTEND DEVELOPER (REACT)');
  assertEquals(j.location, 'REMOTE GLOBAL');
  assertEquals(j.company, 'MATCH PROFILER');
  assert(j.applyUrl && new URL(j.applyUrl).hostname === 'teletype.in', `applyUrl ${j.applyUrl}`);
});

Deno.test('hireproproduct: "Title — Company" with a 📍 line', () => {
  const j = post(page('hireproproduct'), 'hireproproduct/1082');
  assertEquals(j.title, 'Creative Producer');
  assertEquals(j.company, 'PersProtect');
  assert(j.location.includes('Удалённо'), j.location);
});

Deno.test('designhunters: a post with no text is skipped, a long post gets a short title', () => {
  const jobs = page('designhunters');
  assert(!jobs.some((j) => j.externalId === 'designhunters/7884'));
  const j = post(jobs, 'designhunters/7883');
  assert(j.title.length <= 120);
  assert(j.title.startsWith('Нам нужен дизайнер'), j.title);
  assert(j.description.includes('Facebook Ads'));
});

Deno.test('a page with no public preview throws', () => {
  assertThrows(
    () => parseChannelPage(fx('tg_not_public.html'), 'zq_no_such_channel_7731'),
    Error,
    'parse: telegram',
  );
});

Deno.test('telegramChannel points at the public web preview', () => {
  const spec = telegramChannel('ux_jobs');
  assertEquals(spec.url, 'https://t.me/s/ux_jobs');
  assert(spec.parse(fx('tg_ux_jobs.html')).length > 0);
});

Deno.test('parseChannelInput accepts names and links, refuses invites and junk', () => {
  assertEquals(parseChannelInput('@ux_jobs'), 'ux_jobs');
  assertEquals(parseChannelInput('UX_Jobs'), 'ux_jobs');
  assertEquals(parseChannelInput('t.me/designhunters'), 'designhunters');
  assertEquals(parseChannelInput('https://t.me/s/remoteit'), 'remoteit');
  assertEquals(parseChannelInput('https://telegram.me/remocate/123'), 'remocate');
  assertEquals(parseChannelInput('  https://t.me/ux_jobs?start=1 '), 'ux_jobs');
  assertEquals(parseChannelInput('t.me/+AbCdEf'), null);
  assertEquals(parseChannelInput('https://t.me/joinchat/xyz'), null);
  assertEquals(parseChannelInput('abc'), null);
  assertEquals(parseChannelInput('1channel'), null);
  assertEquals(parseChannelInput('https://example.com/ux_jobs'), null);
  assertEquals(parseChannelInput('javascript:alert(1)'), null);
});

Deno.test('a "Компания:" line gives the company without its label', () => {
  const j = page('uxjob').find((x) => x.title.startsWith('Team Lead в маркетинговую команду дизайна'));
  assert(j, 'post missing');
  assertEquals(j.company, 'Fundraise Up');
});

/** One fake t.me/s page with the given post texts (HTML), numbered from 1. */
const fakePage = (name: string, posts: string[]) =>
  `<div class="tgme_channel_info">` +
  posts.map((html, i) =>
    `<div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message" data-post="${name}/${
      i + 1
    }"><div class="tgme_widget_message_text js-message_text" dir="auto">${html}</div>` +
    `<a class="tgme_widget_message_date" href="https://t.me/${name}/${
      i + 1
    }"><time datetime="2026-12-14T09:00:00+00:00"></time></a></div></div>`
  ).join('');

Deno.test('a post that opens with a greeting takes its title from the role sentence', () => {
  const jobs = page('uxjob');
  assertEquals(post(jobs, 'uxjob/101').title, 'UX/ UI-дизайнер в команду развития клиентских сервисов');
  assertEquals(post(jobs, 'uxjob/99').title, 'На данный момент ищем UX/UI-дизайнера');
});

Deno.test('an article that mentions designers keeps its own first line as the title', () => {
  assertEquals(post(page('uxjob'), 'uxjob/93').title, 'Ура! Прилетели кружочки от наших спикеров');
  assertEquals(
    post(page('designer_ru'), 'designer_ru/709').title.startsWith('Для всех, кто ищет работу'),
    true,
  );
});

Deno.test('a first line of hashtags only is skipped', () => {
  const [j] = parseChannelPage(
    fakePage('some_jobs', ['#вакансия #дизайн<br/>Product Designer — Acme<br/>Remote']),
    'some_jobs',
  );
  assertEquals([j.title, j.company], ['Product Designer', 'Acme']);
});

Deno.test('"title — remote" or "title — senior" is not read as a company', () => {
  assertEquals(readHead(['Продуктовый дизайнер — удалённо']), {
    title: 'Продуктовый дизайнер',
    company: '',
    location: 'удалённо',
  });
  assertEquals(readHead(['Product Designer — Remote']).company, '');
  assertEquals(readHead(['Product Designer — Senior']).company, '');
  assertEquals(readHead(['Product Designer — от 3000$']).company, '');
  assertEquals(readHead(['Product Designer — Linear']).company, 'Linear');
});
