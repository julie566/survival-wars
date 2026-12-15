-- Job Radar: fixes from the stage 1 review.
-- 1. Remember the last SUCCESSFUL run, so a failed first run never unlocks notifications.
-- 2. ingest_job: never merge two postings from the same source by title; a fresh copy revives a stale job.
-- 3. pending_instant: send only fresh (24 h) instants for jobs that still pass; expired ones fall to the digest.

alter table public.sources add column if not exists last_ok_at timestamptz;
alter table public.companies add column if not exists last_ok_at timestamptz;
update public.sources set last_ok_at = last_run_at where last_status = 'ok' and last_ok_at is null;
update public.companies set last_ok_at = last_checked_at where last_status = 'ok' and last_ok_at is null;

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

  -- Same posting URL, or the same company + role seen on ANOTHER source in the last 21 days.
  -- Two postings on one board (e.g. one per region) are separate jobs, never merged by title.
  select * into v_job from public.jobs jb
  where jb.url_key = j->>'url_key'
     or (jb.title_key = j->>'title_key' and jb.first_seen_at > now() - interval '21 days'
         and not exists (select 1 from public.job_sources s where s.job_id = jb.id and s.source = j->>'source'))
  order by jb.first_seen_at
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
    elsif v_job.status = 'rejected' and v_job.reject_reason = 'stale' and j->>'status' = 'passed' then
      -- An old listing re-posted fresh: the fresh copy decides.
      update public.jobs set
        status = 'passed',
        reject_reason = null,
        published_at = v_pub,
        location_class = j->>'location_class',
        location = coalesce(j->>'location', ''),
        score = coalesce((j->>'score')::int, 0)
      where id = v_id;
      update public.jobs set strong = (location_class = 'eligible' and score >= v_threshold)
      where id = v_id;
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

drop function if exists public.pending_instant(int);
create function public.pending_instant(p_limit int)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  -- Unsent instants older than a day (e.g. after /pause) or for jobs that no longer pass are dropped;
  -- jobs still passing can then appear in the next digest.
  delete from public.notifications n
  where n.kind = 'instant' and n.sent_at is null
    and (n.created_at < now() - interval '24 hours'
         or not exists (select 1 from public.jobs j where j.id = n.job_id and j.status = 'passed'));

  return (
    select coalesce(jsonb_agg(public.job_message_json(j) order by n.created_at), '[]'::jsonb)
    from (
      select n.* from public.notifications n
      where n.kind = 'instant' and n.sent_at is null
        and not exists (select 1 from public.job_actions a where a.job_id = n.job_id and a.state = 'hidden')
      order by n.created_at
      limit p_limit
    ) n
    join public.jobs j on j.id = n.job_id
  );
end;
$$;

revoke all on function public.pending_instant(int) from public, anon, authenticated;
grant execute on function public.pending_instant(int) to service_role;
