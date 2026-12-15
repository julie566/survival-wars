import { assertEquals } from 'jsr:@std/assert@1';
import {
  ageText,
  appliedText,
  applyFilters,
  EMPTY_FILTERS,
  filterCount,
  isDefault,
  sourceGroup,
  triage,
} from './feed.ts';
import { job, mockupJobs } from './fixtures.ts';
import { sourceLabel } from './types.ts';

Deno.test('triage sorts jobs into tabs and sections', () => {
  const strong = job({ location_class: 'eligible', strong: true });
  const match = job({ location_class: 'eligible' });
  const check = job();
  const restricted = job({ location_class: 'restricted' });
  const saved = job({ state: 'saved' });
  const applied = job({ state: 'applied' });
  const hidden = job({ state: 'hidden', location_class: 'eligible', strong: true });
  const opened = job({ location_class: 'eligible', strong: true, opened_at: '2026-12-15T09:00:00Z' });
  const t = triage([strong, match, check, restricted, saved, applied, hidden, opened]);
  assertEquals(t.fresh.strong.map((j) => j.id), [strong.id, opened.id]);
  assertEquals(t.fresh.matches.map((j) => j.id), [match.id]);
  assertEquals(t.fresh.check.map((j) => j.id), [check.id, restricted.id]);
  assertEquals(t.saved.map((j) => j.id), [saved.id]);
  assertEquals(t.applied.map((j) => j.id), [applied.id]);
});

Deno.test('source groups', () => {
  assertEquals(sourceGroup(job()), 'job boards');
  assertEquals(sourceGroup(job({ sources: [{ source: 'lever', listing_url: 'x' }] })), 'companies');
  assertEquals(sourceGroup(job({ sources: [{ source: 'telegram', listing_url: 'x' }] })), 'telegram');
  assertEquals(
    sourceGroup(job({ sources: [{ source: 'tg:ux_jobs', listing_url: 'https://t.me/ux_jobs/657' }] })),
    'telegram',
  );
});

Deno.test('filter counts match the mockup', () => {
  const jobs = mockupJobs();
  assertEquals(filterCount(jobs, EMPTY_FILTERS), 8);
  assertEquals(filterCount(jobs, { ...EMPTY_FILTERS, loc: ['works from georgia'] }), 1);
  assertEquals(filterCount(jobs, { ...EMPTY_FILTERS, loc: ['needs checking'] }), 7);
  assertEquals(filterCount(jobs, { ...EMPTY_FILTERS, role: ['ux/ui designer'] }), 0);
  assertEquals(filterCount(jobs, { ...EMPTY_FILTERS, role: ['senior product designer'] }), 4);
  assertEquals(filterCount(jobs, { ...EMPTY_FILTERS, src: ['companies'] }), 1);
  assertEquals(filterCount(jobs, { ...EMPTY_FILTERS, strongOnly: true }), 1);
  assertEquals(filterCount(jobs, { ...EMPTY_FILTERS, src: ['companies', 'job boards'] }), 8);
});

Deno.test('ux/ui role matches either word order', () => {
  const jobs = [job({ title: 'UI/UX Designer' }), job({ title: 'UX/UI Designer (Fintech)' })];
  assertEquals(applyFilters(jobs, { ...EMPTY_FILTERS, role: ['ux/ui designer'] }).length, 2);
});

Deno.test('default filters', () => {
  assertEquals(isDefault(EMPTY_FILTERS), true);
  assertEquals(isDefault({ ...EMPTY_FILTERS, strongOnly: true }), false);
});

Deno.test('age text', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  assertEquals(ageText(ago(20_000), now), 'just now');
  assertEquals(ageText(ago(5 * 60_000), now), '5 min ago');
  assertEquals(ageText(ago(60 * 60_000), now), '1 hour ago');
  assertEquals(ageText(ago(3 * 3600_000), now), '3 hours ago');
  assertEquals(ageText(ago(26 * 3600_000), now), '1 day ago');
  assertEquals(ageText(ago(12 * 86400_000), now), '12 days ago');
  assertEquals(ageText('garbage', now), '');
});

Deno.test('applied date text', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  assertEquals(appliedText('2026-12-15T08:00:00Z', now), 'applied today');
  assertEquals(appliedText('2026-12-14T08:00:00Z', now), 'applied yesterday');
  assertEquals(appliedText('2026-12-10T08:00:00Z', now), 'applied 5 days ago');
  assertEquals(appliedText(null, now), 'applied');
});

Deno.test('channel sources are labelled t.me/<name>', () => {
  assertEquals(sourceLabel('tg:ux_jobs'), 't.me/ux_jobs');
  assertEquals(sourceLabel('remoteok'), 'Remote OK');
  assertEquals(sourceLabel('newthing'), 'newthing');
});
