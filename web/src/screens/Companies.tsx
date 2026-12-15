import { useEffect, useRef, useState } from 'preact/hooks';
import { type Api, ApiError } from '../lib/api.ts';
import { ageText } from '../lib/feed.ts';
import type { Company } from '../lib/types.ts';
import { BackLink, Icon, Switch } from '../ui.tsx';

const ADD_ERRORS: Record<string, string> = {
  unknown_board_link: 'this is not a greenhouse, lever or ashby career page link',
  already_added: 'this company is already on the list',
  board_not_found: 'this career page does not answer, check the link',
  network: 'could not reach the server, try again',
};

interface Props {
  api: Api;
  onBack: () => void;
  say: (text: string) => void;
  now: Date;
}

function statusText(c: Company, now: Date): string {
  if (!c.enabled) return `${c.ats}, paused`;
  if (!c.last_checked_at) return `${c.ats}, first check soon`;
  if (c.last_status && c.last_status !== 'ok') return `${c.ats}, last check failed`;
  return `${c.ats}, checked ${ageText(c.last_checked_at, now)}`;
}

export function Companies({ api, onBack, say, now }: Props) {
  const [list, setList] = useState<Company[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const linkInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const formWasOpen = useRef(false);

  const load = () => {
    setFailed(false);
    api.companies().then(setList).catch(() => setFailed(true));
  };
  useEffect(load, [api]);
  useEffect(() => {
    // When the form closes (added or cancelled), focus goes back to "add" instead of the page body.
    if (adding) linkInput.current?.focus();
    else if (formWasOpen.current) addButton.current?.focus();
    formWasOpen.current = adding;
  }, [adding]);

  const toggle = async (c: Company, enabled: boolean) => {
    setList((l) => l && l.map((x) => (x.id === c.id ? { ...x, enabled } : x)));
    try {
      await api.setCompanyEnabled(c.id, enabled);
    } catch {
      setList((l) => l && l.map((x) => (x.id === c.id ? { ...x, enabled: c.enabled } : x)));
      say('could not save, try again');
    }
  };

  const add = async (e: Event) => {
    e.preventDefault();
    if (!link.trim()) return setError('paste a career page link first');
    setBusy(true);
    setError('');
    try {
      const c = await api.addCompany(link.trim(), name.trim() || undefined);
      setList((l) => [...(l ?? []), c].sort((a, b) => a.name.localeCompare(b.name)));
      setLink('');
      setName('');
      setAdding(false);
      say(`added ${c.name}, first check within 10 min`);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'network';
      setError(ADD_ERRORS[code] ?? 'could not add it, try again');
    } finally {
      setBusy(false);
    }
  };

  const on = list?.filter((c) => c.enabled).length ?? 0;
  const total = list?.length ?? 0;
  const q = query.trim().toLowerCase();
  const shown = (list ?? []).filter((c) => !q || c.name.toLowerCase().includes(q));

  return (
    <main class='page sub'>
      <BackLink label='settings' onBack={onBack} />
      <div class='head-row'>
        <div>
          <h1>companies</h1>
          <p class='lede'>
            {list
              ? (on === total ? `${total} checked every 10 min` : `${on} of ${total} checked every 10 min`)
              : ''}
          </p>
        </div>
        {!adding && (
          <button
            type='button'
            ref={addButton}
            class='btn primary'
            style='height:48px'
            onClick={() => setAdding(true)}
          >
            <Icon name='plus' size={18} stroke={2.4} />
            add
          </button>
        )}
      </div>

      {adding && (
        <form
          class='card'
          style='margin-top:18px;padding:16px;display:flex;flex-direction:column;gap:10px'
          onSubmit={add}
        >
          <label class='field'>
            <span class='visually-hidden'>career page link</span>
            <input
              ref={linkInput}
              value={link}
              onInput={(e) => setLink((e.target as HTMLInputElement).value)}
              placeholder='paste a career page link'
              inputMode='url'
              autocapitalize='off'
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'add-error' : 'add-hint'}
            />
          </label>
          <label class='field'>
            <span class='visually-hidden'>company name, optional</span>
            <input
              value={name}
              onInput={(e) => setName((e.target as HTMLInputElement).value)}
              placeholder='company name, optional'
              maxLength={80}
            />
          </label>
          {error
            ? <p class='form-error' id='add-error' role='alert' style='margin:0 4px'>{error}</p>
            : (
              <p class='list-note' id='add-hint' style='margin:0 4px'>
                greenhouse, lever or ashby, like jobs.ashbyhq.com/linear
              </p>
            )}
          <div class='two'>
            <button type='button' class='btn quiet' onClick={() => (setAdding(false), setError(''))}>
              cancel
            </button>
            <button
              type='submit'
              class='btn primary'
              aria-disabled={busy ? 'true' : undefined}
              disabled={busy}
            >
              {busy ? 'checking' : 'add company'}
            </button>
          </div>
        </form>
      )}

      <label class='field' style='margin-top:18px'>
        <Icon name='search' size={18} />
        <span class='visually-hidden'>find a company</span>
        <input
          value={query}
          onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
          placeholder='find a company'
          type='search'
        />
      </label>

      {failed && (
        <div style='margin-top:18px'>
          <p class='lede'>could not load companies</p>
          <button type='button' class='btn quiet' style='margin-top:12px' onClick={load}>try again</button>
        </div>
      )}
      {!list && !failed && <p class='lede' style='margin-top:18px'>loading companies</p>}
      {list && shown.length === 0 && <p class='lede' style='margin-top:18px'>no company with that name</p>}

      <ul class='rows' style='margin-top:10px'>
        {shown.map((c) => (
          <li class='row' key={c.id} style='min-height:64px;padding:8px 0'>
            <div style='flex:1;min-width:0;display:flex;flex-direction:column'>
              <span
                id={`co-${c.id}`}
                class='row-title'
                style={c.enabled ? undefined : 'color:var(--text2)'}
              >
                {c.name}
              </span>
              <span class='row-sub' style='color:var(--muted)'>{statusText(c, now)}</span>
            </div>
            <Switch checked={c.enabled} labelledBy={`co-${c.id}`} onChange={(v) => toggle(c, v)} />
          </li>
        ))}
      </ul>
    </main>
  );
}
