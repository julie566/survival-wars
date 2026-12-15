-- Stage 3: public Telegram channels, read hourly through their t.me/s web preview.
-- Seeded disabled: Yuliya turns on the ones she wants in the Mini App.

create table public.channels (
  id bigserial primary key,
  username text not null unique check (username ~ '^[a-z][a-z0-9_]{4,31}$'),
  note text not null default '',
  enabled boolean not null default false,
  last_checked_at timestamptz,
  last_ok_at timestamptz,
  last_status text
);

alter table public.channels enable row level security;
grant select, insert, update, delete on public.channels to service_role;
grant usage, select on sequence public.channels_id_seq to service_role;

insert into public.channels (username, note) values
  ('ux_jobs', 'english, tidy design posts, many in portugal'),
  ('designhunters', 'russian, design jobs mixed with articles'),
  ('uxjob', 'russian, mostly russia, rare posts'),
  ('designer_ru', 'russian market, quiet since november'),
  ('hireproproduct', 'product roles, design is rare'),
  ('remocate', 'all it roles, few designers'),
  ('remoteit', 'it roles, mostly developers');

-- Russian role names in other grammatical cases, and Russian words for roles she does not want.
update public.settings
set data = jsonb_set(
      data, '{roleInclude}',
      (data->'roleInclude') || coalesce((
        select jsonb_agg(w) from jsonb_array_elements_text(
          '["дизайнера продукта","продуктового дизайнера","дизайнера интерфейсов","ux/ui-дизайнера","ui/ux-дизайнера","ux-дизайнера","ui-дизайнера"]'::jsonb
        ) as w where not (data->'roleInclude') ? w
      ), '[]'::jsonb)),
    updated_at = now()
where id = 1;

update public.settings
set data = jsonb_set(
      data, '{roleExclude}',
      (data->'roleExclude') || coalesce((
        select jsonb_agg(w) from jsonb_array_elements_text(
          '["графический","графического","иллюстратор","арт-директор"]'::jsonb
        ) as w where not (data->'roleExclude') ? w
      ), '[]'::jsonb)),
    updated_at = now()
where id = 1;

-- Hourly at :07 (the other collectors use */10, 13, 23, 33, 43 and 53).
select cron.schedule('radar-collect-telegram', '7 * * * *', $$select public.radar_call('collect', '{"source":"telegram"}')$$);
