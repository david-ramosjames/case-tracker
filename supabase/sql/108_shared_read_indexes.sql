-- Settlement scope checks look up results by tracker row. The table already
-- indexes case_id; this keeps the same lookup from scanning every result row.
create index if not exists idx_case_tracker_results_tracker_entry_id
  on public.case_tracker_results (tracker_entry_id)
  where tracker_entry_id is not null;
