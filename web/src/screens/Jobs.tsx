import type { RefObject } from 'preact';
import { useState } from 'preact/hooks';
import {
  activeCount,
  ageText,
  appliedText,
  applyFilters,
  type Filters,
  isDefault,
  triage,
} from '../lib/feed.ts';
import { type FeedJob, type JobState, SOURCE_LABEL } from '../lib/types.ts';
import { EmptyState, Icon } from '../ui.tsx';

type ListTab = 'new' | 'saved' | 'applied';

interface Props {
  jobs: FeedJob[] | null;
  error: string | null;
  retry: () => void;
  updatedAt: string | null;
  now: Date;
  filters: Filters;
  onOpenFilters: () => void;
  filterBtn: RefObject<HTMLButtonElement>;
  act: (job: FeedJob, state: JobState) => void;
  openJob: (job: FeedJob) => void;
  notYet: number[];
  answerNotYet: (job: FeedJob) => void;
}

const sourceText = (j: FeedJob) =>
  [...new Set(j.sources.map((s) => (SOURCE_LABEL[s.source] ?? s.source).toLowerCase()))].join(', ');

const EMPTY: Record<ListTab, [string, string]> = {
  new: ['you are all caught up', 'new jobs arrive every hour, strong matches come to telegram right away'],
  saved: ['nothing saved yet', 'tap the bookmark on a job to keep it here'],
  applied: ['no applications yet', 'after you open a job we ask if you applied'],
};

function AskApplied({ job, act, answerNotYet }: Pick<Props, 'act' | 'answerNotYet'> & { job: FeedJob }) {
  return (
    <div class='ask' role='group' aria-label={`did you apply to ${job.title}`}>
      <span class='q'>did you apply?</span>
      <div class='two'>
        <button type='button' class='btn primary' onClick={() => act(job, 'applied')}>yes, applied</button>
        <button type='button' class='btn quiet' onClick={() => answerNotYet(job)}>not yet</button>
      </div>
    </div>
  );
}

function StrongCard({ job, now, asking, ...p }: Props & { job: FeedJob; asking: boolean }) {
  return (
    <article class='card job-card' aria-label={`${job.title} at ${job.company}`}>
      <div class='chips'>
        <span class='tag strong'>strong match</span>
      </div>
      <button type='button' class='title' onClick={() => p.openJob(job)}>{job.title}</button>
      <span class='meta'>
        {job.company}
        {job.location
          ? (
            <>
              <br />
              {job.location}
            </>
          )
          : null}
      </span>
      <div class='facts'>
        <span>{sourceText(job)}</span>
        <span>posted {ageText(job.published_at, now)}</span>
      </div>
      {asking
        ? <AskApplied job={job} act={p.act} answerNotYet={p.answerNotYet} />
        : (
          <div class='card-actions'>
            <button type='button' class='btn primary' onClick={() => p.openJob(job)}>
              open job
              <Icon name='external' size={18} stroke={2.2} />
            </button>
            <button
              type='button'
              class='icon-btn lg'
              aria-label={`save ${job.title} for later`}
              onClick={() => p.act(job, 'saved')}
            >
              <Icon name='save' />
            </button>
            <button
              type='button'
              class='icon-btn lg'
              aria-label={`hide ${job.title}`}
              onClick={() => p.act(job, 'hidden')}
            >
              <Icon name='close' stroke={2.2} />
            </button>
          </div>
        )}
    </article>
  );
}

function Row({ job, list, now, asking, ...p }: Props & { job: FeedJob; list: ListTab; asking: boolean }) {
  return (
    <li>
      <div class='row'>
        <button type='button' class='row-main' onClick={() => p.openJob(job)}>
          <span class='row-title'>{job.title}</span>
          <span class='row-sub'>{job.company}</span>
          <span class='row-facts'>
            <span>{sourceText(job)}</span>
            <span>{ageText(job.published_at, now)}</span>
          </span>
        </button>
        {list === 'new' && (
          <>
            <button
              type='button'
              class='icon-btn'
              aria-label={`save ${job.title} for later`}
              onClick={() => p.act(job, 'saved')}
            >
              <Icon name='save' size={18} />
            </button>
            <button
              type='button'
              class='icon-btn dim'
              aria-label={`hide ${job.title}`}
              onClick={() => p.act(job, 'hidden')}
            >
              <Icon name='close' size={18} stroke={2.2} />
            </button>
          </>
        )}
        {list === 'saved' && (
          <>
            <button type='button' class='text-btn' onClick={() => p.act(job, 'applied')}>applied</button>
            <button
              type='button'
              class='icon-btn dim'
              aria-label={`remove ${job.title} from saved`}
              onClick={() => p.act(job, null)}
            >
              <Icon name='close' size={18} stroke={2.2} />
            </button>
          </>
        )}
        {list === 'applied' && <span class='applied-tag'>{appliedText(job.acted_at, now)}</span>}
      </div>
      {asking && <AskApplied job={job} act={p.act} answerNotYet={p.answerNotYet} />}
    </li>
  );
}

export function Jobs(p: Props) {
  const [list, setList] = useState<ListTab>('new');
  const { jobs, now } = p;

  if (!jobs) {
    return (
      <main class='page' aria-busy={!p.error}>
        <h1>jobs</h1>
        {p.error
          ? (
            <>
              <p class='lede'>could not load jobs, check the connection</p>
              <button type='button' class='btn quiet' style='margin-top:18px' onClick={p.retry}>
                try again
              </button>
            </>
          )
          : <p class='lede'>loading jobs</p>}
      </main>
    );
  }

  const t = triage(jobs);
  const freshAll = [...t.fresh.strong, ...t.fresh.matches, ...t.fresh.check];
  const shown = new Set(applyFilters(freshAll, p.filters).map((j) => j.id));
  const keep = (l: FeedJob[]) => l.filter((j) => shown.has(j.id));
  const strong = keep(t.fresh.strong);
  const matches = keep(t.fresh.matches);
  const check = keep(t.fresh.check);
  const newCount = strong.length + matches.length + check.length;
  const asking = (j: FeedJob) => Boolean(j.opened_at) && !j.state && !p.notYet.includes(j.id);
  const filtered = !isDefault(p.filters);
  const tabs: [ListTab, number][] = [['new', newCount], ['saved', t.saved.length], [
    'applied',
    t.applied.length,
  ]];
  const rows = (items: FeedJob[], l: ListTab) => (
    <ul class='rows'>
      {items.map((j) => <Row key={j.id} {...p} job={j} list={l} asking={l === 'new' && asking(j)} />)}
    </ul>
  );

  return (
    <main class='page'>
      <h1>jobs</h1>
      <p class='lede'>
        {p.updatedAt ? `updated ${ageText(p.updatedAt, now)}` : 'waiting for the first check'}
      </p>

      <div style='display:flex;align-items:center;gap:8px;margin-top:18px'>
        <div class='tabs' role='tablist' aria-label='job lists'>
          {tabs.map(([id, n]) => (
            <button
              type='button'
              key={id}
              class='tab'
              role='tab'
              aria-selected={list === id ? 'true' : 'false'}
              aria-controls='job-list'
              onClick={() => setList(id)}
            >
              {id}
              <span class='count'>{n}</span>
            </button>
          ))}
        </div>
        <button
          type='button'
          ref={p.filterBtn}
          class='filter-btn'
          aria-label={filtered ? `filters, ${activeCount(p.filters)} on` : 'filters'}
          aria-haspopup='dialog'
          onClick={p.onOpenFilters}
        >
          <Icon name='filters' />
          {filtered && <span class='badge' aria-hidden='true'>{activeCount(p.filters)}</span>}
        </button>
      </div>

      <div id='job-list' role='tabpanel'>
        {list === 'new' && (
          <>
            {strong.map((j) => <StrongCard key={j.id} {...p} job={j} asking={asking(j)} />)}
            {matches.length > 0 && (
              <>
                <div class='list-head'>
                  <h2>more matches</h2>
                  <span class='count-pill neutral'>{matches.length}</span>
                </div>
                <p class='list-note'>open to georgia, fewer of your priorities in the posting</p>
                {rows(matches, 'new')}
              </>
            )}
            {check.length > 0 && (
              <>
                <div class='list-head'>
                  <h2>check location</h2>
                  <span class='count-pill'>{check.length}</span>
                </div>
                <p class='list-note'>no alerts for these, the posting does not say where they hire</p>
                {rows(check, 'new')}
              </>
            )}
            {newCount === 0 && (filtered
              ? <EmptyState title='nothing matches these filters' text='open filters and turn some off' />
              : <EmptyState title={EMPTY.new[0]} text={EMPTY.new[1]} />)}
          </>
        )}
        {list === 'saved' &&
          (t.saved.length
            ? rows(t.saved, 'saved')
            : <EmptyState title={EMPTY.saved[0]} text={EMPTY.saved[1]} />)}
        {list === 'applied' &&
          (t.applied.length
            ? rows(t.applied, 'applied')
            : <EmptyState title={EMPTY.applied[0]} text={EMPTY.applied[1]} />)}
      </div>
    </main>
  );
}
