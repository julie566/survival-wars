-- Job Radar: schema, seeds, ingest function.
-- All tables have RLS on and no policies: only Edge Functions (service role) read or write.

create table public.sources (
  code text primary key,
  enabled boolean not null default true,
  last_run_at timestamptz,
  last_status text,
  last_count int
);

create table public.companies (
  id bigserial primary key,
  name text not null,
  ats text not null check (ats in ('greenhouse', 'lever', 'ashby')),
  slug text not null,
  enabled boolean not null default true,
  last_checked_at timestamptz,
  last_status text,
  unique (ats, slug)
);

create table public.settings (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.raw_jobs (
  id bigserial primary key,
  source text not null,
  external_id text not null,
  payload jsonb not null,
  fetched_at timestamptz not null default now(),
  unique (source, external_id)
);

create table public.jobs (
  id bigserial primary key,
  title text not null,
  company text not null,
  location text not null default '',
  location_class text not null check (location_class in ('eligible', 'restricted', 'unclear')),
  employment_type text,
  published_at timestamptz not null,
  first_seen_at timestamptz not null default now(),
  description text not null default '',
  status text not null check (status in ('passed', 'rejected')),
  reject_reason text,
  score int not null default 0,
  strong boolean not null default false,
  url_key text not null,
  title_key text not null
);
create index jobs_url_key_idx on public.jobs (url_key);
create index jobs_title_key_idx on public.jobs (title_key, first_seen_at);
create index jobs_status_idx on public.jobs (status, first_seen_at desc);

create table public.job_sources (
  job_id bigint not null references public.jobs on delete cascade,
  source text not null,
  listing_url text not null,
  published_at timestamptz,
  primary key (job_id, source)
);

create table public.job_actions (
  job_id bigint primary key references public.jobs on delete cascade,
  state text not null check (state in ('saved', 'hidden', 'applied')),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  job_id bigint primary key references public.jobs on delete cascade,
  kind text not null check (kind in ('instant', 'digest')),
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index notifications_pending_idx on public.notifications (created_at) where sent_at is null;

create table public.digest_runs (
  slot text primary key,
  sent_at timestamptz not null default now()
);

alter table public.sources enable row level security;
alter table public.companies enable row level security;
alter table public.settings enable row level security;
alter table public.raw_jobs enable row level security;
alter table public.jobs enable row level security;
alter table public.job_sources enable row level security;
alter table public.job_actions enable row level security;
alter table public.notifications enable row level security;
alter table public.digest_runs enable row level security;

-- Seeds ----------------------------------------------------------------------

insert into public.sources (code) values
  ('remotive'), ('remoteok'), ('himalayas'), ('wwr'), ('jobicy'), ('greenhouse'), ('lever'), ('ashby');

insert into public.companies (name, ats, slug) values
  ('GitLab', 'greenhouse', 'gitlab'),
  ('Canonical', 'greenhouse', 'canonical'),
  ('Wikimedia', 'greenhouse', 'wikimedia'),
  ('Grafana Labs', 'greenhouse', 'grafanalabs'),
  ('Datadog', 'greenhouse', 'datadog'),
  ('Elastic', 'greenhouse', 'elastic'),
  ('Fivetran', 'greenhouse', 'fivetran'),
  ('Databricks', 'greenhouse', 'databricks'),
  ('Mixpanel', 'greenhouse', 'mixpanel'),
  ('Contentful', 'greenhouse', 'contentful'),
  ('Airtable', 'greenhouse', 'airtable'),
  ('Proton', 'greenhouse', 'proton'),
  ('Okta', 'greenhouse', 'okta'),
  ('Mercury', 'greenhouse', 'mercury'),
  ('Coinbase', 'greenhouse', 'coinbase'),
  ('Metabase', 'lever', 'metabase'),
  ('Hive', 'lever', 'hive'),
  ('Linear', 'ashby', 'linear'),
  ('n8n', 'ashby', 'n8n'),
  ('ClickHouse', 'ashby', 'clickhouse'),
  ('Kraken', 'ashby', 'kraken.com'),
  ('Synthesia', 'ashby', 'synthesia'),
  ('Clerk', 'ashby', 'clerk'),
  ('Ramp', 'ashby', 'ramp'),
  ('PostHog', 'ashby', 'posthog'),
  ('Supabase', 'ashby', 'supabase'),
  ('Attio', 'ashby', 'attio'),
  ('Hex', 'ashby', 'hex'),
  ('Vanta', 'ashby', 'vanta'),
  ('Oyster', 'ashby', 'oyster');

insert into public.settings (id, data) values (1, '{"roleInclude":["product designer","product designers","product design","ux designer","ui designer","ux/ui designer","ui/ux designer","ux ui designer","ui ux designer","user experience designer","продуктовый дизайнер","дизайнер продукта","ux/ui-дизайнер","ui/ux-дизайнер","ux-дизайнер","ui-дизайнер","дизайнер интерфейсов"],"roleExclude":["brand","graphic","motion","web designer","marketing designer","design engineer","intern","internship","junior","recruiter","recruiting","стажер","стажёр","junior-дизайнер"],"priorityKeywords":["b2b","saas","fintech","payments","banking","finance","crypto","data","analytics","dashboard","dashboards","enterprise","developer tools","devtools","infrastructure","complex"],"companyBlocklist":[],"blockedDomains":["ua","djinni.co","dou.ua","work.ua","robota.ua","hh.ru","hh.kz","headhunter.ru","headhunter.kz"],"strongThreshold":2,"timezone":"Asia/Tbilisi","digestTimes":["10:00","18:00"],"quietStart":"23:00","quietEnd":"09:00","paused":false}'::jsonb);

-- Internal secrets (Vault) for Edge Functions ----------------------------------

create or replace function public.internal_secret(p_name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets
  where name = p_name and p_name in ('cron_secret', 'telegram_webhook_secret');
$$;

revoke all on function public.internal_secret(text) from public, anon, authenticated;
grant execute on function public.internal_secret(text) to service_role;

-- Ingest: insert or merge one normalized, evaluated job --------------------------
-- Merge rule: the most restrictive outcome wins. A job that any source rejects stays rejected.
-- Between passing copies, 'eligible' beats 'unclear'; strong is recomputed from settings.

create or replace function public.ingest_job(j jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raw bigint;
  v_job public.jobs%rowtype;
  v_id bigint;
  v_merged boolean := false;
  v_pub timestamptz := (j->>'published_at')::timestamptz;
  v_threshold int := coalesce((select (data->>'strongThreshold')::int from public.settings where id = 1), 2);
begin
  insert into public.raw_jobs (source, external_id, payload)
  values (j->>'source', j->>'external_id', j)
  on conflict (source, external_id) do nothing
  returning id into v_raw;
  if v_raw is null then
    return jsonb_build_object('seen', true);
  end if;

  perform pg_advisory_xact_lock(hashtext(j->>'title_key'));

  select * into v_job from public.jobs
  where url_key = j->>'url_key'
     or (title_key = j->>'title_key' and first_seen_at > now() - interval '21 days')
  order by first_seen_at
  limit 1
  for update;

  if found then
    v_merged := true;
    v_id := v_job.id;
    insert into public.job_sources (job_id, source, listing_url, published_at)
    values (v_id, j->>'source', j->>'listing_url', v_pub)
    on conflict do nothing;

    update public.jobs set
      published_at = least(published_at, v_pub),
      description = case when description = '' then coalesce(j->>'description', '') else description end
    where id = v_id;

    if v_job.status = 'passed' and j->>'status' = 'rejected' then
      update public.jobs set
        status = 'rejected',
        reject_reason = j->>'reject_reason',
        strong = false,
        location_class = case when j->>'location_class' = 'restricted' then 'restricted' else location_class end,
        location = case when j->>'location_class' = 'restricted' then coalesce(j->>'location', '') else location end
      where id = v_id;
      delete from public.notifications where job_id = v_id and sent_at is null;
    elsif v_job.status = 'passed' then
      update public.jobs set
        location_class = case when location_class = 'unclear' then j->>'location_class' else location_class end,
        location = case when location_class = 'unclear' and j->>'location_class' <> 'unclear'
                        then coalesce(j->>'location', '') else location end,
        score = greatest(score, coalesce((j->>'score')::int, 0))
      where id = v_id;
      update public.jobs set strong = (location_class = 'eligible' and score >= v_threshold)
      where id = v_id;
    end if;
  else
    insert into public.jobs (
      title, company, location, location_class, employment_type, published_at, description,
      status, reject_reason, score, strong, url_key, title_key
    ) values (
      j->>'title', j->>'company', coalesce(j->>'location', ''), j->>'location_class', j->>'employment_type',
      v_pub, coalesce(j->>'description', ''), j->>'status', j->>'reject_reason',
      coalesce((j->>'score')::int, 0), coalesce((j->>'strong')::boolean, false), j->>'url_key', j->>'title_key'
    ) returning id into v_id;
    insert into public.job_sources (job_id, source, listing_url, published_at)
    values (v_id, j->>'source', j->>'listing_url', v_pub);
  end if;

  select * into v_job from public.jobs where id = v_id;
  if coalesce((j->>'allow_notify')::boolean, false)
     and v_job.status = 'passed'
     and v_job.strong
     and v_job.published_at > now() - interval '48 hours' then
    insert into public.notifications (job_id, kind) values (v_id, 'instant')
    on conflict (job_id) do nothing;
  end if;

  return jsonb_build_object('job_id', v_id, 'merged', v_merged);
end;
$$;

revoke all on function public.ingest_job(jsonb) from public, anon, authenticated;
grant execute on function public.ingest_job(jsonb) to service_role;
