import { handleBot } from './bot.ts';
import { handleCollect } from './collect.ts';
import { handleNotify } from './notify.ts';

// One function, three routes: /radar/collect and /radar/notify (pg_cron), /radar/bot (Telegram webhook).
// Each route authenticates the request itself.
Deno.serve((req) => {
  const path = new URL(req.url).pathname;
  if (path.endsWith('/collect')) return handleCollect(req);
  if (path.endsWith('/notify')) return handleNotify(req);
  if (path.endsWith('/bot')) return handleBot(req);
  return new Response('not found', { status: 404 });
});
