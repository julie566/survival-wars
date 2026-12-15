-- The applied tab shows when a job was marked: expose the action time in the feed.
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
  where (j.status = 'passed' and j.first_seen_at > now() - interval '30 days')
     or a.state in ('saved', 'applied');
$$;

revoke all on function public.feed_jobs() from public, anon, authenticated;
grant execute on function public.feed_jobs() to service_role;
