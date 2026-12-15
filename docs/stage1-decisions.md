# Stage 1 — decisions and deferred items

Recorded while building stage 1 (2026-12-15). Each decision lists what it costs if it turns out wrong.

## Decisions

- Supabase legacy SUPABASE_SERVICE_ROLE_KEY is deprecated end of 2026 (docs) — functions use JSON.parse(SUPABASE_SECRET_KEYS).default, falling back to SUPABASE_SERVICE_ROLE_KEY — cost if wrong: functions fail to create DB client; caught at deploy verify.
- plan test expected 'Senior Brand Designer' → title_excluded, but plan's own order rejects it earlier as 'role' — test now uses 'Junior Product Designer'/'Product Designer, Brand' for title_excluded and asserts brand designer is rejected — cost if wrong: none (reason label only)
- added location rules beyond plan — US state Georgia (Atlanta/US context) is restricted; timezone eligibility by regex UTC/GMT+0..+5 (normalizing 'UTC+4' would also match 'UTC-4'); Russian 'весь мир' variants eligible; 'EU' alone treated as restricted per spec's 'EU residents only' exclusion — cost if wrong: some EU-wide roles open to Georgia get rejected as residency
- WWR <country>/<state> are company HQ, location uses <region> only — cost if wrong: HQ country ignored for WWR (description residency rule still applies)
- real WWR item labelled 'Anywhere in the World' said 'only considering candidates currently based in the United States' — residency phrases in location/description now checked before eligible labels (filters.ts) — cost if wrong: a worldwide job whose text says 'US residents' somewhere is dropped
- greenhouseList takes (slug, companyName) like lever/ashby; parsers live with shared helpers in sources/common.ts — cost if wrong: none
- fast-xml-parser hit its entity-expansion limit on the real WWR feed — processEntities off, values decoded by our own htmlToText — cost if wrong: none (test covers 2 items × 1200 entities)
- real data showed WWR labels US-only jobs (Mercury, Tebra, Dropbox) "Anywhere in the World" — that label is dropped (location ''), other WWR regions kept — cost if wrong: genuine worldwide WWR jobs land as 'unclear' (feed only, no notification)
- ATS jobs whose title fails the role check are skipped without storing (Stripe/Databricks list 700+ roles each; storing them would cost hundreds of RPCs per run) — cost if wrong: no rejection log for non-design ATS roles
- urlKey maps job-boards.greenhouse.io → boards.greenhouse.io and strips /apply|/application so ATS links match across sources; Supabase client helpers in _shared/db.ts (not in plan) — cost if wrong: missed URL-based merges fall back to title_key
- aggregators also skip isSeen items before evaluate (saves work); ATS per-company sources rows are not updated, companies.last_status carries it — cost if wrong: sources table shows no status for greenhouse/lever/ashby
- digest/instant queries live in SQL (migration 20261215000002_notify.sql: job_message_json, pending_instant, digest_candidates; service_role only); cron migration becomes 000003 — cost if wrong: none
- notify claims the digest slot (digest_runs upsert) before sending, so overlapping runs never double-send; a failed send loses that slot and jobs roll into the next digest — cost if wrong: one missed digest
- bot also serves a one-off setup call (x-cron-secret header) that registers the webhook with the Vault webhook secret and the command menu, so Yuliya never handles the webhook secret; lint rule no-import-prefix excluded (inline npm:/jsr: imports are a plan constraint) — cost if wrong: none
- collect/notify/bot merged into one Edge Function 'radar' with routes /collect, /notify, /bot (each self-authenticating) — one connector deploy instead of three copies of _shared; webhook URL /functions/v1/radar/bot — cost if wrong: one bad deploy takes all three down
- new Supabase projects give service_role no table grants by default — added migration 0004 granting service_role DML on public tables (anon/authenticated still none, verified) — cost if wrong: none found
- cron calls go through SQL helper public.radar_call(route, body) (security definer, execute revoked from all API roles) instead of inline http_post per job — one place reads the Vault secret — cost if wrong: helper change affects all schedules
- first live run showed Manager/Director roles passing; added manager/director/head of/vp to default roleExclude (+ settings row + reclassified stored jobs, migration 0005) — she is looking for IC roles; editable in the Mini App later — cost if wrong: she misses lead/management openings she might want
- WWR "Anywhere in the World" jobs end up 'unclear' (shown in feed later, never notified) — most of them are actually US-only; matches spec's unclear rule — cost if wrong: feed noise, no false notifications
- stale revival applies only to 'stale'; a residency rejection from another source still wins over a passing copy — ATS text is the authority on location; regional same-board postings are kept apart by the same-source guard instead — cost if wrong: an aggregator copy saying Worldwide for a job the ATS marks US-only stays hidden (intended)
- function deployed as v2 from the same sources; formatting-only differences between repo (deno fmt) and deployed text — cost if wrong: none (behaviour identical, tests run on repo)

## Deferred (minor review findings)

- first digest after a new company may present up to 3-day-old jobs as "new" (M7)
- a permanently failing instant send retries until it expires after 24 h; update error after send unchecked (M8, now bounded by I5 fix)
- per-item ingest errors leave last_status at the previous value (M11)
- Greenhouse detail-fetch error fails the whole company with status 'error' (M12)
- search_path=public on ingest/read functions; no default privileges for future tables; raw_jobs.payload kept forever (M13)
- webhook secret cached per isolate until recycle after a rotation (M15)
