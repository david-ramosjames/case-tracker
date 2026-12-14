-- Per-client Results workflow. Multi-claimant rows share a case, but release,
-- reductions, check, closing, plan, note, and expected disburse quarter stay independent.

begin;

alter table public.case_tracker_disbursements
  add column if not exists release_status text,
  add column if not exists reductions_status text,
  add column if not exists check_status text,
  add column if not exists closing_status text,
  add column if not exists disbursement_plan text,
  add column if not exists disbursement_status_note text,
  add column if not exists release_signed_at timestamptz,
  add column if not exists closing_signed_at timestamptz,
  add column if not exists check_deposited_at timestamptz,
  add column if not exists target_resolution_quarter text;

comment on column public.case_tracker_disbursements.release_status is
  'Results-tab release status for this client. Null means use the case-level result.';

commit;
