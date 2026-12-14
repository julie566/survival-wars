-- Job Radar: schedules. pg_cron calls the radar Edge Function through pg_net,
-- authenticated with the Vault secret 'cron_secret' (generated inside the database).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function public.radar_call(p_route text, p_body jsonb default '{}'::jsonb)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select net.http_post(
    url := 'https://fabgmlvocslohsiefhlg.supabase.co/functions/v1/radar/' || p_route,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := p_body,
    timeout_milliseconds := 150000
  );
$$;

revoke all on function public.radar_call(text, jsonb) from public, anon, authenticated, service_role;

-- Company boards: 10 stalest per run, every 10 minutes → each board about every 30 minutes.
select cron.schedule('radar-collect-ats', '*/10 * * * *', $$select public.radar_call('collect', '{"source":"ats"}')$$);
-- Aggregators: hourly at their own non-:00 minutes; Remotive every 6 hours (its terms advise max 4/day).
select cron.schedule('radar-collect-remoteok', '13 * * * *', $$select public.radar_call('collect', '{"source":"remoteok"}')$$);
select cron.schedule('radar-collect-himalayas', '23 * * * *', $$select public.radar_call('collect', '{"source":"himalayas"}')$$);
select cron.schedule('radar-collect-wwr', '33 * * * *', $$select public.radar_call('collect', '{"source":"wwr"}')$$);
select cron.schedule('radar-collect-jobicy', '43 * * * *', $$select public.radar_call('collect', '{"source":"jobicy"}')$$);
select cron.schedule('radar-collect-remotive', '53 */6 * * *', $$select public.radar_call('collect', '{"source":"remotive"}')$$);
-- Notifications: pending instants (outside quiet hours) and digests at their slots.
select cron.schedule('radar-notify', '*/10 * * * *', $$select public.radar_call('notify')$$);

-- Housekeeping: pg_net keeps responses; cron keeps run history. Trim both daily.
select cron.schedule('radar-cleanup', '17 3 * * *', $$
  delete from cron.job_run_details where end_time < now() - interval '7 days';
$$);
