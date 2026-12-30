-- Trophy Room only. This migration never flips the announcements switch.
begin;

-- A production-only, read-only Slack check reports readiness without a test message.
alter table public.trophy_slack_settings add column if not exists delivery_check jsonb;

-- Cheap wake-up check for the existing publisher. Snapshot the key *before* reading
-- sources, so an edit during a refresh causes another pass. Nothing is installed on
-- the source tables. Only a digest leaves the database, never names or case data.
create or replace function public.trophy_activity_check(p_current date, p_since date, p_today date)
returns jsonb language sql stable security invoker set search_path = public, pg_temp as $$
  with inputs as (
    select md5(concat_ws('|', p_current, p_since, p_today,
      (select string_agg(concat_ws(':',id,updated_at,completed_at,assignee_user_id,attorney_user_id,deliverable_type),',' order by id)
         from public.performance_deliverables
        where workflow_status='done' and completed_at>=p_since::timestamp at time zone 'UTC'
          and completed_at<(p_current+7)::timestamp at time zone 'UTC'),
      (select string_agg(concat_ws(':',id,date_signed,signed_at,intake_by,case_id,case_number,caller_class,test),',' order by id)
         from public.leads where date_signed>=p_since or (date_signed is null and signed_at>=p_since::timestamp at time zone 'UTC')),
      (select string_agg(concat_ws(':',id,settlement_date,disburse_date,attorney_fees,check_disbursed_at),',' order by id)
         from public.case_tracker_results where settlement_date>=p_since or disburse_date>=p_since),
      (select string_agg(concat_ws(':',id,settlement_date,disburse_date,weight),',' order by id)
         from public.case_tracker_disbursements where settlement_date>=p_since or disburse_date>=p_since),
      (select string_agg(concat_ws(':',id,case_id,case_stage,date_signed_override),',' order by id)
         from public.case_tracker_entries),
      (select string_agg(concat_ws(':',id,created_at,status),',' order by id) from public.cases),
      (select string_agg(concat_ws(':',id,assigned_at),',' order by id) from public.trophy_five_star_reviews where week_start>=p_since)
    )) as token
  )
  select jsonb_build_object('token',token,
    'changed', token is distinct from (select snapshot->>'activityKey' from public.trophy_weekly_snapshots where week_start=p_current),
    'retry', exists (select 1 from public.trophy_slack_outbox q join public.trophy_slack_settings s using(generation)
                     where s.enabled and q.state='pending' and q.created_at>=now()-interval '5 minutes'),
    'checkSlack', exists (select 1 from public.trophy_slack_settings where delivery_check is null
                     or (delivery_check->>'checkedAt')::timestamptz < now()-interval '1 day'))
  from inputs;
$$;
revoke all on function public.trophy_activity_check(date,date,date) from public,anon,authenticated;
grant execute on function public.trophy_activity_check(date,date,date) to service_role;

-- Preserve 107's atomic revision lock, activation boundary and idempotent point
-- keys. Only explicitly identified live results may pay before finalization.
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
  -- A reopened Done item or corrected count can invalidate a live win. Remove
  -- only those missing live results. Never delete older finalized history here.
  delete from public.trophy_award_events a
    where a.result @> '{"live":true}' and p_progress ? a.owner_key
      and not exists (select 1 from jsonb_to_recordset(p_events)
        e(owner_key text,achievement text,period_start date)
        where (e.owner_key,e.achievement,e.period_start)=(a.owner_key,a.achievement,a.period_start));

  with eligible as materialized (
    select c.* from jsonb_to_recordset(p_credits) c(owner_key text, achievement text, period_start date,
      step integer, week_start date, points integer, win_key text)
    join public.trophy_weekly_snapshots w on w.week_start=c.week_start
    join public.trophy_award_events e on (e.owner_key,e.achievement,e.period_start)=(c.owner_key,c.achievement,c.period_start)
    cross join public.trophy_point_program s
    where c.owner_key <> 'firm' and p_progress ? c.owner_key and c.week_start >= s.first_week
      and coalesce((w.snapshot->>'imported')::boolean,false)=false
      and ((w.stage='final' and w.finalized_at >= s.activated_at)
        or (w.stage in ('current','review','sealed') and e.result @> '{"live":true}'
          and c.week_start in ((p_progress->'firm'->>'currentWeek')::date,(p_progress->'firm'->>'prior')::date)
          and c.achievement ~ '^(attorney|paralegal|legal_assistant|intake)-(run|best|week|month)-(settlement|disbursement|signed|reviews|demand_sent|lawsuit_filed|discovery_responses|lit_event_scheduled|lit_completed_combined)$'))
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

revoke all on function public.trophy_publish_points(uuid,jsonb,jsonb,jsonb,uuid,text,uuid,jsonb,jsonb)
  from public,anon,authenticated;
grant execute on function public.trophy_publish_points(uuid,jsonb,jsonb,jsonb,uuid,text,uuid,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
