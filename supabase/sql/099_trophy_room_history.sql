-- Trophy Room only. Apply after 096. All reads/writes go through authenticated server routes.
begin;

create table if not exists public.trophy_intake_members (
  contact_id uuid primary key,
  assigned_by uuid not null,
  assigned_at timestamptz not null default now()
);

create table if not exists public.trophy_weekly_snapshots (
  week_start date primary key check (extract(isodow from week_start) = 1),
  stage text not null check (stage in ('current','review','sealed','final')),
  snapshot jsonb not null,
  captured_at timestamptz not null,
  finalized_at timestamptz,
  check (week_start = (snapshot->>'start')::date and stage = snapshot->>'stage')
);

create table if not exists public.trophy_progress (
  owner_key text primary key, -- 'firm' or a contact id
  payload jsonb not null,
  revision uuid not null,
  refreshed_at timestamptz not null default now()
);

create table if not exists public.trophy_award_events (
  owner_key text not null,
  achievement text not null,
  period_start date not null,
  result jsonb not null,
  earned_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_key, achievement, period_start)
);

create table if not exists public.trophy_corrections (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  changed_at timestamptz not null default now(),
  changed_by uuid not null,
  reason text not null check (length(trim(reason)) > 0),
  before_snapshot jsonb,
  after_snapshot jsonb not null
);

alter table public.trophy_intake_members enable row level security;
alter table public.trophy_weekly_snapshots enable row level security;
alter table public.trophy_progress enable row level security;
alter table public.trophy_award_events enable row level security;
alter table public.trophy_corrections enable row level security;

revoke all on public.trophy_intake_members, public.trophy_weekly_snapshots,
  public.trophy_progress, public.trophy_award_events, public.trophy_corrections from public, anon, authenticated;
grant select, insert, update, delete on public.trophy_intake_members, public.trophy_weekly_snapshots,
  public.trophy_progress, public.trophy_award_events to service_role;
grant select, insert on public.trophy_corrections to service_role;

-- A single publication commits the source snapshot, earned history and the two UI views.
-- Check the previous revision so a slow refresh cannot replace a correction or a noon close.
create or replace function public.trophy_publish(
  p_expected uuid, p_frames jsonb, p_progress jsonb, p_events jsonb,
  p_actor uuid default null, p_reason text default null
) returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  next_version uuid := gen_random_uuid();
  item jsonb;
  previous public.trophy_weekly_snapshots%rowtype;
  monday date;
begin
  perform pg_advisory_xact_lock(hashtext('trophy_publish'));
  if (select revision from public.trophy_progress where owner_key='firm') is distinct from p_expected then
    raise exception 'Trophy Room was refreshed concurrently' using errcode='40001';
  end if;
  if not (p_progress ? 'firm') then raise exception 'Firm collection missing'; end if;
  for item in select value from jsonb_array_elements(p_frames) loop
    monday := (item->>'start')::date;
    select * into previous from public.trophy_weekly_snapshots where week_start=monday;
    if previous.snapshot is not distinct from item then continue; end if;
    if previous.stage = 'sealed' and
      (item->>'stage' <> 'final' or item - 'stage' <> previous.snapshot - 'stage') then
      raise exception 'Sealed results must be published unchanged';
    end if;
    if previous.stage = 'final' and (item->>'stage' <> 'final' or p_actor is null or nullif(trim(p_reason),'') is null) then
      raise exception 'Final results require a signed correction';
    end if;
    if p_actor is not null and item->>'stage' = 'final' and previous.stage is distinct from 'sealed' then
      insert into public.trophy_corrections (week_start,changed_by,reason,before_snapshot,after_snapshot)
        values (monday,p_actor,p_reason,previous.snapshot,item);
    end if;
    insert into public.trophy_weekly_snapshots (week_start,stage,snapshot,captured_at,finalized_at)
      values (monday,item->>'stage',item,(item->>'capturedAt')::timestamptz,
              case when item->>'stage'='final' then now() end)
      on conflict (week_start) do update set stage=excluded.stage,snapshot=excluded.snapshot,
        captured_at=excluded.captured_at,
        finalized_at=coalesce(trophy_weekly_snapshots.finalized_at,excluded.finalized_at);
  end loop;

  insert into public.trophy_progress (owner_key,payload,revision)
    select key,value,next_version from jsonb_each(p_progress)
    on conflict (owner_key) do update set payload=excluded.payload, revision=next_version, refreshed_at=now();

  -- The unique owner + award + period key upgrades a milestone in place.
  -- Retain retired achievements. A correction can retract only awards rebuilt in this batch.
  if p_actor is not null then
    with rebuilt as (
      select o.key as owner_key, sticker->'def'->>'id' as achievement
      from jsonb_each(p_progress) o
      cross join lateral jsonb_array_elements(coalesce(o.value->'personal',o.value->'firm')) sticker
    ), desired as (
      select owner_key,achievement,period_start from jsonb_to_recordset(p_events)
        as e(owner_key text,achievement text,period_start date)
    )
    delete from public.trophy_award_events a using rebuilt b
      where a.owner_key=b.owner_key and a.achievement=b.achievement and not exists (
        select 1 from desired e where e.owner_key=a.owner_key and e.achievement=a.achievement
          and e.period_start=a.period_start);
  end if;
  insert into public.trophy_award_events (owner_key,achievement,period_start,result)
    select owner_key,achievement,period_start,result from jsonb_to_recordset(p_events)
      as e(owner_key text,achievement text,period_start date,result jsonb)
    on conflict (owner_key,achievement,period_start) do update
      set result=excluded.result,updated_at=now()
      where trophy_award_events.result is distinct from excluded.result;
  return next_version;
end;
$$;

revoke all on function public.trophy_publish(uuid,jsonb,jsonb,jsonb,uuid,text) from public, anon, authenticated;
grant execute on function public.trophy_publish(uuid,jsonb,jsonb,jsonb,uuid,text) to service_role;
notify pgrst, 'reload schema';
commit;
