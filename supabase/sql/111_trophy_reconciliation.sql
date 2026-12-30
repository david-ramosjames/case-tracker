-- Trophy Room only. Apply after 110. No triggers, writes or schema changes on source tables.
begin;

-- One digest per reporting week, metric and recipient detects removals as well
-- as additions. Both sides of a move or reclassification change independently.
create table if not exists public.trophy_source_state (
  week_start date primary key,
  stamp jsonb not null
);
alter table public.trophy_source_state enable row level security;
revoke all on public.trophy_source_state from public,anon,authenticated;
grant select,insert,update on public.trophy_source_state to service_role;

create or replace function public.trophy_source_versions(p_current date)
returns table(week_start date,stamp jsonb) language sql stable security invoker
set search_path=public,pg_temp as $$
  with work as (
    select (d.completed_at at time zone 'UTC')::date as day,
      case when d.deliverable_type in ('deposition','mediation','hearing','hearing_trial') then 'lit_completed_combined'
        when d.deliverable_type='disengagement' then 'score' else d.deliverable_type end as metric,
      o.owner,md5(jsonb_build_array(d.id,d.case_id,d.deliverable_type,d.completed_at,d.assignee_user_id,
        d.attorney_user_id,d.client_name_snapshot,d.identity_key,d.identity_label,d.document_label,d.hearing_type)::text) as token
    from public.performance_deliverables d
    cross join lateral (select distinct unnest(array[d.assignee_user_id::text,d.attorney_user_id::text,'firm']) as owner) o
    where d.workflow_status='done' and d.completed_at>='2026-01-01' and o.owner is not null
      and d.deliverable_type in ('demand_sent','lawsuit_filed','discovery_responses','lit_event_scheduled',
        'deposition','mediation','hearing','hearing_trial','settlement','disbursement','disengagement')
    union all
    select p.week_start,'card',o.owner,
      md5(jsonb_build_array(p.id,p.paralegal_contact_id,p.attorney_contact_id,m.metric_key,m.actual_value)::text)
      from public.performance_week_pairs p join public.performance_week_pair_metrics m on m.week_pair_id=p.id
      cross join lateral (select distinct unnest(array[p.paralegal_contact_id::text,p.attorney_contact_id::text]) as owner) o
      where p.week_start>='2026-01-05' and o.owner is not null
    union all
    select coalesce(l.date_signed,(l.signed_at at time zone 'America/Chicago')::date),'signed','staff',
      md5(jsonb_build_array(l.id,l.case_id,l.case_number,l.intake_by,l.date_signed,l.signed_at,l.caller_class,l.test,l.phone,l.phone_e164)::text)
      from public.leads l where l.date_signed is not null or l.signed_at is not null
    union all
    select d.day,d.metric,'firm',md5(jsonb_build_array(r.id,r.case_id,d.day,r.attorney_fees,r.check_disbursed_at,t.case_stage,c.client_name)::text)
      from public.case_tracker_results r left join public.case_tracker_entries t on t.id=r.tracker_entry_id
      left join public.cases c on c.id=r.case_id
      cross join lateral (values (r.settlement_date,'settlement'),(r.disburse_date,'disbursement')) d(day,metric)
      where d.day is not null
    union all
    select d.day,d.metric,'firm',md5(jsonb_build_array(r.id,r.case_id,d.day,r.weight,r.attorney_fees,t.case_stage,c.client_name)::text)
      from public.case_tracker_disbursements r left join public.case_tracker_entries t on t.id=r.tracker_entry_id
      left join public.cases c on c.id=r.case_id
      cross join lateral (values (r.settlement_date,'settlement'),(r.disburse_date,'disbursement')) d(day,metric)
      where d.day is not null
    union all
    -- A settlement date correction can also change a closing assistant's
    -- eligibility for a review in another week.
    select v.week_start,'closing_reviews','firm',md5(jsonb_build_array(v.id,s.id,s.settlement_date)::text)
      from public.trophy_five_star_reviews v join (
        select id,case_id,settlement_date from public.case_tracker_results
        union all select id,case_id,settlement_date from public.case_tracker_disbursements
      ) s on s.case_id=v.case_id where s.settlement_date is not null
    union all
    select (coalesce(t.date_signed_override,to_timestamp(c.created_at/1000.0)) at time zone 'UTC')::date,
      'signed','firm',md5(jsonb_build_array(c.id,c.status,t.id,t.case_stage,t.date_signed_override,c.created_at)::text)
      from public.cases c left join public.case_tracker_entries t on t.case_id=c.id
  ), tagged as (
    select date_trunc('week',day::timestamp)::date as monday,metric||':'||owner as scope,token
      from work where day>='2026-01-01' and day<p_current+7
    union all
    -- Cumulative firm calendar values also appear in later snapshots of that month/quarter.
    select w.week_start,metric||':calendar',token from work x join public.trophy_weekly_snapshots w
      on w.week_start>x.day and w.week_start<=p_current
      and w.week_start < case when metric='signed' then date_trunc('month',x.day::timestamp)+interval '1 month'
        else date_trunc('quarter',x.day::timestamp)+interval '3 months' end
      where owner='firm' and metric in ('signed','disbursement') and x.day>='2026-01-01'
  ), hashes as (
    select monday,scope,md5(string_agg(token,',' order by token)) as digest from tagged group by monday,scope
  )
  select w.week_start,coalesce(jsonb_object_agg(h.scope,h.digest) filter(where h.scope is not null),'{}'::jsonb)
    from public.trophy_weekly_snapshots w left join hashes h on h.monday=w.week_start
    where w.week_start between '2026-01-05' and p_current group by w.week_start;
$$;

-- Snapshot the starting state once. Installing the migration never rescores
-- unrelated historic imports, manually confirmed results or previous balances.
insert into public.trophy_source_state
  select * from public.trophy_source_versions(date_trunc('week',now() at time zone 'America/Chicago')::date)
  on conflict do nothing;

create or replace function public.trophy_source_changes(p_current date)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
  select coalesce(jsonb_object_agg(v.week_start,jsonb_build_object('stamp',v.stamp,'scopes',
    (select coalesce(jsonb_agg(k order by k),'[]'::jsonb)
      from jsonb_object_keys(v.stamp||coalesce(b.stamp,'{}'::jsonb)) k
      where v.stamp->k is distinct from b.stamp->k))), '{}'::jsonb)
    from public.trophy_source_versions(p_current) v left join public.trophy_source_state b using(week_start)
    join public.trophy_weekly_snapshots w using(week_start)
    where v.stamp is distinct from b.stamp and w.stage<>'sealed'
      and (w.stage='final' or w.week_start=p_current or w.week_start=p_current-7);
$$;
revoke all on function public.trophy_source_versions(date),public.trophy_source_changes(date) from public,anon,authenticated;
grant execute on function public.trophy_source_versions(date),public.trophy_source_changes(date) to service_role;

-- The existing credit and award tables are current projections used by bank,
-- store and shelves. The append-only journal preserves full credit transactions
-- (including step and original week) before any projection is replaced/removed.
create table if not exists public.trophy_reward_journal (
  id bigint generated always as identity primary key,
  batch uuid not null,
  occurred_at timestamptz not null default now(),
  actor uuid,
  owner_key text not null,
  achievement text not null,
  period_start date not null,
  entry_type text not null check(entry_type in ('award','points')),
  action text not null check(action in ('opening','earned','reversed','restored','adjusted')),
  before_entry jsonb,
  after_entry jsonb,
  points_delta integer not null,
  reason text not null
);
create index if not exists trophy_reward_journal_lookup on public.trophy_reward_journal(owner_key,achievement,period_start,entry_type);
create index if not exists trophy_reward_journal_batch on public.trophy_reward_journal(batch,owner_key);
create table if not exists public.trophy_redemption_reviews (
  id uuid primary key default gen_random_uuid(),
  batch uuid not null,
  owner_key text not null,
  created_at timestamptz not null default now(),
  points_reversed integer not null check(points_reversed>0),
  balance_after bigint not null,
  purchase_ids uuid[] not null,
  reviewed_at timestamptz, reviewed_by uuid, review_note text,
  unique(batch,owner_key),
  check ((reviewed_at is null and reviewed_by is null and review_note is null)
    or (reviewed_at is not null and reviewed_by is not null and review_note is not null
        and length(trim(review_note)) between 1 and 500))
);
alter table public.trophy_reward_journal enable row level security;
alter table public.trophy_redemption_reviews enable row level security;
revoke all on public.trophy_reward_journal, public.trophy_redemption_reviews from public,anon,authenticated,service_role;
grant select on public.trophy_reward_journal to service_role;
grant select,insert on public.trophy_redemption_reviews to service_role;
grant update(reviewed_at,reviewed_by,review_note) on public.trophy_redemption_reviews to service_role;

select pg_advisory_xact_lock(hashtext('trophy_publish'));
insert into public.trophy_reward_journal
  (batch,owner_key,achievement,period_start,entry_type,action,after_entry,points_delta,reason)
select gen_random_uuid(),c.owner_key,c.achievement,c.period_start,'points','opening',to_jsonb(c),c.points,
  'Balance carried forward when reconciliation history began'
  from public.trophy_point_credits c
  where not exists (select 1 from public.trophy_reward_journal j
    where (j.owner_key,j.achievement,j.period_start,j.entry_type)=(c.owner_key,c.achievement,c.period_start,'points')
      and coalesce(j.after_entry,j.before_entry)->>'step'=c.step::text);

-- Only the database trigger can insert journal entries. Exclude leadership
-- notes and customer details. No direct update/delete grant to the app.
create or replace function public.trophy_log_result()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp as $$
declare
  is_credit boolean := tg_table_name='trophy_point_credits';
  kind text := case when is_credit then 'points' else 'award' end;
  prev jsonb := case when tg_op<>'INSERT' then to_jsonb(old) end;
  curr jsonb := case when tg_op<>'DELETE' then to_jsonb(new) end;
  entry jsonb := coalesce(curr,prev);
  who text := entry->>'owner_key';
  award text := entry->>'achievement';
  period date := (entry->>'period_start')::date;
  delta integer := coalesce((curr->>'points')::int,0)-coalesce((prev->>'points')::int,0);
  event text;
  ctx jsonb := coalesce(nullif(current_setting('trophy.audit',true),'')::jsonb,'{}'::jsonb);
  why text;
begin
  if not is_credit then
    prev := (prev->'result')-'note'-'holder'-'live';
    curr := (curr->'result')-'note'-'holder'-'live';
  end if;
  if prev is not distinct from curr then return null; end if;
  if curr is null or delta<0 or (not is_credit and coalesce((prev->>'milestone')::int,0)>
      coalesce((curr->>'milestone')::int,0)) then event:='reversed';
  elsif prev is not null and delta=0 and (is_credit or curr->'milestone' is not distinct from prev->'milestone')
    then event:='adjusted';
  elsif exists (select 1 from public.trophy_reward_journal j
      where (j.owner_key,j.achievement,j.period_start,j.entry_type)=(who,award,period,kind)
        and j.action='reversed' and (not is_credit or j.before_entry->>'step'=entry->>'step')) then event:='restored';
  elsif prev is null then event:='earned';
  else event:='adjusted'; end if;
  why := coalesce(nullif(ctx->>'reason',''),'Trophy Room publication');
  if ctx->'causes' ? who then why:=why||' · '||(ctx->'causes'->>who);
  elsif event in ('reversed','restored') then
    why:=why||' · Eligibility, ranking or qualifying total changed for '||award||' ('||period::text||')';
  end if;
  insert into public.trophy_reward_journal(batch,actor,owner_key,achievement,period_start,entry_type,
      action,before_entry,after_entry,points_delta,reason)
    values(coalesce((ctx->>'batch')::uuid,gen_random_uuid()),(ctx->>'actor')::uuid,who,award,period,kind,
      event,prev,curr,delta,why);
  return null;
end;
$$;
revoke all on function public.trophy_log_result() from public,anon,authenticated,service_role;
drop trigger if exists trophy_credit_history on public.trophy_point_credits;
create trigger trophy_credit_history after insert or update or delete on public.trophy_point_credits
  for each row execute function public.trophy_log_result();
drop trigger if exists trophy_award_history on public.trophy_award_events;
create trigger trophy_award_history after insert or update or delete on public.trophy_award_events
  for each row execute function public.trophy_log_result();

-- Automatic corrections use a distinct source, never an invented administrator ID.
alter table public.trophy_corrections add column if not exists source text not null default 'admin';
alter table public.trophy_corrections alter column changed_by drop not null;
alter table public.trophy_corrections drop constraint if exists trophy_correction_actor;
alter table public.trophy_corrections add constraint trophy_correction_actor check (
  (source='admin' and changed_by is not null) or (source='case_tracker' and changed_by is null));

create or replace function public.trophy_reconcile_publish(
  p_expected uuid,p_frames jsonb,p_progress jsonb,p_events jsonb,p_actor uuid,p_reason text,
  p_generation uuid,p_notifications jsonb,p_credits jsonb,p_sources jsonb,p_causes jsonb
) returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  batch_id uuid:=gen_random_uuid();
  item jsonb;
  original jsonb;
  previous_awards jsonb;
  monday date;
  rev uuid;
  reason_text text:=coalesce(nullif(btrim(p_reason),''),'Case Tracker activity updated');
begin
  perform pg_advisory_xact_lock(hashtext('trophy_publish'));
  if (select revision from public.trophy_progress where owner_key='firm') is distinct from p_expected then
    raise exception 'Trophy Room was refreshed concurrently' using errcode='40001';
  end if;
  if jsonb_typeof(p_sources) is distinct from 'object' or jsonb_typeof(p_causes) is distinct from 'object'
    or jsonb_typeof(p_events) is distinct from 'array' then raise exception 'Missing reconciliation input'; end if;
  perform set_config('trophy.audit',jsonb_build_object('batch',batch_id,'actor',p_actor,
    'reason',reason_text,'causes',p_causes)::text,true);

  -- Only rechecked, already-final weeks can take this path. Sealed results
  -- still pass unchanged through the regular Monday publication function.
  if p_actor is null then
    for item in select value from jsonb_array_elements(p_frames) loop
      monday:=(item->>'start')::date;
      select snapshot into original from public.trophy_weekly_snapshots where week_start=monday and stage='final' for update;
      if not found or original is not distinct from item then continue; end if;
      if item->>'stage'<>'final' or coalesce(jsonb_array_length(p_sources->(monday::text)->'scopes'),0)=0
        or ((item->'firm')-'values') is distinct from ((original->'firm')-'values')
        or exists (select 1 from jsonb_each(item->'staff') a full join jsonb_each(original->'staff') b using(key)
          where (a.value - 'leads' #- '{week,values}' #- '{week,attorney}') is distinct from
                (b.value - 'leads' #- '{week,values}' #- '{week,attorney}'))
        or (item - array['firm','staff','months','quarters','closingReviews']) is distinct from
           (original - array['firm','staff','months','quarters','closingReviews'])
        then raise exception 'Unverified change to final results'; end if;
      insert into public.trophy_corrections(week_start,reason,before_snapshot,after_snapshot,source)
        values(monday,reason_text,original,item,'case_tracker');
      update public.trophy_weekly_snapshots set snapshot=item where week_start=monday;
    end loop;
  end if;

  -- A former role can drop out of the shelf when its last win is removed.
  -- Remember only visible keys, never use an unrestricted historical delete.
  if p_sources<>'{}'::jsonb or p_actor is not null then
    select jsonb_agg(jsonb_build_object('owner_key',o.owner_key,'achievement',s->'def'->>'id'))
      into previous_awards from public.trophy_progress o
      cross join lateral jsonb_array_elements(coalesce(o.payload->'personal',o.payload->'firm')) s
      where p_progress ? o.owner_key and o.revision=p_expected;
  end if;
  rev:=public.trophy_publish_points(p_expected,p_frames,p_progress,p_events,p_actor,p_reason,
    p_generation,p_notifications,p_credits);

  -- A closed source change can retract a later record, streak or monthly
  -- milestone even when the later snapshot itself did not need to change.
  if p_sources<>'{}'::jsonb or p_actor is not null then
    with desired as materialized (
      select owner_key,achievement,period_start from jsonb_to_recordset(p_events)
        e(owner_key text,achievement text,period_start date)
    ), rebuilt as (
      select o.key as owner_key,s->'def'->>'id' as achievement from jsonb_each(p_progress) o
      cross join lateral jsonb_array_elements(coalesce(o.value->'personal',o.value->'firm')) s
      union
      select owner_key,achievement from jsonb_to_recordset(previous_awards) a(owner_key text,achievement text)
    )
    delete from public.trophy_award_events a using rebuilt r
      where a.period_start>='2026-01-01' and (a.owner_key,a.achievement)=(r.owner_key,r.achievement)
        and not exists(select 1 from desired e where (a.owner_key,a.achievement,a.period_start)=
            (e.owner_key,e.achievement,e.period_start));
  end if;

  -- Save exactly the versions read BEFORE the source collection. Changes that
  -- arrive during a refresh wake the next run. Failed publications roll back.
  insert into public.trophy_source_state(week_start,stamp)
    select k::date,v->'stamp' from jsonb_each(p_sources) as input(k,v)
    on conflict(week_start) do update set stamp=excluded.stamp;

  -- A reversal affecting a balance with purchases is a review task. Keep every
  -- receipt, fulfillment and balance adjustment independent of the review.
  insert into public.trophy_redemption_reviews(batch,owner_key,points_reversed,balance_after,purchase_ids)
    select batch_id,d.owner_key,-d.delta,
      (select coalesce(sum(c.points),0) from public.trophy_point_credits c where c.owner_key=d.owner_key)-sum(p.price),
      array_agg(p.request_id order by p.purchased_at)
    from (select owner_key,sum(points_delta)::integer delta from public.trophy_reward_journal
          where batch=batch_id and entry_type='points' and points_delta<0 group by owner_key) d
    join public.trophy_purchases p on p.owner_key=d.owner_key group by d.owner_key,d.delta
    on conflict do nothing;
  perform set_config('trophy.audit','',true);
  return rev;
end;
$$;
revoke all on function public.trophy_reconcile_publish(uuid,jsonb,jsonb,jsonb,uuid,text,uuid,jsonb,jsonb,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.trophy_reconcile_publish(uuid,jsonb,jsonb,jsonb,uuid,text,uuid,jsonb,jsonb,jsonb,jsonb)
  to service_role;
-- Extend the existing single-snapshot account response. No admin notes, actor
-- IDs or correction details about another person are exposed to an employee.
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
    'adjustments', coalesce((select jsonb_agg(jsonb_build_object('id',id,'date',occurred_at,
      'achievement',achievement,'period',period_start,'delta',points_delta) order by id desc)
      from (select id,occurred_at,achievement,period_start,points_delta from public.trophy_reward_journal
        where owner_key=p_owner and entry_type='points' and action in ('reversed','restored','adjusted')
          and points_delta<>0 order by id desc limit 10) changes), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'price',price,'listed',listed,
      'description',description) order by price,name,id) from public.trophy_store_items where listed or p_manage), '[]'::jsonb)
  );
$$;
revoke all on function public.trophy_bank(text,boolean) from public,anon,authenticated;
grant execute on function public.trophy_bank(text,boolean) to service_role;
notify pgrst,'reload schema';
commit;
