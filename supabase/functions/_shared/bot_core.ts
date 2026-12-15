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

export const START_TEXT =
  'Survival Wars is running. New matches arrive here; digests at 10:00 and 18:00 Tbilisi time. ' +
  'Commands: /pause, /resume, /digest.';

const ACTIONS: Record<string, { state: 'saved' | 'hidden'; label: string }> = {
  save: { state: 'saved', label: 'Saved' },
  hide: { state: 'hidden', label: 'Hidden' },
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
    await d.tg('answerCallbackQuery', { callback_query_id: cb.id, text: action.label });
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
      const markup = appButton(await d.appUrl());
      await d.tg('sendMessage', {
        chat_id: chatId,
        text: START_TEXT,
        ...(markup ? { reply_markup: markup } : {}),
      });
      return;
    }
    case '/pause':
      await d.setPaused(true);
      await say('Notifications paused.');
      return;
    case '/resume':
      await d.setPaused(false);
      await say('Notifications resumed.');
      return;
    case '/digest':
      if ((await d.sendDigestNow()) === 0) await say('Nothing new.');
      return;
  }
}
