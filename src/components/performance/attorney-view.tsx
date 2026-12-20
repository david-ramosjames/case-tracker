"use client";

import { MyWorkView } from "@/components/performance/my-work-view";
import { type AttorneyBoardBuckets } from "@/lib/performance/attorney-board";
import { type PersonScorecardBundle } from "@/lib/performance/person-scorecard";
import { type PerformanceCommitment, type PerformanceDeliverable } from "@/lib/performance/types";
import { type AppUser } from "@/lib/types";

type CaseOption = {
  id: string;
  caseNumber: string;
  clientName: string;
  paralegalId: string;
  attorneyId: string;
};

export function AttorneyView({
  initialDeliverables,
  initialCommitments,
  weekStart,
  lastWeekStart,
  currentWeekStart,
  selectedAttorney,
  attorneys,
  canBrowsePeople,
  caseOptions,
  nameById,
  viewerContactId,
  scorecard = null,
  scorecardDeliverables,
  boardBuckets = null,
  canManualComplete = false,
  viewingAll = false,
}: {
  initialDeliverables: PerformanceDeliverable[];
  initialCommitments: PerformanceCommitment[];
  weekStart: string;
  lastWeekStart: string;
  currentWeekStart?: string;
  selectedAttorney: AppUser | null;
  attorneys: AppUser[];
  canBrowsePeople: boolean;
  caseOptions: CaseOption[];
  nameById: Record<string, string>;
  viewerContactId: string | null;
  scorecard?: PersonScorecardBundle | null;
  scorecardDeliverables?: PerformanceDeliverable[];
  boardBuckets?: AttorneyBoardBuckets | null;
  canManualComplete?: boolean;
  viewingAll?: boolean;
}) {
  return (
    <MyWorkView
      mode="attorney"
      panel="board"
      initialDeliverables={initialDeliverables}
      initialCommitments={initialCommitments}
      weekStart={weekStart}
      lastWeekStart={lastWeekStart}
      currentWeekStart={currentWeekStart}
      showWeekToggle
      selectedPerson={selectedAttorney}
      viewerContactId={viewerContactId}
      canBrowsePeople={canBrowsePeople}
      people={attorneys}
      caseOptions={caseOptions}
      nameById={nameById}
      basePath="/performance/attorney"
      personSwitcherLabel="Attorney"
      scorecard={scorecard}
      scorecardDeliverables={scorecardDeliverables}
      boardBuckets={boardBuckets}
      canManualComplete={canManualComplete}
      viewingAll={viewingAll}
    />
  );
}
