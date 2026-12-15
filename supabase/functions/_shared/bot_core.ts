import { APP_BUTTON_TEXT } from './telegram.ts';

export interface BotDeps {
  tg(method: string, payload: unknown): Promise<unknown>;
  setPaused(p: boolean): Promise<void>;
  setAction(jobId: number, state: 'saved' | 'hidden'): Promise<void>;
  sendDigestNow(): Promise<number>;
  /** The Mini App URL from settings; empty until it is deployed. */
  appUrl(): Promise<string>;
  /** Whether alerts are paused right now (drives the pause/resume button). */
  isPaused(): Promise<boolean>;
  allowedUserId: string;
}

// The greeting is Yuliya's own text, kept exactly as she wrote it (emoji and full stops included).
// The rest of the bot's copy follows the rules: lowercase, no dot separators, dry irony.
export const START_TEXT = [
  'hi, i\u2019m survival wars \u{1FAE1}',
  '',
  'i read job boards so you don\u2019t have to.',
  '',
  'i only send you remote product design roles that are actually open to people based in georgia. ' +
  'no us-only jobs pretending to be remote\u2026',
  '',
  'good matches show up right away. the rest comes at 10:00 and 18:00 tbilisi time.',
  '',
  'i go quiet from 23:00 to 09:00. unlike recruiters, i respect sleeping hours \u{1F319}',
  '',
  'buttons below. drink some water \u{1F4A7}',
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

/**
 * Persistent keyboard above the input box with the two everyday actions; pause flips to resume while
 * paused. A tap sends its label as text. The app opens from the chat's menu button next to the input.
 */
export function replyKeyboard(paused: boolean) {
  return {
    keyboard: [[{ text: "what's new" }, { text: paused ? 'resume alerts' : 'pause alerts' }]],
    resize_keyboard: true,
    is_persistent: true,
  };
}

/** Keyboard taps arrive as their label text; they map onto the commands. */
const KEY_COMMANDS: Record<string, string> = {
  "what's new": '/digest',
  'pause alerts': '/pause',
  'resume alerts': '/resume',
};

/** Inline buttons of greetings sent before the persistent keyboard; their callbacks still work. */
export function startMarkup(appUrl: string, paused: boolean) {
  const rows: unknown[][] = [];
  if (appUrl) rows.push([{ text: APP_BUTTON_TEXT, web_app: { url: appUrl } }]);
  rows.push([
    { text: "what's new", callback_data: 'menu:digest' },
    paused
      ? { text: 'resume alerts', callback_data: 'menu:resume' }
      : { text: 'pause alerts', callback_data: 'menu:pause' },
  ]);
  return { inline_keyboard: rows };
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
    const menu = /^menu:(digest|pause|resume)$/.exec(String(cb.data ?? ''));
    if (menu) {
      if (menu[1] === 'digest') {
        const sent = await d.sendDigestNow();
        await d.tg('answerCallbackQuery', {
          callback_query_id: cb.id,
          ...(sent === 0 ? { text: 'nothing new, the market is thinking' } : {}),
        });
        return;
      }
      const paused = menu[1] === 'pause';
      await d.setPaused(paused);
      await d.tg('answerCallbackQuery', {
        callback_query_id: cb.id,
        text: paused ? 'paused, enjoy the silence' : 'back on watch',
      });
      if (cb.message) {
        await d.tg('editMessageReplyMarkup', {
          chat_id: cb.message.chat.id,
          message_id: cb.message.message_id,
          reply_markup: startMarkup(await d.appUrl(), paused),
        });
      }
      return;
    }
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
        // Keep the link rows (open job), swap the save/hide row for the result.
        reply_markup: {
          inline_keyboard: [
            ...(cb.message.reply_markup?.inline_keyboard ?? []).filter((row: any[]) =>
              row.every((b) => typeof b?.url === 'string')
            ),
            [{ text: action.label, callback_data: 'noop' }],
          ],
        },
      });
    }
    return;
  }

  const chatId = update.message?.chat?.id;
  const text = String(update.message?.text ?? '').trim().toLowerCase();
  const command = KEY_COMMANDS[text] ?? text.split(/\s+/)[0].replace(/@\w+$/, '');
  const say = (text: string, reply_markup?: unknown) =>
    d.tg('sendMessage', { chat_id: chatId, text, ...(reply_markup ? { reply_markup } : {}) });

  switch (command) {
    case '/start':
    case '/help': {
      const appUrl = await d.appUrl();
      const markup = replyKeyboard(await d.isPaused());
      if (appUrl) {
        await d.tg('sendPhoto', {
          chat_id: chatId,
          photo: coverUrl(appUrl),
          caption: START_TEXT,
          reply_markup: markup,
        });
      } else {
        await d.tg('sendMessage', { chat_id: chatId, text: START_TEXT, reply_markup: markup });
      }
      return;
    }
    case '/pause':
      await d.setPaused(true);
      await say('paused, enjoy the silence', replyKeyboard(true));
      return;
    case '/resume':
      await d.setPaused(false);
      await say('back on watch', replyKeyboard(false));
      return;
    case '/digest':
      if ((await d.sendDigestNow()) === 0) await say('nothing new, the market is thinking');
      return;
  }
}
