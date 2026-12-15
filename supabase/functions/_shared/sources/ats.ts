import type { NormalizedJob } from '../types.ts';
import {
  cleanTitle,
  collect,
  joinLocations,
  MAX_DESCRIPTION,
  parseJson,
  plain,
  type SourceSpec,
  toIso,
} from './common.ts';

export function greenhouseList(slug: string, companyName: string): SourceSpec {
  return {
    url: `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`,
    parse(body) {
      const d = parseJson(body, 'greenhouse');
      if (!Array.isArray(d?.jobs)) throw new Error('parse: greenhouse');
      return collect(d.jobs, (i: any) => ({
        source: 'greenhouse',
        externalId: `${slug}:${i.id}`,
        title: cleanTitle(i.title),
        company: String(i.company_name || companyName).trim(),
        listingUrl: i.absolute_url,
        location: String(i.location?.name ?? ''),
        publishedAt: toIso(i.first_published ?? i.updated_at),
        description: '',
      }));
    },
  };
}

export function greenhouseJobUrl(slug: string, id: string): string {
  return `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs/${
    encodeURIComponent(id)
  }`;
}

/** Fill description (and office names) from a single-job response. */
export function greenhouseApplyDescription(job: NormalizedJob, body: string): NormalizedJob {
  const d = parseJson(body, 'greenhouse');
  if (typeof d?.content !== 'string') throw new Error('parse: greenhouse');
  const offices = Array.isArray(d.offices) ? d.offices.map((o: any) => o?.name) : [];
  return {
    ...job,
    location: joinLocations([job.location, ...offices]),
    description: plain(d.content),
  };
}

export function leverBoard(slug: string, companyName: string): SourceSpec {
  return {
    url: `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
    parse(body) {
      const d = parseJson(body, 'lever');
      if (!Array.isArray(d)) throw new Error('parse: lever');
      return collect(d, (i: any) => {
        const c = i.categories ?? {};
        const lists = Array.isArray(i.lists)
          ? i.lists.map((l: any) => `${l.text ?? ''}\n${plain(l.content)}`).join('\n')
          : '';
        return {
          source: 'lever',
          externalId: `${slug}:${i.id}`,
          title: cleanTitle(i.text),
          company: companyName,
          listingUrl: i.hostedUrl,
          applyUrl: i.applyUrl || undefined,
          location: joinLocations([
            c.location,
            ...(Array.isArray(c.allLocations) ? c.allLocations : []),
            i.workplaceType === 'remote' ? 'Remote' : '',
          ]),
          employmentType: c.commitment || undefined,
          publishedAt: toIso(i.createdAt),
          description: [i.descriptionPlain, lists, i.additionalPlain].filter(Boolean).join('\n').slice(
            0,
            MAX_DESCRIPTION,
          ),
        };
      });
    },
  };
}

export function ashbyBoard(slug: string, companyName: string): SourceSpec {
  return {
    url: `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
    parse(body) {
      const d = parseJson(body, 'ashby');
      if (!Array.isArray(d?.jobs)) throw new Error('parse: ashby');
      return collect(d.jobs.filter((i: any) => i?.isListed !== false), (i: any) => ({
        source: 'ashby',
        externalId: `${slug}:${i.id}`,
        title: cleanTitle(i.title),
        company: companyName,
        listingUrl: i.jobUrl,
        applyUrl: i.applyUrl || undefined,
        location: joinLocations([
          i.location,
          ...(Array.isArray(i.secondaryLocations) ? i.secondaryLocations.map((s: any) => s?.location) : []),
          i.isRemote ? 'Remote' : '',
        ]),
        employmentType: i.employmentType || undefined,
        publishedAt: toIso(i.publishedAt),
        description: String(i.descriptionPlain ?? plain(i.descriptionHtml)).slice(0, MAX_DESCRIPTION),
      }));
    },
  };
}
