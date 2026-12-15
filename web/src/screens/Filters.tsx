import { useEffect, useRef } from 'preact/hooks';
import {
  EMPTY_FILTERS,
  filterCount,
  type Filters,
  isDefault,
  LOCATION_OPTIONS,
  SOURCE_OPTIONS,
  triage,
} from '../lib/feed.ts';
import type { FeedJob } from '../lib/types.ts';
import { Icon, Switch } from '../ui.tsx';

type GroupId = 'loc' | 'src' | 'role';

interface Props {
  jobs: FeedJob[];
  filters: Filters;
  setFilters: (f: Filters) => void;
  roleOptions: string[];
  onClose: () => void;
}

export function FiltersSheet({ jobs, filters, setFilters, roleOptions, onClose }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const t = triage(jobs);
  const fresh = [...t.fresh.strong, ...t.fresh.matches, ...t.fresh.check];
  const count = filterCount(fresh, filters);
  const groups: { id: GroupId; label: string; options: readonly string[] }[] = [
    { id: 'loc', label: 'location', options: LOCATION_OPTIONS },
    { id: 'src', label: 'source', options: SOURCE_OPTIONS },
    { id: 'role', label: 'role', options: roleOptions },
  ];

  useEffect(() => {
    heading.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const toggle = (g: GroupId, o: string) => {
    const on = filters[g].includes(o);
    setFilters({ ...filters, [g]: on ? filters[g].filter((x) => x !== o) : [...filters[g], o] });
  };
  const dirty = !isDefault(filters);

  return (
    <>
      <div class='scrim' aria-hidden='true' onClick={onClose} />
      <div class='sheet' role='dialog' aria-modal='true' aria-labelledby='filters-title'>
        <div class='grip' aria-hidden='true' />
        <div style='display:flex;align-items:center;justify-content:space-between;margin-top:10px'>
          <h2 id='filters-title' ref={heading} tabIndex={-1}>filters</h2>
          <button
            type='button'
            class='icon-btn lg'
            style='width:48px;height:48px'
            aria-label='close filters'
            onClick={onClose}
          >
            <Icon name='close' stroke={2.2} />
          </button>
        </div>

        <div class='sheet-body'>
          {groups.map((g) => {
            const n = filters[g.id].filter((o) => g.options.includes(o)).length;
            return (
              <fieldset class='filter-group' key={g.id}>
                <legend>
                  <span class='gname'>{g.label}</span>
                  <span class='gsum'>{n ? `${n} of ${g.options.length}` : 'any'}</span>
                </legend>
                <div class='chips'>
                  {g.options.map((o) => {
                    const on = filters[g.id].includes(o);
                    return (
                      <button
                        type='button'
                        key={o}
                        class='chip'
                        aria-pressed={on ? 'true' : 'false'}
                        onClick={() => toggle(g.id, o)}
                      >
                        {on && <Icon name='check' size={16} stroke={2.6} />}
                        {o}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}

          <div class='switch-row'>
            <div style='display:flex;flex-direction:column'>
              <span id='strong-label' style='font-size:17px;line-height:22px;font-weight:600'>
                only strong matches
              </span>
              <span style='font-size:14px;line-height:20px;color:var(--muted)'>b2b, fintech, data heavy</span>
            </div>
            <Switch
              checked={filters.strongOnly}
              labelledBy='strong-label'
              onChange={(v) => setFilters({ ...filters, strongOnly: v })}
            />
          </div>
          <p class='note'>nothing picked in a group means any</p>
        </div>

        <div class='sheet-foot'>
          <button
            type='button'
            class='btn quiet lg'
            aria-disabled={dirty ? 'false' : 'true'}
            onClick={() => dirty && setFilters(EMPTY_FILTERS)}
          >
            reset
          </button>
          {count > 0
            ? (
              <button type='button' class='btn primary lg' onClick={onClose}>
                show {count} {count === 1 ? 'job' : 'jobs'}
              </button>
            )
            : (
              <button type='button' class='btn quiet lg' aria-disabled='true'>
                no matches, loosen filters
              </button>
            )}
        </div>
      </div>
    </>
  );
}
