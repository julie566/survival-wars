import { XMLParser } from 'npm:fast-xml-parser@4';
import type { AggregatorCode } from '../types.ts';
import { cleanTitle, collect, joinLocations, parseJson, plain, type SourceSpec, toIso } from './common.ts';

export type { SourceSpec } from './common.ts';

const remotive: SourceSpec = {
  url: 'https://remotive.com/api/remote-jobs?category=design',
  parse(body) {
    const d = parseJson(body, 'remotive');
    if (!Array.isArray(d?.jobs)) throw new Error('parse: remotive');
    return collect(d.jobs, (i: any) => ({
      source: 'remotive',
      externalId: String(i.id),
      title: cleanTitle(i.title),
      company: String(i.company_name ?? '').trim(),
      listingUrl: i.url,
      location: String(i.candidate_required_location ?? ''),
      employmentType: i.job_type || undefined,
      publishedAt: toIso(i.publication_date),
      description: plain(i.description),
    }));
  },
};

const remoteok: SourceSpec = {
  url: 'https://remoteok.com/api?tag=design',
  parse(body) {
    const d = parseJson(body, 'remoteok');
    if (!Array.isArray(d)) throw new Error('parse: remoteok');
    // Element 0 is the legal notice, it has no id.
    return collect(d.filter((i: any) => i?.id), (i: any) => ({
      source: 'remoteok',
      externalId: String(i.id),
      title: cleanTitle(i.position),
      company: String(i.company ?? '').trim(),
      listingUrl: String(i.url ?? '').replace(/^https:\/\/remoteOK\.com/i, 'https://remoteok.com'),
      location: String(i.location ?? ''),
      publishedAt: toIso(i.date ?? i.epoch),
      description: plain(i.description),
    }));
  },
};

const himalayas: SourceSpec = {
  url: 'https://himalayas.app/jobs/api/search?q=product%20designer',
  parse(body) {
    const d = parseJson(body, 'himalayas');
    if (!Array.isArray(d?.jobs)) throw new Error('parse: himalayas');
    return collect(d.jobs, (i: any) => {
      const restrictions: string[] = Array.isArray(i.locationRestrictions) ? i.locationRestrictions : [];
      return {
        source: 'himalayas',
        externalId: String(i.guid ?? i.applicationLink),
        title: cleanTitle(i.title),
        company: String(i.companyName ?? '').trim(),
        // Himalayas terms: apply links must use applicationLink.
        listingUrl: i.applicationLink ?? i.guid,
        location: restrictions.length ? restrictions.join('; ') : 'Worldwide',
        locationRestrictions: restrictions,
        employmentType: i.employmentType || undefined,
        publishedAt: toIso(i.pubDate),
        description: plain(i.description),
      };
    });
  },
};

// processEntities off: real feeds exceed the parser's entity-expansion limit; we decode ourselves.
const xml = new XMLParser({
  ignoreAttributes: true,
  parseTagValue: false,
  trimValues: true,
  processEntities: false,
});

const wwr: SourceSpec = {
  url: 'https://weworkremotely.com/categories/remote-design-jobs.rss',
  parse(body) {
    let items: any;
    try {
      items = xml.parse(body)?.rss?.channel?.item;
    } catch {
      throw new Error('parse: wwr');
    }
    if (items === undefined) {
      if (!/<rss[\s>]/.test(body)) throw new Error('parse: wwr');
      return [];
    }
    const list = Array.isArray(items) ? items : [items];
    return collect(list, (i: any) => {
      const raw = cleanTitle(i.title);
      const sep = raw.indexOf(': ');
      return {
        source: 'wwr',
        externalId: cleanTitle(i.guid ?? i.link),
        title: sep > 0 ? raw.slice(sep + 2).trim() : raw,
        company: sep > 0 ? raw.slice(0, sep).trim() : '',
        listingUrl: cleanTitle(i.link ?? i.guid),
        // <country>/<state> describe the company HQ; <region> is who can apply. WWR labels many
        // imported US-only jobs "Anywhere in the World", so that label carries no information.
        location: /^anywhere in the world$/i.test(cleanTitle(i.region)) ? '' : cleanTitle(i.region),
        employmentType: cleanTitle(i.type) || undefined,
        publishedAt: toIso(i.pubDate),
        description: plain(i.description),
      };
    }).filter((j) => j.company);
  },
};

const jobicy: SourceSpec = {
  url: 'https://jobicy.com/api/jobs?industry=design-multimedia&count=50',
  parse(body) {
    const d = parseJson(body, 'jobicy');
    if (!Array.isArray(d?.jobs)) throw new Error('parse: jobicy');
    return collect(d.jobs, (i: any) => ({
      source: 'jobicy',
      externalId: String(i.id),
      title: cleanTitle(i.jobTitle),
      company: cleanTitle(i.companyName),
      listingUrl: i.url,
      location: joinLocations([i.jobGeo]),
      employmentType: Array.isArray(i.jobType) ? i.jobType.join(', ') : i.jobType || undefined,
      publishedAt: toIso(i.pubDate),
      description: plain(i.jobDescription),
    }));
  },
};

export const AGGREGATORS: Record<AggregatorCode, SourceSpec> = { remotive, remoteok, himalayas, wwr, jobicy };
