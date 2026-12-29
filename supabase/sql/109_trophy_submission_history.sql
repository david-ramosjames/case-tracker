-- Private, append-only history of manual Trophy Room submissions.
-- No review text, URLs, client names, leadership notes or case files.
begin;
set local lock_timeout = '5s';

create table if not exists public.trophy_submission_log (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('spotlight', 'review')),
  action text not null check (action in ('imported', 'submitted', 'updated', 'removed')),
  occurred_at timestamptz not null default clock_timestamp(),
  source_at timestamptz not null,
  actor_id uuid,
  week_start date not null,
  review_id uuid,
  reviewed_on date,
  case_number text,
  recipient_ids uuid[] not null,
  check ((kind = 'review') = (review_id is not null))
);
create index if not exists trophy_submission_log_recent on public.trophy_submission_log (occurred_at desc, id desc);
alter table public.trophy_submission_log enable row level security;
revoke all on public.trophy_submission_log from public, anon, authenticated, service_role;
grant select on public.trophy_submission_log to service_role;

-- The existing versioned review note freezes staff credit at submission time.
-- Plain or malformed legacy notes have no verified recipients.
create or replace function public.trophy_review_recipients(p_note text)
returns uuid[] language plpgsql immutable set search_path = '' as $$
declare
  prefix constant text := 'rjl-trophy-review/v1:';
begin
  if left(p_note, length(prefix)) is distinct from prefix then return '{}'; end if;
  return array(select distinct value::uuid from jsonb_array_elements_text(
    substr(p_note, length(prefix) + 1)::jsonb -> 'contactIds') where value is not null);
exception when data_exception then return '{}';
end $$;
revoke all on function public.trophy_review_recipients(text) from public, anon, authenticated;

create or replace function public.trophy_log_submission()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  entry jsonb;
  actor uuid;
  spotlight boolean := tg_table_name = 'trophy_week_spotlights';
begin
  if tg_op = 'DELETE' then
    entry := to_jsonb(old);
    -- Never attribute a removal to the original submitter.
    actor := nullif(current_setting('trophy.removed_by', true), '')::uuid;
  else
    entry := to_jsonb(new);
    actor := (entry->>'assigned_by')::uuid;
  end if;
  -- A direct signed-in write cannot choose another staff member as the actor.
  if auth.uid() is not null then
    select id into actor from public.contacts where lower(trim(email)) = lower(trim(auth.jwt()->>'email'))
      order by id limit 1;
  end if;
  insert into public.trophy_submission_log
    (kind, action, source_at, actor_id, week_start, review_id, reviewed_on, case_number, recipient_ids)
  values (
    case when spotlight then 'spotlight' else 'review' end,
    case tg_op when 'INSERT' then 'submitted' when 'UPDATE' then 'updated' else 'removed' end,
    (entry->>'assigned_at')::timestamptz, actor, (entry->>'week_start')::date,
    (entry->>'id')::uuid, (entry->>'reviewed_on')::date, entry->>'case_number',
    case when spotlight then array[(entry->>'contact_id')::uuid]
      else public.trophy_review_recipients(entry->>'note') end);
  return null;
end $$;
revoke all on function public.trophy_log_submission() from public, anon, authenticated;

-- Lock the two small manual-entry tables only while attaching triggers and
-- importing existing entries. Reapplying this migration must never duplicate them.
lock table public.trophy_week_spotlights, public.trophy_five_star_reviews in share row exclusive mode;
drop trigger if exists trophy_spotlight_history on public.trophy_week_spotlights;
create trigger trophy_spotlight_history after insert or update or delete on public.trophy_week_spotlights
  for each row execute function public.trophy_log_submission();
drop trigger if exists trophy_review_history on public.trophy_five_star_reviews;
create trigger trophy_review_history after insert or update or delete on public.trophy_five_star_reviews
  for each row execute function public.trophy_log_submission();

insert into public.trophy_submission_log (kind, action, occurred_at, source_at, actor_id, week_start, recipient_ids)
  select 'spotlight','imported',assigned_at,assigned_at,assigned_by,week_start,array[contact_id]
  from public.trophy_week_spotlights s where not exists
    (select 1 from public.trophy_submission_log h where h.kind='spotlight' and h.week_start=s.week_start);
insert into public.trophy_submission_log
    (kind, action, occurred_at, source_at, actor_id, week_start, review_id, reviewed_on, case_number, recipient_ids)
  select 'review','imported',assigned_at,assigned_at,assigned_by,week_start,id,reviewed_on,case_number,
    public.trophy_review_recipients(note)
  from public.trophy_five_star_reviews r where not exists
    (select 1 from public.trophy_submission_log h where h.review_id=r.id);

-- Pass the removing staff contact to the trigger in the same transaction.
create or replace function public.trophy_remove_submission(p_week date, p_review uuid, p_actor uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  if (p_week is null) = (p_review is null) then raise exception 'Select one submission'; end if;
  perform set_config('trophy.removed_by', coalesce(p_actor::text,''), true);
  if p_review is not null then
    delete from public.trophy_five_star_reviews where id = p_review;
  else
    delete from public.trophy_week_spotlights where week_start = p_week;
  end if;
  return found;
end $$;
revoke all on function public.trophy_remove_submission(date,uuid,uuid) from public, anon, authenticated;
grant execute on function public.trophy_remove_submission(date,uuid,uuid) to service_role;

-- Expose only a compact admin projection. A saved review is progress, not
-- necessarily a milestone. A live Spotlight must have a published award event.
create or replace view public.trophy_submission_history with (security_invoker = true) as
select h.id, h.kind, h.action, h.occurred_at, h.week_start, h.reviewed_on, h.case_number,
  actor.name as submitted_by,
  array(select coalesce(c.name, 'Former staff') from unnest(h.recipient_ids) person(id)
          left join public.contacts c on c.id=person.id order by c.name) as recipients,
  case
    when h.action='removed' then 'removed'
    when h.kind='spotlight' and s.week_start is null then 'superseded'
    when h.kind='review' and r.id is null then 'superseded'
    when w.stage is null or f.refreshed_at is null or f.refreshed_at < h.source_at then 'saved'
    when h.kind='spotlight' and w.stage='final' then
      case when w.snapshot #>> '{spotlight,contactId}' = s.contact_id::text and exists (
        select 1 from public.trophy_award_events e where e.owner_key=s.contact_id::text
          and e.achievement='paralegal-week-spotlight' and e.period_start=h.week_start
      ) then 'live' else 'check' end
    when h.kind='review' and (cardinality(h.recipient_ids)=0
      or (w.snapshot #>> '{firm,values,reviews}')::int is distinct from
        (select count(*) from public.trophy_five_star_reviews a where a.week_start=h.week_start)
      or exists (select 1 from unnest(h.recipient_ids) person(id)
        where coalesce((w.snapshot #>> array['staff',person.id::text,'week','values','reviews'])::int,0) < 1)
    ) then 'check'
    when w.stage='final' then 'counted'
    when w.stage='current' then 'open'
    else 'pending'
  end as status
from public.trophy_submission_log h
left join public.contacts actor on actor.id=h.actor_id
left join public.trophy_week_spotlights s on h.kind='spotlight' and s.week_start=h.week_start and s.assigned_at=h.source_at
left join public.trophy_five_star_reviews r on r.id=h.review_id and r.assigned_at=h.source_at
left join public.trophy_weekly_snapshots w on w.week_start=h.week_start
left join public.trophy_progress f on f.owner_key='firm';

revoke all on public.trophy_submission_history from public, anon, authenticated;
grant select on public.trophy_submission_history to service_role;
notify pgrst, 'reload schema';
commit;
