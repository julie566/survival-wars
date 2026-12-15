import { useState } from 'preact/hooks';
import { BackLink, Icon, Switch } from '../ui.tsx';

interface Props {
  title: string;
  lede: string;
  placeholder: string;
  items: string[];
  minItems: number;
  onBack: () => void;
  save: (items: string[]) => Promise<boolean>;
  say: (text: string, undo?: () => void) => void;
  /** Roles only: which items the search-link builder uses. */
  searchRoles?: string[];
  saveSearchRoles?: (roles: string[]) => Promise<boolean>;
}

const tidy = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function ListEditor(p: Props) {
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const add = async (e: Event) => {
    e.preventDefault();
    const word = tidy(draft);
    if (!word) return setError('type something first');
    if (word.length > 60) return setError('keep it under 60 characters');
    if (p.items.includes(word)) return setError('already on the list');
    setError('');
    if (await p.save([...p.items, word])) {
      setDraft('');
      p.say(`added ${word}`);
    }
  };

  const remove = async (word: string) => {
    const before = p.items;
    const beforeSearch = p.searchRoles;
    if (!(await p.save(before.filter((x) => x !== word)))) return;
    if (beforeSearch?.includes(word)) await p.saveSearchRoles?.(beforeSearch.filter((x) => x !== word));
    p.say(`removed ${word}`, async () => {
      if (await p.save(before)) {
        if (beforeSearch?.includes(word)) await p.saveSearchRoles?.(beforeSearch);
      }
    });
  };

  const toggleSearch = (word: string, on: boolean) => {
    const cur = p.searchRoles ?? [];
    p.saveSearchRoles?.(on ? [...cur, word] : cur.filter((x) => x !== word));
  };

  const canRemove = p.items.length > p.minItems;

  return (
    <main class='page sub'>
      <BackLink label='settings' onBack={p.onBack} />
      <h1>{p.title}</h1>
      <p class='lede'>{p.lede}</p>

      <form
        onSubmit={add}
        style='margin-top:18px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px'
      >
        <label class='field'>
          <span class='visually-hidden'>new item</span>
          <input
            value={draft}
            onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
            placeholder={p.placeholder}
            maxLength={60}
            autocapitalize='off'
            enterkeyhint='done'
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'list-error' : undefined}
          />
        </label>
        <button type='submit' class='btn primary'>
          <Icon name='plus' size={18} stroke={2.4} />
          add
        </button>
      </form>
      {error && <p class='form-error' id='list-error' role='alert'>{error}</p>}

      {p.searchRoles && (
        <p class='list-note' style='margin-top:16px'>
          the switch puts a role into your linkedin and google links
        </p>
      )}
      <ul class='rows' style='margin-top:6px'>
        {p.items.map((w, i) => (
          <li class='row' key={w} style='padding:10px 0'>
            <span class='row-title' id={`item-${i}`} style='flex:1;min-width:0'>{w}</span>
            {p.searchRoles && (
              <>
                <span class='visually-hidden' id={`search-${i}`}>use {w} in search links</span>
                <Switch
                  checked={p.searchRoles.includes(w)}
                  labelledBy={`search-${i}`}
                  onChange={(on) => toggleSearch(w, on)}
                />
              </>
            )}
            <button
              type='button'
              class='icon-btn dim'
              aria-label={`remove ${w}`}
              aria-disabled={canRemove ? undefined : 'true'}
              onClick={() => (canRemove ? remove(w) : p.say('keep at least one role'))}
            >
              <Icon name='close' size={18} stroke={2.2} />
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}
