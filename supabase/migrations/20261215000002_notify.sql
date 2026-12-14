-- Job Radar: read models for notifications and digests.
-- Both return a JSON array shaped like JobForMessage (see _shared/telegram.ts).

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
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object('source', s.source, 'listing_url', s.listing_url)
                       order by s.published_at nulls last, s.source)
      from public.job_sources s where s.job_id = p_job.id
    ), '[]'::jsonb)
  );
$$;

-- Instant notifications waiting to be sent (oldest first), skipping hidden jobs.
create or replace function public.pending_instant(p_limit int)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(public.job_message_json(j) order by n.created_at), '[]'::jsonb)
  from (
    select n.* from public.notifications n
    where n.kind = 'instant' and n.sent_at is null
      and not exists (select 1 from public.job_actions a where a.job_id = n.job_id and a.state = 'hidden')
    order by n.created_at
    limit p_limit
  ) n
  join public.jobs j on j.id = n.job_id;
$$;

-- Jobs for the next digest: passed, eligible location, never notified, not hidden, seen in the last 3 days.
create or replace function public.digest_candidates()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(public.job_message_json(j) order by j.score desc, j.first_seen_at desc), '[]'::jsonb)
  from public.jobs j
  where j.status = 'passed'
    and j.location_class = 'eligible'
    and j.first_seen_at > now() - interval '3 days'
    and not exists (select 1 from public.notifications n where n.job_id = j.id)
    and not exists (select 1 from public.job_actions a where a.job_id = j.id and a.state = 'hidden');
$$;

revoke all on function public.job_message_json(public.jobs) from public, anon, authenticated;
revoke all on function public.pending_instant(int) from public, anon, authenticated;
revoke all on function public.digest_candidates() from public, anon, authenticated;
grant execute on function public.job_message_json(public.jobs) to service_role;
grant execute on function public.pending_instant(int) to service_role;
grant execute on function public.digest_candidates() to service_role;
