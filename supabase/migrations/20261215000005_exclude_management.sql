-- Default filters: leave out management roles (manager, director, head of, VP).
update public.settings
set data = jsonb_set(
      data, '{roleExclude}',
      (data -> 'roleExclude') || '["manager","director","head of","vp"]'::jsonb),
    updated_at = now()
where id = 1 and not (data -> 'roleExclude') ? 'director';

update public.jobs
set status = 'rejected', reject_reason = 'title_excluded', strong = false
where status = 'passed' and title ~* '\m(manager|director|vp|head of)\M';
