import { useEffect, useRef, useState } from 'preact/hooks';
import { type Api, ApiError } from '../lib/api.ts';
import { ageText } from '../lib/feed.ts';
import type { Channel } from '../lib/types.ts';
import { BackLink, Icon, Switch } from '../ui.tsx';

const ADD_ERRORS: Record<string, string> = {
  unknown_channel_link: 'that is not a channel link',
  already_added: 'already in your list',
  channel_not_public: 'this channel has no public page',
  network: 'could not reach the server, try again',
};

/** The collector stores `http_<code>`, `fetch_error`, `parse_error` or `error`. */
function failText(status: string): string {
  if (status === 'http_404' || status === 'parse_error') return 'no public page now, renamed or closed?';
  if (status === 'fetch_error' || status.startsWith('http_')) {
    return 'telegram did not answer, will try again';
  }
  return 'will try again';
}

interface Props {
  api: Api;
  onBack: () => void;
  say: (text: string) => void;
  now: Date;
}

function statusText(c: Channel, now: Date): string {
  if (!c.enabled) return 'off';
  if (!c.last_checked_at) return 'first check within an hour';
  if (c.last_status && c.last_status !== 'ok') {
    return `last check failed, ${failText(c.last_status)}`;
  }
  return `checked ${ageText(c.last_checked_at, now)}`;
}

export function Channels({ api, onBack, say, now }: Props) {
  const [list, setList] = useState<Channel[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const linkInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const formWasOpen = useRef(false);

  const load = () => {
    setFailed(false);
    api.channels().then(setList).catch(() => setFailed(true));
  };
  useEffect(load, [api]);
  useEffect(() => {
    // When the form closes (added or cancelled), focus goes back to "add" instead of the page body.
    if (adding) linkInput.current?.focus();
    else if (formWasOpen.current) addButton.current?.focus();
    formWasOpen.current = adding;
  }, [adding]);

  const toggle = async (c: Channel, enabled: boolean) => {
    setList((l) => l && l.map((x) => (x.id === c.id ? { ...x, enabled } : x)));
    try {
      await api.setChannelEnabled(c.id, enabled);
    } catch {
      setList((l) => l && l.map((x) => (x.id === c.id ? { ...x, enabled: c.enabled } : x)));
      say('could not save, try again');
    }
  };

  const add = async (e: Event) => {
    e.preventDefault();
    if (!link.trim()) return setError('paste a channel link first');
    setBusy(true);
    setError('');
    try {
      const c = await api.addChannel(link.trim());
      setList((l) => [...(l ?? []), c].sort((a, b) => a.username.localeCompare(b.username)));
      setLink('');
      setAdding(false);
      say(`added @${c.username}, first check within an hour`);
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'network';
      setError(ADD_ERRORS[code] ?? 'could not add it, try again');
    } finally {
      setBusy(false);
    }
  };

  const on = list?.filter((c) => c.enabled).length ?? 0;
  const total = list?.length ?? 0;

  return (
    <main class='page sub'>
      <BackLink label='settings' onBack={onBack} />
      <div class='head-row'>
        <div>
          <h1>telegram channels</h1>
          <p class='lede'>{list ? `${on} of ${total} read once an hour` : ''}</p>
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
            <span class='visually-hidden'>channel link</span>
            <input
              ref={linkInput}
              value={link}
              onInput={(e) => setLink((e.target as HTMLInputElement).value)}
              placeholder='paste a channel link'
              inputMode='url'
              autocapitalize='off'
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? 'add-error' : 'add-hint'}
            />
          </label>
          {error
            ? <p class='form-error' id='add-error' role='alert' style='margin:0 4px'>{error}</p>
            : (
              <p class='list-note' id='add-hint' style='margin:0 4px'>
                public channels only, like t.me/ux_jobs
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
              {busy ? 'checking' : 'add channel'}
            </button>
          </div>
        </form>
      )}

      {failed && (
        <div style='margin-top:18px'>
          <p class='lede'>could not load channels</p>
          <button type='button' class='btn quiet' style='margin-top:12px' onClick={load}>try again</button>
        </div>
      )}
      {!list && !failed && <p class='lede' style='margin-top:18px'>loading channels</p>}
      {list && total === 0 && <p class='lede' style='margin-top:18px'>no channels yet, add one above</p>}

      <ul class='rows' style='margin-top:10px'>
        {(list ?? []).map((c) => (
          <li class='row' key={c.id} style='min-height:64px;padding:8px 0'>
            <div style='flex:1;min-width:0;display:flex;flex-direction:column'>
              <span
                id={`ch-${c.id}`}
                class='row-title'
                style={c.enabled ? undefined : 'color:var(--text2)'}
              >
                @{c.username}
              </span>
              {c.note && <span class='row-sub'>{c.note}</span>}
              <span class='row-sub' style='color:var(--muted)'>{statusText(c, now)}</span>
            </div>
            <Switch checked={c.enabled} labelledBy={`ch-${c.id}`} onChange={(v) => toggle(c, v)} />
          </li>
        ))}
      </ul>
    </main>
  );
}
