-- Stage 2: Mini App.

-- A job can be opened without any triage state yet ("did you apply?" follows an open).
alter table public.job_actions alter column state drop not null;
alter table public.job_actions drop constraint job_actions_state_check;
alter table public.job_actions add constraint job_actions_state_check
  check (state is null or state in ('saved', 'hidden', 'applied'));
alter table public.job_actions add column opened_at timestamptz;

-- New settings keys; existing values win over these defaults.
update public.settings
set data = jsonb_build_object(
    'searchRoles', jsonb_build_array('product designer', 'ux/ui designer', 'senior product designer'),
    'instant', true,
    'miniAppUrl', ''
  ) || data,
  updated_at = now()
where id = 1;

-- The Mini App feed: passing jobs first seen in the last 30 days, plus anything saved or applied,
-- newest publication first. Hidden jobs are included so undo can find them; the app drops them.
create function public.feed_jobs()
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
      'opened_at', a.opened_at
    ) order by j.published_at desc), '[]'::jsonb)
  from public.jobs j
  left join public.job_actions a on a.job_id = j.id
  where (j.status = 'passed' and j.first_seen_at > now() - interval '30 days')
     or a.state in ('saved', 'applied');
$$;

revoke all on function public.feed_jobs() from public, anon, authenticated;
grant execute on function public.feed_jobs() to service_role;
