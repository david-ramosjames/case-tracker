-- Trophy Room only. Run after 099 and 106. No historical balances or store items are seeded.
begin;
create table if not exists public.trophy_point_program (
  singleton boolean primary key default true check (singleton),
  activated_at timestamptz not null default now(),
  previous_tiers jsonb not null,
  first_week date not null default date_trunc('week', now() at time zone 'America/Chicago')::date
);
-- Keep the exact launch boundary on retries. A pre-launch monthly tier can
-- still upgrade later, but the original portion will never be paid.
select pg_advisory_xact_lock(hashtext('trophy_publish'));
insert into public.trophy_point_program (singleton,previous_tiers)
  select true, coalesce(jsonb_object_agg(owner_key||'/'||achievement||'/'||period_start::text,
    coalesce((result->>'milestone')::int,0)), '{}'::jsonb)
  from public.trophy_award_events where owner_key<>'firm'
    and period_start>=date_trunc('quarter', now() at time zone 'America/Chicago')::date
  on conflict do nothing;

-- Each step is the additional value earned at that threshold. Rebuilding a week
-- can change an entitlement, but cannot duplicate it or rewrite a purchase.
create table if not exists public.trophy_point_credits (
  owner_key text not null check (owner_key <> 'firm'),
  achievement text not null,
  period_start date not null,
  step integer not null check (step >= 0),
  week_start date not null references public.trophy_weekly_snapshots(week_start),
  points integer not null check (points > 0),
  win_key text not null,
  primary key (owner_key, achievement, period_start, step)
);

create table if not exists public.trophy_store_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  description text not null default '' check (length(description) <= 240),
  price integer not null check (price between 1 and 1000000),
  listed boolean not null default false,
  created_by uuid not null,
  created_at timestamptz not null default now()
);
create table if not exists public.trophy_purchases (
  owner_key text not null check (owner_key <> 'firm'),
  request_id uuid not null,
  item_id uuid not null references public.trophy_store_items(id),
  item_name text not null,
  price integer not null check (price > 0),
  purchased_at timestamptz not null default now(),
  primary key (owner_key, request_id)
);

alter table public.trophy_point_program enable row level security;
alter table public.trophy_point_credits enable row level security;
alter table public.trophy_store_items enable row level security;
alter table public.trophy_purchases enable row level security;
revoke all on public.trophy_point_program,public.trophy_point_credits,public.trophy_store_items,public.trophy_purchases
  from public, anon, authenticated;
grant select on public.trophy_point_program to service_role;
grant select,insert,update,delete on public.trophy_point_credits to service_role;
grant select,insert,update on public.trophy_store_items to service_role;
grant select,insert on public.trophy_purchases to service_role;

-- Use the existing publication transaction and revision lock, including Slack's
-- off switch. An older client can never enable announcements by publishing points.
create or replace function public.trophy_publish_points(
  p_expected uuid, p_frames jsonb, p_progress jsonb, p_events jsonb, p_actor uuid,
  p_reason text, p_generation uuid, p_notifications jsonb, p_credits jsonb
) returns uuid language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  rev uuid;
begin
  if jsonb_typeof(p_credits) is distinct from 'array' then raise exception 'Missing point credits'; end if;
  if p_generation is null then
    rev := public.trophy_publish(p_expected,p_frames,p_progress,p_events,p_actor,p_reason);
  else
    rev := public.trophy_publish_with_slack(p_expected,p_frames,p_progress,p_events,p_actor,p_reason,p_generation,p_notifications);
  end if;
  -- A corrected old week keeps its original finalized_at. Neither that week,
  -- imports, shared trophies, nor a replay of any kind can fund a balance.
  with eligible as materialized (
    select c.* from jsonb_to_recordset(p_credits) c(owner_key text, achievement text, period_start date,
      step integer, week_start date, points integer, win_key text)
    join public.trophy_weekly_snapshots w on w.week_start=c.week_start and w.stage='final'
    join public.trophy_award_events e on (e.owner_key,e.achievement,e.period_start)=(c.owner_key,c.achievement,c.period_start)
    cross join public.trophy_point_program s
    where c.owner_key <> 'firm' and p_progress ? c.owner_key and c.week_start >= s.first_week
      and w.finalized_at >= s.activated_at and coalesce((w.snapshot->>'imported')::boolean,false)=false
      and c.step > coalesce((s.previous_tiers->>(c.owner_key||'/'||c.achievement||'/'||c.period_start::text))::int,-1)
  ), removed as (
    delete from public.trophy_point_credits old
    where p_progress ? old.owner_key and not exists (
      select 1 from eligible c where (c.owner_key,c.achievement,c.period_start,c.step)=
        (old.owner_key,old.achievement,old.period_start,old.step)
    )
  )
  insert into public.trophy_point_credits (owner_key,achievement,period_start,step,week_start,points,win_key)
    select owner_key,achievement,period_start,step,week_start,points,win_key from eligible
    on conflict (owner_key,achievement,period_start,step) do update set
      week_start=excluded.week_start,points=excluded.points,win_key=excluded.win_key
    where (trophy_point_credits.week_start,trophy_point_credits.points,trophy_point_credits.win_key)
      is distinct from (excluded.week_start,excluded.points,excluded.win_key);
  return rev;
end;
$$;

-- All purchase decisions are made under the publication lock using the catalog price.
-- The browser supplies a displayed price only to reject a stale confirmation.
create or replace function public.trophy_buy(
  p_owner text, p_item uuid, p_price integer, p_request uuid
) returns text language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  reward public.trophy_store_items%rowtype;
  bought uuid;
  balance bigint;
begin
  if p_owner is null or p_owner='firm' or p_request is null then return 'invalid'; end if;
  perform pg_advisory_xact_lock(hashtext('trophy_publish'));
  select item_id into bought from public.trophy_purchases where owner_key=p_owner and request_id=p_request;
  if found then return case when bought=p_item then 'purchased' else 'invalid' end; end if;
  select * into reward from public.trophy_store_items where id=p_item and listed for share;
  if not found or reward.price is distinct from p_price then return 'unavailable'; end if;
  select coalesce((select sum(points) from public.trophy_point_credits where owner_key=p_owner),0)
       - coalesce((select sum(price) from public.trophy_purchases where owner_key=p_owner),0) into balance;
  if balance < reward.price then return 'insufficient'; end if;
  insert into public.trophy_purchases(owner_key,request_id,item_id,item_name,price)
    values(p_owner,p_request,reward.id,reward.name,reward.price);
  return 'purchased';
end;
$$;

-- One consistent account snapshot, even if a redemption or a correction is in progress.
create or replace function public.trophy_bank(p_owner text, p_manage boolean)
returns jsonb language sql stable security invoker set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'firstWeek', (select first_week from public.trophy_point_program),
    'credits', coalesce((select jsonb_agg(jsonb_build_object('key',win_key,'week',week_start,'points',points)
      order by week_start desc,win_key) from (
        select win_key,week_start,sum(points) as points from public.trophy_point_credits
        where owner_key=p_owner group by win_key,week_start
      ) credits), '[]'::jsonb),
    'purchases', coalesce((select jsonb_agg(jsonb_build_object('id',request_id,'name',item_name,'price',price,
      'date',purchased_at) order by purchased_at desc) from public.trophy_purchases where owner_key=p_owner), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'price',price,'listed',listed,
      'description',description) order by price,name,id) from public.trophy_store_items where listed or p_manage), '[]'::jsonb)
  );
$$;

revoke all on function public.trophy_publish_points(uuid,jsonb,jsonb,jsonb,uuid,text,uuid,jsonb,jsonb),
  public.trophy_buy(text,uuid,integer,uuid), public.trophy_bank(text,boolean) from public, anon, authenticated;
grant execute on function public.trophy_publish_points(uuid,jsonb,jsonb,jsonb,uuid,text,uuid,jsonb,jsonb),
  public.trophy_buy(text,uuid,integer,uuid), public.trophy_bank(text,boolean) to service_role;
notify pgrst,'reload schema';
commit;
