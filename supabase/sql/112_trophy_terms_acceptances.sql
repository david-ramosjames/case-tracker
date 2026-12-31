-- One real, explicit agreement per signed-in account. Do not infer acceptance
-- from earlier room visits, awards, purchases or staff directory membership.
begin;
create table if not exists public.trophy_terms_acceptances (
  user_id uuid primary key,
  display_name text not null,
  email text not null,
  terms_version text not null check (length(trim(terms_version)) > 0),
  terms_snapshot jsonb not null check (
    terms_snapshot ?& array['version','agreement','sections']
    and terms_snapshot->>'version' = terms_version
    and jsonb_typeof(terms_snapshot->'sections') = 'array'
    and jsonb_array_length(terms_snapshot->'sections') > 0
  ),
  accepted_at timestamptz not null default now()
);
alter table public.trophy_terms_acceptances enable row level security;
revoke all on public.trophy_terms_acceptances from public,anon,authenticated,service_role;
grant select,insert on public.trophy_terms_acceptances to service_role;
notify pgrst,'reload schema';
commit;
