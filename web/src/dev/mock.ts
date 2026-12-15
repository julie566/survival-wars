// Development only: fake API with sample data so screens can be checked in a plain browser.
// Never part of a production build (guarded by import.meta.env.DEV in app.tsx).
import { type Api, ApiError } from '../lib/api.ts';
import type { AppSettings, Channel, Company, FeedJob } from '../lib/types.ts';

export function mockApi(): Api {
  const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
  const wwr = (
    slug: string,
  ) => [{ source: 'wwr', listing_url: `https://weworkremotely.com/remote-jobs/${slug}` }];

  const JOBS: FeedJob[] = [
    [
      'Product Designer, Enterprise (Staff/Principal-level)',
      'Synthesia',
      'London, Europe, Remote',
      'eligible',
      true,
      190,
    ],
    ['Product Designer, Terminal', 'Stripe', '', 'unclear', false, 24],
    ['Product Designer, Docs & Learning', 'Tailscale', '', 'unclear', false, 190],
    ['Senior Product Designer, Growth', 'Upstart', '', 'unclear', false, 192],
    ['Sr. Product Designer - Measurement, Data, & AI', 'Pinterest', '', 'unclear', false, 290],
    ['Product Designer, Money', 'MetaMask', '', 'unclear', false, 312],
    ['Product Designer', 'Dropbox', '', 'unclear', false, 314],
    ['Staff Product Designer', 'Gusto, Inc.', '', 'unclear', false, 552],
  ].map(([title, company, location, cls, strong, h], i) => ({
    id: i + 1,
    title: title as string,
    company: company as string,
    location: location as string,
    location_class: cls as FeedJob['location_class'],
    strong: strong as boolean,
    score: strong ? 4 : 1,
    published_at: ago(h as number),
    first_seen_at: ago((h as number) - 1),
    state: null,
    opened_at: null,
    acted_at: null,
    sources: i === 0
      ? [{ source: 'ashby', listing_url: 'https://jobs.ashbyhq.com/synthesia' }]
      : wwr(String(i)),
  }));

  let settings: AppSettings = {
    roleInclude: ['product designer', 'ux/ui designer', 'ui/ux designer', 'user experience designer'],
    roleExclude: ['brand', 'graphic', 'motion', 'junior', 'intern', 'manager', 'director', 'head of', 'vp'],
    searchRoles: ['product designer', 'ux/ui designer', 'senior product designer'],
    instant: true,
    paused: false,
    digestTimes: ['10:00', '18:00'],
    quietStart: '23:00',
    quietEnd: '09:00',
  };

  const COMPANIES: Company[] = [
    ['Airtable', 'greenhouse'],
    ['Attio', 'ashby'],
    ['Canonical', 'greenhouse'],
    ['Clerk', 'ashby'],
    ['Metabase', 'lever'],
  ].map(([name, ats], i) => ({
    id: i + 1,
    name,
    ats: ats as Company['ats'],
    slug: name.toLowerCase(),
    enabled: true,
    last_checked_at: ago(0.1),
    last_status: 'ok',
  }));

  const CHANNELS: Channel[] = [
    {
      id: 1,
      username: 'designhunters',
      note: 'russian, design jobs mixed with articles',
      enabled: false,
      last_checked_at: null,
      last_status: null,
    },
    {
      id: 2,
      username: 'remoteit',
      note: 'it roles, mostly developers',
      enabled: true,
      last_checked_at: ago(0.5),
      last_status: 'http_404',
    },
    {
      id: 3,
      username: 'ux_jobs',
      note: 'english, tidy design posts, many in portugal',
      enabled: true,
      last_checked_at: ago(0.3),
      last_status: 'ok',
    },
  ];

  const wait = <T>(v: T) => new Promise<T>((r) => setTimeout(() => r(v), 150));

  return {
    feed: () => wait({ jobs: JOBS.map((j) => ({ ...j })), updatedAt: ago(0.07) }),
    setState: () => wait({ ok: true as const }),
    opened: () => wait({ ok: true as const }),
    settings: () => wait({ ...settings }),
    patchSettings: (p) => wait(settings = { ...settings, ...p }),
    companies: () => wait(COMPANIES.map((c) => ({ ...c }))),
    addCompany: (url, name) =>
      wait({
        ...COMPANIES[0],
        id: 99,
        name: name || url,
        slug: 'new',
        last_checked_at: null,
        last_status: null,
      }),
    setCompanyEnabled: () => wait({ ok: true as const }),
    channels: () => wait(CHANNELS.map((c) => ({ ...c }))),
    addChannel: (input) => {
      const name = input.trim().replace(/^@/, '').replace(/^(https?:\/\/)?t\.me\/(s\/)?/, '').split('/')[0];
      if (!/^[a-z][a-z0-9_]{4,31}$/i.test(name)) {
        return Promise.reject(new ApiError(400, 'unknown_channel_link'));
      }
      if (CHANNELS.some((c) => c.username === name)) {
        return Promise.reject(new ApiError(409, 'already_added'));
      }
      if (name.startsWith('private')) return Promise.reject(new ApiError(422, 'channel_not_public'));
      return wait({
        id: 99,
        username: name.toLowerCase(),
        note: '',
        enabled: true,
        last_checked_at: null,
        last_status: null,
      });
    },
    setChannelEnabled: () => wait({ ok: true as const }),
  };
}
