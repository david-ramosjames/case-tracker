-- Disengage flow: require reason + written-notice confirmation before Disengaged.
alter table public.case_tracker_entries
  add column if not exists disengagement_reason text,
  add column if not exists disengagement_notice_confirmed_at timestamptz,
  add column if not exists disengagement_notice_confirmed_by uuid references public.contacts(id);

comment on column public.case_tracker_entries.disengagement_reason is
  'Required when stage is Disengaged (e.g. Client Unresponsive).';
comment on column public.case_tracker_entries.disengagement_notice_confirmed_at is
  'When staff affirmed written disengagement notice was actually sent (not merely drafted).';
comment on column public.case_tracker_entries.disengagement_notice_confirmed_by is
  'Contact who affirmed written disengagement notice was sent.';
