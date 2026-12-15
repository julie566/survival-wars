# Job Radar: Telegram bot + Mini App for remote design jobs

Date: 2026-12-15. Status: approved by Yuliya.

## Intent

Yuliya is a product designer (5+ years: B2B SaaS, fintech, complex data UIs) based in Tbilisi (GMT+4), looking for remote work. She wants a personal Telegram bot that finds fresh, relevant remote design jobs from sources she trusts, notifies her quickly, and gives her a calm, well-designed Mini App to triage them. The reference product, HunterKitty, only covers hh.ru and is poorly designed.

Single user. Not a public product. Non-commercial.

## Goals

- Collect fresh jobs from remote aggregators, company ATS boards from her list, and public Telegram channels.
- Filter to roles that match her profile and her location eligibility. Merge duplicates across sources.
- Notify in Telegram: role, company, source, published time, link.
- Mini App: feed, filters, Save / Hide / Applied, editable company list and filters, link builder for LinkedIn and Google.

## Non-goals

- Multi-user support, sign-up, billing.
- Applying to jobs automatically.
- Any LLM-based classification (rules only for now).

## Anti-goals (failure even if it works)

- Any server request to LinkedIn or Google search. Any LinkedIn scraping.
- Userbots on Yuliya's personal Telegram account. Channel reading only via public `t.me/s/<channel>` web pages.
- Secrets in code, in the repo, or in chat. Secrets live only in Supabase secrets, entered by Yuliya.
- Breaking a source's terms (attribution, polling limits).
- A template-looking UI: emoji, mascots, acid colors.

## Constraints

### Sources and their terms (checked 2026-12-15)

| Source | Endpoint | Poll | Notes |
|---|---|---|---|
| Remotive | `remotive.com/api/remote-jobs?category=design` | every 6 h (they advise max 4/day; >2/min blocked) | 24 h delay. Must link to Remotive URL and name Remotive. Low value in practice; can be disabled. |
| RemoteOK | `remoteok.com/api?tag=design` | hourly | Must link back (no nofollow) and name Remote OK. No logo. First array element is legal text, skip it. |
| Himalayas | `himalayas.app/jobs/api/search?q=designer` | hourly | Link back + name Himalayas; use `applicationLink`. Cached 1 h. `locationRestrictions` empty = worldwide. |
| We Work Remotely | `weworkremotely.com/categories/remote-design-jobs.rss` | hourly (ttl 60) | Attribute links to WWR. Company is in title "Company: Role". |
| Jobicy | `jobicy.com/api/jobs?industry=design-multimedia` | hourly, random minute, never :00 | Credit Jobicy; apply links point to Jobicy. 3 h delay. |
| Greenhouse | `boards-api.greenhouse.io/v1/boards/<slug>/jobs?content=true` | every 30 min | Public API. |
| Lever | `api.lever.co/v0/postings/<slug>?mode=json` | every 30 min | Public API. |
| Ashby | `api.ashbyhq.com/posting-api/job-board/<slug>?includeCompensation=true` | every 30 min | Public API. |
| Telegram channels | `t.me/s/<channel>` HTML | hourly | Stage 3. No login. |

Every notification and card shows the source name and links to that source's listing. No source logos.

### Platform

- Supabase free tier: Postgres, Edge Functions (Deno/TypeScript), pg_cron + pg_net for scheduling.
  - Free projects pause after ~7 days of inactivity. Verify in stage 1 whether cron traffic keeps it awake; if not, add an external keep-alive (e.g. GitHub Actions scheduled ping).
  - Edge Functions have a small CPU budget per request: one invocation per source (and per batch of ATS boards), not one big run.
- Mini App: static Vite + Preact + TypeScript app on Vercel (private GitHub repo).
- Telegram Bot API via webhook, verified with `X-Telegram-Bot-Api-Secret-Token`.

### Security

- Secrets entered by Yuliya (Supabase → Edge Functions → Secrets): `TELEGRAM_BOT_TOKEN`, `ALLOWED_TELEGRAM_USER_ID`.
- Internal random secrets `cron_secret` and `telegram_webhook_secret` live in Supabase Vault. They were generated inside the database (`gen_random_bytes`) without the values ever leaving it; Edge Functions read them through a `service_role`-only SQL function. Supabase's own `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` are provided to functions automatically.
- RLS enabled on all tables with no anon/authenticated policies. Only Edge Functions (service role) touch data.
- The Mini App has no keys. It calls an `api` Edge Function, sending Telegram `initData`; the function verifies the HMAC signature with the bot token, checks `auth_date` freshness, and only accepts `ALLOWED_TELEGRAM_USER_ID`.
- Bot webhook ignores updates from any other user.

### Git

- Commits only as `Yuliya S <214124294+julie566@users.noreply.github.com>`, set in the repo's local git config.
- No co-author trailers and no tool names in commit messages.

## Decisions (from Yuliya)

1. UI language: English (bot messages too).
2. Hosting: Vercel.
3. Notifications: strong matches immediately; the rest in digests at 10:00 and 18:00 Tbilisi time; quiet hours 23:00–09:00 (strong matches arriving in quiet hours wait for 09:00).
4. Starting company list (all boards verified live on 2026-12-15; editable in app):
   - Greenhouse: gitlab, canonical, wikimedia, grafanalabs, datadog, elastic, fivetran, databricks, mixpanel, contentful, airtable, proton, okta, mercury, coinbase
   - Lever: metabase, hive
   - Ashby: linear, n8n, clickhouse, kraken.com, synthesia, clerk, ramp, posthog, supabase, attio, hex, vanta, oyster
5. Telegram channels (stage 3, editable): designhunters, ux_jobs, uxjob, designer_ru; general remote, low design yield: hireproproduct, remocate, remoteit. Check each for Ukrainian origin before enabling.
6. Unclear location (e.g. bare "Remote"): shown in the feed with a "Check location" tag, never notified.
7. Russia-only / CIS-only jobs ("только РФ", "резидент РФ", "СНГ"): restricted, rejected.
8. Rejected jobs: no Mini App view. The rejection log lives in the DB only (for tuning via SQL).
9. Cron authentication: pg_cron/pg_net reads `cron_secret` from Supabase Vault. At Yuliya's request the builder generated `cron_secret` and `telegram_webhook_secret` inside the database (values never returned to the builder); Yuliya enters only the bot token and her Telegram ID.

### Builder's calls (marked, Yuliya may override)

- Russian-language role keywords for channels ("продуктовый дизайнер", "UX/UI-дизайнер", "дизайнер интерфейсов", etc.) and Unicode-aware whole-word matching (JS `\b` does not work on Cyrillic; use `\p{L}` lookarounds with the `u` flag).
- Ukrainian detection: location (Ukraine, Kyiv/Kiev, Lviv, Kharkiv, Odesa, Dnipro), Ukrainian-language text (letters і ї є ґ in Cyrillic text), Ukrainian domains, and an editable company blocklist that starts empty.
- Channels are seeded disabled. The builder reviews each channel and reports; Yuliya enables them.
- The builder creates tables and deploys functions through the Supabase connector. Yuliya creates the Supabase project, the bot, the GitHub repo and the Vercel project, and enters all secrets.

## Filtering (defaults, editable in app)

Applied after normalization, in order. Every rejected job is stored with a reason so the filter can be audited.

1. **Role match** (title, whole-word, case-insensitive): `product designer`, `ux designer`, `ui/ux designer`, `ux/ui designer`, `ui designer`, `product design` (lead/manager variants allowed), `senior product designer`. Word boundaries matter: "Benelux" must not match "ux". Exclude titles with `brand`, `graphic`, `motion`, `web designer`, `marketing designer`, `design engineer`, `intern`, `junior`, `recruiter`.
2. **Hard excludes**:
   - Ukrainian companies and job sites: domains `.ua`, `djinni.co`, `dou.ua`, `work.ua`, `robota.ua`; editable company blocklist.
   - hh.ru (any `hh.ru` / `hh.kz` / `headhunter` link).
   - Russia/CIS-only: "только РФ", "резидент РФ", "граждане РФ", "СНГ", "Russia only".
   - Residency-restricted: location/description says US-only, "must be based in the US/EU/UK", "EU residents only", "authorized to work in the US", etc., unless Georgia / worldwide / EMEA / "anywhere" is also allowed.
   - Senior mobile B2C: title or first part of description emphasizes mobile app (`iOS`, `Android`, `mobile app`) with consumer signals (`consumer`, `B2C`, `app store`, `millions of users`) and no B2B signals.
3. **Location classification**: `eligible` (worldwide, anywhere, EMEA, Europe incl. non-EU, CET±3, Georgia, Caucasus), `restricted` (rejected), `unclear` (kept, tagged, never notified).
4. **Priority score** (boost, not filter): B2B, SaaS, fintech, payments, banking, crypto, data, analytics, dashboard, enterprise, developer tools, complex. Contract roles are allowed.
5. **Strong match** = role match + `eligible` location + priority score above threshold. Strong matches notify immediately (respecting quiet hours); other passing jobs go to the digest.

## Deduplication

- Normalize: company (lowercase, strip Inc/Ltd/GmbH/LLC/punctuation), title (lowercase, strip seniority words, punctuation, parentheticals).
- Key 1: canonical apply URL (strip utm and tracking params; ATS URLs often match across aggregators).
- Key 2: `company_norm + title_norm`, within 21 days.
- A merged job keeps all its sources (each with its own link and published time) and shows the earliest published time. Notification happens once per merged job.

## Data model (outline)

- `sources` (code, kind, enabled, poll interval, last_run_at, last_status)
- `companies` (name, ats: greenhouse|lever|ashby, slug, enabled)
- `channels` (username, enabled) — stage 3
- `raw_jobs` (source, external_id, url, payload jsonb, fetched_at) — unique (source, external_id)
- `jobs` (merged: title, company, location text, location_class, remote type, employment type, published_at, priority score, strong flag, status: passed|rejected, reject_reason, dedupe keys)
- `job_sources` (job_id, source, url, published_at)
- `job_actions` (job_id, state: saved|hidden|applied, updated_at)
- `settings` (single row jsonb: role keywords, excludes, priority keywords, blocklists, digest times, quiet hours, paused)
- `notifications` (job_id, sent_at, kind: instant|digest)

## Bot

- Messages: plain text with minimal formatting, no emoji. One message per strong match: role, company, source(s), "published 2h ago", link, plus inline buttons Save / Hide. Digest: compact list, link to the Mini App.
- Commands: `/start` (sets menu button to the Mini App), `/pause`, `/resume`, `/digest` (send now).

## Mini App (stage 2)

- Show mockups of the feed and link builder first, inside a Telegram frame, get Yuliya's approval, then build.
- Feed: dense list, filters (role, location class, source, priority, state), Save / Hide / Applied.
- Settings: companies list (add/remove/enable), filter keywords, channels.
- Link builder:
  - LinkedIn: `https://www.linkedin.com/jobs/search/?keywords=<boolean>&f_WT=2&f_TPR=<r3600|r86400|r604800>&sortBy=DD`
  - Google: `https://www.google.com/search?q=(site:jobs.ashbyhq.com OR site:boards.greenhouse.io OR site:jobs.lever.co) "<role>" remote&tbs=<qdr:h|qdr:d|qdr:w>`
  - Boolean query built from her role keywords; period selector; opens via Telegram `openLink`. No server request.
- Product name: Survival Wars. Mockups: the "Survival Wars Mini App mockups" canvas (jobs, filters, search links).
- Dark theme only, whatever Telegram's theme is: set Telegram header and background colors to the app background (#0e1014). Respects safe-area insets.
- Copy: all interface text lowercase, no dot separators, no ALL CAPS. Job titles and company names keep the source's case. Operators in the LinkedIn/Google query (OR, NOT) stay uppercase because the search engines need them.
- Accessibility: WCAG 2.1 AA (text 4.5:1, control boundaries 3:1), touch targets 44 px minimum and 52-56 px for main actions, pill-shaped buttons, visible focus ring, labels on icon-only buttons, status never shown by color alone. Font: the one from Yuliya's website (Inter until she shares it).
- ADHD-friendly: one primary action per card, short plain copy, every destructive action gets an undo toast (aria-live), empty states say what happens next.
- Feed logic (inbox pattern): tabs new / saved / applied. Save, hide and applied move a job out of new at once, with undo. A strong match card's main action is "open job"; when she comes back the card asks "did you apply?" (yes, applied / not yet). Unclear-location jobs sit under "check location" with no per-row warning chip. Saved rows offer "applied" and remove; applied rows show the date.
- Filters: bottom sheet, groups location (works from georgia, needs checking), source, role, plus "only strong matches". Nothing picked in a group means any. The button shows the real result count and turns into "no matches, loosen filters" at zero; reset is disabled when nothing is set. No badge on the filter button when only defaults apply.
- Search links: choose linkedin or google first, then roles (taken from settings, toggled here for this search only), then period; the preview shows the exact query; open and copy (with a "link copied" toast). The open button is hidden when no role is picked.
- Floating pill navigation (jobs, links, settings); scroll content gets bottom padding so the last row clears it. Telegram's BackButton closes the filters sheet.

## Stages and how to verify

1. Aggregators + ATS boards, DB, filters, dedupe, notifications. Verify: trigger a collector manually, see rows in `jobs`, see the rejection log, receive a test notification.
2. Mini App (mockups first). Verify: open from the bot's menu button; actions persist.
3. Telegram channels via `t.me/s`. Verify: posts appear as jobs, duplicates merge with aggregator entries.

## Approaches considered

- **Chosen:** Supabase (Postgres + Edge Functions + pg_cron) + static Mini App on Vercel. Free, one backend, scheduling inside the DB.
- GitHub Actions cron + Supabase only as DB: simpler collectors (Node), but two places for logic and a 5-minute minimum cadence with unreliable timing; webhook still needs a server.
- Single Vercel app (functions + cron): Vercel Hobby cron runs only once a day, too rare.

## Left to the builder

- Exact table columns, indexes, migration layout.
- Parsing details per source; HTML parsing approach for `t.me/s`.
- Priority score weights and threshold (start simple, tune with Yuliya using the rejection log).
- Mini App component structure (after mockup approval).
