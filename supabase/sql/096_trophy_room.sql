-- Trophy room: admin week awards, hygiene snapshots, Quo weekly facts.
-- Additive only. Does not alter cases, contacts, or performance_* tables.

create table if not exists public.trophy_week_spotlights (
  week_start date primary key,
  contact_id uuid not null,
  note text null,
  assigned_by uuid null,
  assigned_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.trophy_week_spotlights is
  'Bud Light Spotlight: one chosen staff contact for each Monday week_start.';

create table if not exists public.trophy_five_star_reviews (
  id uuid primary key default gen_random_uuid(),
  week_start date not null,
  case_id uuid null,
  case_number text not null,
  client_name_snapshot text null,
  reviewed_on date null,
  note text null,
  assigned_by uuid null,
  assigned_at timestamptz not null default now()
);

create unique index if not exists trophy_five_star_reviews_week_case
  on public.trophy_five_star_reviews (week_start, case_number);

create index if not exists trophy_five_star_reviews_week
  on public.trophy_five_star_reviews (week_start);

comment on table public.trophy_five_star_reviews is
  'Admin-logged 5-star Google reviews. Credit goes to staff on the case at assign time.';

create table if not exists public.trophy_hygiene_week_snapshots (
  week_start date not null,
  contact_id uuid not null,
  no_over_30 boolean not null default false,
  no_negative_sentiment boolean not null default false,
  no_needs_response boolean not null default false,
  over_30_count integer not null default 0,
  negative_count integer not null default 0,
  needs_response_count integer not null default 0,
  frozen_at timestamptz not null default now(),
  primary key (week_start, contact_id)
);

comment on table public.trophy_hygiene_week_snapshots is
  'Monday-week board hygiene frozen at week close (or backfilled from live history).';

create table if not exists public.trophy_quo_week_facts (
  week_start date not null,
  contact_id uuid not null,
  calls_answered integer not null default 0,
  texts_sent integer not null default 0,
  days_available_missed_over_5 integer not null default 0,
  source text not null default 'quo-reporting',
  updated_at timestamptz not null default now(),
  primary key (week_start, contact_id)
);

comment on table public.trophy_quo_week_facts is
  'Weekly Quo phone/SMS facts per staff contact. Filled by quo-reporting or Case Tracker cron.';

create table if not exists public.trophy_intake_week_facts (
  week_start date not null,
  contact_id uuid not null,
  signed_cases integer not null default 0,
  source text not null default 'intake-manager',
  updated_at timestamptz not null default now(),
  primary key (week_start, contact_id)
);

comment on table public.trophy_intake_week_facts is
  'Signed cases credited to intake_by (consultation → intake line) per week.';

alter table public.trophy_week_spotlights enable row level security;
alter table public.trophy_five_star_reviews enable row level security;
alter table public.trophy_hygiene_week_snapshots enable row level security;
alter table public.trophy_quo_week_facts enable row level security;
alter table public.trophy_intake_week_facts enable row level security;

drop policy if exists "trophy_week_spotlights_auth" on public.trophy_week_spotlights;
create policy "trophy_week_spotlights_auth" on public.trophy_week_spotlights
  for all to authenticated using (true) with check (true);

drop policy if exists "trophy_five_star_reviews_auth" on public.trophy_five_star_reviews;
create policy "trophy_five_star_reviews_auth" on public.trophy_five_star_reviews
  for all to authenticated using (true) with check (true);

drop policy if exists "trophy_hygiene_week_snapshots_auth" on public.trophy_hygiene_week_snapshots;
create policy "trophy_hygiene_week_snapshots_auth" on public.trophy_hygiene_week_snapshots
  for all to authenticated using (true) with check (true);

drop policy if exists "trophy_quo_week_facts_auth" on public.trophy_quo_week_facts;
create policy "trophy_quo_week_facts_auth" on public.trophy_quo_week_facts
  for all to authenticated using (true) with check (true);

drop policy if exists "trophy_intake_week_facts_auth" on public.trophy_intake_week_facts;
create policy "trophy_intake_week_facts_auth" on public.trophy_intake_week_facts
  for all to authenticated using (true) with check (true);

notify pgrst, 'reload schema';
