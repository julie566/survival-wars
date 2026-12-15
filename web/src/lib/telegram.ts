// Thin wrapper over window.Telegram.WebApp. Every call is a no-op outside Telegram.
// deno-lint-ignore no-explicit-any
const wa: any = (globalThis as any).Telegram?.WebApp;

const BG = '#0e1014';

export const initData: string = wa?.initData ?? '';
export const insideTelegram = Boolean(initData);

function safely(fn: () => void) {
  try {
    fn();
  } catch {
    // older clients lack some methods
  }
}

export function setupTelegram() {
  if (!wa) return;
  safely(() => wa.ready());
  safely(() => wa.expand());
  safely(() => wa.setHeaderColor(BG));
  safely(() => wa.setBackgroundColor(BG));
  safely(() => wa.setBottomBarColor?.(BG));
  safely(() => wa.disableVerticalSwipes?.());
}

/** Opens a link in the browser. Only ever called from a tap. */
export function openLink(url: string) {
  if (wa?.openLink) safely(() => wa.openLink(url));
  else globalThis.open(url, '_blank', 'noopener,noreferrer');
}

/** Shows Telegram's back button while `handler` is set; returns a cleanup. */
export function showBackButton(handler: (() => void) | null): () => void {
  const bb = wa?.BackButton;
  if (!bb || !handler) return () => {};
  safely(() => {
    bb.onClick(handler);
    bb.show();
  });
  return () =>
    safely(() => {
      bb.offClick(handler);
      bb.hide();
    });
}

export function haptic(kind: 'success' | 'warning' | 'light') {
  const h = wa?.HapticFeedback;
  if (!h) return;
  safely(() => (kind === 'light' ? h.impactOccurred('light') : h.notificationOccurred(kind)));
}
