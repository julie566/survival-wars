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
