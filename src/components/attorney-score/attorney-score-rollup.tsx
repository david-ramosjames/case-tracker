"use client";

import Link from "next/link";
import { Progress } from "@/components/ui/progress";
import { getAttorneyScoreRollups } from "@/lib/attorney-score";
import { type AppUser, type AttorneyGoal, type CaseRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

export function AttorneyScoreRollupCard({
  records,
  goals,
  users,
  highlightAttorneyId,
}: {
  records: CaseRecord[];
  goals: AttorneyGoal[];
  users: AppUser[];
  highlightAttorneyId?: string | null;
}) {
  const rollups = getAttorneyScoreRollups(records, goals);

  if (rollups.length === 0) {
    return <p className="text-sm text-muted-foreground">No active cases to score yet.</p>;
  }

  const ordered =
    highlightAttorneyId != null
      ? [...rollups].sort((a, b) => {
          if (a.attorneyId === highlightAttorneyId) return -1;
          if (b.attorneyId === highlightAttorneyId) return 1;
          return b.averageScore - a.averageScore;
        })
      : rollups;

  return (
    <div className="space-y-4">
      {ordered.map((rollup) => {
        const attorney = users.find((user) => user.id === rollup.attorneyId);
        const highlighted = rollup.attorneyId === highlightAttorneyId;
        const freshnessGap = rollup.casesWithOutdatedValidation > 0;

        return (
          <div
            key={rollup.attorneyId}
            className={cn(
              "rounded-lg border bg-white p-4",
              highlighted && "border-pink-300 ring-1 ring-pink-200",
              freshnessGap && "border-amber-200",
            )}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-navy-950">{attorney?.name ?? "Unknown attorney"}</p>
                <p className="text-sm text-muted-foreground">
                  {rollup.caseCount} active case{rollup.caseCount === 1 ? "" : "s"}
                </p>
              </div>
              <div className="text-right">
                <p
                  className={cn(
                    "text-2xl font-bold tabular-nums",
                    freshnessGap ? "text-amber-800" : "text-navy-950",
                  )}
                >
                  {rollup.averageScore}%
                </p>
                <p className="text-xs text-muted-foreground">Case Tracker Score</p>
              </div>
            </div>
            <Progress value={rollup.averageScore} />
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-md bg-slate-50 px-2 py-1.5">
                <p className="text-muted-foreground">Completeness</p>
                <p className="font-semibold tabular-nums text-navy-950">{rollup.averageCompleteness}%</p>
              </div>
              <div
                className={cn(
                  "rounded-md px-2 py-1.5",
                  freshnessGap ? "bg-amber-50" : "bg-slate-50",
                )}
              >
                <p className={cn("text-muted-foreground", freshnessGap && "text-amber-800")}>
                  Freshness (90-day)
                </p>
                <p
                  className={cn(
                    "font-semibold tabular-nums",
                    freshnessGap ? "text-amber-900" : "text-navy-950",
                  )}
                >
                  {rollup.averageFreshness}%
                </p>
              </div>
            </div>
            {freshnessGap ? (
              <p className="mt-2 text-xs font-medium text-amber-900">
                {rollup.casesWithOutdatedValidation} of {rollup.caseCount} case
                {rollup.casesWithOutdatedValidation === 1 ? "" : "s"} need a 90-day field update — that is why
                Score is below Completeness.{" "}
                <Link
                  href="/cases?filter=validation-overdue&status=Active"
                  className="underline underline-offset-2 hover:text-amber-950"
                >
                  Show those cases
                </Link>
              </p>
            ) : (
              <p className="mt-2 text-xs text-emerald-700">All 90-day validation fields current</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
