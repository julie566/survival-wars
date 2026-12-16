-- Survival Wars: the feed drops jobs posted more than 4 days ago (MAX_AGE_DAYS in filters.ts).
-- Saved and applied jobs stay whatever their age: they are Yuliya's own tracker.
create or replace function public.feed_jobs()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(
    public.job_message_json(j) || jsonb_build_object(
      'location_class', j.location_class,
      'strong', j.strong,
      'score', j.score,
      'first_seen_at', j.first_seen_at,
      'state', a.state,
      'opened_at', a.opened_at,
      'acted_at', a.updated_at
    ) order by j.published_at desc), '[]'::jsonb)
  from public.jobs j
  left join public.job_actions a on a.job_id = j.id
  where (j.status = 'passed' and j.published_at > now() - interval '4 days')
     or a.state in ('saved', 'applied');
$$;

revoke all on function public.feed_jobs() from public, anon, authenticated;
grant execute on function public.feed_jobs() to service_role;

-- "what's new" in the bot follows the same rule.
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
    and j.published_at > now() - interval '4 days'
    and not exists (select 1 from public.notifications n where n.job_id = j.id)
    and not exists (select 1 from public.job_actions a where a.job_id = j.id and a.state = 'hidden');
$$;

revoke all on function public.digest_candidates() from public, anon, authenticated;
grant execute on function public.digest_candidates() to service_role;
