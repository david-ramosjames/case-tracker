import { findContactForSession, isAdminRole } from "@/lib/auth/access";
import { requireSessionUser } from "@/lib/auth/session";
import { MyWorkView } from "@/components/performance/my-work-view";
import { PERSON_SWITCHER_ALL } from "@/lib/performance/person-switcher-all";
import { canBrowsePerformancePeople } from "@/lib/performance/access";
import {
  buildParalegalBoardBuckets,
  paralegalFinishedDocketCreatedWindow,
  type AttorneyBoardBuckets,
} from "@/lib/performance/attorney-board";
import {
  listCommitmentsSince,
  listDeliverablesForPerson,
} from "@/lib/performance/deliverables";
import { listProgressDismissalsForPerson } from "@/lib/performance/progress-dismissals";
import { historicActualsByWeekForPerson } from "@/lib/performance/person-historic-actuals";
import { buildPersonScorecardBundle } from "@/lib/performance/person-scorecard";
import { buildAllStaffBoard } from "@/lib/performance/staff-scorecards-review";
import { hasContactRole } from "@/lib/contacts/roles";
import { filterParalegals, sortCasesByNumber } from "@/lib/performance/staff-roles";
import { listPerformanceTargets } from "@/lib/performance/targets";
import { shiftWeekStart } from "@/lib/performance/team-rollup";
import { listWeekPairMetricsForPairs, listWeekPairsInRange } from "@/lib/performance/week-pairs";
import { isActiveCase } from "@/lib/case-status";
import { weekStartMondayCt } from "@/lib/performance/weeks";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";
import { listDocketFlowCaseEventsForCases } from "@/lib/supabase/services";
import { type AppUser } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function PerformanceParalegalsPage({
  searchParams,
}: {
  searchParams?: Promise<{ person?: string; week?: string | string[] }>;
}) {
  const sessionUser = await requireSessionUser();
  const params = searchParams ? await searchParams : {};
  const { records, users } = await loadViewerCaseBundle();
  const contact = findContactForSession(users, sessionUser);
  // Page chrome / scorecard stay on the current week. The Committed table browses
  // prior weeks in the client without a full navigation.
  const weekStart = weekStartMondayCt();
  const currentWeekStart = weekStart;
  const lastWeekStart = shiftWeekStart(weekStart, -1);
  const trendSince = shiftWeekStart(weekStart, -13);
  const canBrowsePeople = canBrowsePerformancePeople(sessionUser.role);
  const canManualComplete = isAdminRole(sessionUser.role);

  const paralegals = filterParalegals(users);
  const viewingAll = canBrowsePeople && params.person === PERSON_SWITCHER_ALL;
  let selectedPerson: AppUser | null =
    contact && hasContactRole(contact, "paralegal") ? contact : paralegals[0] ?? null;
  if (canBrowsePeople && params.person && !viewingAll) {
    selectedPerson = paralegals.find((u) => u.id === params.person) ?? selectedPerson;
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
      role: "paralegal",
      people: paralegals,
      records,
      weekStart,
      lastWeekStart,
      currentWeekStart,
      trendSince,
      commitments,
      targets,
      historyPairs,
      historyMetrics,
    });
    const paralegalIds = new Set(paralegals.map((p) => p.id));
    const caseOptions = sortCasesByNumber(
      records
        .filter((r) => isActiveCase(r) && paralegalIds.has(r.shared.paralegalId))
        .map((r) => ({
          id: r.shared.id,
          caseNumber: r.shared.caseNumber,
          clientName: r.shared.clientName,
          paralegalId: r.shared.paralegalId,
          attorneyId: r.shared.attorneyId,
        })),
    );
    return (
      <MyWorkView
        key="all"
        mode="paralegal"
        panel="board"
        viewingAll
        initialDeliverables={all.deliverables}
        initialCommitments={commitments}
        weekStart={weekStart}
        lastWeekStart={lastWeekStart}
        currentWeekStart={currentWeekStart}
        showWeekToggle
        selectedPerson={null}
        viewerContactId={contact?.id ?? null}
        canBrowsePeople={canBrowsePeople}
        people={paralegals}
        caseOptions={caseOptions}
        nameById={Object.fromEntries(users.map((u) => [u.id, u.name]))}
        basePath="/performance/my-work"
        personSwitcherLabel="Paralegal"
        scorecard={all.scorecard}
        boardBuckets={all.boardBuckets}
        canManualComplete={canManualComplete}
      />
    );
  }

  const [deliverables, commitments, targets, historyPairs] = await Promise.all([
    selectedPerson
      ? listDeliverablesForPerson({
          contactId: selectedPerson.id,
          asAttorney: false,
          completedSince: trendSince,
        })
      : Promise.resolve([]),
    listCommitmentsSince(trendSince),
    listPerformanceTargets(),
    historyPairsPromise,
  ]);

  const paralegalRecords = selectedPerson
    ? records.filter((r) => r.shared.paralegalId === selectedPerson.id)
    : [];
  const createdWindow = paralegalFinishedDocketCreatedWindow(lastWeekStart, weekStart);

  const [historyMetrics, events, progressDismissals] = await Promise.all([
    listWeekPairMetricsForPairs(historyPairs.map((p) => p.id)).catch(() => []),
    listDocketFlowCaseEventsForCases({
      caseIds: paralegalRecords.map((r) => r.shared.id),
      createdFrom: createdWindow.createdFrom,
      createdToExclusive: createdWindow.createdToExclusive,
    }).catch(() => []),
    selectedPerson
      ? listProgressDismissalsForPerson(selectedPerson.id).catch(() => ({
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

  const historicActualsByWeek = selectedPerson
    ? historicActualsByWeekForPerson({
        role: "paralegal",
        personId: selectedPerson.id,
        pairs: historyPairs,
        metrics: historyMetrics,
      })
    : undefined;

  const scorecard = selectedPerson
    ? buildPersonScorecardBundle({
        role: "paralegal",
        personId: selectedPerson.id,
        weekStart,
        lastWeekStart,
        deliverables,
        commitments,
        targets,
        historicActualsByWeek,
      })
    : null;

  const caseOptions = sortCasesByNumber(
    (selectedPerson ? paralegalRecords : records)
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

  let boardBuckets: AttorneyBoardBuckets | null = null;
  if (selectedPerson) {
    try {
      boardBuckets = buildParalegalBoardBuckets({
        weekStart,
        lastWeekStart,
        personId: selectedPerson.id,
        deliverables,
        commitments,
        records: paralegalRecords,
        eventsByCaseId,
        currentWeekStart,
        dismissedDocketEventIds: progressDismissals.docketEventIds,
      });
    } catch {
      boardBuckets = null;
    }
  }

  return (
    <MyWorkView
      key={selectedPerson?.id ?? "none"}
      mode="paralegal"
      panel="board"
      initialDeliverables={deliverables}
      initialCommitments={commitments}
      weekStart={weekStart}
      lastWeekStart={lastWeekStart}
      currentWeekStart={currentWeekStart}
      showWeekToggle
      selectedPerson={selectedPerson}
      viewerContactId={contact?.id ?? null}
      canBrowsePeople={canBrowsePeople}
      people={paralegals}
      caseOptions={caseOptions}
      nameById={nameById}
      basePath="/performance/my-work"
      personSwitcherLabel="Paralegal"
      scorecard={scorecard}
      boardBuckets={boardBuckets}
      canManualComplete={canManualComplete}
    />
  );
}
