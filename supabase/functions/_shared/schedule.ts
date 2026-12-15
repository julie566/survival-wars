import type { Settings } from './types.ts';

const DAY_MIN = 1440;

export function localHM(now: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
    .format(now);
}

function localDate(now: Date, tz: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(now);
}

const toMin = (hm: string) => {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
};

/** True inside [quietStart, quietEnd), wrapping midnight. */
export function isQuiet(now: Date, s: Settings): boolean {
  const m = toMin(localHM(now, s.timezone));
  const start = toMin(s.quietStart);
  const end = toMin(s.quietEnd);
  if (start === end) return false;
  return start < end ? m >= start && m < end : m >= start || m < end;
}

/**
 * What to do with queued instant alerts now: send them, hold them through quiet hours, or (when instant
 * alerts are off) drop the queue so those jobs reach the next digest instead.
 */
export function instantMode(now: Date, s: Settings): 'send' | 'hold' | 'drop' {
  if (s.instant === false) return 'drop';
  return isQuiet(now, s) ? 'hold' : 'send';
}

/** "YYYY-MM-DDTHH:MM" (local) if now is within 30 minutes after a digest time, else null. */
export function dueDigestSlot(now: Date, s: Settings): string | null {
  const m = toMin(localHM(now, s.timezone));
  for (const t of s.digestTimes) {
    const diff = (m - toMin(t) + DAY_MIN) % DAY_MIN;
    if (diff < 30) {
      const slotMoment = new Date(now.getTime() - diff * 60_000);
      return `${localDate(slotMoment, s.timezone)}T${t}`;
    }
  }
  return null;
}
