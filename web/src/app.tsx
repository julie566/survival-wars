import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { createActions } from './lib/actions.ts';
import { type Api, apiClient, ApiError, sessionEnded } from './lib/api.ts';
import { EMPTY_FILTERS, type Filters } from './lib/feed.ts';
import { haptic, initData, openLink, showBackButton } from './lib/telegram.ts';
import type { AppSettings, FeedJob, JobState } from './lib/types.ts';
import { mockApi } from './dev/mock.ts';
import { Channels } from './screens/Channels.tsx';
import { Companies } from './screens/Companies.tsx';
import { FiltersSheet } from './screens/Filters.tsx';
import { Jobs } from './screens/Jobs.tsx';
import { Links } from './screens/Links.tsx';
import { ListEditor } from './screens/ListEditor.tsx';
import { Settings } from './screens/Settings.tsx';
import { Nav, type Tab, type ToastData, ToastRegion } from './ui.tsx';

// The function URL is public config, not a secret; Vercel can override it with VITE_API_BASE.
const API_BASE = (import.meta as unknown as { env: Record<string, string | undefined> }).env.VITE_API_BASE ??
  'https://fabgmlvocslohsiefhlg.supabase.co/functions/v1/api';
/** Dev server outside Telegram: sample data, so the screens can be checked in a browser. */
const DEMO: boolean = (import.meta as unknown as { env: { DEV: boolean } }).env.DEV && !initData;
const TOAST_MS = 5000;
const RELOAD_AFTER_MS = 60_000;

export type Sub = 'companies' | 'channels' | 'roles' | 'excluded' | null;

const DONE_TEXT: Record<string, string> = {
  saved: 'saved for later',
  hidden: 'hidden',
  applied: 'marked as applied',
  null: 'moved back to new',
};

function readJson<T>(store: Storage, key: string, fallback: T): T {
  try {
    const v = store.getItem(key);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(store: Storage, key: string, v: unknown) {
  try {
    store.setItem(key, JSON.stringify(v));
  } catch {
    // storage full or blocked: the app still works for this session
  }
}

export function App() {
  const api = useMemo<Api>(() => (DEMO ? mockApi() : apiClient(API_BASE, initData)), []);
  const [tab, setTab] = useState<Tab>('jobs');
  const [sub, setSub] = useState<Sub>(null);
  const [jobs, setJobs] = useState<FeedJob[] | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [settingsFailed, setSettingsFailed] = useState(false);
  const [ended, setEnded] = useState(false);
  const [filters, setFiltersState] = useState<Filters>(() =>
    readJson(sessionStorage, 'sw.filters', EMPTY_FILTERS)
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [notYet, setNotYet] = useState<number[]>(() => readJson(localStorage, 'sw.notYet', []));
  const [toast, setToast] = useState<ToastData | null>(null);
  const [now, setNow] = useState(() => new Date());
  const lastLoad = useRef(0);
  const toastTimer = useRef<number | undefined>(undefined);
  const filterBtn = useRef<HTMLButtonElement>(null);

  const startToastTimer = useCallback(() => {
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS) as unknown as number;
  }, []);

  const say = useCallback((text: string, undo?: () => void) => {
    setToast({ id: Date.now(), text, undo });
    startToastTimer();
  }, [startToastTimer]);

  const holdToast = useCallback((holding: boolean) => {
    if (holding) clearTimeout(toastTimer.current);
    else startToastTimer();
  }, [startToastTimer]);

  const loadFeed = useCallback(async () => {
    lastLoad.current = Date.now();
    try {
      const r = await api.feed();
      setJobs(r.jobs);
      setUpdatedAt(r.updatedAt);
      setFeedError(null);
    } catch (e) {
      if (sessionEnded(e)) setEnded(true);
      else setFeedError(e instanceof ApiError ? e.code : 'network');
    }
    setNow(new Date());
  }, [api]);

  const loadSettings = useCallback(() => {
    setSettingsFailed(false);
    api.settings().then(setSettings).catch((
      e,
    ) => (sessionEnded(e) ? setEnded(true) : setSettingsFailed(true)));
  }, [api]);

  useEffect(() => {
    if (!initData && !DEMO) return;
    loadFeed();
    loadSettings();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoad.current > RELOAD_AFTER_MS) {
        loadFeed();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    const tick = setInterval(() => setNow(new Date()), 60_000);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(tick);
    };
  }, [api, loadFeed, loadSettings]);

  const setFilters = (f: Filters) => {
    setFiltersState(f);
    writeJson(sessionStorage, 'sw.filters', f);
  };

  const patchJob = (id: number, patch: Partial<FeedJob>) =>
    setJobs((list) => list && list.map((j) => (j.id === id ? { ...j, ...patch } : j)));

  const actions = useMemo(() =>
    createActions({
      send: (id, state) => api.setState(id, state),
      apply: (id, snap) => setJobs((list) => list && list.map((j) => (j.id === id ? { ...j, ...snap } : j))),
      failed: (e) => {
        if (sessionEnded(e)) return setEnded(true);
        haptic('warning');
        say('could not save, try again');
      },
    }), [api, say]);

  const act = (job: FeedJob, state: JobState) => {
    const { undo } = actions.act(
      job.id,
      { state: job.state, acted_at: job.acted_at ?? null },
      { state, acted_at: new Date().toISOString() },
    );
    haptic(state === 'hidden' ? 'light' : 'success');
    say(DONE_TEXT[String(state)], undo);
  };

  const openJob = (job: FeedJob) => {
    const url = job.sources[0]?.listing_url;
    if (!url) return;
    openLink(url);
    if (!job.opened_at) patchJob(job.id, { opened_at: new Date().toISOString() });
    actions.also(job.id, () => api.opened(job.id));
  };

  const answerNotYet = (job: FeedJob) => {
    const next = [...notYet.filter((id) => id !== job.id), job.id].slice(-200);
    setNotYet(next);
    writeJson(localStorage, 'sw.notYet', next);
  };

  const patchSettings = async (p: Partial<AppSettings>) => {
    if (!settings) return false;
    const before = settings;
    setSettings({ ...settings, ...p });
    try {
      setSettings(await api.patchSettings(p));
      return true;
    } catch (e) {
      setSettings(before);
      if (sessionEnded(e)) {
        setEnded(true);
        return false;
      }
      haptic('warning');
      say('could not save, try again');
      return false;
    }
  };

  const closeFilters = useCallback(() => {
    setFiltersOpen(false);
    requestAnimationFrame(() => filterBtn.current?.focus());
  }, []);

  const goBack = useCallback(() => setSub(null), []);
  useEffect(() => showBackButton(filtersOpen ? closeFilters : sub ? goBack : null), [
    filtersOpen,
    sub,
    closeFilters,
    goBack,
  ]);

  const go = (t: Tab) => {
    setSub(null);
    setTab(t);
    globalThis.scrollTo?.(0, 0);
  };
  const openSub = (s: Sub) => {
    setSub(s);
    globalThis.scrollTo?.(0, 0);
  };

  if (!initData && !DEMO) {
    return (
      <main class='page sub'>
        <h1>survival wars</h1>
        <p class='lede'>open survival wars from the bot menu in telegram, this page works only there</p>
      </main>
    );
  }

  if (ended) {
    return (
      <main class='page sub'>
        <h1>survival wars</h1>
        <p class='lede'>open survival wars from the bot menu in telegram, this window has expired</p>
      </main>
    );
  }

  let screen;
  if (sub === 'companies') screen = <Companies api={api} onBack={goBack} say={say} now={now} />;
  else if (sub === 'channels') screen = <Channels api={api} onBack={goBack} say={say} now={now} />;
  else if (sub === 'roles' && settings) {
    screen = (
      <ListEditor
        title='roles'
        lede='a job counts when its title has one of these'
        placeholder='add a role, like product designer'
        items={settings.roleInclude}
        minItems={1}
        onBack={goBack}
        save={(roleInclude, searchRoles) =>
          patchSettings(searchRoles ? { roleInclude, searchRoles } : { roleInclude })}
        say={say}
        searchRoles={settings.searchRoles}
        saveSearchRoles={(searchRoles) => patchSettings({ searchRoles })}
      />
    );
  } else if (sub === 'excluded' && settings) {
    screen = (
      <ListEditor
        title='excluded words'
        lede='jobs with these words in the title are skipped'
        placeholder='add a word, like junior'
        items={settings.roleExclude}
        minItems={0}
        onBack={goBack}
        save={(roleExclude) => patchSettings({ roleExclude })}
        say={say}
      />
    );
  } else if (settingsFailed && (tab !== 'jobs' || sub)) {
    screen = (
      <main class='page'>
        <h1>{tab === 'links' ? 'search links' : 'settings'}</h1>
        <p class='lede'>could not load your settings, check the connection</p>
        <button type='button' class='btn quiet' style='margin-top:18px' onClick={loadSettings}>
          try again
        </button>
      </main>
    );
  } else if (tab === 'links') screen = <Links roles={settings?.searchRoles ?? null} say={say} />;
  else if (tab === 'settings') {
    screen = <Settings settings={settings} patch={patchSettings} open={openSub} />;
  } else {
    screen = (
      <Jobs
        jobs={jobs}
        error={feedError}
        retry={loadFeed}
        updatedAt={updatedAt}
        now={now}
        filters={filters}
        onOpenFilters={() => {
          setToast(null);
          setFiltersOpen(true);
        }}
        filterBtn={filterBtn}
        act={act}
        openJob={openJob}
        notYet={notYet}
        answerNotYet={answerNotYet}
      />
    );
  }

  return (
    <>
      <div inert={filtersOpen}>
        {screen}
        {!sub && <Nav current={tab} onGo={go} />}
      </div>
      {filtersOpen && jobs && (
        <FiltersSheet
          jobs={jobs}
          filters={filters}
          setFilters={setFilters}
          roleOptions={settings?.searchRoles ??
            ['product designer', 'ux/ui designer', 'senior product designer']}
          onClose={closeFilters}
        />
      )}
      <ToastRegion toast={toast} low={Boolean(sub)} onClose={() => setToast(null)} onHold={holdToast} />
    </>
  );
}
