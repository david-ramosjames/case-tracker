"use client";

import { awardState, type AwardDef } from "@/lib/trophy/catalog";
import { streakBoardRow } from "@/lib/trophy/streak-board";
import { type TrophyWall } from "@/lib/trophy/wall";
import { cn } from "@/lib/utils";

export function StreakBoard({
  awards,
  wall,
  empty,
}: {
  awards: AwardDef[];
  wall: TrophyWall;
  empty: string;
}) {
  if (!awards.length) {
    return (
      <p className="rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-5 text-sm text-[#8a7b5f]">
        {empty}
      </p>
    );
  }

  return (
    <div className="overflow-hidden rounded-[18px] border border-[#e4dcc8] bg-white">
      <div className="hidden grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_7rem_minmax(0,1fr)_minmax(0,1fr)] gap-3 border-b border-[#e4dcc8] bg-[#fbf7ef] px-4 py-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8a7b5f] lg:grid">
        <span>Goal</span>
        <span>This period</span>
        <span>Current run</span>
        <span>Best</span>
        <span>Next</span>
      </div>
      <p className="border-b border-[#efe7d8] px-4 py-2 text-xs text-navy-800/55">
        Milestones at 5, 10, 15, 20, and 25. Best is the longest run in the last 25 weeks. Current run counts completed periods only.
      </p>
      {awards.map((award, index) => {
        const state = awardState(award, wall.states);
        const row = streakBoardRow(award, state);
        return (
          <div
            key={award.id}
            className={cn(
              "grid gap-1 px-4 py-3 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_7rem_minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-3",
              index > 0 && "border-t border-[#efe7d8]",
              row.active ? "bg-[#fffaf0]" : "bg-white",
            )}
          >
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8a7b5f] lg:hidden">Goal</p>
              <p className="text-sm font-extrabold text-[#1a2450]">{row.goal}</p>
              <p className="text-xs text-navy-800/50">{award.title}</p>
            </div>
            <Cell label="This period" value={row.thisWeek} />
            <Cell label="Current run" value={row.currentRun} />
            <Cell label="Best" value={row.best} />
            <Cell label="Next" value={row.action} strong />
          </div>
        );
      })}
    </div>
  );
}

function Cell({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8a7b5f] lg:hidden">{label}</p>
      <p className={cn("text-sm tabular-nums", strong ? "font-extrabold text-[#6b4f12]" : "font-semibold text-[#5c5344]")}>
        {value}
      </p>
    </div>
  );
}
