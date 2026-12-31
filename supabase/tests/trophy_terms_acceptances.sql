-- Run only on a disposable local database after 112.
begin;
set local role service_role;
do $test$
declare
  viewer uuid := gen_random_uuid();
  sample jsonb := '{"version":"1.0","agreement":"I agree","sections":[{"title":"Test","text":"First version"}]}';
begin
  if has_table_privilege('authenticated','public.trophy_terms_acceptances','select')
    or has_table_privilege('anon','public.trophy_terms_acceptances','insert')
    or has_table_privilege('service_role','public.trophy_terms_acceptances','update,delete')
    then raise exception 'Unexpected agreement permissions'; end if;
  insert into public.trophy_terms_acceptances(user_id,display_name,email,terms_version,terms_snapshot)
    values(viewer,'Jamie','jamie@example.test','1.0',sample) on conflict(user_id) do nothing;
  insert into public.trophy_terms_acceptances(user_id,display_name,email,terms_version,terms_snapshot)
    values(viewer,'Changed','changed@example.test','2.0',jsonb_set(sample,'{version}','"2.0"'))
    on conflict(user_id) do nothing;
  if (select count(*) from public.trophy_terms_acceptances where user_id=viewer)<>1
    or not exists (select 1 from public.trophy_terms_acceptances where user_id=viewer and display_name='Jamie'
      and email='jamie@example.test' and terms_version='1.0' and terms_snapshot=sample and accepted_at=now())
    then raise exception 'A retry must preserve the original agreement'; end if;
end;
$test$;
rollback;
