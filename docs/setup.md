# Job Radar — setup and operations

No secret values belong in this file or anywhere in the repository.

## Where the secrets live

| Secret | Where | Who set it |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Supabase → Edge Functions → Secrets | Yuliya |
| `ALLOWED_TELEGRAM_USER_ID` | Supabase → Edge Functions → Secrets | Yuliya |
| `cron_secret` | Supabase Vault (generated inside the database) | generated, never displayed |
| `telegram_webhook_secret` | Supabase Vault (generated inside the database) | generated, never displayed |

Rotating the bot token: BotFather → `/mybots` → bot → API Token → Revoke. Paste the new token into
`TELEGRAM_BOT_TOKEN`, then re-register the webhook (below).

## Moving parts

- One Edge Function, `radar`, with three routes:
  - `/radar/collect` — pg_cron, body `{"source": "<code>"}` or `{"source": "ats"}`
  - `/radar/notify` — pg_cron, sends instant matches and the 10:00 / 18:00 digests
  - `/radar/bot` — Telegram webhook (checks Telegram's secret token header)
- Each route authenticates the request itself; the function is deployed with JWT verification off.
- `public.radar_call(route, body)` — SQL helper that pg_cron uses; reads `cron_secret` from Vault.

## Schedules (UTC)

| Job | Cron | Why |
|---|---|---|
| `radar-collect-ats` | `*/10 * * * *` | 10 stalest company boards per run → each board about every 30 min |
| `radar-collect-remoteok` | `13 * * * *` | hourly |
| `radar-collect-himalayas` | `23 * * * *` | hourly (their API caches for 1 h) |
| `radar-collect-wwr` | `33 * * * *` | hourly (RSS ttl 60) |
| `radar-collect-jobicy` | `43 * * * *` | hourly, off the hour as their terms ask |
| `radar-collect-remotive` | `53 */6 * * *` | 4 times a day, as their terms ask |
| `radar-collect-telegram` | `7 * * * *` | every enabled Telegram channel, hourly |
| `radar-notify` | `*/10 * * * *` | instant matches, digests at their slots |
| `radar-cleanup` | `17 3 * * *` | trims cron run history older than 7 days |

## Everyday checks (SQL Editor)

```sql
-- Did each source run, and how many new jobs did it bring?
select code, enabled, last_run_at, last_status, last_count from sources order by code;

-- Company boards that fail
select name, ats, slug, last_status from companies where last_status is distinct from 'ok';

-- What got through and what was filtered out, and why
select status, reject_reason, count(*) from jobs group by 1, 2 order by 3 desc;

-- Recent scheduled runs
select j.jobname, d.status, d.start_time from cron.job_run_details d
join cron.job j using (jobid) order by d.start_time desc limit 20;
```

## Re-register the bot webhook

Needed after changing the bot token:

```sql
select public.radar_call('bot');
```

## Pausing

- `/pause` and `/resume` in the bot stop and restart notifications; collection keeps running.
- Stop everything: `select cron.unschedule(jobname) from cron.job where jobname like 'radar-%';`
  (re-apply `supabase/migrations/20261215000003_cron.sql` to restore).

## Free-tier project pausing

Supabase pauses free projects after a period of inactivity. Scheduled pg_cron jobs run inside the
database and do not count as outside activity, but every job here calls the Edge Function over HTTPS
through the public API gateway, which is real API traffic about 200 times a day. Watch the
dashboard for an inactivity warning e-mail in the first weeks; if one ever arrives, add an external
weekly ping (for example a GitHub Actions schedule) — a small separate change.

## Mini App (stage 2)

- **Code:** `web/` (Vite + Preact). Hosted on Vercel, project `survival-wars-web`, root directory `web`.
  Every push to `main` on GitHub (`julie566/survival-wars`, private) redeploys it.
- **Address:** https://survival-wars-web.vercel.app, stored in `settings.data.miniAppUrl`.
- **Data:** the app calls the `api` edge function. It accepts only requests signed by Telegram for
  `ALLOWED_TELEGRAM_USER_ID`; signatures older than a day are refused, and the app asks to reopen it from the bot.
  The page holds no keys.
- **Bot button:** after changing the address, re-run the bot setup so the menu button points to it:

  ```sql
  update settings set data = data || jsonb_build_object('miniAppUrl', 'https://<new address>') where id = 1;
  select public.radar_call('bot');
  -- then: select status_code, content from net._http_response order by id desc limit 1;
  -- expect 200 and "menuButton": true
  ```

- **What you did in the app** (saved, hidden, applied):

  ```sql
  select a.state, a.updated_at, a.opened_at, j.title, j.company
  from job_actions a join jobs j on j.id = a.job_id
  order by a.updated_at desc limit 10;
  ```

- **Local preview:** `cd web && deno task dev`, then open http://localhost:5173. Outside Telegram the dev server
  shows sample jobs; the published app never does.

## Telegram channels (stage 3)

- **How they are read:** only the public web preview `https://t.me/s/<channel>`, with no login, no Telegram
  account and no API. One page is about the latest 20 posts, read once an hour by `radar-collect-telegram`.
- **List:** table `channels`. Each channel is its own source `tg:<channel>`, shown as `t.me/<channel>`.
  The channels from the first survey start off; a channel added in the app starts on.
- **In the app:** settings → telegram channels. The switch turns a channel on or off; "add" takes a link
  (`t.me/ux_jobs`, `https://t.me/s/ux_jobs`) or `@ux_jobs` and checks that the channel has a public page.
- **First run is silent:** the first successful read of a channel fills the feed but sends no alerts, so an old
  backlog never floods the chat. Later runs alert as usual.
- **What gets stored:** posts with a design word. Course and webinar ads are skipped. Design posts that fail the
  filters are kept with their reason, for tuning. A post without a location line lands in "check location" and is
  never alerted.
- **Read the channels now, by hand:**

  ```sql
  select public.radar_call('collect', '{"source":"telegram"}');
  select username, enabled, last_status, last_ok_at from channels order by username;
  ```

  `last_status` is `ok`, or `http_404` / `parse_error` when the channel was renamed, closed or made private.
  A failing channel never stops the others.
- **Turn a channel off from SQL:** `update channels set enabled = false where username = '<channel>';`
- **What a channel brought in:**

  ```sql
  select j.title, j.company, j.status, j.reject_reason, j.location_class, j.published_at
  from jobs j join job_sources s on s.job_id = j.id
  where s.source = 'tg:<channel>' order by j.published_at desc limit 20;
  ```

- **Jobs merged across a channel and a board:**

  ```sql
  select j.id, j.title, j.company, array_agg(s.source)
  from jobs j join job_sources s on s.job_id = j.id
  group by j.id
  having bool_or(s.source like 'tg:%') and count(*) > 1;
  ```

- **Deploying `radar`:** deploy it only from a branch that has channel collection. A deploy from an older
  branch silently drops it.
