"use client";

import { PersonScorecardView } from "@/components/performance/person-scorecard-view";
import { PersonSwitcher } from "@/components/performance/person-switcher";
import { formatAttainmentPct, type PersonScorecardBundle } from "@/lib/performance/person-scorecard";
import { goalStatus } from "@/lib/performance/pair-metrics";
import { type AppUser } from "@/lib/types";
import { cn } from "@/lib/utils";

export type StaffScorecardReviewItem = {
  person: AppUser;
  scorecard: PersonScorecardBundle;
};

function overallTone(overall: number | null) {
  const status = overall == null ? "neutral" : goalStatus(overall, 1);
  if (status === "critical") return "text-red-800";
  if (status === "behind") return "text-amber-800";
  if (status === "ahead") return "text-emerald-800";
  return "text-navy-950";
}

export function StaffScorecardsReview({
  roleLabel,
  people,
  items,
  basePath,
  switcherLabel,
}: {
  roleLabel: "Paralegal" | "Attorney";
  people: AppUser[];
  items: StaffScorecardReviewItem[];
  basePath: string;
  switcherLabel: string;
}) {
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-navy-950">All {roleLabel.toLowerCase()}s</h2>
          <p className="text-sm text-muted-foreground">
            Scorecard review — scroll everyone&apos;s last week and this week. Pick a person to open their
            full board.
          </p>
        </div>
        <PersonSwitcher
          people={people}
          selectedId={null}
          basePath={basePath}
          label={switcherLabel}
          includeAll
          allSelected
        />
      </div>

      <div className="space-y-10">
        {items.map(({ person, scorecard }) => (
          <section key={person.id} className="space-y-4 border-t border-slate-200 pt-8 first:border-t-0 first:pt-0">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-navy-950">{person.name}</h3>
                <p className="text-xs text-muted-foreground">
                  Last week{" "}
                  <span className={cn("font-semibold", overallTone(scorecard.lastWeek.overall))}>
                    {formatAttainmentPct(scorecard.lastWeek.overall)}
                  </span>
                  <span className="mx-1.5 text-slate-300" aria-hidden>
                    ·
                  </span>
                  This week{" "}
                  <span className={cn("font-semibold", overallTone(scorecard.thisWeekExpected.overall))}>
                    {formatAttainmentPct(scorecard.thisWeekExpected.overall)} committed
                  </span>
                  <span className="mx-1 text-slate-300" aria-hidden>
                    /
                  </span>
                  <span className={cn("font-semibold", overallTone(scorecard.thisWeekExpected.doneOverall ?? null))}>
                    {formatAttainmentPct(scorecard.thisWeekExpected.doneOverall ?? null)} done
                  </span>
                </p>
              </div>
              <a
                href={`${basePath}?person=${encodeURIComponent(person.id)}`}
                className="text-sm font-medium text-pink-700 hover:underline"
              >
                Open board →
              </a>
            </div>
            <PersonScorecardView bundle={scorecard} personName={person.name} />
          </section>
        ))}
      </div>
    </div>
  );
}
