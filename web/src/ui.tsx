import type { ComponentChildren } from 'preact';

type IconName =
  | 'filters'
  | 'save'
  | 'close'
  | 'external'
  | 'check'
  | 'copy'
  | 'jobs'
  | 'search'
  | 'settings'
  | 'chevron'
  | 'back'
  | 'plus';

const PATHS: Record<IconName, ComponentChildren> = {
  filters: (
    <>
      <path d='M4 7h9M17 7h3M4 17h3M11 17h9' />
      <circle cx='15' cy='7' r='2' />
      <circle cx='9' cy='17' r='2' />
    </>
  ),
  save: <path d='M6 3.5h12v17l-6-4.2-6 4.2z' stroke-linejoin='round' />,
  close: <path d='M6 6l12 12M18 6L6 18' />,
  external: (
    <path
      d='M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5'
      stroke-linejoin='round'
    />
  ),
  check: <path d='M5 12.5l4.5 4.5L19 7.5' stroke-linejoin='round' />,
  copy: (
    <>
      <rect x='8' y='8' width='12' height='12' rx='3' />
      <path d='M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2' />
    </>
  ),
  jobs: <path d='M4 6h16M4 12h16M4 18h10' />,
  search: (
    <>
      <circle cx='11' cy='11' r='6.5' />
      <path d='M16 16l4 4' />
    </>
  ),
  settings: (
    <>
      <circle cx='12' cy='12' r='3' />
      <path d='M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4' />
    </>
  ),
  chevron: <path d='M9 6l6 6-6 6' stroke-linejoin='round' />,
  back: <path d='M15 6l-6 6 6 6' stroke-linejoin='round' />,
  plus: <path d='M12 5v14M5 12h14' />,
};

export function Icon({ name, size = 20, stroke = 2 }: { name: IconName; size?: number; stroke?: number }) {
  return (
    <svg
      aria-hidden='true'
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      stroke-width={stroke}
      stroke-linecap='round'
    >
      {PATHS[name]}
    </svg>
  );
}

export function Switch(
  { checked, onChange, labelledBy, disabled }: {
    checked: boolean;
    onChange: (v: boolean) => void;
    labelledBy: string;
    disabled?: boolean;
  },
) {
  return (
    <button
      type='button'
      class='switch'
      role='switch'
      aria-checked={checked ? 'true' : 'false'}
      aria-labelledby={labelledBy}
      aria-disabled={disabled ? 'true' : undefined}
      onClick={() => !disabled && onChange(!checked)}
    >
      <span class='knob' aria-hidden='true' />
    </button>
  );
}

export interface ToastData {
  id: number;
  text: string;
  undo?: () => void;
}

export function ToastRegion(
  { toast, low, onClose, onHold }: {
    toast: ToastData | null;
    low?: boolean;
    onClose: () => void;
    /** true while a finger, pointer or focus is on the toast: it must not vanish then. */
    onHold: (holding: boolean) => void;
  },
) {
  return (
    <div class={`toast-region${low ? ' low' : ''}`} aria-live='polite' aria-atomic='true'>
      {toast && (
        <div
          class='toast'
          key={toast.id}
          onPointerEnter={() => onHold(true)}
          onPointerLeave={() => onHold(false)}
          onFocusIn={() => onHold(true)}
          onFocusOut={() => onHold(false)}
        >
          <span>{toast.text}</span>
          {toast.undo && (
            <button
              type='button'
              onClick={() => {
                toast.undo?.();
                onClose();
              }}
            >
              undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div class='empty'>
      <div class='mark' aria-hidden='true'>
        <Icon name='check' size={28} stroke={2.2} />
      </div>
      <span class='t'>{title}</span>
      <span class='d'>{text}</span>
    </div>
  );
}

export type Tab = 'jobs' | 'links' | 'settings';

const NAV: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'jobs', label: 'jobs', icon: 'jobs' },
  { id: 'links', label: 'links', icon: 'search' },
  { id: 'settings', label: 'settings', icon: 'settings' },
];

export function Nav({ current, onGo }: { current: Tab; onGo: (t: Tab) => void }) {
  return (
    <nav class='nav' aria-label='main'>
      {NAV.map((n) => (
        <button
          type='button'
          key={n.id}
          aria-current={current === n.id ? 'page' : undefined}
          onClick={() => onGo(n.id)}
        >
          <Icon name={n.icon} />
          {n.label}
        </button>
      ))}
    </nav>
  );
}

/** In-page back link for sub screens; Telegram's own back button does the same. */
export function BackLink({ label, onBack }: { label: string; onBack: () => void }) {
  return (
    <button type='button' class='back' onClick={onBack}>
      <Icon name='back' size={18} />
      {label}
    </button>
  );
}
