import { assertEquals } from 'jsr:@std/assert@1';
import { type BotDeps, handleUpdate, START_TEXT } from './bot_core.ts';

function fake(digestCount = 0, appUrl = '') {
  const calls: [string, any][] = [];
  const paused: boolean[] = [];
  const actions: [number, string][] = [];
  let digests = 0;
  const d: BotDeps = {
    tg(method, payload) {
      calls.push([method, payload]);
      return Promise.resolve({});
    },
    setPaused(p) {
      paused.push(p);
      return Promise.resolve();
    },
    setAction(id, state) {
      actions.push([id, state]);
      return Promise.resolve();
    },
    sendDigestNow() {
      digests++;
      return Promise.resolve(digestCount);
    },
    appUrl: () => Promise.resolve(appUrl),
    allowedUserId: '111',
  };
  return { d, calls, paused, actions, digests: () => digests };
}

const msg = (text: string, from = 111) => ({ message: { text, from: { id: from }, chat: { id: from } } });

Deno.test('updates from another user are ignored', async () => {
  const f = fake();
  await handleUpdate(msg('/pause', 999), f.d);
  assertEquals(f.calls, []);
  assertEquals(f.paused, []);
});

Deno.test('/start explains the bot', async () => {
  const f = fake();
  await handleUpdate(msg('/start'), f.d);
  assertEquals(f.calls, [['sendMessage', { chat_id: 111, text: START_TEXT }]]);
});

Deno.test('start text names Survival Wars', () => {
  assertEquals(START_TEXT.startsWith('Survival Wars is running'), true);
});

Deno.test('/start offers the app once it is deployed', async () => {
  const f = fake(0, 'https://sw.example.app');
  await handleUpdate(msg('/start'), f.d);
  assertEquals(f.calls, [['sendMessage', {
    chat_id: 111,
    text: START_TEXT,
    reply_markup: {
      inline_keyboard: [[{ text: 'open survival wars', web_app: { url: 'https://sw.example.app' } }]],
    },
  }]]);
});

Deno.test('/pause and /resume', async () => {
  const f = fake();
  await handleUpdate(msg('/pause'), f.d);
  await handleUpdate(msg('/resume@JobRadarBot'), f.d);
  assertEquals(f.paused, [true, false]);
  assertEquals(f.calls.map((c) => c[1].text), ['Notifications paused.', 'Notifications resumed.']);
});

Deno.test('/digest with nothing new', async () => {
  const f = fake(0);
  await handleUpdate(msg('/digest'), f.d);
  assertEquals(f.digests(), 1);
  assertEquals(f.calls, [['sendMessage', { chat_id: 111, text: 'Nothing new.' }]]);
});

Deno.test('/digest with jobs sends no extra text', async () => {
  const f = fake(3);
  await handleUpdate(msg('/digest'), f.d);
  assertEquals(f.calls, []);
});

Deno.test('Hide button stores the action and updates the message', async () => {
  const f = fake();
  await handleUpdate({
    callback_query: {
      id: 'cb1',
      data: 'hide:42',
      from: { id: 111 },
      message: { message_id: 7, chat: { id: 111 } },
    },
  }, f.d);
  assertEquals(f.actions, [[42, 'hidden']]);
  assertEquals(f.calls, [
    ['answerCallbackQuery', { callback_query_id: 'cb1', text: 'Hidden' }],
    ['editMessageReplyMarkup', {
      chat_id: 111,
      message_id: 7,
      reply_markup: { inline_keyboard: [[{ text: 'Hidden', callback_data: 'noop' }]] },
    }],
  ]);
});

Deno.test('Save button', async () => {
  const f = fake();
  await handleUpdate({
    callback_query: {
      id: 'cb2',
      data: 'save:5',
      from: { id: 111 },
      message: { message_id: 8, chat: { id: 111 } },
    },
  }, f.d);
  assertEquals(f.actions, [[5, 'saved']]);
  assertEquals(f.calls[0], ['answerCallbackQuery', { callback_query_id: 'cb2', text: 'Saved' }]);
});

Deno.test('noop and malformed callbacks only answer', async () => {
  const f = fake();
  await handleUpdate({ callback_query: { id: 'cb3', data: 'noop', from: { id: 111 } } }, f.d);
  await handleUpdate({ callback_query: { id: 'cb4', data: 'hide:abc', from: { id: 111 } } }, f.d);
  assertEquals(f.actions, []);
  assertEquals(f.calls.map((c) => c[0]), ['answerCallbackQuery', 'answerCallbackQuery']);
});
