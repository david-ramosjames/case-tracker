begin;
-- Serialize concurrent recap retries and live inserts for the same case.
-- No backfill, updates to existing rows, stage changes or credit writes.
alter table public.case_tracker_stage_suggestions
  add column if not exists pulse_post_claimed_at timestamptz;

create or replace function public.tracker_pulse_guard() returns trigger
language plpgsql set search_path='' as $$
declare
  live boolean := new.metadata ? 'pulse_event';
  post text := substring(new.metadata->>'source_url' from '/archives/[A-Za-z0-9]+/p[0-9]+');
  discovery boolean := coalesce(new.metadata->>'performance_deliverable'='discovery_responses',false);
begin
  if new.case_id is null or new.source <> 'pulse' or
     not coalesce(live or new.metadata ? 'recap_key',false) then return new; end if;
  perform pg_advisory_xact_lock(hashtextextended('tracker-pulse:' || new.case_id::text, 0));
  if exists (
    select 1 from public.case_tracker_stage_suggestions s
    where s.case_id=new.case_id and s.source='pulse'
      and coalesce(s.metadata->>'performance_deliverable'='discovery_responses',false)=discovery
      and (discovery or s.suggested_stage=new.suggested_stage)
      -- Two distinct live events in one message remain independent.
      and not (live and s.metadata ? 'pulse_event')
      and ((post is not null and post=substring(s.metadata->>'source_url' from '/archives/[A-Za-z0-9]+/p[0-9]+'))
        or (new.metadata ? 'recap_key' and s.metadata->>'recap_key'=new.metadata->>'recap_key'))
  ) then return null; end if;
  return new;
end $$;
revoke all on function public.tracker_pulse_guard() from public,anon,authenticated;
create trigger tracker_pulse_guard before insert on public.case_tracker_stage_suggestions
  for each row when (new.source='pulse') execute function public.tracker_pulse_guard();
commit;
