-- One complete Yesterday Call Stats report per Chicago day, from Quo Reporting.
-- Existing weekly facts and all published Trophy Room snapshots stay untouched.
begin;

create table if not exists public.trophy_quo_daily_reports (
  firm_id text not null check (firm_id = 'ramosjames'),
  report_day date not null,
  report_window text not null check (report_window = 'prior_day'),
  reported_at timestamptz not null,
  availability_complete boolean not null,
  staff jsonb not null check (jsonb_typeof(staff) = 'array'),
  primary key (firm_id, report_day),
  check (report_day < (reported_at at time zone 'America/Chicago')::date)
);

comment on table public.trophy_quo_daily_reports is
  'Final By User figures only. A resend replaces the whole day. No client data or email bodies.';

alter table public.trophy_quo_daily_reports enable row level security;
revoke all on public.trophy_quo_daily_reports from public, anon, authenticated, service_role;
grant select, insert, update on public.trophy_quo_daily_reports to service_role;

commit;
