-- Durable Weekly goal progress / board dismissals.
-- Keeps underlying Slack suggestions and deliverables; hides the candidate from UI.

create table if not exists public.performance_progress_dismissals (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null,
  candidate_id text not null,
  role text null check (role is null or role in ('attorney', 'paralegal')),
  case_id uuid null,
  docket_event_id text null,
  stage_suggestion_id text null,
  reason text null,
  dismissed_by uuid null,
  dismissed_at timestamptz not null default now(),
  unique (person_id, candidate_id)
);

comment on table public.performance_progress_dismissals is
  'Hides Weekly goal progress / synthetic board signals from the UI without deleting source rows.';

create index if not exists idx_performance_progress_dismissals_person
  on public.performance_progress_dismissals (person_id);

create index if not exists idx_performance_progress_dismissals_docket
  on public.performance_progress_dismissals (docket_event_id)
  where docket_event_id is not null;

alter table public.performance_progress_dismissals enable row level security;

drop policy if exists "performance_progress_dismissals_auth" on public.performance_progress_dismissals;
create policy "performance_progress_dismissals_auth" on public.performance_progress_dismissals
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.performance_progress_dismissals to authenticated;
