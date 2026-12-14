"use client";

import { Clock3, ChevronDown, ChevronRight, Flame, Sparkles, Target, X } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { CATEGORIES, METRICS, type Metric, type Filter } from "@/lib/trophy/catalog";
import { displayValue, milestoneAfter, periodLabel, type Sticker } from "@/lib/trophy/achievements";
import { formatPct, weekLabel } from "@/lib/trophy/compute";
import type { TrophyWall } from "@/lib/trophy/wall";
import { Emblem, heading, link, Meter, panel, resultText, StickerDetail, StickerTile, streakLength } from "./sticker";
import { TrophyBanner } from "./trophy-banner";
import { WeeklyWinnersPanel } from "./weekly-winners-panel";

type Open = (item: Sticker) => void;

function Highlights({ wall, open, first }: { wall: TrophyWall; open: Open; first?: Sticker }) {
  const scoreRole = wall.person.roles.some((role) => role === "attorney" || role === "paralegal");
  const titles = wall.personal.filter((s) => s.active && s.def.kind !== "streak");
  const recent = wall.personal.filter((s) => s.history.length)
    .sort((a, b) => b.history[0].start.localeCompare(a.history[0].start))[0];
  const highlights = titles.length ? titles : recent ? [recent] : first ? [first] : [];
  return (
    <div className={cn("grid gap-4", scoreRole && "md:grid-cols-[1.2fr_1fr]")}>
      <section className={panel + " flex flex-col justify-center !border-[#f1dcaa] bg-gradient-to-r from-[#fff7de] to-[#fffdf6]"}>
        <p className="mb-2 flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-[.12em] text-[#905212]">
          <Sparkles size={16} />{titles.length ? "In the spotlight" : recent ? "Recent win" : "First sticker"}
        </p>
        {highlights.length ? highlights.map((item) => {
          const win = item.history[0];
          return (
            <button key={item.def.id} type="button" onClick={() => open(item)} className="flex w-full items-center gap-4 py-1 text-left">
              <Emblem item={item} small={highlights.length > 1} locked={!win} />
              <span className="min-w-0">
                <span className={cn("block font-extrabold tracking-tight", highlights.length > 1 ? "text-base" : "text-xl")}>{item.def.title}</span>
                <span className="block text-sm text-slate-600">{win
                  ? `${resultText(item, win)} · ${periodLabel(win.start, item.def.period)}` : [item.progress, item.next].filter(Boolean).join(" · ")}</span>
              </span>
              <ChevronRight className="ml-auto shrink-0 text-amber-700" size={18} />
            </button>
          );
        }) : <p className="text-sm">Select a sticker below to see how to earn it.</p>}
      </section>
      {scoreRole && (
        <section className={panel + " flex flex-col justify-center"}>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h2 className={heading}>Weekly performance</h2>
            <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-bold text-blue-800">Open week</span>
          </div>
          <div className="my-2 flex flex-wrap items-center justify-between gap-1">
            <span className="text-3xl font-extrabold tracking-tight">{wall.score == null ? "Unavailable" : formatPct(wall.score)}</span>
            <span className="text-xs font-bold text-slate-500">{weekLabel(wall.currentWeek)}</span>
          </div>
          {wall.score != null && <Meter value={wall.score} max={1} />}
        </section>
      )}
    </div>
  );
}

function FeeGoal({ wall, open }: { wall: TrophyWall; open: Open }) {
  const { start, value, goal } = wall.quarter;
  const award = wall.firm.find((s) => s.def.metric === "fees" && s.def.kind === "award")!;
  return (
    <button type="button" onClick={() => open(award)}
      className={panel + " flex flex-col justify-center gap-3 !border-[#f1dcaa] bg-gradient-to-br from-[#fff7de] to-[#fffdf6] text-left"}>
      <div className="flex w-full items-center justify-between">
        <span className="text-xs font-extrabold uppercase tracking-[.12em] text-[#905212]">{periodLabel(start, "quarter")} · Firm goal</span>
        <Emblem item={award} small />
      </div>
      <span className={heading}>Disbursed attorney fees</span>
      {value != null && goal ? (
        <div className="w-full space-y-3">
          <p className="text-3xl font-extrabold">{formatPct(value / goal)}</p>
          <Meter value={value} max={goal} gold />
          <p className="text-sm font-bold">{displayValue("fees", value)} of {displayValue("fees", goal)}</p>
        </div>
      ) : <span className="text-sm">{award.progress}</span>}
    </button>
  );
}

function ActiveRuns({ items, open, showAll }: { items: Sticker[]; open: Open; showAll: () => void }) {
  return (
    <section className={panel}>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <h2 className={heading + " flex items-center gap-2"}><Flame size={19} className="fill-orange-100 text-orange-600" />Active streaks</h2>
        <button type="button" className={link} onClick={showAll}>View all streaks <ChevronRight size={14} /></button>
      </div>
      {items.length ? items.slice(0, 3).map((item) => {
        const run = item.run!;
        const next = milestoneAfter(run);
        return (
          <button type="button" key={item.def.id} onClick={() => open(item)}
            className="flex w-full items-center gap-3 border-t border-slate-100 py-1.5 text-left first-of-type:border-none hover:bg-orange-50/60">
            <Emblem item={item} small />
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold">{item.def.title}</span>
              <span className="block text-xs text-slate-600">{streakLength(item)} · {item.progress}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-1 text-[11px] font-bold text-slate-600" title="Next streak milestone">
              {item.pending ? "History gap" : <>
                <span aria-hidden className="flex gap-1">{Array.from({ length: 5 }, (_, i) => (
                  <span key={i} className={cn("h-2 w-2 rounded-full", i < run % 5 ? "bg-orange-500" : "bg-orange-100")} />
                ))}</span>
                {next - run} more to {next}
              </>}
            </span>
          </button>
        );
      }) : <p className="py-3 text-sm text-slate-600">Qualify for a full reporting period to start a streak. Open periods are still in progress.</p>}
    </section>
  );
}

function WithinReach({ items, open }: { items: Sticker[]; open: Open }) {
  return (
    <section className={panel}>
      <h2 className={heading + " mb-1.5 flex items-center gap-2"}><Target size={19} className="text-pink-600" />Within reach</h2>
      {items.length ? items.slice(0, 3).map((item) => (
        <button key={item.def.id} type="button" onClick={() => open(item)}
          className="flex w-full items-center gap-3 border-t border-slate-100 py-1.5 text-left first-of-type:border-none hover:bg-pink-50/60">
          <Emblem item={item} small />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center justify-between gap-x-2">
              <span className="text-sm font-extrabold">{item.def.title}</span>
              <span className="text-xs font-extrabold text-pink-700">{item.next}</span>
            </span>
            <span className="flex items-center gap-3">
              <span className="min-w-0 flex-1"><Meter value={item.current!} max={item.target!} /></span>
              <span className="text-xs text-slate-600">{item.progress}</span>
            </span>
          </span>
        </button>
      )) : <p className="py-3 text-sm text-slate-600">See the collection for the next goal.</p>}
    </section>
  );
}

function Service({ wall }: { wall: TrophyWall }) {
  const { care } = wall;
  if (!care) return null;
  const sentiment = wall.person.roles.some((r) => r === "attorney" || r === "paralegal");
  return (
    <aside className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-slate-200 bg-white/70 px-4 py-2.5 text-[13px]">
      <h2 className="font-extrabold">Client service <span className="ml-1 text-xs font-semibold text-slate-500">Live</span></h2>
      {care.assigned ? <>
        <span>30+ days without contact <b className="ml-1">{care.contact ?? "Unavailable"}</b></span>
        {sentiment && <span>Negative sentiment <b className="ml-1">{care.sentiment ?? "Unavailable"}</b></span>}
        <span>Responses due <b className="ml-1">{care.responses ?? "Unavailable"}</b></span>
      </> : <span>No assigned clients</span>}
    </aside>
  );
}

function WeeklyReview({ wall, firm }: { wall: TrophyWall; firm: boolean }) {
  const review = wall.review;
  if (!review) return null;
  const values = firm ? review.firm : review.personal;
  const visible = new Set((firm ? wall.firm : wall.personal).map((s) => s.def.metric));
  const metrics = (Object.keys(values) as Metric[]).filter((m) =>
    m !== "contact" && m !== "sentiment" && visible.has(m) && values[m] != null);
  const care = !firm && review.care;
  const updating = review.stage === "review";
  return (
    <aside className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-amber-950" aria-label="Weekly review">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-extrabold">
          <Clock3 size={17} />{updating ? "Last week is under review" :
            review.stage === "publishing" ? "Finalizing last week’s awards" : "Waiting for last week’s results"}
        </h2>
        <span className="text-xs font-semibold">{weekLabel(review.week)}</span>
        <span className="text-xs font-semibold sm:ml-auto">{updating
          ? "Corrections until noon Central · Awards at 12:05 PM" : "Awards appear after the results are verified."}</span>
      </div>
      {metrics.length > 0 && <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-2 border-t border-amber-200/80 pt-2">
        {metrics.map((key) => <div key={key} className="flex items-baseline gap-1.5">
          <dt className="text-xs">{key === "coverage" ? "Days over 5 misses" : METRICS[key]}</dt>
          <dd className="font-extrabold tabular-nums">{displayValue(key, values[key]!)}</dd>
        </div>)}
      </dl>}
      {care && care.assigned > 0 && <p className="mt-2 text-xs">
        Monday service check · 30+ days <b>{care.contact ?? "Pending"}</b>
        {care.sentiment != null && <> · Negative sentiment <b>{care.sentiment}</b></>}
        {" · "}Responses due <b>{care.responses ?? "Pending"}</b>
      </p>}
    </aside>
  );
}

// Compare snapshots of the same collection. Do not greet a first visit with
// every old win, or issue fresh celebrations merely for switching employees.
function Celebrations({ items, owner }: { items: Sticker[]; owner: string }) {
  const [wins, setWins] = useState<string[]>([]);
  useEffect(() => {
    const key = "rjl-trophy-v1-" + owner;
    try {
      const previous = JSON.parse(localStorage.getItem(key) ?? "null");
      const seen: Record<string, string> = { ...previous };
      const fresh: string[] = [];
      for (const item of items) {
        const event = item.def.kind === "streak" ? item.history.find((w) => w.milestone) ?? item.history.at(-1) : item.history[0];
        if (!event) continue;
        const id = item.def.id;
        const marker = event.start + "-" + String(event.milestone ?? 0).padStart(6, "0");
        if (previous && marker > (previous[id] ?? "")) {
          const label = item.def.kind === "record" ? "Record" : item.def.kind === "streak" ? "Streak" : "";
          fresh.push([label, item.def.title, event.milestone].filter(Boolean).join(" · "));
        }
        if (marker > (seen[id] ?? "")) seen[id] = marker;
      }
      localStorage.setItem(key, JSON.stringify(seen));
      if (fresh.length) setWins(fresh);
    } catch { /* Private browsing can disable local storage. */ }
  }, [items, owner]);
  return wins.length ? <div role="status" className="flex items-center justify-between gap-3 rounded-xl bg-amber-100 p-3 text-sm font-bold">
    <p>New wins! {wins.join(" • ")}</p><button type="button" aria-label="Dismiss wins" onClick={() => setWins([])}><X size={18} /></button>
  </div> : null;
}

export function TrophyHome({ wall, firm, initialFilter }: { wall: TrophyWall; firm: boolean; initialFilter?: Filter }) {
  const items = firm ? wall.firm : wall.personal;
  const [filter, setFilter] = useState<Filter>(initialFilter ?? "all");
  const [expanded, setExpanded] = useState(!!initialFilter);
  const [detail, open] = useState<Sticker | null>(null);
  const active = items.filter((s) => s.def.kind === "streak" && s.active).sort((a, b) => b.run! - a.run!);
  const close = items.filter((s) => s.def.kind === "award" && s.def.metric !== "fees" && s.remaining != null && s.target && s.current != null)
    .sort((a, b) => a.remaining! / a.target! - b.remaining! / b.target!);
  const first = !firm && !items.some((s) => s.history.length)
    ? items.filter((s) => s.def.kind === "streak" && s.def.metric !== "overall" && !s.unavailable && s.target && s.current != null)
      .sort((a, b) => Number(!!b.current) - Number(!!a.current) || (a.target! - a.current!) - (b.target! - b.current!))[0]
      ?? close[0] : undefined;
  const filtered = items.filter((s) => filter === "all" || s.def.kind === filter).sort((a, b) => {
    const priority = (s: Sticker) => s.active ? 3 : s.history.length ? 2 : s.unavailable ? 0 : 1;
    return priority(b) - priority(a) || (b.run ?? 0) - (a.run ?? 0);
  });
  // Feature a mix of achievements before repeating a category on the first shelf.
  if (filter === "all") {
    const firstOfKind = new Set(["champion", "award", "record", "streak"]
      .map((kind) => filtered.find((s) => s.def.kind === kind)));
    filtered.sort((a, b) => Number(firstOfKind.has(b)) - Number(firstOfKind.has(a)));
  }
  const earned = items.filter((s) => s.history.length).length;
  const showRuns = () => {
    setFilter("streak");
    setExpanded(true);
    const section = document.getElementById("shelves");
    section?.focus({ preventScroll: true });
    section?.scrollIntoView({ block: "start" });
  };

  return (
    <div className="space-y-3.5 text-[#172344]">
      <TrophyBanner wall={wall} firm={firm} />
      <WeeklyReview wall={wall} firm={firm} />
      {!items.length ? <div className={panel}>No eligible role is linked to this account. You can still view Firm Trophies.</div> : <>
        {(firm || wall.viewerId === wall.person.id) && <Celebrations items={items} owner={firm ? "firm" : wall.person.id} />}
        {firm ? <div className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
          <WeeklyWinnersPanel key={wall.winners[0]?.weekStart} weeks={wall.winners} reviewing={!!wall.review} />
          <FeeGoal wall={wall} open={open} />
        </div> : <Highlights wall={wall} open={open} first={first} />}
        <div className="grid gap-4 md:grid-cols-2">
          <ActiveRuns items={active} open={open} showAll={showRuns} />
          <WithinReach items={close.filter((s) => s !== first && (s.current! / s.target! >= 0.4 || s.remaining! <= 2))} open={open} />
        </div>
        {!firm && <Service wall={wall} />}
        <section id="shelves" aria-label={firm ? "Firm collection" : "My collection"} tabIndex={-1} className="scroll-mt-20 focus:outline-none">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h2 className="text-xl font-extrabold tracking-tight">{firm ? "Firm Collection" : "My Collection"}</h2>
              <span className="rounded-full bg-[#e9e8fa] px-2.5 py-1 text-xs font-extrabold text-[#424083]">{earned} / {items.length} earned</span>
            </div>
            <div role="group" aria-label="Filter collection" className="flex flex-wrap items-center gap-1">
              {(Object.keys(CATEGORIES) as Filter[]).filter((key) => key === "all" || items.some((s) => s.def.kind === key)).map((key) =>
                <button type="button" key={key} aria-pressed={key === filter} onClick={() => { setFilter(key); setExpanded(key !== "all"); }}
                  className={cn("rounded-full px-2 py-2 text-xs font-extrabold sm:px-3.5 sm:text-[13px]",
                    key === filter ? "bg-[#18254b] text-white" : "text-slate-600 hover:bg-white")}>{CATEGORIES[key]}</button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {filtered.slice(0, expanded ? undefined : 12).map((item) => <StickerTile key={item.def.id} item={item} onOpen={open} />)}
          </div>
          {filtered.length > 12 && <div className="mt-6 flex justify-center"><button type="button" aria-expanded={expanded} className={link + " bg-white px-5 py-3 shadow-sm"}
            onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer" : `Show all ${filtered.length} stickers`}<ChevronDown size={16} className={expanded ? "rotate-180" : ""} /></button></div>}
        </section>
        {wall.refreshedAt && <p className="text-right text-xs text-slate-500">Updated {new Date(wall.refreshedAt).toLocaleString("en-US", {
          timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
        })}</p>}
        {detail && <StickerDetail item={items.find((s) => s.def.id === detail.def.id) ?? detail} close={() => open(null)} since={wall.historySince} />}
      </>}
    </div>
  );
}
