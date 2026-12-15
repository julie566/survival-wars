import type { FeedJob } from './types.ts';

let n = 0;
export function job(over: Partial<FeedJob> = {}): FeedJob {
  n++;
  return {
    id: n,
    title: 'Product Designer',
    company: 'Acme',
    location: '',
    location_class: 'unclear',
    strong: false,
    score: 0,
    published_at: '2026-12-14T10:00:00Z',
    first_seen_at: '2026-12-14T10:05:00Z',
    state: null,
    opened_at: null,
    sources: [{ source: 'wwr', listing_url: `https://weworkremotely.com/remote-jobs/${n}` }],
    ...over,
  };
}

/** The eight jobs on the filters mockup. */
export function mockupJobs(): FeedJob[] {
  const ashby = [{ source: 'ashby', listing_url: 'https://jobs.ashbyhq.com/synthesia/1' }];
  return [
    job({
      title: 'Senior Product Designer, Enterprise',
      location_class: 'eligible',
      strong: true,
      sources: ashby,
    }),
    job({ title: 'Product Designer, Terminal' }),
    job({ title: 'Product Designer' }),
    job({ title: 'Senior Product Designer' }),
    job({ title: 'Senior Product Designer, Growth' }),
    job({ title: 'Product Designer, Wallet' }),
    job({ title: 'Product Designer' }),
    job({ title: 'Senior Product Designer, Payroll' }),
  ];
}
