-- Show full attorney names in DocketFlow, Case Tracker, and the other apps
-- that read public.contacts. Keep the older short names matchable in app code.
update public.contacts
set name = 'Erin Hamilton'
where id = '8387bf99-0b0e-48d4-89c3-ecf03034bbd0'
  and name = 'Erin';

update public.contacts
set name = 'Michael Tucker'
where id = '9bb43266-60f9-4070-b29f-ae07d946c8a8'
  and name = 'Mike';

update public.case_tracker_entries
set attorney_name = 'Erin Hamilton'
where attorney_contact_id = '8387bf99-0b0e-48d4-89c3-ecf03034bbd0'
  and attorney_name = 'Erin';

update public.case_tracker_entries
set attorney_name = 'Michael Tucker'
where attorney_contact_id = '9bb43266-60f9-4070-b29f-ae07d946c8a8'
  and attorney_name = 'Mike';

update public.attorney_goals
set attorney_name = 'Erin Hamilton'
where attorney_name = 'Erin';

update public.attorney_goals
set attorney_name = 'Michael Tucker'
where attorney_name = 'Mike';

update public.case_needs_response
set attorney_name = 'Michael Tucker'
where attorney_name = 'Mike Tucker';
