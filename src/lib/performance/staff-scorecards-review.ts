import { listDeliverablesForPerson } from "@/lib/performance/deliverables";
import { historicActualsByWeekForPerson } from "@/lib/performance/person-historic-actuals";
import { buildPersonScorecardBundle, type PersonScorecardBundle } from "@/lib/performance/person-scorecard";
import {
  type PerformanceCommitment,
  type PerformanceTarget,
} from "@/lib/performance/types";
import {
  type PerformanceWeekPair,
  type PerformanceWeekPairMetric,
} from "@/lib/performance/week-pair-types";
import { type AppUser } from "@/lib/types";

export type StaffScorecardBundleItem = {
  person: AppUser;
  scorecard: PersonScorecardBundle;
};

/** Build scorecards for every person on the Paralegal / Attorney All review. */
export async function buildStaffScorecardReview(input: {
  role: "paralegal" | "attorney";
  people: AppUser[];
  weekStart: string;
  lastWeekStart: string;
  trendSince: string;
  commitments: PerformanceCommitment[];
  targets: PerformanceTarget[];
  historyPairs: PerformanceWeekPair[];
  historyMetrics: PerformanceWeekPairMetric[];
}): Promise<StaffScorecardBundleItem[]> {
  const asAttorney = input.role === "attorney";
  const deliverablesByPerson = await Promise.all(
    input.people.map(async (person) => {
      const deliverables = await listDeliverablesForPerson({
        contactId: person.id,
        asAttorney,
        completedSince: input.trendSince,
      }).catch(() => []);
      return { person, deliverables };
    }),
  );

  return deliverablesByPerson.map(({ person, deliverables }) => {
    const historicActualsByWeek = historicActualsByWeekForPerson({
      role: input.role,
      personId: person.id,
      pairs: input.historyPairs,
      metrics: input.historyMetrics,
    });
    return {
      person,
      scorecard: buildPersonScorecardBundle({
        role: input.role,
        personId: person.id,
        weekStart: input.weekStart,
        lastWeekStart: input.lastWeekStart,
        deliverables,
        commitments: input.commitments,
        targets: input.targets,
        historicActualsByWeek,
      }),
    };
  });
}
