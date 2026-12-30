-- Disposable local database only, after 111. Run with the Trophy Room tables empty.
-- No source data is needed. Roll back even on success.
begin;
set local role service_role;
do $test$
declare
  monday date := date_trunc('week',now() at time zone 'America/Chicago')::date;
  employee text := gen_random_uuid()::text;
  reward uuid := gen_random_uuid();
  receipt uuid := gen_random_uuid();
  achievement text := 'paralegal-run-demand_sent';
  revision uuid;
  snapshot jsonb := jsonb_build_object('start',monday,'stage','final','capturedAt',now(),
    'firm','{"values":{"demand_sent":2}}'::jsonb,'staff',jsonb_build_object(employee,
    '{"week":{"values":{"demand_sent":2}}}'::jsonb));
  corrected jsonb := jsonb_set(jsonb_set(snapshot,array['staff',employee,'week','values','demand_sent'],'1'),
    '{firm,values,demand_sent}','1');
  shelves jsonb := jsonb_build_object('firm',jsonb_build_object('currentWeek',monday,'firm','[]'::jsonb),
    employee,jsonb_build_object('personal',jsonb_build_array(jsonb_build_object('def',jsonb_build_object('id',achievement)))));
  wins jsonb := jsonb_build_array(jsonb_build_object('owner_key',employee,'achievement',achievement,
    'period_start',monday,'result',jsonb_build_object('start',monday,'value',2,'target',2)));
  credits jsonb := jsonb_build_array(jsonb_build_object('owner_key',employee,'achievement',achievement,
    'period_start',monday,'week_start',monday,'points',100,'step',0,'win_key',achievement||'/'||monday||'/0'));
  inputs jsonb := jsonb_build_object(monday,jsonb_build_object('stamp','{}'::jsonb,
    'scopes',jsonb_build_array('demand_sent:'||employee,'demand_sent:firm')));
  bank jsonb;
  step integer;
begin
  if exists(select 1 from public.trophy_progress) or exists(select 1 from public.trophy_weekly_snapshots) then
    raise exception 'Use a disposable local database with no published weeks';
  end if;
  revision := public.trophy_reconcile_publish(null,jsonb_build_array(snapshot),shelves,wins,
    null,null,null,'[]',credits,'{}','{}');
  insert into public.trophy_store_items(id,name,price,listed,created_by)
    values(reward,'Test reward',80,true,gen_random_uuid());
  if public.trophy_buy(employee,reward,80,receipt)<>'purchased' then raise exception 'Purchase failed'; end if;

  for step in 1..2 loop
    revision := public.trophy_reconcile_publish(revision,jsonb_build_array(corrected),shelves,'[]',
      null,'Demand removed',null,'[]','[]',inputs,jsonb_build_object(employee,'Demands 2 to 1'));
  end loop;
  bank := public.trophy_bank(employee,false);
  if bank->'credits'<>'[]'::jsonb or jsonb_array_length(bank->'purchases')<>1
    or exists(select 1 from public.trophy_award_events where owner_key=employee)
    or (select count(*) from public.trophy_redemption_reviews where owner_key=employee
      and points_reversed=100 and balance_after=-80 and purchase_ids=array[receipt] and reviewed_at is null)<>1
    then raise exception 'Reversal, purchase or review mismatch'; end if;

  for step in 1..2 loop
    revision := public.trophy_reconcile_publish(revision,jsonb_build_array(snapshot),shelves,wins,
      null,'Demand restored',null,'[]',credits,inputs,jsonb_build_object(employee,'Demands 1 to 2'));
  end loop;
  bank := public.trophy_bank(employee,false);
  if jsonb_array_length(bank->'credits')<>1 or (bank#>>'{credits,0,points}')::int<>100
    or (select count(*) from public.trophy_award_events where owner_key=employee)<>1
    or (bank#>>'{purchases,0,price}')::int<>80 or jsonb_array_length(bank->'adjustments')<>2
    or (select count(*) from public.trophy_redemption_reviews where owner_key=employee)<>1
    or (select array_agg(points_delta order by id) from public.trophy_reward_journal
      where owner_key=employee and entry_type='points') is distinct from array[100,-100,100]
    or (select count(*) from public.trophy_reward_journal where owner_key=employee
      and action='reversed' and reason like '%Demands 2 to 1%')<>2
    or (select count(*) from public.trophy_reward_journal where owner_key=employee and action='restored')<>2
    or (select count(*) from public.trophy_corrections where source='case_tracker')<>2
    then raise exception 'Restoration, history or idempotency mismatch'; end if;
  if (public.trophy_bank(gen_random_uuid()::text,false)->'adjustments')<>'[]'::jsonb then
    raise exception 'Someone else can read these adjustments';
  end if;
  update public.trophy_redemption_reviews set reviewed_by=gen_random_uuid(), reviewed_at=now(), review_note='Receipt verified'
    where owner_key=employee and reviewed_at is null;
  if not found or bank is distinct from public.trophy_bank(employee,false) then
    raise exception 'Review should leave balance and receipt intact';
  end if;
end;
$test$;
rollback;
