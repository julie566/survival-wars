import { assert, assertEquals } from 'jsr:@std/assert@1';
import {
  digestMarkup,
  formatDigest,
  formatJob,
  type JobForMessage,
  relativeTime,
  shouldBundle,
  tgCall,
} from './telegram.ts';
import { dueDigestSlot, instantMode, isQuiet, localHM } from './schedule.ts';
import { DEFAULT_SETTINGS } from './default_settings.ts';
import { sourceLabel } from './types.ts';

const NOW = new Date('2026-12-15T12:00:00Z');

const job = (o: Partial<JobForMessage> = {}): JobForMessage => ({
  id: 42,
  title: 'Senior Product Designer',
  company: 'Acme',
  location: 'Worldwide',
  published_at: '2026-12-15T10:00:00Z',
  sources: [{ source: 'greenhouse', listing_url: 'https://boards.greenhouse.io/acme/jobs/1' }],
  strong: false,
  location_class: 'eligible',
  ...o,
});

Deno.test('formatJob escapes HTML in company and title', () => {
  const m = formatJob(job({ company: 'AT&T <Labs>', title: 'Designer <b>x</b>' }), NOW);
  assert(m.text.includes('AT&amp;T &lt;Labs&gt;'));
  assert(!m.text.includes('<Labs>'));
  assert(m.text.includes('Designer &lt;b&gt;x&lt;/b&gt;'));
});

Deno.test('formatJob names and links every source', () => {
  const m = formatJob(
    job({
      sources: [
        { source: 'greenhouse', listing_url: 'https://boards.greenhouse.io/acme/jobs/1' },
        { source: 'remoteok', listing_url: 'https://remoteok.com/x?a=1&b=2' },
      ],
    }),
    NOW,
  );
  assert(
    m.text.includes(
      '\nvia <a href="https://boards.greenhouse.io/acme/jobs/1">Greenhouse</a>, ' +
        '<a href="https://remoteok.com/x?a=1&amp;b=2">Remote OK</a>',
    ),
  );
});

Deno.test('formatDigest names and links every source of a job', () => {
  const text = formatDigest(
    [
      job({
        sources: [
          { source: 'greenhouse', listing_url: 'https://boards.greenhouse.io/acme/jobs/1' },
          { source: 'remoteok', listing_url: 'https://remoteok.com/x' },
        ],
      }),
    ],
    NOW,
    1,
  );
  assert(text.includes(
    ' at Acme, 2 hours ago, via <a href="https://boards.greenhouse.io/acme/jobs/1">Greenhouse</a>, ' +
      '<a href="https://remoteok.com/x">Remote OK</a>',
  ));
});

Deno.test('tgCall never exposes the token when the network fails', async () => {
  const token = '123456:SECRET-token';
  const failing = () => {
    throw new TypeError(
      'error sending request for url (https://api.telegram.org/bot123456:SECRET-token/sendMessage)',
      {
        cause: new Error('https://api.telegram.org/bot123456:SECRET-token/sendMessage'),
      },
    );
  };
  let caught: unknown;
  try {
    await tgCall(token, 'sendMessage', {}, failing as unknown as typeof fetch);
  } catch (e) {
    caught = e;
  }
  assert(caught instanceof Error);
  assertEquals((caught as Error).cause, undefined);
  assert(!String(caught).includes('SECRET'));
  assert(!Deno.inspect(caught).includes('SECRET'));
});

Deno.test('tgCall reports Telegram API errors without the token', async () => {
  const bad = () =>
    Promise.resolve(new Response(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' })));
  let caught: unknown;
  try {
    await tgCall('123456:SECRET-token', 'sendMessage', {}, bad as unknown as typeof fetch);
  } catch (e) {
    caught = e;
  }
  assertEquals(String(caught), 'Error: telegram sendMessage failed: Bad Request: chat not found');
});

Deno.test('formatJob exact layout and buttons', () => {
  const m = formatJob(job(), NOW);
  assertEquals(
    m.text,
    'posted 2 hours ago\n\n' +
      '<b><a href="https://boards.greenhouse.io/acme/jobs/1">Senior Product Designer</a></b>\n' +
      'Acme, Worldwide\n' +
      'via <a href="https://boards.greenhouse.io/acme/jobs/1">Greenhouse</a>',
  );
  assertEquals(m.reply_markup, {
    inline_keyboard: [
      [{ text: 'open job', url: 'https://boards.greenhouse.io/acme/jobs/1' }],
      [{ text: 'save', callback_data: 'save:42' }, { text: 'hide', callback_data: 'hide:42' }],
    ],
  });
});

Deno.test('job messages carry no dot separators', () => {
  assertEquals(formatJob(job(), NOW).text.includes('·'), false);
  assertEquals(formatDigest([job()], NOW, 1).includes('·'), false);
});

Deno.test('formatJob without location', () => {
  assert(formatJob(job({ location: '' }), NOW).text.includes('Acme, location not set'));
});

Deno.test('formatJob marks a strong match next to the time', () => {
  assert(formatJob(job({ strong: true }), NOW).text.startsWith('posted 2 hours ago, strong match\n\n'));
});

Deno.test('formatJob asks to check the location when the posting does not say', () => {
  const text = formatJob(job({ location_class: 'unclear', location: '' }), NOW).text;
  assert(text.includes('\nAcme, check location\n'), text);
});

Deno.test('a job without a company name shows only the place, with no stray comma', () => {
  const text = formatJob(job({ company: '', location_class: 'unclear', location: '' }), NOW).text;
  assert(text.includes('</a></b>\ncheck location\n'), text);
  const list = formatDigest([job({ company: '' })], NOW, 1);
  assert(list.includes('Senior Product Designer</a>, 2 hours ago, via'), list);
});

Deno.test('formatJob shows minutes for a fresh posting', () => {
  assert(formatJob(job({ published_at: '2026-12-15T11:20:00Z' }), NOW).text.startsWith('posted 40 min ago\n'));
});

Deno.test('more than three waiting alerts go as one list', () => {
  assertEquals(shouldBundle(1), false);
  assertEquals(shouldBundle(3), false);
  assertEquals(shouldBundle(4), true);
});

Deno.test('formatDigest lines say when each job was posted', () => {
  const text = formatDigest([job()], NOW, 1);
  assert(
    text.includes(
      '• <a href="https://boards.greenhouse.io/acme/jobs/1">Senior Product Designer</a> at Acme, 2 hours ago, via',
    ),
    text,
  );
});

Deno.test('relativeTime', () => {
  assertEquals(relativeTime('2026-12-15T11:59:40Z', NOW), 'just now');
  assertEquals(relativeTime('2026-12-15T11:35:00Z', NOW), '25 min ago');
  assertEquals(relativeTime('2026-12-15T11:00:00Z', NOW), '1 hour ago');
  assertEquals(relativeTime('2026-12-15T10:00:00Z', NOW), '2 hours ago');
  assertEquals(relativeTime('2026-12-14T11:00:00Z', NOW), '1 day ago');
  assertEquals(relativeTime('2026-12-12T12:00:00Z', NOW), '3 days ago');
});

Deno.test('formatDigest caps at 15 lines', () => {
  const jobs = Array.from({ length: 17 }, (_, i) => job({ id: i, title: `Designer ${i}` }));
  const text = formatDigest(jobs, NOW, 17);
  assert(text.startsWith('<b>17 new jobs, filtered and judged</b>'));
  assertEquals(text.split('\n').filter((l) => l.startsWith('• ')).length, 15);
  assert(text.endsWith('and 2 more in the app'));
});

Deno.test('formatDigest single job wording', () => {
  assert(formatDigest([job()], NOW, 1).startsWith('<b>1 new job, filtered and judged</b>'));
});

Deno.test('localHM in Tbilisi', () => {
  assertEquals(localHM(new Date('2026-12-15T19:30:00Z'), 'Asia/Tbilisi'), '23:30');
});

Deno.test('quiet hours wrap midnight', () => {
  assertEquals(isQuiet(new Date('2026-12-15T19:30:00Z'), DEFAULT_SETTINGS), true); // 23:30
  assertEquals(isQuiet(new Date('2026-12-15T05:30:00Z'), DEFAULT_SETTINGS), false); // 09:30
  assertEquals(isQuiet(new Date('2026-12-15T04:59:00Z'), DEFAULT_SETTINGS), true); // 08:59
  assertEquals(isQuiet(new Date('2026-12-15T18:59:00Z'), DEFAULT_SETTINGS), false); // 22:59
});

Deno.test('digest slot is due within 30 minutes after a digest time', () => {
  const s = { ...DEFAULT_SETTINGS, digestTimes: ['10:00', '18:00'] };
  assertEquals(dueDigestSlot(new Date('2026-12-15T06:10:00Z'), s), '2026-12-15T10:00');
  assertEquals(dueDigestSlot(new Date('2026-12-15T06:45:00Z'), s), null);
  assertEquals(dueDigestSlot(new Date('2026-12-15T14:00:00Z'), s), '2026-12-15T18:00');
  assertEquals(dueDigestSlot(new Date('2026-12-15T05:59:00Z'), s), null);
});

Deno.test('no scheduled digests by default: every fresh job is sent as it comes', () => {
  assertEquals(DEFAULT_SETTINGS.digestTimes, []);
  assertEquals(dueDigestSlot(new Date('2026-12-15T06:10:00Z'), DEFAULT_SETTINGS), null);
});

Deno.test('digest slot uses the local date', () => {
  const s = { ...DEFAULT_SETTINGS, digestTimes: ['00:10'] };
  assertEquals(dueDigestSlot(new Date('2026-12-15T20:15:00Z'), s), '2026-12-16T00:10');
});

Deno.test('digest gets an open-app button only when the app URL is known', () => {
  assertEquals(digestMarkup(''), undefined);
  assertEquals(digestMarkup('https://sw.example.app'), {
    inline_keyboard: [[{ text: 'open survival wars', web_app: { url: 'https://sw.example.app' } }]],
  });
});

Deno.test('instant alerts turned off hand strong matches to the digest instead of holding them', () => {
  const day = new Date('2026-12-15T08:00:00Z'); // 12:00 Tbilisi
  const night = new Date('2026-12-15T19:30:00Z'); // 23:30 Tbilisi
  assertEquals(instantMode(day, DEFAULT_SETTINGS), 'send');
  assertEquals(instantMode(night, DEFAULT_SETTINGS), 'hold');
  assertEquals(instantMode(day, { ...DEFAULT_SETTINGS, instant: false }), 'drop');
  assertEquals(instantMode(night, { ...DEFAULT_SETTINGS, instant: false }), 'drop');
});

Deno.test('a channel source is named t.me/<channel> and links the post', () => {
  const m = formatJob(
    job({ sources: [{ source: 'tg:ux_jobs', listing_url: 'https://t.me/ux_jobs/657' }] }),
    NOW,
  );
  assert(m.text.includes('<a href="https://t.me/ux_jobs/657">t.me/ux_jobs</a>'), m.text);
});

Deno.test('sourceLabel names channels and fixed sources', () => {
  assertEquals(sourceLabel('tg:designhunters'), 't.me/designhunters');
  assertEquals(sourceLabel('remoteok'), 'Remote OK');
  assertEquals(sourceLabel('somethingnew'), 'somethingnew');
});
