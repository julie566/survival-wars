-- Survival Wars: every fresh job that passes the filters is sent right away, like a feed.
-- 1. ingest_job queues an instant alert for every passing job posted in the last 24 hours, not only strong ones.
-- 2. job_message_json carries strong and location_class, so an alert can say "strong match" or "check location".
-- 3. No scheduled digests: the night's jobs go as one list when quiet hours end (see sendPendingInstant).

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
     and v_job.published_at > now() - interval '24 hours' then
    insert into public.notifications (job_id, kind) values (v_id, 'instant')
    on conflict (job_id) do nothing;
  end if;

  return jsonb_build_object('job_id', v_id, 'merged', v_merged);
end;
$$;

revoke all on function public.ingest_job(jsonb) from public, anon, authenticated;
grant execute on function public.ingest_job(jsonb) to service_role;

create or replace function public.job_message_json(p_job public.jobs)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'id', p_job.id,
    'title', p_job.title,
    'company', p_job.company,
    'location', p_job.location,
    'published_at', p_job.published_at,
    'strong', p_job.strong,
    'location_class', p_job.location_class,
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('source', s.source, 'listing_url', s.listing_url)
                       order by s.published_at nulls last, s.source)
      from public.job_sources s where s.job_id = p_job.id
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.job_message_json(public.jobs) from public, anon, authenticated;
grant execute on function public.job_message_json(public.jobs) to service_role;

update public.settings
set data = jsonb_set(data, '{digestTimes}', '[]'::jsonb), updated_at = now()
where id = 1;
