import { errorText, internalSecret, verifySecret } from '../_shared/auth.ts';
import {
  BOT_COMMANDS,
  BOT_DESCRIPTION,
  BOT_SHORT_DESCRIPTION,
  type BotDeps,
  handleUpdate,
} from '../_shared/bot_core.ts';
import { adminClient, loadSettings } from '../_shared/db.ts';
import { sendDigest } from '../_shared/digest.ts';
import { tg } from '../_shared/telegram.ts';

function realDeps(): BotDeps {
  const db = adminClient();
  return {
    tg,
    async setPaused(p) {
      const s = await loadSettings(db);
      const { error } = await db.from('settings').update({
        data: { ...s, paused: p },
        updated_at: new Date().toISOString(),
      })
        .eq('id', 1);
      if (error) throw error;
    },
    async setAction(jobId, state) {
      const { error } = await db.from('job_actions').upsert({
        job_id: jobId,
        state,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    },
    async sendDigestNow() {
      return sendDigest(db, await loadSettings(db), new Date());
    },
    async appUrl() {
      return (await loadSettings(db)).miniAppUrl;
    },
    async isPaused() {
      return (await loadSettings(db)).paused;
    },
    allowedUserId: Deno.env.get('ALLOWED_TELEGRAM_USER_ID') ?? '',
  };
}

/** One-off setup, called from SQL with the cron secret: registers the webhook and the command menu. */
async function setup(): Promise<unknown> {
  const url = `${Deno.env.get('SUPABASE_URL')}/functions/v1/radar/bot`;
  await tg('setWebhook', {
    url,
    secret_token: await internalSecret('telegram_webhook_secret'),
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true,
  });
  await tg('setMyCommands', { commands: BOT_COMMANDS });
  const appUrl = (await loadSettings(adminClient())).miniAppUrl;
  const userId = Deno.env.get('ALLOWED_TELEGRAM_USER_ID');
  if (appUrl && userId) {
    await tg('setChatMenuButton', {
      chat_id: Number(userId),
      menu_button: { type: 'web_app', text: 'open', web_app: { url: appUrl } },
    });
  }
  // Telegram rate-limits renames tightly; a refusal here must not undo the setup above.
  let name = 'set';
  try {
    await tg('setMyName', { name: 'Survival Wars' });
  } catch (e) {
    name = `not changed: ${errorText(e)}`;
  }
  // Profile texts are cosmetic: a refusal is reported, never fatal.
  let profile = 'set';
  try {
    await tg('setMyDescription', { description: BOT_DESCRIPTION });
    await tg('setMyShortDescription', { short_description: BOT_SHORT_DESCRIPTION });
  } catch (e) {
    profile = `not changed: ${errorText(e)}`;
  }
  return { webhook: url, menuButton: Boolean(appUrl && userId), name, profile };
}

export async function handleBot(req: Request): Promise<Response> {
  if (req.method !== 'POST') return new Response('method', { status: 405 });

  if (req.headers.has('x-cron-secret')) {
    if (!verifySecret(req, await internalSecret('cron_secret'), 'x-cron-secret')) {
      return new Response('unauthorized', { status: 401 });
    }
    try {
      return Response.json(await setup());
    } catch (e) {
      console.error('setup failed', errorText(e));
      return Response.json({ error: 'setup failed' }, { status: 500 });
    }
  }

  if (
    !verifySecret(req, await internalSecret('telegram_webhook_secret'), 'x-telegram-bot-api-secret-token')
  ) {
    return new Response('unauthorized', { status: 401 });
  }
  try {
    await handleUpdate(await req.json(), realDeps());
  } catch (e) {
    // Answer 200 anyway so Telegram does not retry the same update forever.
    console.error('update failed', errorText(e));
  }
  return new Response('ok');
}
