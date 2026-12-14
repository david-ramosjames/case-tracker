-- Remember DocketFlow HOLD events so a later edit off HOLD can date the completion.

create table if not exists public.performance_hold_event_releases (
  docket_event_id uuid primary key,
  case_id uuid null,
  first_seen_hold_at timestamptz not null default now(),
  released_at timestamptz null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_performance_hold_event_releases_case
  on public.performance_hold_event_releases (case_id);

alter table public.performance_hold_event_releases enable row level security;

drop policy if exists "performance_hold_event_releases_auth" on public.performance_hold_event_releases;
create policy "performance_hold_event_releases_auth" on public.performance_hold_event_releases
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.performance_hold_event_releases to authenticated;
