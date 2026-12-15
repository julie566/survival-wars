-- Russian role names in the plural ("ищем продуктовых дизайнеров") and the instrumental case
-- ("работа продуктовым дизайнером"). Safe to re-run: only missing words are added.
update public.settings
set data = jsonb_set(
      data, '{roleInclude}',
      (data->'roleInclude') || coalesce((
        select jsonb_agg(w) from jsonb_array_elements_text(
          '["продуктовых дизайнеров","дизайнеров продукта","дизайнеров интерфейсов","ux/ui-дизайнеров","ui/ux-дизайнеров","продуктовым дизайнером","дизайнером продукта","дизайнером интерфейсов","ux/ui-дизайнером","ui/ux-дизайнером"]'::jsonb
        ) as w where not (data->'roleInclude') ? w
      ), '[]'::jsonb)),
    updated_at = now()
where id = 1;
