-- Ledger of Case Tracker Slack reminder posts so cleanup can chat.delete by
-- stored channel+ts instead of scanning channel history.

begin;

create table if not exists public.slack_bot_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  case_id uuid,
  case_number text,
  channel_id text not null,
  message_ts text not null,
  posted_at timestamptz not null default now(),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint slack_bot_posts_kind_check check (
    kind in ('completeness', 'freshness', 'legacy', 'settled_undisbursed')
  ),
  constraint slack_bot_posts_channel_ts_unique unique (channel_id, message_ts)
);

create index if not exists idx_slack_bot_posts_stale
  on public.slack_bot_posts (posted_at)
  where deleted_at is null;

comment on table public.slack_bot_posts is
  'Case Tracker bot messages eligible for timed Slack cleanup (completeness/freshness reminders).';

alter table public.slack_bot_posts enable row level security;

drop policy if exists "slack_bot_posts_auth" on public.slack_bot_posts;
create policy "slack_bot_posts_auth" on public.slack_bot_posts
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.slack_bot_posts to authenticated;
grant select, insert, update, delete on public.slack_bot_posts to service_role;

commit;
