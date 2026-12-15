import { useState } from 'preact/hooks';
import { type Engine, type Period, searchQuery, searchUrl } from '../lib/links.ts';
import { openLink } from '../lib/telegram.ts';
import { Icon } from '../ui.tsx';

const PERIODS: { id: Period; label: string; fact: string }[] = [
  { id: 'h', label: 'hour', fact: 'last hour' },
  { id: 'd', label: 'day', fact: 'last 24 hours' },
  { id: 'w', label: 'week', fact: 'last 7 days' },
];

interface Props {
  roles: string[] | null;
  say: (text: string) => void;
}

export function Links({ roles, say }: Props) {
  const [engine, setEngine] = useState<Engine>('linkedin');
  const [period, setPeriod] = useState<Period>('h');
  const [off, setOff] = useState<string[]>([]);
  const all = roles ?? [];
  const active = all.filter((r) => !off.includes(r));
  const p = PERIODS.find((x) => x.id === period)!;
  const isLi = engine === 'linkedin';
  const url = active.length ? searchUrl(engine, active, period) : '';
  const facts = isLi ? ['remote only', p.fact, 'newest first'] : ['ashby, greenhouse, lever', p.fact];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      say('link copied');
    } catch {
      say('could not copy, open the link instead');
    }
  };

  return (
    <main class='page'>
      <h1>search links</h1>
      <p class='lede'>opens in your browser, we never contact linkedin or google</p>

      <div
        class='segmented dark'
        role='tablist'
        aria-label='where to search'
        style='margin-top:18px;grid-template-columns:repeat(2,minmax(0,1fr))'
      >
        {(['linkedin', 'google'] as Engine[]).map((e) => (
          <button
            type='button'
            key={e}
            role='tab'
            aria-selected={engine === e ? 'true' : 'false'}
            onClick={() => setEngine(e)}
          >
            {e}
          </button>
        ))}
      </div>

      <div style='margin:20px 0 10px;display:flex;align-items:baseline;justify-content:space-between'>
        <h2 style='margin:0;font-size:17px;line-height:22px;font-weight:600'>roles</h2>
        <span style='font-size:14px;line-height:20px;color:var(--muted)'>from your settings</span>
      </div>
      {roles === null ? <p class='lede'>loading roles</p> : (
        <div class='chips'>
          {all.map((r) => {
            const on = !off.includes(r);
            return (
              <button
                type='button'
                key={r}
                class='chip'
                aria-pressed={on ? 'true' : 'false'}
                onClick={() => setOff(on ? [...off, r] : off.filter((x) => x !== r))}
              >
                {on && <Icon name='check' size={16} stroke={2.6} />}
                {r}
              </button>
            );
          })}
          {all.length === 0 && <p class='lede'>no roles for search yet, turn some on in settings, roles</p>}
        </div>
      )}

      <h2 class='section-title' id='period-label' style='margin-top:20px'>posted within</h2>
      <div
        class='segmented light'
        role='radiogroup'
        aria-labelledby='period-label'
        style='grid-template-columns:repeat(3,minmax(0,1fr))'
      >
        {PERIODS.map((x) => (
          <button
            type='button'
            key={x.id}
            role='radio'
            aria-checked={period === x.id ? 'true' : 'false'}
            onClick={() => setPeriod(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>

      <div class='card query-card'>
        <div style='display:flex;flex-direction:column;gap:6px'>
          <span class='query-label'>your search</span>
          <div class='query'>{active.length ? searchQuery(engine, active) : 'pick at least one role'}</div>
        </div>
        <div class='chips'>
          {facts.map((f) => <span class='fact' key={f}>{f}</span>)}
        </div>
        {active.length > 0 && (
          <div class='open-row'>
            <button type='button' class='btn primary lg' onClick={() => openLink(url)}>
              {isLi ? 'open linkedin' : 'open google'}
              <Icon name='external' size={18} stroke={2.2} />
            </button>
            <button type='button' class='icon-btn xl' aria-label='copy link' onClick={copy}>
              <Icon name='copy' />
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
