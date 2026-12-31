import { slackMentionFormatter } from "@/lib/slack/display-mentions";
import { NextResponse } from "next/server";
import { unauthorizedResponse, requireApiSession } from "@/lib/auth/api";
import { findContactForSession } from "@/lib/auth/access";
import { canViewPerformance } from "@/lib/performance/access";
import {
  buildAutoProgress,
  closingSignalDoneKey,
  compareAutoProgressForDisplay,
} from "@/lib/performance/auto-progress";
import {
  cancelDeliverable,
  completeDeliverable,
  createDeliverable,
  listCommitmentsSince,
  listDeliverablesForPerson,
  listDoneLitAttendanceDocketEventIds,
} from "@/lib/performance/deliverables";
import { listProgressDismissalsForPerson } from "@/lib/performance/progress-dismissals";
import { asYmdPrefix, shiftWeekStart, weekEndFromStart, weekStartMondayCt } from "@/lib/performance/weeks";

/** Keep unconfirmed Weekly goal progress on the main board across recent weeks. */
const PROGRESS_LOOKBACK_WEEKS = 8;
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";
import { litCreditContext } from "@/lib/performance/lit-event-credit";
import { listDocketFlowCaseEventsForCases, getUsers } from "@/lib/supabase/services";
import { observeHoldEventReleases } from "@/lib/performance/hold-event-releases";
import { type DocketFlowScheduledEvent } from "@/lib/types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { WorkEvidence } from "@/lib/performance/live-work";
import { errorMessage } from "@/lib/utils";

/**
 * Match planned/in-progress weekly goals to Case Tracker + DocketFlow + stage signals.
 * Auto-completes settlement/disbursement (no verification) and matched Schedule Lit Events
 * when the DF event is created this week. Returns needs-confirm candidates for the rest.
 */
export async function POST(request: Request) {
  try {
    const sessionUser = await requireApiSession();
    if (!sessionUser) return unauthorizedResponse();
    if (!canViewPerformance(sessionUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = (await request.json()) as {
      personId?: string;
      role?: "attorney" | "paralegal";
      weekStart?: string;
      applyAutoCompletes?: boolean;
    };

    const role = body.role === "attorney" ? "attorney" : "paralegal";
    const weekStart = body.weekStart?.slice(0, 10) || weekStartMondayCt();
    const signalSince = shiftWeekStart(weekStart, -PROGRESS_LOOKBACK_WEEKS);
    const users = await getUsers();
    const contact = findContactForSession(users, sessionUser);
    const personId = body.personId || contact?.id;
    if (!personId) {
      return NextResponse.json({ error: "personId is required." }, { status: 400 });
    }

    const { records, allRecords } = await loadViewerCaseBundle();
    const assigned = records.filter((r) =>
      role === "attorney" ? r.shared.attorneyId === personId : r.shared.paralegalId === personId,
    );
    const litCredit = litCreditContext(users);
    const coveringRecords =
      role === "attorney"
        ? allRecords.filter((record) => litCredit.departedAttorneyIds.has(record.shared.attorneyId))
        : [];

    const [deliverables, commitments, progressDismissals] = await Promise.all([
      listDeliverablesForPerson({
        contactId: personId,
        asAttorney: role === "attorney",
        completedSince: signalSince,
      }),
      listCommitmentsSince(signalSince),
      listProgressDismissalsForPerson(personId).catch(() => ({
        candidateIds: new Set<string>(),
        docketEventIds: new Set<string>(),
        docketDismissedAt: new Map<string, string>(),
      })),
    ]);

    const weekEnd = weekEndFromStart(weekStart);
    const nextWeekStart = shiftWeekStart(weekStart, 1);
    const caseIds = [...new Set([...assigned, ...coveringRecords].map((r) => r.shared.id))];
    const eventsByCaseId: Record<string, DocketFlowScheduledEvent[]> = {};
    for (const id of caseIds) eventsByCaseId[id] = [];

    // Batch-load events across the lookback window (event date OR created_at).
    // Keep queries independent so a created_at filter issue does not wipe dated events.
    const [byDateResult, byCreatedResult] = await Promise.allSettled([
      listDocketFlowCaseEventsForCases({
        caseIds,
        dateFrom: signalSince,
        dateTo: weekEnd,
      }),
      listDocketFlowCaseEventsForCases({
        caseIds,
        createdFrom: signalSince,
        createdToExclusive: nextWeekStart,
      }),
    ]);
    const byDate = byDateResult.status === "fulfilled" ? byDateResult.value : [];
    const byCreated = byCreatedResult.status === "fulfilled" ? byCreatedResult.value : [];
    const seen = new Set<string>();
    for (const event of [...byDate, ...byCreated]) {
      if (!event.caseId || seen.has(event.id)) continue;
      seen.add(event.id);
      (eventsByCaseId[event.caseId] ??= []).push(event);
    }

    const holdReleases = await observeHoldEventReleases({
      caseIds,
      events: [...byDate, ...byCreated],
    });
    for (const event of holdReleases.events) {
      if (!event.caseId || seen.has(event.id)) continue;
      seen.add(event.id);
      (eventsByCaseId[event.caseId] ??= []).push(event);
    }

    const creditedAttendanceDocketIds =
      role === "attorney"
        ? await listDoneLitAttendanceDocketEventIds([...seen]).catch(() => new Set<string>())
        : new Set<string>();

    const { candidates, autoCompletes } = buildAutoProgress({
      role,
      personId,
      weekStart,
      signalSince,
      records: assigned,
      deliverables,
      commitments,
      eventsByCaseId,
      dismissedCandidateIds: progressDismissals.candidateIds,
      dismissedDocketEventIds: progressDismissals.docketEventIds,
      holdReleaseDayByEventId: holdReleases.releaseDayByEventId,
      creditedAttendanceDocketIds,
      coveringRecords,
      ...litCredit,
    });

    const applied: Array<{ deliverableId: string; kind: string; caseNumber: string }> = [];
    if (body.applyAutoCompletes !== false) {
      for (const action of autoCompletes) {
        await completeDeliverable({
          deliverableId: action.deliverableId,
          completionSource: "system",
          actorUserId: contact?.id,
          completedAt: action.completedAt,
          docketEventId: action.docketEventId,
        });
        if (action.replaceDeliverableId) {
          await cancelDeliverable({
            deliverableId: action.replaceDeliverableId,
            reason: "Replaced by the matching planned Schedule Lit Event",
            actorUserId: contact?.id,
          }).catch(() => null);
        }
        applied.push({
          deliverableId: action.deliverableId,
          kind: action.kind,
          caseNumber: action.caseNumber,
        });
      }
    }

    // Info-only settlement/disbursement candidates without a planned item: create+complete system rows
    // so person scorecards include them without verification. Skip if already recorded for that date.
    if (body.applyAutoCompletes !== false && role === "attorney") {
      const existingClosingKeys = new Set(
        deliverables
          .filter(
            (d) =>
              d.workflowStatus === "done" &&
              (d.deliverableType === "settlement" || d.deliverableType === "disbursement"),
          )
          .map((d) =>
            closingSignalDoneKey(
              d.deliverableType as "settlement" | "disbursement",
              d.caseId,
              asYmdPrefix(d.completedAt) || asYmdPrefix(d.plannedDate),
            ),
          )
          .filter(Boolean) as string[],
      );
      for (const candidate of candidates.filter((c) => !c.requiresVerification && !c.deliverableId)) {
        if (candidate.kind !== "settlement" && candidate.kind !== "disbursement") continue;
        const signalKey = closingSignalDoneKey(candidate.kind, candidate.caseId, candidate.signalDate);
        if (signalKey && existingClosingKeys.has(signalKey)) continue;
        const created = await createDeliverable(
          {
            caseId: candidate.caseId,
            caseNumber: candidate.caseNumber,
            clientNameSnapshot: candidate.clientName,
            deliverableType: candidate.deliverableType,
            attorneyUserId: candidate.attorneyUserId,
            assigneeUserId: candidate.assigneeUserId,
            identifiedBy: contact?.id,
            notes: candidate.reason,
          },
          contact?.id,
        );
        await completeDeliverable({
          deliverableId: created.id,
          completionSource: "system",
          actorUserId: contact?.id,
          completedAt: `${candidate.signalDate}T18:00:00.000Z`,
        });
        if (signalKey) existingClosingKeys.add(signalKey);
        applied.push({
          deliverableId: created.id,
          kind: candidate.kind,
          caseNumber: candidate.caseNumber,
        });
      }
    }

    // Include upcoming Slack signals (awareness only) plus items that need Confirm complete.
    // Confirmable rows sort first so attorneys clear them before reading drafts.
    const formatMention = slackMentionFormatter(users);
    const needsConfirm = candidates
      .filter((c) => c.requiresVerification || c.timing === "upcoming")
      .sort(compareAutoProgressForDisplay)
      .map(c => c.evidenceExcerpt ? { ...c, evidenceExcerpt: formatMention(c.evidenceExcerpt) } : c);

    // Only assigned, viewer-visible cases. This evidence has no scoring path.
    // DocketFlow and the disbursing sheet retain their existing authority.
    const work: WorkEvidence[] = [];
    const admin = createSupabaseAdminClient();
    const cases = new Map(assigned.map(r => [r.shared.id, r.shared]));
    let workUnavailable = !admin;
    for (let offset = 0; admin && offset < caseIds.length; offset += 60) {
      const { data, error } = await admin.from("case_pulse_work_current")
        .select("id,case_id,message_at,phase,label,quote,permalink")
        .in("case_id", caseIds.slice(offset, offset + 60))
        .gte("message_at", new Date(Date.now() - 7 * 86400000).toISOString())
        .order("message_at", { ascending: false }).limit(50);
      if (error) { workUnavailable = true; break; }
      for (const row of data ?? []) {
        const record = cases.get(row.case_id);
        if (!record) continue;
        work.push({ id: row.id, caseNumber: record.caseNumber, clientName: record.clientName,
          label: row.label, day: row.message_at, quote: formatMention(row.quote), upcoming: row.phase === "upcoming",
          url: /^https:\/\/[a-z0-9-]+\.slack\.com\/archives\//i.test(row.permalink) ? row.permalink : null });
      }
    }
    return NextResponse.json({
      work: work.sort((a,b) => b.day.localeCompare(a.day)).slice(0,50), workUnavailable,
      weekStart,
      applied,
      autoCompletes,
      needsConfirm,
    });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 400 });
  }
}
