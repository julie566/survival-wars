import { assertEquals } from 'jsr:@std/assert@1';
import {
  BOT_COMMANDS,
  BOT_DESCRIPTION,
  BOT_SHORT_DESCRIPTION,
  type BotDeps,
  coverUrl,
  handleUpdate,
  replyKeyboard,
  START_TEXT,
  startMarkup,
} from './bot_core.ts';

function fake(digestCount = 0, appUrl = '', isPaused = false) {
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
    isPaused: () => Promise.resolve(isPaused),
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

const MENU = (paused: boolean) => [[
  { text: "what's new", callback_data: 'menu:digest' },
  paused
    ? { text: 'resume alerts', callback_data: 'menu:resume' }
    : { text: 'pause alerts', callback_data: 'menu:pause' },
]];
const APP_ROW = [{ text: 'open survival wars', web_app: { url: 'https://sw.example.app' } }];

const KEYS = (paused: boolean) => ({
  keyboard: [[{ text: "what's new" }, { text: paused ? 'resume alerts' : 'pause alerts' }]],
  resize_keyboard: true,
  is_persistent: true,
});

Deno.test('/start explains the bot and puts the main actions above the input box', async () => {
  const f = fake();
  await handleUpdate(msg('/start'), f.d);
  assertEquals(f.calls, [['sendMessage', { chat_id: 111, text: START_TEXT, reply_markup: KEYS(false) }]]);
});

Deno.test('the keyboard shows resume while alerts are paused', async () => {
  assertEquals(replyKeyboard(true), KEYS(true));
  const f = fake(0, '', true);
  await handleUpdate(msg('/start'), f.d);
  assertEquals(f.calls[0][1].reply_markup, KEYS(true));
});

Deno.test('keyboard taps work like the commands', async () => {
  const f = fake(0);
  await handleUpdate(msg('pause alerts'), f.d);
  await handleUpdate(msg('Resume alerts '), f.d);
  await handleUpdate(msg("what's new"), f.d);
  assertEquals(f.paused, [true, false]);
  assertEquals(f.digests(), 1);
  assertEquals(f.calls, [
    ['sendMessage', { chat_id: 111, text: 'paused, enjoy the silence', reply_markup: KEYS(true) }],
    ['sendMessage', { chat_id: 111, text: 'back on watch', reply_markup: KEYS(false) }],
    ['sendMessage', { chat_id: 111, text: 'nothing new, the market is thinking' }],
  ]);
});

Deno.test('other text gets no reply', async () => {
  const f = fake();
  await handleUpdate(msg('hello there'), f.d);
  assertEquals(f.calls, []);
});

Deno.test('greeting buttons show resume while alerts are paused', () => {
  assertEquals(startMarkup('https://sw.example.app', true), { inline_keyboard: [APP_ROW, ...MENU(true)] });
  assertEquals(startMarkup('', false), { inline_keyboard: MENU(false) });
});

Deno.test("what's new button sends the digest and says so when there is nothing", async () => {
  const f = fake(0);
  await handleUpdate({ callback_query: { id: 'm1', data: 'menu:digest', from: { id: 111 } } }, f.d);
  assertEquals(f.digests(), 1);
  assertEquals(f.calls, [['answerCallbackQuery', {
    callback_query_id: 'm1',
    text: 'nothing new, the market is thinking',
  }]]);
  const g = fake(4);
  await handleUpdate({ callback_query: { id: 'm2', data: 'menu:digest', from: { id: 111 } } }, g.d);
  assertEquals(g.calls, [['answerCallbackQuery', { callback_query_id: 'm2' }]]);
});

Deno.test('pause button pauses and flips the greeting to resume', async () => {
  const f = fake(0, 'https://sw.example.app');
  await handleUpdate({
    callback_query: {
      id: 'm3',
      data: 'menu:pause',
      from: { id: 111 },
      message: { message_id: 9, chat: { id: 111 } },
    },
  }, f.d);
  assertEquals(f.paused, [true]);
  assertEquals(f.calls, [
    ['answerCallbackQuery', { callback_query_id: 'm3', text: 'paused, enjoy the silence' }],
    ['editMessageReplyMarkup', {
      chat_id: 111,
      message_id: 9,
      reply_markup: { inline_keyboard: [APP_ROW, ...MENU(true)] },
    }],
  ]);
});

Deno.test('resume button resumes and flips the greeting to pause', async () => {
  const f = fake(0, 'https://sw.example.app', true);
  await handleUpdate({
    callback_query: {
      id: 'm4',
      data: 'menu:resume',
      from: { id: 111 },
      message: { message_id: 9, chat: { id: 111 } },
    },
  }, f.d);
  assertEquals(f.paused, [false]);
  assertEquals(f.calls[0], ['answerCallbackQuery', { callback_query_id: 'm4', text: 'back on watch' }]);
  assertEquals(f.calls[1][1].reply_markup, { inline_keyboard: [APP_ROW, ...MENU(false)] });
});

Deno.test('greeting is lowercase, dry and fits a photo caption', () => {
  assertEquals(
    START_TEXT,
    'hi, i\u2019m survival wars \u{1FAE1}\n\n' +
      'i read job boards so you don\u2019t have to.\n\n' +
      'i only send you remote product design roles that are actually open to people based in georgia. ' +
      'no us-only jobs pretending to be remote\u2026\n\n' +
      'good matches show up right away. the rest comes at 10:00 and 18:00 tbilisi time.\n\n' +
      'i go quiet from 23:00 to 09:00. unlike recruiters, i respect sleeping hours \u{1F319}\n\n' +
      'buttons below. drink some water \u{1F4A7}',
  );
  assertEquals(START_TEXT.includes('/digest'), false);
  assertEquals(START_TEXT, START_TEXT.toLowerCase());
  assertEquals(START_TEXT.includes('·'), false);
  assertEquals(START_TEXT.length <= 1024, true);
});

Deno.test('bot profile texts are lowercase and within Telegram limits', () => {
  assertEquals(BOT_DESCRIPTION.length <= 512, true);
  assertEquals(BOT_SHORT_DESCRIPTION.length <= 120, true);
  for (const s of [BOT_DESCRIPTION, BOT_SHORT_DESCRIPTION, ...BOT_COMMANDS.map((c) => c.description)]) {
    assertEquals(s, s.toLowerCase());
  }
  assertEquals(BOT_COMMANDS.map((c) => c.command), ['digest', 'pause', 'resume']);
});

Deno.test('the cover lives next to the app', () => {
  assertEquals(coverUrl('https://sw.example.app'), 'https://sw.example.app/cover-chair.png');
  assertEquals(coverUrl('https://sw.example.app/'), 'https://sw.example.app/cover-chair.png');
  assertEquals(coverUrl(''), '');
});

Deno.test('/start sends the cover with the greeting once the app is deployed', async () => {
  const f = fake(0, 'https://sw.example.app');
  await handleUpdate(msg('/start'), f.d);
  assertEquals(f.calls, [['sendPhoto', {
    chat_id: 111,
    photo: 'https://sw.example.app/cover-chair.png',
    caption: START_TEXT,
    reply_markup: KEYS(false),
  }]]);
});

Deno.test('/pause and /resume', async () => {
  const f = fake();
  await handleUpdate(msg('/pause'), f.d);
  await handleUpdate(msg('/resume@JobRadarBot'), f.d);
  assertEquals(f.paused, [true, false]);
  assertEquals(f.calls.map((c) => c[1].text), ['paused, enjoy the silence', 'back on watch']);
  assertEquals(f.calls.map((c) => c[1].reply_markup), [KEYS(true), KEYS(false)]);
});

Deno.test('/digest with nothing new', async () => {
  const f = fake(0);
  await handleUpdate(msg('/digest'), f.d);
  assertEquals(f.digests(), 1);
  assertEquals(f.calls, [['sendMessage', { chat_id: 111, text: 'nothing new, the market is thinking' }]]);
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
      message: {
        message_id: 7,
        chat: { id: 111 },
        reply_markup: {
          inline_keyboard: [
            [{ text: 'open job', url: 'https://x.test/1' }],
            [{ text: 'save', callback_data: 'save:42' }, { text: 'hide', callback_data: 'hide:42' }],
          ],
        },
      },
    },
  }, f.d);
  assertEquals(f.actions, [[42, 'hidden']]);
  assertEquals(f.calls, [
    ['answerCallbackQuery', { callback_query_id: 'cb1', text: 'hidden, it never happened' }],
    ['editMessageReplyMarkup', {
      chat_id: 111,
      message_id: 7,
      reply_markup: {
        inline_keyboard: [[{ text: 'open job', url: 'https://x.test/1' }], [{
          text: 'hidden',
          callback_data: 'noop',
        }]],
      },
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
  assertEquals(f.calls[0], ['answerCallbackQuery', {
    callback_query_id: 'cb2',
    text: 'saved, find it in the app',
  }]);
});

Deno.test('noop and malformed callbacks only answer', async () => {
  const f = fake();
  await handleUpdate({ callback_query: { id: 'cb3', data: 'noop', from: { id: 111 } } }, f.d);
  await handleUpdate({ callback_query: { id: 'cb4', data: 'hide:abc', from: { id: 111 } } }, f.d);
  assertEquals(f.actions, []);
  assertEquals(f.calls.map((c) => c[0]), ['answerCallbackQuery', 'answerCallbackQuery']);
});
