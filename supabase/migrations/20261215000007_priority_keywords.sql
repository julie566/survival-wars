-- Priority keywords: specific phrases instead of 'data' and 'complex', which matched boilerplate
-- ("personal data", "complex problems") and made almost every eligible job "strong".
update public.settings
set data = jsonb_set(data, '{priorityKeywords}', '["b2b","saas","fintech","payments","banking","finance","crypto","data visualization","data visualisation","data heavy","data intensive","data platform","data products","analytics","dashboard","dashboards","enterprise","developer tools","devtools","infrastructure","complex workflows","complex systems","complex products"]'::jsonb), updated_at = now()
where id = 1;
