"use client";

import { ChevronLeft, ChevronRight, Crown } from "lucide-react";
import { useState } from "react";
import { formatPct } from "@/lib/trophy/compute";
import type { WeeklyWinnersWeek } from "@/lib/trophy/weekly-winners";
import { Figurine } from "./sticker";
import { useRoom } from "./trophy-shell";

const names: Record<string, string> = {
  "lit-paralegal": "Lit events champion",
  calls: "Calls champion",
  texts: "Texts champion",
};

export function WeeklyWinnersPanel({ weeks, reviewing }: { weeks: WeeklyWinnersWeek[]; reviewing?: boolean }) {
  const [index, setIndex] = useState(0);
  const week = weeks[index];
  const { sound } = useRoom();
  function jump(to: number) {
    setIndex(to);
    sound("navigate");
  }
  return (
    <section className="tr-section" id="winners">
      <div className="tr-section-title">
        <Crown size={23} /><h2>{index ? "Weekly winners" : reviewing ? "Latest confirmed winners" : "Last week’s winners"}</h2>
        <i aria-hidden />
        {week && <div className="tr-week-switch">
          <button type="button" aria-label="Older week" disabled={index >= weeks.length - 1} onClick={() => jump(index + 1)}>
            <ChevronLeft size={17} /></button>
          <span aria-live="polite">{week.label}</span>
          <button type="button" aria-label="Newer week" disabled={!index} onClick={() => jump(index - 1)}>
            <ChevronRight size={17} /></button>
        </div>}
      </div>
      {!week ? <p className="tr-notice">No confirmed winners yet.</p> : <ul className="tr-winners">
        {week.rows.map(row =>
          <li key={row.key}>
            <span title={row.title}>{names[row.key] ?? row.title}</span>
            <strong>{row.status === "pending" ? "Pending" : row.status === "none" ? "No activity" : row.holder}</strong>
            <b>{(row.holderIds?.length ?? 0) > 1 && "Tie · "}{row.metric === "score" && row.result != null ? formatPct(row.result) : row.value}</b>
          </li>
        )}
        <li>
          <span><Figurine index="spotlight" />Bud Light Spotlight</span>
          <strong>{week.spotlight.holder ?? "Selection pending"}</strong>
          <b>Leadership</b>
        </li>
      </ul>}
    </section>
  );
}
