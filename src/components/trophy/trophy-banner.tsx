"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, Flame, Flower2, Leaf, Snowflake, Sparkles, Star, Sun, Target, Trophy } from "lucide-react";
import { ROLE_LABEL } from "@/lib/trophy/catalog";
import { austinSeason, collectionTotals, SEASONS, type Season } from "@/lib/trophy/showcase";
import { formatPct, shiftWeekStart, weekLabel } from "@/lib/trophy/compute";
import type { TrophyWall } from "@/lib/trophy/wall";
import { useTrophyWall } from "./trophy-wall-context";
import { useRoom } from "./trophy-shell";
import { Meter } from "./sticker";
import { GuideInvitation } from "./trophy-guide";

const scenes = { winter: Snowflake, spring: Flower2, summer: Sun, autumn: Leaf };
const pretty = (s: string) => s[0].toUpperCase() + s.slice(1);

export function TrophyBanner({ wall, firm, count, onClaim, saving, onGuide }: {
  onGuide?: () => void;
  wall: TrophyWall; firm: boolean; count: number; onClaim: () => void; saving: boolean;
}) {
  const { setPersonId } = useTrophyWall();
  const { season, setSeason } = useRoom();
  const [calendar, setCalendar] = useState(() => austinSeason(new Date()));
  useEffect(() => {
    const interval = window.setInterval(() => setCalendar(austinSeason(new Date())), 60 * 60_000);
    return () => window.clearInterval(interval);
  }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      setCompact(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    }, { rootMargin: "-64px 0px 0px" });
    if (heading.current) observer.observe(heading.current);
    return () => observer.disconnect();
  }, []);
  const title = firm ? "Firm Trophies" : "Trophy Room";
  const scene = season === "auto" ? calendar : season;
  const Weather = scenes[scene];
  const items = firm ? wall.firm : wall.personal;
  const { earned, active, streaks } = collectionTotals(items);
  const scoreRole = !firm && items.some(item => item.def.metric === "overall" && item.progress !== "Previous role");
  const role = wall.person.roles.map(r => ROLE_LABEL[r]).join(" & ");
  const hasSelector = wall.people.length > 1;
  const { value, goal, projectedRatio } = wall.quarter;
  const claimLabel = firm ? (count === 1 ? "Claim for firm" : "Claim all for firm") :
    (count === 1 ? "Claim trophy" : "Claim all");
  const stats = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = stats.current;
    const main = node?.closest("main");
    if (!node || !main) return;
    const observer = new ResizeObserver(() => {
      main.style.setProperty("--stats-height", node.offsetHeight + "px");
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      main.style.removeProperty("--stats-height");
    };
  }, [items.length]);
  return (
    <>
      <div className="tr-topbar" data-compact={compact}>
        <div className="tr-dates">
          {compact && <span className="tr-mini-title" aria-hidden><Trophy size={21} />{title}</span>}
          <span className="tr-week-date"><CalendarDays size={15} aria-hidden />
            <span>Week of <time dateTime={wall.currentWeek}>{weekLabel(wall.currentWeek)}</time></span>
          </span>
        </div>
        {firm ? <div className="tr-identity"><Star size={19} /> Ramos James Law</div> :
          <label className="tr-identity">
            <span className="tr-avatar">{wall.person.name.split(/\s+/).slice(0, 2).map(n => n[0]).join("")}</span>
            <span><strong>{wall.person.name}</strong><small>{role || (items.length ? "Signing credit" : "Staff")}</small></span>
            {hasSelector && <><ChevronDown size={17} />
              <select aria-label="View trophies for" value={wall.person.id} onChange={e => setPersonId(e.target.value)}>
                {wall.people.map(p => <option key={p.id} value={p.id}>
                  {p.name} · {p.roles.map(r => ROLE_LABEL[r]).join(" & ") || (p.id === wall.viewerId && !wall.personal.length ? "Staff" : "Signing credit")}
                </option>)}
              </select>
            </>}
          </label>}
      </div>
      <header className="tr-scene" data-season={scene} style={{ backgroundImage: "url(/trophy/" + scene + ".webp)" }}>
        <div className="tr-weather" aria-hidden>
          {Array.from({ length: 26 }, (_, i) => <i key={i} style={{
            left: (41 + (i * 23) % 58) + "%", animationDelay: -(i * 1.91) + "s",
            animationDuration: 6 + i % 8 + "s",
          }} />)}
        </div>
        <div className="tr-hero-copy">
          <label className="tr-season tr-label"><Weather size={15} />
            {pretty(scene)} in Austin<ChevronDown size={13} />
            <select aria-label="Room season" value={season} onChange={e => setSeason(e.target.value as Season | "auto")}>
              <option value="auto">Automatic · Austin time</option>
              {SEASONS.map(s => <option key={s} value={s}>{pretty(s)}</option>)}
            </select>
          </label>
          <h1 ref={heading}>{title}</h1>
          <p>Sí se puede. Let’s do it together.</p>
        </div>
        {onGuide && <GuideInvitation start={onGuide} />}
      </header>
      {items.length > 0 && <div className="tr-stats" ref={stats}>
        <div><Trophy /><div>
          <span className="tr-label"><span className="tr-stat-prefix">All-time </span>Collection</span>
          <div className="tr-collection-total"><b>{earned}<small> / {items.length}</small></b><Meter value={earned} max={items.length} /></div>
        </div></div>
        {streaks > 0 && <div><Flame /><div>
          <span className="tr-label"><span className="tr-stat-prefix">Active </span>Streaks</span><b>{active}<small> / {streaks}</small></b>
        </div></div>}
        {(firm || scoreRole) && <div className="tr-performance"><Target /><div>
          <span className="tr-label">{firm ? <><span className="tr-stat-prefix">Quarterly </span>Fee goal</> : <>Last week<span className="tr-stat-prefix">’s performance</span></>}</span>
          {firm ? <b>{goal && value != null ? formatPct(value / goal) : "Pending"}
            <small title="Case Tracker’s projection for the end of the quarter">
              {projectedRatio != null ? "Pacing at " + formatPct(projectedRatio) : "Pace pending"}
            </small>
          </b> :
            <b>{wall.lastWeekScore != null ? formatPct(wall.lastWeekScore) : "Pending"}
              <small>{wall.review ? (wall.review.stage === "review" ? "Under review" : "Awaiting results") :
                weekLabel(shiftWeekStart(wall.currentWeek, -1))}</small>
            </b>}
        </div></div>}
        {count > 0 && <button type="button" className="tr-gold" disabled={saving} onClick={onClaim}>
          <Sparkles size={17} />{saving ? "Saving…" : <>{claimLabel}{count > 1 && <b>{count}</b>}</>}
        </button>}
      </div>}
    </>
  );
}
