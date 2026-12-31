import {
  attorneyBoardDateWindow,
  buildAttorneyBoardBuckets,
  buildParalegalBoardBuckets,
  paralegalFinishedDocketCreatedWindow,
  type AttorneyBoardBuckets,
} from "@/lib/performance/attorney-board";
import {
  listDeliverablesForPerson,
  listDoneLitAttendanceDocketEventIds,
} from "@/lib/performance/deliverables";
import { historicActualsByWeekForPerson } from "@/lib/performance/person-historic-actuals";
import {
  aggregatePersonScorecardBundles,
  buildPersonScorecardBundle,
  type PersonScorecardBundle,
} from "@/lib/performance/person-scorecard";
import { listProgressDismissalsForPerson } from "@/lib/performance/progress-dismissals";
import {
  type PerformanceCommitment,
  type PerformanceDeliverable,
  type PerformanceTarget,
} from "@/lib/performance/types";
import {
  type PerformanceWeekPair,
  type PerformanceWeekPairMetric,
} from "@/lib/performance/week-pair-types";
import { litCreditContext } from "@/lib/performance/lit-event-credit";
import { listDocketFlowCaseEventsForCases } from "@/lib/supabase/services";
import { type AppUser, type CaseRecord } from "@/lib/types";

export type AllStaffBoard = {
  deliverables: PerformanceDeliverable[];
  scorecard: PersonScorecardBundle;
  boardBuckets: AttorneyBoardBuckets;
};

function dedupeById<T extends { id: string }>(rows: T[]) {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const row of rows) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    out.push(row);
  }
  return out;
}

/**
 * "All" view for the Paralegal / Attorney tabs: every person's work merged into one
 * board, with one scorecard that sums targets, actuals, committed and done.
 */
export async function buildAllStaffBoard(input: {
  role: "paralegal" | "attorney";
  people: AppUser[];
  records: CaseRecord[];
  /** Full staff list, including attorneys who have left, so covering credit can be resolved. */
  users?: AppUser[];
  weekStart: string;
  lastWeekStart: string;
  currentWeekStart: string;
  trendSince: string;
  commitments: PerformanceCommitment[];
  targets: PerformanceTarget[];
  historyPairs: PerformanceWeekPair[];
  historyMetrics: PerformanceWeekPairMetric[];
}): Promise<AllStaffBoard> {
  const asAttorney = input.role === "attorney";
  const litCredit = litCreditContext(input.users ?? input.people);
  const departedCaseRecords = asAttorney
    ? input.records.filter((record) => litCredit.departedAttorneyIds.has(record.shared.attorneyId))
    : [];
  const personIds = new Set(input.people.map((p) => p.id));
  const recordsByPerson = new Map<string, CaseRecord[]>();
  for (const record of input.records) {
    const owner = asAttorney ? record.shared.attorneyId : record.shared.paralegalId;
    if (!owner || !personIds.has(owner)) continue;
    const list = recordsByPerson.get(owner) ?? [];
    list.push(record);
    recordsByPerson.set(owner, list);
  }
  const allRecords = [...recordsByPerson.values()].flat();

  const window = asAttorney
    ? attorneyBoardDateWindow(input.weekStart, input.lastWeekStart)
    : paralegalFinishedDocketCreatedWindow(input.lastWeekStart, input.weekStart);

  const [events, perPerson] = await Promise.all([
    listDocketFlowCaseEventsForCases(
      asAttorney
        ? {
            caseIds: [
              ...new Set([
                ...allRecords.map((r) => r.shared.id),
                ...departedCaseRecords.map((r) => r.shared.id),
              ]),
            ],
            dateFrom: (window as ReturnType<typeof attorneyBoardDateWindow>).dateFrom,
            dateTo: (window as ReturnType<typeof attorneyBoardDateWindow>).dateTo,
          }
        : {
            caseIds: allRecords.map((r) => r.shared.id),
            createdFrom: (window as ReturnType<typeof paralegalFinishedDocketCreatedWindow>).createdFrom,
            createdToExclusive: (window as ReturnType<typeof paralegalFinishedDocketCreatedWindow>)
              .createdToExclusive,
          },
    ).catch(() => []),
    Promise.all(
      input.people.map(async (person) => {
        const [deliverables, dismissals] = await Promise.all([
          listDeliverablesForPerson({
            contactId: person.id,
            asAttorney,
            completedSince: input.trendSince,
          }).catch(() => [] as PerformanceDeliverable[]),
          listProgressDismissalsForPerson(person.id).catch(() => ({
            candidateIds: new Set<string>(),
            docketEventIds: new Set<string>(),
            docketDismissedAt: new Map<string, string>(),
          })),
        ]);
        return { person, deliverables, dismissals };
      }),
    ),
  ]);

  const eventsByCaseId: Record<string, Awaited<ReturnType<typeof listDocketFlowCaseEventsForCases>>> = {};
  for (const event of events) {
    const list = eventsByCaseId[event.caseId] ?? [];
    list.push(event);
    eventsByCaseId[event.caseId] = list;
  }
  const creditedAttendanceDocketIds = asAttorney
    ? await listDoneLitAttendanceDocketEventIds(events.map((event) => event.id)).catch(() => new Set<string>())
    : new Set<string>();

  const bundles: PersonScorecardBundle[] = [];
  const mergedBuckets: AttorneyBoardBuckets = { finished: [], committed: [], backlog: [] };
  const allDeliverables: PerformanceDeliverable[] = [];

  for (const { person, deliverables, dismissals } of perPerson) {
    allDeliverables.push(...deliverables);
    const personRecords = recordsByPerson.get(person.id) ?? [];

    let buckets: AttorneyBoardBuckets | null = null;
    try {
      buckets = asAttorney
        ? buildAttorneyBoardBuckets({
            weekStart: input.weekStart,
            lastWeekStart: input.lastWeekStart,
            personId: person.id,
            deliverables,
            commitments: input.commitments,
            records: personRecords,
            eventsByCaseId,
            currentWeekStart: input.currentWeekStart,
            dismissedDocketEventIds: dismissals.docketEventIds,
            dismissedAtByDocketId: dismissals.docketDismissedAt,
            creditedAttendanceDocketIds,
            coveringRecords: departedCaseRecords,
            ...litCredit,
          })
        : buildParalegalBoardBuckets({
            weekStart: input.weekStart,
            lastWeekStart: input.lastWeekStart,
            personId: person.id,
            deliverables,
            commitments: input.commitments,
            records: personRecords,
            eventsByCaseId,
            currentWeekStart: input.currentWeekStart,
            dismissedDocketEventIds: dismissals.docketEventIds,
          });
    } catch {
      buckets = null;
    }
    if (buckets) {
      mergedBuckets.finished.push(...buckets.finished);
      mergedBuckets.committed.push(...buckets.committed);
      mergedBuckets.backlog.push(...buckets.backlog);
    }

    bundles.push(
      buildPersonScorecardBundle({
        role: input.role,
        personId: person.id,
        weekStart: input.weekStart,
        lastWeekStart: input.lastWeekStart,
        deliverables,
        commitments: input.commitments,
        targets: input.targets,
        historicActualsByWeek: historicActualsByWeekForPerson({
          role: input.role,
          personId: person.id,
          pairs: input.historyPairs,
          metrics: input.historyMetrics,
        }),
        attorneyBoardCommitted: asAttorney && buckets ? buckets.committed : undefined,
        records: asAttorney ? personRecords : undefined,
      }),
    );
  }

  return {
    deliverables: dedupeById(allDeliverables),
    scorecard: aggregatePersonScorecardBundles(input.role, bundles),
    boardBuckets: {
      finished: dedupeById(mergedBuckets.finished),
      committed: dedupeById(mergedBuckets.committed),
      backlog: dedupeById(mergedBuckets.backlog),
    },
  };
}
