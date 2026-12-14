"use client";

import { Award, Clock3, Crown, Flame, HeartHandshake, Trophy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { METRICS, type Metric } from "@/lib/trophy/catalog";
import { displayValue, periodLabel, type Sticker } from "@/lib/trophy/achievements";
import { weekLabel } from "@/lib/trophy/compute";
import { claimScope, pendingWins, shelves, winKey } from "@/lib/trophy/showcase";
import type { TrophyWall } from "@/lib/trophy/wall";
import { AwardReveal, StickerDetail, StickerTile } from "./sticker";
import { TrophyBanner } from "./trophy-banner";
import { useRoom } from "./trophy-shell";
import { WeeklyWinnersPanel } from "./weekly-winners-panel";

function Service({ wall }: { wall: TrophyWall }) {
  const { care } = wall;
  if (!care) return null;
  const sentiment = wall.person.roles.some(r => r === "attorney" || r === "paralegal");
  return (
    <aside className="tr-service">
      <h2><HeartHandshake size={18} /> Client service <small>Live</small></h2>
      {care.assigned ? <>
        <span>30+ days without contact <b>{care.contact ?? "Unavailable"}</b></span>
        {sentiment && <span>Negative sentiment <b>{care.sentiment ?? "Unavailable"}</b></span>}
        <span>Responses due <b>{care.responses ?? "Unavailable"}</b></span>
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
    <aside className="tr-review" aria-label="Weekly review">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-extrabold">
          <Clock3 size={17} />{updating ? "Last week is under review" :
            review.stage === "publishing" ? "Finalizing last week’s awards" : "Waiting for last week’s results"}
        </h2>
        <span className="text-xs font-semibold">{weekLabel(review.week)}</span>
        <span className="text-xs font-semibold sm:ml-auto">{updating
          ? "Corrections until noon Central · Awards at 12:05 PM" : "Awards appear after the results are verified."}</span>
      </div>
      {metrics.length > 0 && <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-2 border-t border-amber-200/20 pt-2">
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

const sections = {
  award: { label: "Awards", icon: Award },
  streak: { label: "Streaks", icon: Flame },
  record: { label: "Records", icon: Trophy },
  champion: { label: "Weekly titles", icon: Crown },
};

// Divide the collection evenly across complete shelves, without a lone
// trophy on the last row when there's room to balance them.
function rows(items: Sticker[], columns: number) {
  const count = Math.ceil(items.length / columns);
  return Array.from({ length: count }, (_, i) => items.slice(
    Math.ceil(i * items.length / count), Math.ceil((i + 1) * items.length / count)
  ));
}

function readClaims(scope: string): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(scope) ?? "[]");
    if (Array.isArray(saved)) return new Set(saved.filter(k => typeof k === "string"));
  } catch { /* Private browsing can block storage. */ }
  return new Set();
}

export function TrophyHome({ wall, firm }: { wall: TrophyWall; firm: boolean }) {
  const items = firm ? wall.firm : wall.personal;
  const { preview, sound } = useRoom();
  const scope = claimScope(wall.viewerId, wall.person.id, firm, preview);
  const [seen, setSeen] = useState<Set<string> | null>(null);
  const [detailId, open] = useState<string>();
  const [reveal, show] = useState<Sticker[]>([]);
  const cabinet = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(6);
  const detail = items.find(item => item.def.id === detailId);
  const { start, goal, value } = wall.quarter;
  useEffect(() => {
    const node = cabinet.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setColumns(Math.max(2, Math.min(6, Math.floor(entry.contentRect.width / 176)))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!scope) return;
    setSeen(readClaims(scope));
    function sync(event: StorageEvent) {
      if (scope && event.key === scope) setSeen(readClaims(scope));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [scope]);

  const pending = scope && seen ? pendingWins(items, seen) : [];
  function claim(requested: Sticker[]) {
    if (!scope || !seen) return;
    const updated = new Set([...seen, ...readClaims(scope)]);
    const wins = pendingWins(requested, updated);
    for (const item of wins) updated.add(winKey(item)!);
    setSeen(updated);
    if (!wins.length) return;
    try { localStorage.setItem(scope, JSON.stringify([...updated])); } catch { /* Keep session state. */ }
    open(undefined);
    show(wins);
    sound("claim");
  }

  return (
    <>
      <TrophyBanner wall={wall} firm={firm} count={pending.length} onClaim={() => claim(pending)} />
      <WeeklyReview wall={wall} firm={firm} />
      {firm ? <>
        <aside className="tr-service">
          <h2>{periodLabel(start, "quarter")} · Disbursed attorney fees</h2>
          <span>{goal && value != null ? <><b>{displayValue("fees", value)}</b> of {displayValue("fees", goal)}</> : "Goal progress pending"}</span>
        </aside>
        <WeeklyWinnersPanel key={wall.winners[0]?.weekStart} weeks={wall.winners} reviewing={!!wall.review} />
      </> : <Service wall={wall} />}
      <div ref={cabinet} id="shelves" tabIndex={-1}>
        {!items.length && <p className="tr-notice">No eligible role is linked to this account. You can still view Firm Trophies.</p>}
        {shelves(items).map(group => {
          const { label, icon: Icon } = sections[group.kind];
          return (
            <section className="tr-section" id={"tr-" + group.kind} key={group.kind}>
              <div className="tr-section-title">
                <Icon size={23} />
                <h2>{label}</h2>
                <i aria-hidden />
                <span>{group.items.filter(s => s.history.length).length} / {group.items.length} earned</span>
              </div>
              {rows(group.items, columns).map((row, i) =>
                <div key={i} className="tr-shelf" style={{ gridTemplateColumns: "repeat(" + row.length + ", minmax(0, 1fr))" }}>
                  {row.map(item => <StickerTile key={item.def.id} item={item}
                    onOpen={() => { open(item.def.id); sound("open"); }}
                    onClaim={pending.includes(item) ? () => claim([item]) : undefined} />)}
                </div>)}
            </section>
          );
        })}
      </div>
      <footer className="tr-footer">
        <span>Week of {weekLabel(wall.currentWeek)}</span>
        {wall.refreshedAt && <span>Updated {new Date(wall.refreshedAt).toLocaleString("en-US", {
          timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
        })}</span>}
      </footer>
      {detail && <StickerDetail item={detail} close={() => open(undefined)} since={wall.historySince}
        claim={pending.includes(detail) ? () => claim([detail]) : undefined} />}
      {reveal.length > 0 && <AwardReveal key={winKey(reveal[0])} items={reveal} close={() => show([])} firm={firm}
        next={pending.length ? () => claim([pending[0]]) : undefined} />}
    </>
  );
}
