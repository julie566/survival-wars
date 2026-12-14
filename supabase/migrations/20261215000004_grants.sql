-- New projects no longer grant table access to service_role by default.
-- Only the Edge Function (service_role) gets access; anon and authenticated get none.

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
