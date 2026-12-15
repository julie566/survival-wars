import type { Sub } from '../app.tsx';
import type { AppSettings } from '../lib/types.ts';
import { Icon, Switch } from '../ui.tsx';

interface Props {
  settings: AppSettings | null;
  patch: (p: Partial<AppSettings>) => Promise<boolean>;
  open: (s: Sub) => void;
}

export function Settings({ settings: s, patch, open }: Props) {
  if (!s) {
    return (
      <main class='page' aria-busy='true'>
        <h1>settings</h1>
        <p class='lede'>loading settings</p>
      </main>
    );
  }

  const links: { label: string; sub: string; value: string; to: Sub }[] = [
    { label: 'roles', sub: 'what counts as your job', value: String(s.roleInclude.length), to: 'roles' },
    {
      label: 'excluded words',
      sub: 'jobs with these are skipped',
      value: String(s.roleExclude.length),
      to: 'excluded',
    },
    { label: 'companies', sub: 'career pages checked directly', value: '', to: 'companies' },
  ];

  return (
    <main class='page'>
      <h1>settings</h1>
      <p class='lede'>changes apply on the next check</p>

      <h2 class='section-title'>alerts</h2>
      <div class='card group'>
        <div class='group-row'>
          <div class='label'>
            <span class='name' id='sw-instant'>strong matches right away</span>
            <span class='sub'>
              {s.instant ? `quiet from ${s.quietStart} to ${s.quietEnd}` : 'they wait for the digest'}
            </span>
          </div>
          <Switch checked={s.instant} labelledBy='sw-instant' onChange={(instant) => patch({ instant })} />
        </div>
        <div class='group-row'>
          <div class='label'>
            <span class='name' id='sw-pause'>pause all alerts</span>
            <span class='sub'>{s.paused ? 'nothing is sent until you turn this off' : 'for days off'}</span>
          </div>
          <Switch checked={s.paused} labelledBy='sw-pause' onChange={(paused) => patch({ paused })} />
        </div>
        <div class='group-row'>
          <div class='label'>
            <span class='name'>digest</span>
            <span class='sub'>everything else, twice a day</span>
          </div>
          <span class='value'>{s.digestTimes.join(' and ')}</span>
        </div>
      </div>

      <h2 class='section-title'>what to look for</h2>
      <div class='card group'>
        {links.map((l) => (
          <button type='button' class='group-row' key={l.label} onClick={() => open(l.to)}>
            <span class='label'>
              <span class='name'>{l.label}</span>
              <span class='sub'>{l.sub}</span>
            </span>
            <span class='value'>
              {l.value}
              <Icon name='chevron' size={18} />
            </span>
          </button>
        ))}
        <div class='group-row' aria-disabled='true'>
          <span class='label'>
            <span class='name'>telegram channels</span>
            <span class='sub'>coming in the next stage</span>
          </span>
          <span class='value'>soon</span>
        </div>
      </div>
    </main>
  );
}
