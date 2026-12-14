"use client";

import { ChevronLeft, ChevronRight, Crown, Star } from "lucide-react";
import { useState } from "react";
import type { WeeklyWinnersWeek } from "@/lib/trophy/weekly-winners";
import { heading, panel } from "./sticker";

const names: Record<string, string> = {
  "lit-paralegal": "Lit events champion",
  calls: "Calls champion",
  texts: "Texts champion",
};

export function WeeklyWinnersPanel({ weeks, reviewing }: { weeks: WeeklyWinnersWeek[]; reviewing?: boolean }) {
  const [index, setIndex] = useState(0);
  const week = weeks[index];
  return (
    <section className={panel + " scroll-mt-20"} id="winners">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-1">
        <h2 className={heading}>{index ? "Weekly winners" : reviewing ? "Latest confirmed winners" : "Last week’s winners"}</h2>
        <div className="flex items-center gap-1">
          <button type="button" aria-label="Older week" disabled={index >= weeks.length - 1} onClick={() => setIndex(index + 1)}
            className="rounded-lg bg-slate-100 p-1.5 disabled:opacity-30"><ChevronLeft size={16} /></button>
          <span className="min-w-28 text-center text-xs font-bold" aria-live="polite">{week?.label}</span>
          <button type="button" aria-label="Newer week" disabled={!index} onClick={() => setIndex(index - 1)}
            className="rounded-lg bg-slate-100 p-1.5 disabled:opacity-30"><ChevronRight size={16} /></button>
        </div>
      </div>
      {!week && <p className="py-4 text-sm text-slate-600">No confirmed winners yet.</p>}
      {week && <ul className="divide-y divide-slate-100 text-[13px]">
        {week.rows.map((row) => (
          <li key={row.key} className="grid grid-cols-[1.1fr_1fr_auto] items-center gap-2 py-1">
            <span title={row.title} className="flex items-center gap-2 font-bold"><Crown className="shrink-0 text-amber-600" size={15} />{names[row.key] ?? row.title}</span>
            <span className="text-slate-600">{row.status === "pending" ? "Pending" : row.status === "none" ? "No activity" : row.holder}</span>
            <span className="font-extrabold">{(row.holderIds?.length ?? 0) > 1 && "Tie · "}{row.value}</span>
          </li>
        ))}
        <li className="flex flex-wrap items-center gap-x-3 pt-2 text-pink-800">
          <span className="flex items-center gap-2 font-extrabold"><Star size={15} />Bud Light Spotlight</span>
          <span>{week.spotlight.holder ?? "Selection pending"}</span>
          <span className="ml-auto text-xs text-slate-500">Leadership</span>
        </li>
      </ul>}
    </section>
  );
}
