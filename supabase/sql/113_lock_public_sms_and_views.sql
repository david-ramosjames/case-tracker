-- Close the public API paths flagged by the security advisor.
-- Contact-gap SMS is service-role only. The intake and medical views must
-- honor the row security already on intakes and case_medical_records.
begin;

alter table public.sms_contact_gap_scripts enable row level security;
alter table public.sms_contact_gap_state enable row level security;

revoke all on public.sms_contact_gap_scripts from public, anon, authenticated;
revoke all on public.sms_contact_gap_state from public, anon, authenticated;

grant select, insert, update, delete on public.sms_contact_gap_scripts to service_role;
grant select, insert, update, delete on public.sms_contact_gap_state to service_role;

alter view public.intakes_flat set (security_invoker = true);
alter view public.medical_expenses set (security_invoker = true);

revoke all on public.intakes_flat from anon;
revoke all on public.medical_expenses from anon;

notify pgrst, 'reload schema';
commit;
