"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatWeekRangeLabel, shiftWeekStart } from "@/lib/performance/weeks";
import type { WeeklyWinnersWeek, WinnerRow } from "@/lib/trophy/weekly-winners";
import { cn } from "@/lib/utils";

type WeekEntry = { status: "loading" } | { status: "error" } | { status: "ready"; week: WeeklyWinnersWeek };

/**
 * Last week ships with the wall; every older week is fetched the first time someone steps
 * back to it and then kept for the rest of the visit.
 */
export function useWeeklyWinners(
  initial: WeeklyWinnersWeek[],
  lastWeekStart: string,
  opts?: { localOnly?: boolean },
) {
  const [offset, setOffset] = useState(0);
  const [entries, setEntries] = useState<Record<string, WeekEntry>>(() =>
    Object.fromEntries(initial.map((week) => [week.weekStart, { status: "ready", week } as WeekEntry])),
  );
  const requested = useRef(new Set<string>());

  const weekStart = shiftWeekStart(lastWeekStart, -offset);
  const entry = entries[weekStart];

  useEffect(() => {
    if (opts?.localOnly) {
      if (entry?.status === "ready") return;
      const fallback = initial.find((week) => week.weekStart === weekStart);
      setEntries((prev) => ({
        ...prev,
        [weekStart]: fallback
          ? { status: "ready", week: fallback }
          : {
              status: "ready",
              week: {
                weekStart,
                label: formatWeekRangeLabel(weekStart),
                rows: (initial[0]?.rows ?? []).map((row) => ({
                  ...row,
                  status: "pending" as const,
                  holder: undefined,
                  holderId: undefined,
                  value: undefined,
                })),
                spotlight: { status: "pending" },
              },
            },
      }));
      return;
    }
    if (entry?.status === "ready" || requested.current.has(weekStart)) return;
    requested.current.add(weekStart);
    setEntries((prev) => ({ ...prev, [weekStart]: { status: "loading" } }));
    fetch(`/api/trophy/winners?week=${weekStart}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error("failed");
        return (await res.json()) as WeeklyWinnersWeek;
      })
      .then((week) => setEntries((prev) => ({ ...prev, [weekStart]: { status: "ready", week } })))
      .catch(() => {
        // Stay in `requested` so the effect doesn't loop; "Try again" clears it.
        setEntries((prev) => ({ ...prev, [weekStart]: { status: "error" } }));
      });
  }, [entry, weekStart, opts?.localOnly, initial]);

  const week = entry?.status === "ready" ? entry.week : null;
  return {
    offset,
    setOffset,
    weekStart,
    label: week?.label ?? formatWeekRangeLabel(weekStart),
    week,
    status: entry?.status ?? "loading",
    retry: () => {
      requested.current.delete(weekStart);
      setEntries((prev) => {
        const next = { ...prev };
        delete next[weekStart];
        return next;
      });
    },
  };
}

function WeeklyPerformance({ week }: { week: WeeklyWinnersWeek }) {
  const topPara = week.rows.find((row) => row.key === "score-paralegal");
  const topAtt = week.rows.find((row) => row.key === "score-attorney");
  return (
    <div className="grid gap-2 border-b border-[#f0d48a]/45 px-3 py-3 md:grid-cols-3">
      <PerformanceCard
        label="Firm goal completion"
        value="Firm score unavailable"
        note="No firm-wide completion formula is defined. Individual scores are not used."
      />
      <PerformanceCard
        label="Top paralegal"
        value={topPara?.status === "won" ? `${topPara.holder} · ${topPara.value}` : topPara ? rowRight(topPara) : "Results pending"}
        note="Highest weekly completion percentage"
      />
      <PerformanceCard
        label="Top attorney"
        value={topAtt?.status === "won" ? `${topAtt.holder} · ${topAtt.value}` : topAtt ? rowRight(topAtt) : "Results pending"}
        note="Highest weekly completion percentage"
      />
    </div>
  );
}

function PerformanceCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-[14px] bg-white/70 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#8a7b5f]">{label}</p>
      <p className="mt-1 text-sm font-extrabold text-[#1a2450]">{value}</p>
      <p className="mt-0.5 text-[11px] text-navy-800/55">{note}</p>
    </div>
  );
}

function rowRight(row: WinnerRow) {
  if (row.status === "won") return row.value ?? "";
  return row.status === "none" ? "No qualifying winner" : "Results pending";
}

export function WeeklyWinnersPanel({
  winners,
  highlightPersonId,
}: {
  winners: ReturnType<typeof useWeeklyWinners>;
  highlightPersonId?: string;
}) {
  const { week, status, offset, setOffset, label } = winners;
  const empty =
    week != null &&
    week.rows.every((row) => row.status === "pending") &&
    week.spotlight.status === "pending";

  return (
    <div className="overflow-hidden rounded-[20px] border border-[#f0d48a]/70 bg-[#fffaf0]">
      <div className="flex items-center justify-between gap-2 border-b border-[#f0d48a]/45 px-3 py-2">
        <button
          type="button"
          onClick={() => setOffset(offset + 1)}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-[#6b4f12] hover:bg-[#f0d48a]/30"
          aria-label="Older week"
        >
          <ChevronLeft className="h-4 w-4" /> Older
        </button>
        <p className="text-sm font-extrabold tabular-nums text-[#1a2450]">
          {offset === 0 ? "Last week · " : ""}
          {label}
        </p>
        <button
          type="button"
          onClick={() => setOffset(offset - 1)}
          disabled={offset === 0}
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold text-[#6b4f12] hover:bg-[#f0d48a]/30 disabled:opacity-30"
          aria-label="Newer week"
        >
          Newer <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {week ? <WeeklyPerformance week={week} /> : null}

      {status === "loading" ? (
        <p className="px-4 py-6 text-sm text-[#8a7b5f]">Loading winners…</p>
      ) : status === "error" ? (
        <div className="flex items-center justify-between gap-3 px-4 py-4">
          <p className="text-sm text-[#8a7b5f]">Couldn’t load that week.</p>
          <button
            type="button"
            onClick={winners.retry}
            className="rounded-full bg-[#f0d48a]/40 px-3 py-1 text-xs font-bold text-[#6b4f12]"
          >
            Try again
          </button>
        </div>
      ) : empty ? (
        <p className="px-4 py-6 text-sm text-[#8a7b5f]">No results were recorded for this week.</p>
      ) : week ? (
        <>
          {week.rows.map((row, i) => (
            <div
              key={row.key}
              className={cn(
                "grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1.4fr)_1fr_auto]",
                i > 0 && "border-t border-[#f0d48a]/45",
                row.holderId && row.holderId === highlightPersonId && "bg-[#fff1c9]",
              )}
            >
              <p className="text-sm font-extrabold text-[#1a2450]">
                {row.title}
                {row.badges?.length ? ` · ${row.badges.join(" + ")}` : ""}
              </p>
              <p className="text-sm font-semibold text-navy-800/70">
                {row.status === "won" ? row.holder : "—"}
              </p>
              <p
                className={cn(
                  "text-sm font-extrabold tabular-nums",
                  row.status === "won" ? "text-[#6b4f12]" : "text-navy-800/45",
                )}
              >
                {rowRight(row)}
              </p>
            </div>
          ))}
          <div className="grid gap-1 border-t border-[#f0d48a]/45 px-4 py-3 sm:grid-cols-[minmax(0,1.4fr)_1fr_auto]">
            <p className="text-sm font-extrabold text-[#1a2450]">Bud Light Spotlight</p>
            <p className="text-sm font-semibold text-navy-800/70">
              {week.spotlight.status === "won" ? week.spotlight.holder : "—"}
            </p>
            <p className="text-sm font-extrabold text-navy-800/45">
              {week.spotlight.status === "won" ? "" : "Selection pending"}
            </p>
          </div>
        </>
      ) : null}
    </div>
  );
}
