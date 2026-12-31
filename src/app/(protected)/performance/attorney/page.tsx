import { findContactForSession, isAdminRole } from "@/lib/auth/access";
import { requireSessionUser } from "@/lib/auth/session";
import { AttorneyView } from "@/components/performance/attorney-view";
import { PERSON_SWITCHER_ALL } from "@/lib/performance/person-switcher-all";
import { canBrowsePerformancePeople } from "@/lib/performance/access";
import { litCreditContext } from "@/lib/performance/lit-event-credit";
import {
  attorneyBoardDateWindow,
  buildAttorneyBoardBuckets,
  type AttorneyBoardBuckets,
} from "@/lib/performance/attorney-board";
import {
  listCommitmentsSince,
  listDeliverablesForPerson,
  listDoneLitAttendanceDocketEventIds,
} from "@/lib/performance/deliverables";
import { listProgressDismissalsForPerson } from "@/lib/performance/progress-dismissals";
import { historicActualsByWeekForPerson } from "@/lib/performance/person-historic-actuals";
import { attorneyCaseClosingDeliverables } from "@/lib/performance/attorney-case-closings";
import { buildPersonScorecardBundle } from "@/lib/performance/person-scorecard";
import { buildAllStaffBoard } from "@/lib/performance/staff-scorecards-review";
import { hasContactRole } from "@/lib/contacts/roles";
import { filterAttorneys, sortCasesByNumber } from "@/lib/performance/staff-roles";
import { listPerformanceTargets } from "@/lib/performance/targets";
import { shiftWeekStart } from "@/lib/performance/team-rollup";
import { listWeekPairMetricsForPairs, listWeekPairsInRange } from "@/lib/performance/week-pairs";
import { isActiveCase } from "@/lib/case-status";
import { weekStartMondayCt } from "@/lib/performance/weeks";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";
import { listDocketFlowCaseEventsForCases } from "@/lib/supabase/services";
import { type AppUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PerformanceAttorneysPage({
  searchParams,
}: {
  searchParams?: Promise<{ person?: string; week?: string | string[] }>;
}) {
  const sessionUser = await requireSessionUser();
  const params = searchParams ? await searchParams : {};
  const { records, allRecords, users } = await loadViewerCaseBundle();
  const litCredit = litCreditContext(users);
  const departedCaseRecords = allRecords.filter((record) =>
    litCredit.departedAttorneyIds.has(record.shared.attorneyId),
  );
  const contact = findContactForSession(users, sessionUser);
  // Page chrome / scorecard stay on the current week. The Committed table browses
  // prior weeks in the client without a full navigation.
  const weekStart = weekStartMondayCt();
  const currentWeekStart = weekStart;
  const lastWeekStart = shiftWeekStart(weekStart, -1);
  const trendSince = shiftWeekStart(weekStart, -13);
  const canBrowsePeople = canBrowsePerformancePeople(sessionUser.role);
  const canManualComplete = isAdminRole(sessionUser.role);

  const attorneys = filterAttorneys(users);
  const viewingAll = canBrowsePeople && params.person === PERSON_SWITCHER_ALL;
  let selectedAttorney: AppUser | null =
    contact && hasContactRole(contact, "attorney") ? contact : attorneys[0] ?? null;
  if (canBrowsePeople && params.person && !viewingAll) {
    selectedAttorney = attorneys.find((u) => u.id === params.person) ?? selectedAttorney;
  }

  const historyPairsPromise = listWeekPairsInRange(trendSince, lastWeekStart).catch(() => []);

  if (viewingAll) {
    const [commitments, targets, historyPairs] = await Promise.all([
      listCommitmentsSince(trendSince),
      listPerformanceTargets(),
      historyPairsPromise,
    ]);
    const historyMetrics = await listWeekPairMetricsForPairs(historyPairs.map((p) => p.id)).catch(
      () => [],
    );
    const all = await buildAllStaffBoard({
      role: "attorney",
      people: attorneys,
      records: allRecords,
      users,
      weekStart,
      lastWeekStart,
      currentWeekStart,
      trendSince,
      commitments,
      targets,
      historyPairs,
      historyMetrics,
    });
    const attorneyIds = new Set(attorneys.map((a) => a.id));
    const caseOptions = sortCasesByNumber(
      records
        .filter((r) => isActiveCase(r) && attorneyIds.has(r.shared.attorneyId))
        .map((r) => ({
          id: r.shared.id,
          caseNumber: r.shared.caseNumber,
          clientName: r.shared.clientName,
          paralegalId: r.shared.paralegalId,
          attorneyId: r.shared.attorneyId,
        })),
    );
    return (
      <AttorneyView
        key="all"
        viewingAll
        initialDeliverables={all.deliverables}
        initialCommitments={commitments}
        weekStart={weekStart}
        lastWeekStart={lastWeekStart}
        currentWeekStart={currentWeekStart}
        selectedAttorney={null}
        attorneys={attorneys}
        canBrowsePeople={canBrowsePeople}
        caseOptions={caseOptions}
        nameById={Object.fromEntries(users.map((u) => [u.id, u.name]))}
        viewerContactId={contact?.id ?? null}
        scorecard={all.scorecard}
        scorecardDeliverables={[
          ...all.deliverables,
          ...attorneys.flatMap((attorney) => attorneyCaseClosingDeliverables(records, attorney.id)),
        ]}
        boardBuckets={all.boardBuckets}
        canManualComplete={canManualComplete}
      />
    );
  }

  const [deliverables, commitments, targets, historyPairs] = await Promise.all([
    selectedAttorney
      ? listDeliverablesForPerson({
          contactId: selectedAttorney.id,
          asAttorney: true,
          completedSince: trendSince,
        })
      : Promise.resolve([]),
    listCommitmentsSince(trendSince),
    listPerformanceTargets(),
    historyPairsPromise,
  ]);

  const attorneyRecords = selectedAttorney
    ? records.filter((r) => r.shared.attorneyId === selectedAttorney.id)
    : [];
  const window = attorneyBoardDateWindow(weekStart, lastWeekStart);

  const [historyMetrics, events, progressDismissals] = await Promise.all([
    listWeekPairMetricsForPairs(historyPairs.map((p) => p.id)).catch(() => []),
    listDocketFlowCaseEventsForCases({
      caseIds: [...new Set([...attorneyRecords, ...departedCaseRecords].map((r) => r.shared.id))],
      dateFrom: window.dateFrom,
      dateTo: window.dateTo,
    }).catch(() => []),
    selectedAttorney
      ? listProgressDismissalsForPerson(selectedAttorney.id).catch(() => ({
          candidateIds: new Set<string>(),
          docketEventIds: new Set<string>(),
          docketDismissedAt: new Map<string, string>(),
        }))
      : Promise.resolve({
          candidateIds: new Set<string>(),
          docketEventIds: new Set<string>(),
          docketDismissedAt: new Map<string, string>(),
        }),
  ]);

  const historicActualsByWeek = selectedAttorney
    ? historicActualsByWeekForPerson({
        role: "attorney",
        personId: selectedAttorney.id,
        pairs: historyPairs,
        metrics: historyMetrics,
      })
    : undefined;

  const caseOptions = sortCasesByNumber(
    (selectedAttorney ? attorneyRecords : records)
      .filter(isActiveCase)
      .map((r) => ({
        id: r.shared.id,
        caseNumber: r.shared.caseNumber,
        clientName: r.shared.clientName,
        paralegalId: r.shared.paralegalId,
        attorneyId: r.shared.attorneyId,
      })),
  );

  const nameById = Object.fromEntries(users.map((u) => [u.id, u.name]));

  const eventsByCaseId: Record<string, Awaited<ReturnType<typeof listDocketFlowCaseEventsForCases>>> = {};
  for (const event of events) {
    const list = eventsByCaseId[event.caseId] ?? [];
    list.push(event);
    eventsByCaseId[event.caseId] = list;
  }
  const creditedAttendanceDocketIds = await listDoneLitAttendanceDocketEventIds(
    events.map((event) => event.id),
  ).catch(() => new Set<string>());

  let boardBuckets: AttorneyBoardBuckets | null = null;
  if (selectedAttorney) {
    try {
      boardBuckets = buildAttorneyBoardBuckets({
        weekStart,
        lastWeekStart,
        personId: selectedAttorney.id,
        deliverables,
        commitments,
        records: attorneyRecords,
        eventsByCaseId,
        currentWeekStart,
        dismissedDocketEventIds: progressDismissals.docketEventIds,
        dismissedAtByDocketId: progressDismissals.docketDismissedAt,
        creditedAttendanceDocketIds,
        coveringRecords: departedCaseRecords,
        ...litCredit,
      });
    } catch {
      // Keep the board up even if calendar/settlement board assembly fails.
      boardBuckets = { finished: [], committed: [], backlog: [] };
    }
  }

  const scorecard = selectedAttorney
    ? buildPersonScorecardBundle({
        role: "attorney",
        personId: selectedAttorney.id,
        weekStart,
        lastWeekStart,
        deliverables,
        commitments,
        targets,
        historicActualsByWeek,
        attorneyBoardCommitted: boardBuckets?.committed,
        records: attorneyRecords,
      })
    : null;

  return (
    <AttorneyView
      key={selectedAttorney?.id ?? "none"}
      initialDeliverables={deliverables}
      initialCommitments={commitments}
      weekStart={weekStart}
      lastWeekStart={lastWeekStart}
      currentWeekStart={currentWeekStart}
      selectedAttorney={selectedAttorney}
      attorneys={attorneys}
      canBrowsePeople={canBrowsePeople}
      caseOptions={caseOptions}
      nameById={nameById}
      viewerContactId={contact?.id ?? null}
      scorecard={scorecard}
      scorecardDeliverables={
        selectedAttorney
          ? [...deliverables, ...attorneyCaseClosingDeliverables(attorneyRecords, selectedAttorney.id)]
          : deliverables
      }
      boardBuckets={boardBuckets}
      canManualComplete={canManualComplete}
    />
  );
}
