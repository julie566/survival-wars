-- With instant alerts off, queued instant rows are dropped so their jobs reach the digest
-- (digest_candidates skips any job that already has a notifications row).
create or replace function public.drop_pending_instant()
returns int
language sql
volatile
security definer
set search_path = public
as $$
  with d as (
    delete from public.notifications where kind = 'instant' and sent_at is null returning 1
  )
  select count(*)::int from d;
$$;

revoke all on function public.drop_pending_instant() from public, anon, authenticated;
grant execute on function public.drop_pending_instant() to service_role;

-- Every role used for search links must also be on the roles list, or the roles screen cannot manage it.
update public.settings
set data = jsonb_set(data, '{roleInclude}', (data->'roleInclude') || '["senior product designer"]'::jsonb),
    updated_at = now()
where id = 1 and not (data->'roleInclude') ? 'senior product designer';
