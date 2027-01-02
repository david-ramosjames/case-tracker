# Trophy Room operations

The feature uses the existing Case Tracker accounts, staff directory, targets and reporting weeks. No Case Tracker, DocketFlow, Quo or Intake Manager tables are modified.

## One-time setup

1. Apply `supabase/sql/099_trophy_room_history.sql` to the shared Supabase project after `096_trophy_room.sql`. The new tables and publication function are server-only.
2. Provide the existing Case Tracker Supabase service credentials and `CRON_SECRET`. Confirm the service can read the Intake Manager `leads` table in that project. Set `TROPHY_TEST_PHONE_TAILS` to the comma-separated test handset suffixes from Intake Manager (last ten digits each). The query also excludes test leads and non-work caller classes.
3. Apply `supabase/sql/100_trophy_quo_daily_reports.sql` once, then connect [Quo Reporting](#quo-reporting-handoff). No extra Quo environment variables or copies of Router settings are needed in Case Tracker. Keep existing settings for other features.
4. Anyone named in the **Intake** field on a signed case gets individual credit. All handlers need five qualifying cases in a reporting week for the signing streak. Screening alone earns no signing credit. The saved handler is matched by contact ID or unique name. Use **Admin Awards → Intake eligibility** to show dedicated Intake staff their shelves before their first signing. Shared roles and login access are unchanged.
5. Use **Refresh results** to initialize or refresh. The first import reads history. Avoid changing a Spotlight or review during the five-minute publication window. The admin form will ask you to retry a change affecting the sealed week. It labels imported snapshots and uses only verified prior service or phone data. Missing history remains unknown. Slack announcements start off.

## Personal points and the store

Apply `supabase/sql/107_trophy_points.sql` once after 099 and 106. It sets the first eligible Chicago reporting week, saves the existing milestone levels and creates an empty catalog. Reapplying it preserves the original start. No new environment variables are required. Before the migration, publishing continues without points.

Apply `supabase/sql/110_trophy_live_activity.sql` before deploying the minute schedule. It updates the Trophy Room publication transaction, adds a read-only activity check and saves Slack readiness on the existing Trophy Room setting. It never turns on notifications. The first publication with Slack off establishes the baseline. Confirm that the current snapshot has an `activityKey` and that the production bot check is ready before enabling announcements.

Each refresh saves verified points, trophy results and new notifications in the same transaction. Earlier reporting weeks before the points launch, imported weeks, shared firm wins and replays never earn credits. A monthly upgrade earns only the difference. Streaks earn a flat amount every qualifying week. A first positive record sets a baseline. The final group record includes the personal record points. Corrections reconcile balances without deleting purchases.

**My Points** shows the signed-in person's balance and weekly breakdown, even for admins browsing a colleague's trophies. The ten most recent point corrections are already included in that balance.

**Points Store** groups upcoming rewards into Everyday Wins, Signature Perks and Grand Rewards. Open a preview to explore options. Dollar amounts on gift cards and donations show their face value. These previews have no point prices or purchase IDs. They cannot spend points, create orders or change the award tiers.

Under **Manage rewards**, admins can save a draft and list it when the name and price are approved. A listed reward replaces the preview with the same name. Listing `$25 gift card` leaves the $25 charity donation and both higher denominations visible. Unlisting keeps earlier receipts. A purchase uses the current catalog price and a unique confirmation ID. Purchases are recorded in `trophy_purchases` for manual fulfillment. They send no Slack messages. The development sample room uses isolated sample credits and never writes purchases.

## Reward corrections and program terms

Apply `supabase/sql/111_trophy_reconciliation.sql` after 110 and before deploying this version. It records current input fingerprints and opening credits once. Installation does not re-score old weeks or create new points. Existing discrepancies from before installation still need an audited correction. There are no new environment variables, scheduled jobs or writes to shared Case Tracker tables.

The minute check compares Case Tracker activity by reporting week, metric and owner. Reopening a Done item, deleting it or moving its week, category or assignee changes the relevant fingerprints. A refresh reads the affected results and recomputes the full sequence of streaks, tiers, weekly titles and records. It preserves the saved staff, goals, eligibility, service checks and reporting stages. Sealed data publishes first. The next check processes later changes. A failed source read or stale revision cannot acknowledge the new inputs.

The current awards and credits are replaceable projections. `trophy_reward_journal` preserves point entries and changes with a reason, original period, before and after values, signed amount and batch. `trophy_corrections` keeps the before and after snapshots for finalized weeks. Never subtract the journal from the current balance a second time.

**Admin Awards → Reward corrections** shows reversals and restorations. Points are pooled. Any debit for a participant with prior purchases opens one review per publication, even if other credits cover the difference. Compare the debit with receipts and enter a review note. The balance can be negative. Reviews never cancel a purchase, change fulfillment or issue another debit.

Apply `supabase/sql/112_trophy_terms_acceptances.sql` before deploying the first-visit checkbox. Every account, including existing staff and admins, accepts once on the next production visit. Reading the terms, signing in and earning a trophy never record acceptance. Previews skip the prompt and cannot create agreements. The user’s original destination, including an award link, survives acceptance. Cron jobs can continue to award points before a visit.

**Admin Awards → Terms log** shows the signed-in name, email, Central time, version, checkbox statement and exact terms saved on first acceptance. Retrying or switching devices leaves the original record intact. The footer, reward previews and redemption dialog link to `/trophy/terms`. Update the copy and version in `src/lib/trophy/rewards-terms.ts` and redeploy. Editing the text does not prompt existing participants again or change how points are earned or redeemed.

## Slack announcements

Apply `supabase/sql/106_trophy_slack.sql` after the history migration. It installs an off-by-default switch and a service-only queue. It does not enable Slack or send earlier wins. Case Tracker already provides the bot token, site URL and contact Slack IDs. The existing bot sends by channel ID `C07PFCV64F3`. Renaming the channel is safe. Admin Awards reads the current name from Slack. The bot needs channel membership, permission to read channel info and permission to post.

Personal announcements show points credited for each win in that publication. The outbox and points journal share a PostgreSQL transaction timestamp. A retry uses the original credit, and an upgrade shows only the additional points. Firm wins carry no points.

Only `david@ramosjames.com` can change **Admin Awards → Slack announcements** in production. Wait for approval before enabling. Switching off stops new deliveries and invalidates queued messages. A post already submitted to Slack cannot be recalled by this switch. Local and preview deployments cannot enable or send.

Publication queues new claimable wins and upgrades in the same transaction as the award ledger. An employee gets one mention per batch, with an image and link for each award. The firm gets one untagged post. Claims, replays, provisional results, and ordinary weeks between streak milestones do not generate posts. The links pass through sign-in and never claim automatically.

Beginning with the December 28, 2026 reporting week, the first qualifying period after a confirmed missed goal and an earlier win is labeled **Streak restarted**. It uses that period’s existing points and claim key. A paused, unknown or still-open period alone cannot trigger a restart. Already recorded wins stay silent in Slack.

If a post is missing, check the award timing and `trophy_slack_settings.delivery_check` for bot access and unmatched eligible staff. Production checks daily without sending a post. A missing staff Slack ID can be resolved using a unique firm email. Never guess from names. Check `trophy_slack_outbox` for the current settings generation. Pending items are checked at the next publication. Skipped awards were superseded. For a failed, uncertain or long-running sending entry, check the channel first. Delivery may have succeeded before the response was lost. The worker avoids automatically resending ambiguous results. A successful post stores its Slack timestamp.

The public PNGs under `public/trophy/slack` contain only the room’s figurines and jewels. When adding new artwork, include its matching Slack image and run `src/lib/trophy/slack.test.ts`. See Slack’s [posting API](https://docs.slack.dev/reference/methods/chat.postMessage/), [mentions](https://docs.slack.dev/messaging/formatting-message-text/) and [image elements](https://docs.slack.dev/reference/block-kit/block-elements/image-element/).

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
- Match each report label to a unique staff name or linked Slack ID. A short label without an ID can also match an exact, unique Slack display name backed by a unique Slack account in the directory. A verified link carries across the same reporting week. Conflicting links, unknown names and duplicate staff rows pause phone results for that week. Check **Admin Awards → Refresh results** before 1 PM Central on Monday. Missing availability alone leaves calls and messages usable.
- The first complete week needs seven daily reports. For earlier weeks, use verified final figures only. A later import cannot change sealed or published awards without an audited correction.

## Trophy Room schedule

Vercel calls `/api/cron/trophy-quo-facts` every minute using the existing Case Tracker `CRON_SECRET`. A read-only database check compares the source data with the previous snapshot. An unchanged minute skips the full refresh. Hourly, daily at 8:30 PM Central and every five minutes during Monday review the full refresh runs regardless of changes.

| Timing | Awards |
| --- | --- |
| On submission | Confirmed five-star reviews refresh the saved recipients and firm immediately. |
| Next activity refresh | Settlements, disbursements and signed cases. Individual signings follow Intake Manager’s Intake field. |
| When Done in Case Tracker | Demands, lawsuits filed, discovery responses and scheduled or completed litigation events. |
| Monday | Scores, titles, group comparisons, phone results, client checks and the existing leadership Spotlight process. |

The same period key survives review, sealing and final publication. A personal or firm volume record can update during a week. The group comparison and any extra points wait for final results. An unfinished week cannot break a streak. Removing qualifying work retracts its open award and points. Repeating a previously announced win never sends another message for that key.

A forced refresh bypasses the schedule filter only. It cannot move the cutoff or replace a finalized snapshot.

## Monday review

- Case Tracker assigns work to its reporting week. The new week starts Monday at midnight Central. Production corrections recalculate live awards until the review cutoff, normally 1 PM Central. The Trophy Room follows the Case Tracker meeting cutoff plus one hour. For late confirmations supply the actual completion date.
- The first morning check from 8 AM freezes client contact, negative sentiment and responses due separately from performance. Verify the daily Needs Response report runs first. Missed checks cannot be reconstructed from the live queue. The client service strip continues to show the latest refresh.
- Sum **Answered** and **Sent messages** across the final daily reports. For call coverage, evaluate **Available missed** by day. A reported miss confirms availability even if a merged seat lost its duty flag. Zero counts only on an assigned day. Five misses pass and six fail. A missing report leaves phone awards pending.
- At 1 PM Central the job seals the prior week's inputs. At 1:05 PM it publishes that saved data, even if the original sources have changed. A missed 1 PM capture stays pending. A manager can recover the week with a reason under Admin Awards.
- If last week's final results have no phone figures, verify **Intake eligibility** and use **Recover phone awards**. This requires seven complete Quo reports and consistent staff matches. It applies confirmed Intake membership to reported staff in that week's roster and logs the correction. It cannot overwrite existing phone results.
- Correct underlying activity in Case Tracker first. Use **Admin Awards → Correct a finalized result** for an audited manual adjustment. Choose the week, person or firm, metric and corrected number. Enter performance as a percentage. A manual correction only changes the selected field. The next Case Tracker change to that activity can supersede it.

## Trophy reveals

Apply `supabase/sql/103_trophy_reveal_claims.sql`, then `supabase/sql/104_trophy_firm_claims.sql` to the Case Tracker Supabase project. No new environment variables are needed. Each personal opening belongs to the signed-in Supabase account. Firm openings use one shared key per achievement, period and milestone. Migration 104 carries forward the earliest firm opening and mirrors firm openings from any instances still running the previous version.

Only the first request to insert a key triggers a new celebration. The firm shelf checks for openings on return and every 30 seconds while visible with unclaimed wins. **Replay celebration** in the trophy drawer replays an opened win without changing claims or scores. If sync is unavailable, the shelves stay visible and the user can retry.

The original browser-only version may still have local keys. On that browser, the room imports matching active keys after the server verifies the award. Clearing that browser before the first sync loses any local-only acknowledgements. The development sample room stays isolated.

The server matches a staff member by unique contact email. Only admins and super admins can switch to another person’s room. Staff without a unique match see an empty personal shelf and can still use Firm Trophies. Browsing another person’s room never permits claiming their trophies.

Admins and super admins can use **Admin Awards → Preview reveals** or `/trophy/admin#reveals`. Managers can still enter awards. The development-only `/trophy-preview#reveals` link runs on sample data. Choose a sample award to start a randomly selected animation and its matching music. **Play again** always changes the theme. The rehearsal uses sample achievements only. **Play preview music** controls just the sample fanfares.

The header shows the current reporting week and selected staff member. For paralegals and attorneys, last week’s performance comes from the prior weekly snapshot, including corrections during Monday review. A missing or ineligible score shows as pending. The all-time count includes each trophy type once. A claimed trophy stays in color, including when a new period begins. Its claim label shows the winning period. Only confirmed results for the current period count toward the current milestone checks and section total. The smaller colored figure opens the history, and the × count is the number of winning periods. A higher tier replaces a lower tier in the same period. Records stay visible. Streak bars show the confirmed run toward the next five-period milestone. Current activity appears separately. Displayed scores round to whole percentages. Exact ties award a title to every winner.

Firm Trophies shows actual progress and the quarter-end projection from the Performance overview. Only actual disbursed fees count toward earning a trophy. A missing projection shows as pending until the next successful refresh.

**Sound effects** controls clicks and award fanfares. **Background music** plays *Starlight in the Library* and shows a separate volume slider. Both are off when the room opens. The score loads on demand, softens during an audible fanfare and returns to the selected volume when it ends. Switching tabs suspends the room audio. Leaving the Trophy Room stops playback.

## Milestones, records and the first visit

Results start in January 2026. Calendar totals include January 1 onward and weekly results start on Monday, January 5. The existing older snapshots and archived events are retained. A wall from an earlier version can be rebuilt from Trophy Room snapshots until the next publication. No new tables are required.

**Milestones** covers recurring weekly, monthly and quarterly goals. A five-star review gives one credit to each confirmed team member, including the attorney, paralegal and legal assistant, and one credit to the firm. A single credited review keeps the weekly review streak going. The monthly review thresholds are five and ten.

Starting in December 2026, attorneys qualify for scheduled litigation events at 16 and 25 per month. Paralegals still qualify at 15 and 25. Earlier months retain their original thresholds. December's first attorney tier keeps its existing claim, credit and notification key so the update cannot pay or announce it twice.

Only paralegals, legal assistants and intake staff can receive Bud Light Spotlight. Attorneys remain ineligible even with an additional role. The designated disbursement specialist keeps the separate disbursements and reviews catalog.

Personal record cards show the highest verified individual result in the matching group. **Firm Trophies** lists those individual records separately from the firm's combined totals. The public board shows the holder, winning week and result. A tie in the winning week lists each holder. A later equal result leaves the record in place.

Starting with the January 4, 2027 reporting week, the firm needs five settlements and five disbursements for their respective weekly streaks. Each monthly trophy requires 25 starting in January. Earlier reporting periods keep their thresholds of four per week and 20 per month, including the week of December 28 during Monday review.

Starting the week of December 21, 2026, the designated closing assistant gets credit for every firm disbursement and reviews dated after settlement. The Trophy Room matches the unique work email in `staff.ts` regardless of the paralegal or legal assistant label. Her personal goals remain four disbursements for the weekly streak and 20 for the monthly milestone. The weekly record stays outside the attorney competition. Use **Firm → Disbursements** for corrections.

The interactive tour follows the seasonal entrance when both are due. The server records the first invitation with the separate key `tour:room:v1` for each signed-in account. Choose **Replay tour** in the sidebar to start again. The guide highlights actual trophies on the selected profile’s personal and firm shelves. It temporarily switches cabinets without changing the URL. Staff with multiple roles can choose a track at the beginning. Starting from Firm Trophies gives a team walkthrough, including the individual record book when available.

During the walkthrough, the room can check claim status and open trophy details. It suspends real claims and legacy imports. Only the final optional **Practice claim** uses a simulated award. Open `/trophy-preview#tour` in development to try all four jobs with sample data.

## Seasonal entrance

When an employee first opens their own room or the firm collection, `POST /api/trophy/welcome` uses the signed-in account and Austin calendar to record the visit. A single insert into `trophy_reveal_claims` under the personal collection resolves simultaneous visits. The key uses the season and the year it started. December through February share the same winter. These keys are separate from award IDs and have no effect on results. Migration 103 already provides the required table.

The invitation counts as the season’s visit even if the employee skips it. **Replay entrance** in the sidebar follows the selected room season and never records a visit. Changing the scenery, working in Admin Awards or inspecting another person's collection does not use a future invitation. A failed check lets the shelves load. The entrance offers music or quiet playback and respects reduced motion.

Use `/trophy-preview#entrance` in development to force a sample invitation on load. Check the four room seasons with **Replay entrance** and verify the new hire greeting alongside a profile with awards.

## Shelf celebrations and streaks

After a successful claim, **Place on shelf** brings the trophy to its own spot. A batch uses one camera position and lands the visible trophies together. Claimed past wins land on the main figure while current progress remains separate. **Replay celebration** and **See on shelf** repeat the effect without saving anything. Reduced motion skips the flight and automatic scrolling.

Weekly streaks earn Sapphire at 5, Emerald at 10 and Diamond at 15 confirmed weeks. The current run determines the ornament on the shelf. The drawer retains all earned upgrades after a reset. Further five-week milestones still earn celebrations. Quarterly streaks and volume awards keep their existing rules.

## Backlog

- Consider rare, leadership-awarded RJL Core Value trophies with personal notes for Integrity, Compassion, Trust, Advocacy and Results. Deferred pending a decision on recognition criteria.

## Verification

Run `supabase/tests/trophy_reconciliation.sql` only in an empty, disposable local database with the Trophy Room migrations installed. The test exercises a purchase, repeated reversal and restoration, account privacy and an administrator review, then rolls back. Use the TypeScript tests for the effects on collections, rankings, streaks and monthly totals.

Use the sample-only `/trophy-preview` route in development to switch roles and preview Monday review. Run `node node_modules/tsx/dist/cli.mjs --test src/lib/trophy/*.test.ts` and `node node_modules/typescript/bin/tsc --noEmit --incremental false`. Confirm scheduled diagnostics show no missing Quo days, missing availability, invalid staff rows or unmatched signings before treating the affected results as complete.
