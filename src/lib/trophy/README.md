# Trophy Room operations

The feature uses the existing Case Tracker accounts, staff directory, targets and reporting weeks. No Case Tracker, DocketFlow, Quo or Intake Manager tables are modified.

## One-time setup

1. Apply `supabase/sql/099_trophy_room_history.sql` to the shared Supabase project after `096_trophy_room.sql`. The new tables and publication function are server-only.
2. Provide the existing Case Tracker Supabase service credentials and `CRON_SECRET`. Confirm the service can read the Intake Manager `leads` table in that project. Set `TROPHY_TEST_PHONE_TAILS` to the comma-separated test handset suffixes from Intake Manager (last ten digits each). The query also excludes test leads and non-work caller classes.
3. Apply `supabase/sql/100_trophy_quo_daily_reports.sql` once, then connect [Quo Reporting](#quo-reporting-handoff). No extra Quo environment variables or copies of Router settings are needed in Case Tracker. Keep existing settings for other features.
4. Staff assigned the Intake role in DocketFlow qualify automatically when it appears in Case Tracker contacts. Use **Admin Awards → Intake eligibility** only for additional employees. This leaves shared roles and login access unchanged. Legal assistants already get signing credit. An Intake assignment gives a five-signing weekly streak goal. Other signers have a one-signing goal. Only the saved Intake handler receives individual credit. Correct source data in Intake Manager if the saved name is ambiguous or missing.
5. Use **Refresh results** to initialize or refresh. The first import reads history. Avoid changing a Spotlight or review during the five-minute publication window. The admin form will ask you to retry a change affecting the sealed week. It labels imported snapshots and uses only verified prior service or phone data. Missing history remains unknown. No message or award notification is sent externally.

## Quo Reporting handoff

This step belongs in `quo-reporting/report.js`, outside Case Tracker. The morning **Yesterday Call Stats** email covers the previous Chicago calendar day. Its **By User** table already includes Router availability, merged seats, filters and transfer handling. The raw ledger alone cannot reproduce those final figures.

For RJL, confirm the default reporting firm is RJL and the existing Router firm ID is `ramosjames`. Use the same Case Tracker Supabase writer as Needs Response. In `runDailyCallStatsReport`, place this block immediately after the successful `await sendEmail({ htmlBody: html, plainText, subject, to: recipients })` inside the send branch. Only the completed morning window belongs here.

```js
if (win.slot.window === 'prior_day' && firmCtx().id === firmStore.DEFAULT_FIRM_ID) {
  const day = win.dayStart.toISODate();
  try {
    const cfg = caseTrackerWriteConfig();
    if (!cfg) throw new Error('Case Tracker writer unavailable');
    const available = meta.availabilityConfigured === true &&
      curMisses?.firmId === QUO_ROUTER_FIRM_ID && Array.isArray(curMisses.byUser);
    // Keep roster links for identity and zero-miss shifts. Use the email for every count.
    const links = new Map(consolidateAvailabilityByUser(available ? curMisses.byUser : [])
      .map(u => [availabilityCanonicalName(u.name), u]));
    const report = {
      firm_id: QUO_ROUTER_FIRM_ID, report_day: day, report_window: win.slot.window,
      reported_at: new Date().toISOString(), availability_complete: available,
      staff: userRows.map(u => {
        const link = links.get(availabilityCanonicalName(u.name));
        return {
          name: u.name, slackUserId: link?.slackUserId,
          answered: u.answered, messages: u.messages, onDuty: Boolean(u.onDuty || link?.onDuty),
          availableMissed: available ? (u.availableMissed || 0) : null,
        };
      }),
    };
    const result = await fetch(cfg.baseUrl + '/rest/v1/trophy_quo_daily_reports?on_conflict=firm_id,report_day', {
      method: 'POST',
      headers: { ...cfg.headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(report), signal: AbortSignal.timeout(10000),
    });
    if (!result.ok) throw new Error('Supabase status ' + result.status);
  } catch (err) {
    // The email already went out. Retry only the report write if needed.
    console.error('Trophy Room daily report failed for ' + day, err.message);
  }
}
```

- Keep every daily report, including weekends and empty reports. If a weekend send is skipped, that day remains missing. A resend replaces the whole day. Exclude midday and afternoon updates, prior-week comparisons, raw events and client details.
- Each reported person must match a unique staff name or linked Slack ID. A verified link for a short display name carries across the same reporting week. Conflicting links, unknown names and duplicate staff rows pause phone results for that week. Check **Admin Awards → Refresh results** before noon Monday. Missing availability alone leaves calls and messages usable.
- The first complete week needs seven daily reports. For earlier weeks, use verified final figures only. A later import cannot change sealed or published awards without an audited correction.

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
- Sum **Answered** and **Sent messages** across the final daily reports. For call coverage, evaluate **Available missed** by day. A reported miss confirms availability even if a merged seat lost its duty flag. Zero counts only on an assigned day. Five misses pass and six fail. A missing report leaves phone awards pending.
- At noon the job seals the prior week's inputs. At 12:05 it publishes that saved data, even if the original sources have changed. A missed noon capture stays pending. A manager can recover the week with a reason under Admin Awards.
- Review corrections with **Admin Awards → Correct a finalized result**. Choose the actual week, person or firm, metric and corrected number. Enter performance as a percentage. A production correction does not overwrite a separately scored percentage or the firm's independent totals. Correct each affected result if needed. The before and after snapshots, actor ID and reason are saved in `trophy_corrections`.

## Trophy reveals

Apply `supabase/sql/103_trophy_reveal_claims.sql`, then `supabase/sql/104_trophy_firm_claims.sql` to the Case Tracker Supabase project. No new environment variables are needed. Each personal opening belongs to the signed-in Supabase account. Firm openings use one shared key per achievement, period and milestone. Migration 104 carries forward the earliest firm opening and mirrors firm openings from any instances still running the previous version.

Only the first request to insert a key triggers a new celebration. The firm shelf checks for openings on return and every 30 seconds while visible with unclaimed wins. **Replay celebration** in the trophy drawer replays an opened win without changing claims or scores. If sync is unavailable, the shelves stay visible and the user can retry.

The original browser-only version may still have local keys. On that browser, the room imports matching active keys after the server verifies the award. Clearing that browser before the first sync loses any local-only acknowledgements. The development sample room stays isolated.

The server matches a staff member by unique contact email. Only admins and super admins can switch to another person’s room. Staff without a unique match see an empty personal shelf and can still use Firm Trophies. Browsing another person’s room never permits claiming their trophies.

Admins and super admins can use **Admin Awards → Preview reveals** or `/trophy/admin#reveals`. Managers can still enter awards. The development-only `/trophy-preview#reveals` link runs on sample data. Choose a sample award to start a randomly selected animation and its matching music. **Play again** always changes the theme. The rehearsal uses sample achievements only. **Play preview music** controls just the sample fanfares.

The header shows the current reporting week and selected staff member. For paralegals and attorneys, last week’s performance comes from the prior weekly snapshot, including corrections during Monday review. A missing or ineligible score shows as pending. The all-time count includes each trophy type once. The main figure on a recurring award lights up only for a confirmed win in the current reporting period. The smaller colored figure opens the history, and the × count is the number of winning periods. A higher tier replaces a lower tier in the same period. Records stay visible. Streak bars show the confirmed run toward the next five-period milestone. Current activity appears separately. Displayed scores round to whole percentages. Exact ties award a title to every winner.

Firm Trophies shows actual progress and the quarter-end projection from the Performance overview. Only actual disbursed fees count toward earning a trophy. A missing projection shows as pending until the next successful refresh.

**Sound effects** controls clicks and award fanfares. **Background music** plays *Starlight in the Library* and shows a separate volume slider. Both are off when the room opens. The score loads on demand, softens during an audible fanfare and returns to the selected volume when it ends. Switching tabs suspends the room audio. Leaving the Trophy Room stops playback.

## Seasonal entrance

When an employee first opens their own room or the firm collection, `POST /api/trophy/welcome` uses the signed-in account and Austin calendar to record the visit. A single insert into `trophy_reveal_claims` under the personal collection resolves simultaneous visits. The key uses the season and the year it started. December through February share the same winter. These keys are separate from award IDs and have no effect on results. Migration 103 already provides the required table.

The invitation counts as the season’s visit even if the employee skips it. **Replay entrance** in the sidebar follows the selected room season and never records a visit. Changing the scenery, working in Admin Awards or inspecting another person's collection does not use a future invitation. A failed check lets the shelves load. The entrance offers music or quiet playback and respects reduced motion.

Use `/trophy-preview#entrance` in development to force a sample invitation on load. Check the four room seasons with **Replay entrance** and verify the new hire greeting alongside a profile with awards.

## Shelf celebrations and streaks

After a successful claim, **Place on shelf** brings the trophy to its own spot. A batch uses one camera position and lands the visible trophies together. Older wins go to the history icon if the current period is locked. **Replay celebration** and **See on shelf** repeat the effect without saving anything. Reduced motion skips the flight and automatic scrolling.

Weekly streaks earn Sapphire at 5, Emerald at 10 and Diamond at 15 confirmed weeks. The current run determines the ornament on the shelf. The drawer retains all earned upgrades after a reset. Further five-week milestones still earn celebrations. Quarterly streaks and volume awards keep their existing rules.

## Backlog

- Consider rare, leadership-awarded RJL Core Value trophies with personal notes for Integrity, Compassion, Trust, Advocacy and Results. Deferred pending a decision on recognition criteria.

## Verification

Use the sample-only `/trophy-preview` route in development to switch roles and preview Monday review. Run `node node_modules/tsx/dist/cli.mjs --test src/lib/trophy/*.test.ts` and `node node_modules/typescript/bin/tsc --noEmit --incremental false`. Confirm scheduled diagnostics show no missing Quo days, missing availability, invalid staff rows or unmatched signings before treating the affected results as complete.
