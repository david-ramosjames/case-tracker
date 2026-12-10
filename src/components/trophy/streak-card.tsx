"use client";

import { cn } from "@/lib/utils";

/** Weeks of history the wall loads — the longest streak it can show today. */
export const TRACKED_WEEKS = 25;
const MILESTONES = [5, 10, 15, 20, 25];
const RADIUS = 30;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** Fraction of the ring filled toward the next multiple of five. */
export function ringFraction(count: number) {
  if (count <= 0) return 0;
  const into = count % 5;
  return into === 0 ? 1 : into / 5;
}

export function nextMilestone(count: number) {
  return (Math.floor(count / 5) + 1) * 5;
}

export function StreakCard({
  title,
  goal,
  count,
  best,
  detail,
  maxWeeks,
}: {
  title: string;
  goal: string;
  count: number;
  best: number;
  detail: string;
  /** Weeks of history tracked — the longest streak the board can currently show. */
  maxWeeks: number;
}) {
  const active = count > 0;
  const fraction = ringFraction(count);
  const upNext = nextMilestone(count);
  const toGo = upNext - count;
  const scale = Math.max(MILESTONES[MILESTONES.length - 1]!, Math.ceil(maxWeeks / 5) * 5);
  const chips = MILESTONES.filter((value) => value <= scale);

  return (
    <div
      className={cn(
        "flex gap-4 rounded-[20px] border px-4 py-3.5",
        active
          ? "border-pink-200 bg-gradient-to-br from-[#fff7fb] to-white"
          : "border-[#e4dcc8] bg-[#fbf7ef]",
      )}
    >
      <div className="relative h-[76px] w-[76px] shrink-0">
        <svg viewBox="0 0 76 76" className="h-full w-full -rotate-90">
          <circle cx="38" cy="38" r={RADIUS} fill="none" stroke="#eadfc9" strokeWidth="7" />
          <circle
            cx="38"
            cy="38"
            r={RADIUS}
            fill="none"
            stroke={active ? "#d4a84b" : "#d7cbb3"}
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-extrabold leading-none tabular-nums text-[#1a2450]">{count}</span>
          <span className="mt-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-[#8a7b5f]">
            {count === 1 ? "week" : "weeks"}
          </span>
        </div>
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-extrabold text-[#1a2450]">{title}</p>
        <p className="mt-0.5 text-xs text-navy-800/65">{goal}</p>
        <p className="mt-1.5 text-sm font-semibold text-[#5c5344]">{detail}</p>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {chips.map((value) => {
            const reached = best >= value;
            const current = count >= value;
            return (
              <span
                key={value}
                title={reached ? `Reached ${value} weeks` : `${value} weeks`}
                className={cn(
                  "inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 text-[11px] font-extrabold tabular-nums",
                  current
                    ? "border-[#d4a84b] bg-[#d4a84b] text-white"
                    : reached
                      ? "border-[#d4a84b] bg-[#fff4d2] text-[#6b4f12]"
                      : "border-[#d7cbb3] bg-white text-[#a89c82]",
                )}
              >
                {value}
              </span>
            );
          })}
          <span className="ml-1 text-[11px] font-semibold text-navy-800/55">
            Best {best} · {active ? `${toGo} more to reach ${upNext}` : "start a new run"}
          </span>
        </div>
        <p className="mt-1 text-[10px] text-navy-800/40">
          Tracked over the last {maxWeeks} weeks · filled = current run, outlined = reached before
        </p>
      </div>
    </div>
  );
}
