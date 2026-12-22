-- Trophy Room only. Applying or reapplying this migration never enables posts.
begin;
create table if not exists public.trophy_slack_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false,
  generation uuid not null default gen_random_uuid(),
  changed_at timestamptz not null default now(),
  changed_by uuid
);
insert into public.trophy_slack_settings (singleton) values (true) on conflict do nothing;

-- The random ID is a locator, never authorization to view or claim a win.
-- No scores, client data, leadership notes or Slack tokens are stored.
create table if not exists public.trophy_slack_outbox (
  id uuid primary key default gen_random_uuid(),
  owner_key text not null,
  win_key text not null,
  generation uuid not null,
  created_at timestamptz not null default now(),
  state text not null default 'pending' check (state in ('pending','sending','sent','skipped','failed','uncertain')),
  attempts int not null default 0,
  slack_ts text,
  unique (owner_key,win_key)
);
create index if not exists trophy_slack_pending on public.trophy_slack_outbox(generation, created_at)
  where state = 'pending';
alter table public.trophy_slack_settings enable row level security;
alter table public.trophy_slack_outbox enable row level security;
revoke all on public.trophy_slack_settings, public.trophy_slack_outbox from public, anon, authenticated;
grant select, update on public.trophy_slack_settings to service_role;
grant select, insert, update on public.trophy_slack_outbox to service_role;

-- Compare to the pre-publication ledger, then commit both changes together.
-- A racing publisher loses the original revision check and rolls back its queue too.
create or replace function public.trophy_publish_with_slack(
  p_expected uuid, p_frames jsonb, p_progress jsonb, p_events jsonb, p_actor uuid, p_reason text,
  p_generation uuid, p_notifications jsonb
) returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
begin
  if p_expected is not null and exists (
    select 1 from public.trophy_slack_settings where enabled and generation=p_generation for share
  ) then
    insert into public.trophy_slack_outbox(owner_key, win_key, generation)
    select n.owner_key, n.win_key, p_generation
      from jsonb_to_recordset(p_notifications) n(owner_key text, win_key text)
      where not exists (
        select 1 from public.trophy_award_events a
        where a.owner_key=n.owner_key and a.achievement=split_part(n.win_key,'/',1)
          and a.period_start=split_part(n.win_key,'/',2)::date
          and coalesce((a.result->>'milestone')::integer,0)>=split_part(n.win_key,'/',3)::integer
      )
      on conflict (owner_key,win_key) do nothing;
  end if;
  return public.trophy_publish(p_expected,p_frames,p_progress,p_events,p_actor,p_reason);
end;
$$;
revoke all on function public.trophy_publish_with_slack(uuid,jsonb,jsonb,jsonb,uuid,text,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.trophy_publish_with_slack(uuid,jsonb,jsonb,jsonb,uuid,text,uuid,jsonb)
  to service_role;
notify pgrst, 'reload schema';
commit;
