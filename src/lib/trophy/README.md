# Trophy Room operations

The feature uses the existing Case Tracker accounts, staff directory, targets and reporting weeks. No Case Tracker, DocketFlow, Quo or Intake Manager tables are modified.

## One-time setup

1. Apply `supabase/sql/099_trophy_room_history.sql` to the shared Supabase project after `096_trophy_room.sql`. The new tables and publication function are server-only.
2. Provide the existing Case Tracker Supabase service credentials and `CRON_SECRET`. Confirm the service can read the Intake Manager `leads` table in that project. Set `TROPHY_TEST_PHONE_TAILS` to the comma-separated test handset suffixes from Intake Manager (last ten digits each). The query also excludes test leads and non-work caller classes.
3. Configure `QUO_ROUTER_URL`, `QUO_ROUTER_REPORT_TOKEN` and the same `QUO_ROUTER_FIRM_ID` as Quo Reporting (default `ramosjames`). Check unique Slack IDs for phone staff. Use `REPORTING_DATABASE_URL` and `QUO_API_KEY` for answered calls and sent messages. To match report exclusions, set `TROPHY_EXCLUDE_INCOMING_LINES` to a comma-separated list of incoming line names if applicable.
4. In **Admin Awards → Intake eligibility**, select dedicated Intake employees. This does not change shared roles or login access. Legal assistants already get signing credit. An Intake assignment gives a five-signing weekly streak goal. Other signers have a one-signing goal. Only the saved Intake handler receives individual credit. Correct source data in Intake Manager if the saved name is ambiguous or missing.
5. Use **Refresh results** to initialize or refresh. The first import reads history. Avoid changing a Spotlight or review during the five-minute publication window. The admin form will ask you to retry a change affecting the sealed week. It labels imported snapshots and uses only verified prior service or phone data. Missing history remains unknown. No message or award notification is sent externally.

## Scheduler change outside this branch

Use the existing authenticated GET route `/api/cron/trophy-quo-facts` with the Case Tracker cron bearer secret. The two evening entries in shared `vercel.json` alone cannot run the meeting cycle. Schedule these two UTC expressions in the deployment scheduler. The handler checks America/Chicago and filters unused slots across daylight saving changes.

| Cron | Purpose |
| --- | --- |
| `0 * * * *` | Refresh current progress each hour, including Monday 8 AM and noon |
| `5-55/5 13-18 * * 1` | Refresh during the meeting, publish at 12:05 PM and retry at 12:10 PM |

The existing evening calls remain compatible. A forced refresh bypasses the schedule filter only. It cannot move the cutoff or replace a finalized snapshot.

## Monday review

- Case Tracker assigns work to its reporting week. The new week starts Monday at midnight Central. Last week's scores and production remain provisional until noon.
- The first morning check from 8 AM freezes client contact, negative sentiment and responses due separately from performance. Verify the daily Needs Response report runs first. Missed checks cannot be reconstructed from the live queue. The client service strip continues to show the latest refresh.
- Each completed calendar day uses the Quo Router availability report behind the morning email. Only assigned days count. Five misses pass and six fail. Missing source data cannot create a clean week.
- At noon the job seals the prior week's inputs. At 12:05 it publishes that saved data, even if the original sources have changed. A missed noon capture stays pending. A manager can recover the week with a reason under Admin Awards.
- Review corrections with **Admin Awards → Correct a finalized result**. Choose the actual week, person or firm, metric and corrected number. Enter performance as a percentage. A production correction does not overwrite a separately scored percentage or the firm's independent totals. Correct each affected result if needed. The before and after snapshots, actor ID and reason are saved in `trophy_corrections`.

## Verification

Use the sample-only `/trophy-preview` route in development to switch roles and preview Monday review. Run `node node_modules/tsx/dist/cli.mjs --test src/lib/trophy/*.test.ts` and `node node_modules/typescript/bin/tsc --noEmit --incremental false`. Confirm scheduled diagnostics show no missing Quo days, unmatched signings or missing staff links before treating the affected results as complete.
