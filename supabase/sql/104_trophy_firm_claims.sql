-- Firm celebrations belong to the whole firm, independent of any user's account.
begin;
set local lock_timeout = '5s';

create table if not exists public.trophy_firm_claims (
  win_key text primary key check (length(win_key) between 1 and 180),
  claimed_at timestamptz not null default now()
);
alter table public.trophy_firm_claims enable row level security;
revoke all on public.trophy_firm_claims from public, anon, authenticated, service_role;
grant select, insert on public.trophy_firm_claims to service_role;

-- Capture openings from the previous deployment between migration and rollout.
-- The old ledger is left intact, including every individual acknowledgement.
create or replace function public.trophy_copy_firm_claim()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  insert into public.trophy_firm_claims (win_key, claimed_at)
  values (new.win_key, new.claimed_at) on conflict (win_key) do nothing;
  return new;
end;
$$;
revoke all on function public.trophy_copy_firm_claim() from public, anon, authenticated;
grant execute on function public.trophy_copy_firm_claim() to service_role;
drop trigger if exists trophy_copy_firm_claim on public.trophy_reveal_claims;
create trigger trophy_copy_firm_claim after insert on public.trophy_reveal_claims
  for each row when (new.collection = 'firm') execute function public.trophy_copy_firm_claim();

insert into public.trophy_firm_claims (win_key, claimed_at)
select win_key, min(claimed_at) from public.trophy_reveal_claims
where collection = 'firm' group by win_key
on conflict (win_key) do nothing;

notify pgrst, 'reload schema';
commit;
