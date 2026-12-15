import { assertEquals, assertThrows } from 'jsr:@std/assert@1';
import { googleQuery, googleUrl, linkedinQuery, linkedinUrl } from './links.ts';

const roles = ['product designer', 'ux/ui designer'];

Deno.test('linkedin link for the last hour', () => {
  assertEquals(
    linkedinUrl(roles, 'h'),
    'https://www.linkedin.com/jobs/search/?keywords=%28%22product+designer%22+OR+%22ux%2Fui+designer%22%29+NOT+junior+NOT+intern&f_WT=2&f_TPR=r3600&sortBy=DD',
  );
});

Deno.test('google link for the last hour', () => {
  assertEquals(
    googleUrl(roles, 'h'),
    'https://www.google.com/search?q=%28site%3Ajobs.ashbyhq.com+OR+site%3Aboards.greenhouse.io+OR+site%3Ajobs.lever.co%29+%28%22product+designer%22+OR+%22ux%2Fui+designer%22%29+remote&tbs=qdr%3Ah',
  );
});

Deno.test('day and week periods', () => {
  assertEquals(new URL(linkedinUrl(roles, 'd')).searchParams.get('f_TPR'), 'r86400');
  assertEquals(new URL(linkedinUrl(roles, 'w')).searchParams.get('f_TPR'), 'r604800');
  assertEquals(new URL(googleUrl(roles, 'd')).searchParams.get('tbs'), 'qdr:d');
  assertEquals(new URL(googleUrl(roles, 'w')).searchParams.get('tbs'), 'qdr:w');
});

Deno.test('query preview text', () => {
  assertEquals(linkedinQuery(['product designer']), '"product designer" NOT junior NOT intern');
  assertEquals(
    googleQuery(roles),
    '(site:jobs.ashbyhq.com OR site:boards.greenhouse.io OR site:jobs.lever.co) ("product designer" OR "ux/ui designer") remote',
  );
});

Deno.test('quotes inside a role cannot break the query', () => {
  assertEquals(linkedinQuery(['ux "lead']), '"ux lead" NOT junior NOT intern');
});

Deno.test('no roles is an error', () => {
  assertThrows(() => linkedinUrl([], 'h'));
  assertThrows(() => googleUrl(['  '], 'h'));
});
