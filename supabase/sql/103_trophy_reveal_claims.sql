-- Personal acknowledgements for the Trophy Room. Publication and corrections
-- may rebuild the award ledger, so these rows have an independent lifetime.
begin;

create table if not exists public.trophy_reveal_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  collection text not null check (collection in ('personal', 'firm')),
  win_key text not null check (length(win_key) between 1 and 180),
  claimed_at timestamptz not null default now(),
  primary key (user_id, collection, win_key)
);

comment on table public.trophy_reveal_claims is
  'One reveal per signed-in account, collection, achievement, period and milestone. No scores or case data.';
alter table public.trophy_reveal_claims enable row level security;
revoke all on public.trophy_reveal_claims from public, anon, authenticated, service_role;
grant select, insert on public.trophy_reveal_claims to service_role;

notify pgrst, 'reload schema';
commit;
