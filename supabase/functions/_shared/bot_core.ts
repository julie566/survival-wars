import { appButton } from './telegram.ts';

export interface BotDeps {
  tg(method: string, payload: unknown): Promise<unknown>;
  setPaused(p: boolean): Promise<void>;
  setAction(jobId: number, state: 'saved' | 'hidden'): Promise<void>;
  sendDigestNow(): Promise<number>;
  /** The Mini App URL from settings; empty until it is deployed. */
  appUrl(): Promise<string>;
  allowedUserId: string;
}

// Copy rules: lowercase, no dot separators, dry irony (Yuliya's tone).
export const START_TEXT = [
  'survival wars is on',
  '',
  "i read job boards so you don't have to",
  'you only get what fits: remote product design, open to georgia, no us-only traps',
  '',
  'strong matches arrive right away',
  'everything else waits for 10:00 and 18:00 tbilisi time',
  'from 23:00 to 09:00 i keep quiet, unlike recruiters',
  '',
  "/digest  what's new, right now",
  '/pause  i go quiet',
  "/resume  i'm back",
  '',
  'drink some water',
].join('\n');

/** Shown in an empty chat before Start (max 512). */
export const BOT_DESCRIPTION = [
  'remote product design jobs, minus the scrolling',
  '',
  'i check your companies and 5 job boards every hour, drop anything us-only, hh.ru or not open to georgia, and send you the rest',
  '',
  "press start, it's free and only mildly judgmental",
].join('\n');

/** Shown on the bot's profile (max 120). */
export const BOT_SHORT_DESCRIPTION = "i read job boards so you don't have to";

export const BOT_COMMANDS = [
  { command: 'digest', description: "what's new, right now" },
  { command: 'pause', description: 'i go quiet' },
  { command: 'resume', description: "i'm back" },
];

/** The cover image is served by the Mini App's host. */
export function coverUrl(appUrl: string): string {
  return appUrl ? new URL('/cover-chair.png', appUrl).href : '';
}

const ACTIONS: Record<string, { state: 'saved' | 'hidden'; label: string; toast: string }> = {
  save: { state: 'saved', label: 'saved', toast: 'saved, find it in the app' },
  hide: { state: 'hidden', label: 'hidden', toast: 'hidden, it never happened' },
};

export async function handleUpdate(update: any, d: BotDeps): Promise<void> {
  const fromId = String(update?.message?.from?.id ?? update?.callback_query?.from?.id ?? '');
  if (!fromId || fromId !== d.allowedUserId) return;

  if (update.callback_query) {
    const cb = update.callback_query;
    const m = /^(save|hide):(\d+)$/.exec(String(cb.data ?? ''));
    if (!m) {
      await d.tg('answerCallbackQuery', { callback_query_id: cb.id });
      return;
    }
    const action = ACTIONS[m[1]];
    await d.setAction(Number(m[2]), action.state);
    await d.tg('answerCallbackQuery', { callback_query_id: cb.id, text: action.toast });
    if (cb.message) {
      await d.tg('editMessageReplyMarkup', {
        chat_id: cb.message.chat.id,
        message_id: cb.message.message_id,
        reply_markup: { inline_keyboard: [[{ text: action.label, callback_data: 'noop' }]] },
      });
    }
    return;
  }

  const chatId = update.message?.chat?.id;
  const command = String(update.message?.text ?? '').trim().split(/\s+/)[0].replace(/@\w+$/, '')
    .toLowerCase();
  const say = (text: string) => d.tg('sendMessage', { chat_id: chatId, text });

  switch (command) {
    case '/start':
    case '/help': {
      const appUrl = await d.appUrl();
      const markup = appButton(appUrl);
      if (appUrl) {
        await d.tg('sendPhoto', {
          chat_id: chatId,
          photo: coverUrl(appUrl),
          caption: START_TEXT,
          reply_markup: markup,
        });
      } else {
        await d.tg('sendMessage', { chat_id: chatId, text: START_TEXT });
      }
      return;
    }
    case '/pause':
      await d.setPaused(true);
      await say('paused, enjoy the silence');
      return;
    case '/resume':
      await d.setPaused(false);
      await say('back on watch');
      return;
    case '/digest':
      if ((await d.sendDigestNow()) === 0) await say('nothing new, the market is thinking');
      return;
  }
}
