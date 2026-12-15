import { assertEquals } from 'jsr:@std/assert@1';
import { parseBoardUrl } from './company_url.ts';

Deno.test('greenhouse board and job links', () => {
  assertEquals(parseBoardUrl('https://boards.greenhouse.io/airtable'), {
    ats: 'greenhouse',
    slug: 'airtable',
  });
  assertEquals(parseBoardUrl('https://job-boards.greenhouse.io/airtable/jobs/123'), {
    ats: 'greenhouse',
    slug: 'airtable',
  });
});

Deno.test('lever link without a scheme', () => {
  assertEquals(parseBoardUrl('jobs.lever.co/metabase/'), { ats: 'lever', slug: 'metabase' });
});

Deno.test('ashby link with a job path and query', () => {
  assertEquals(parseBoardUrl('https://jobs.ashbyhq.com/linear/abc?utm=x'), { ats: 'ashby', slug: 'linear' });
  assertEquals(parseBoardUrl('https://jobs.ashbyhq.com/kraken.com'), { ats: 'ashby', slug: 'kraken.com' });
});

Deno.test('case and spaces are tidied', () => {
  assertEquals(parseBoardUrl('  https://Jobs.Lever.co/Metabase  '), { ats: 'lever', slug: 'metabase' });
});

Deno.test('other hosts, empty boards and odd schemes are refused', () => {
  assertEquals(parseBoardUrl('https://linkedin.com/company/x'), null);
  assertEquals(parseBoardUrl('https://boards.greenhouse.io/'), null);
  assertEquals(parseBoardUrl('javascript:alert(1)'), null);
  assertEquals(parseBoardUrl('https://evil.com/jobs.lever.co/x'), null);
  assertEquals(parseBoardUrl('https://jobs.lever.co.evil.com/x'), null);
  assertEquals(parseBoardUrl(''), null);
  assertEquals(parseBoardUrl('https://jobs.lever.co/%E0%A4%A'), null);
});
