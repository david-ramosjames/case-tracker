"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Award, ChevronLeft, ChevronRight, Compass, Crown, Flame, Landmark, Sparkles, Trophy, Users, X } from "lucide-react";
import { ROLE_LABEL } from "@/lib/trophy/catalog";
import { displayValue } from "@/lib/trophy/achievements";
import { STREAK_TIERS, streakProgress } from "@/lib/trophy/showcase";
import type { RevealStyle } from "@/lib/trophy/reveals";
import { lessons, tourExamples, tourLabels, tourStops, tourTracks, type TourStop, type Track } from "@/lib/trophy/tour";
import type { TrophyWall } from "@/lib/trophy/wall";
import { visitShelf } from "./laura";
import { AwardReveal } from "./sticker";
import { useTrophyWall } from "./trophy-wall-context";

const icons = {
  milestones: Award, streaks: Flame, personal: Trophy, firm: Landmark,
  individual: Users, winners: Crown, claim: Sparkles,
};

// Keep the selected stop above the cabinet. The real personal and team
// cabinets can then mount in turn without changing the URL or browser history.
export function useTrophyTour(wall: TrophyWall | null, team: boolean, close: () => void) {
  const [choice, select] = useState<Track>();
  const [step, go] = useState<TourStop["id"]>();
  const [theme, practice] = useState<RevealStyle>();
  const origin = useRef(0);
  const active = !!wall;
  useLayoutEffect(() => { if (active) origin.current = window.scrollY; }, [active]);
  const tracks: Track[] = team || !wall ? ["firm"] : tourTracks(wall);
  const track = choice && tracks.includes(choice) ? choice : tracks[0];
  const stops = useMemo(() => wall ? tourStops(wall, track) : [], [wall, track]);
  if (!wall) return null;
  const index = stops.findIndex(stop => stop.id === step);
  const current = stops[index];

  function finish() {
    practice(undefined);
    go(undefined);
    select(undefined);
    close();
    window.scrollTo({ top: origin.current, behavior: "instant" });
  }

  return { tracks, track, select, stops, current, index, go, finish, theme, practice,
    firm: current?.firm ?? track === "firm" };
}

type Walkthrough = NonNullable<ReturnType<typeof useTrophyTour>>;

function instructions(step: TourStop, track: Track) {
  const lesson = lessons[track];
  switch (step.id) {
    case "milestones": {
      const [first, second] = step.item.def.thresholds ?? [];
      return <>{lesson.activity} Reach <b>{first}</b> to unlock it{second && <> and <b>{second}</b> to upgrade it</>}. The goal resets each month.</>;
    }
    case "streaks": {
      const { next } = streakProgress(step.item);
      const tier = STREAK_TIERS.find(t => t.weeks === next);
      return <>{lesson.habit} {step.item.pending || step.item.unavailable
        ? "The bar counts confirmed weeks in a row."
        : tier ? <>Reach <b>{next} weeks</b> in a row to earn <b>{tier.name}</b>.</>
          : <>Your next milestone is <b>{next} weeks</b> in a row.</>}</>;
    }
    case "personal": {
      const { history, roleHistory, def } = step.item;
      if (def.closingOnly) return <>Your record is the most disbursements completed across the firm in a confirmed week since you took on this work. Beat that total to set a new personal best.</>;
      return history[0] && roleHistory[0]
        ? <>Your best week is <b>{displayValue(def.metric, history[0].value)}</b>. The firm individual best is <b>{displayValue(def.metric, roleHistory[0].value)}</b>, the most by one person in this group.</>
        : <>Your best week appears above the <b>firm individual best</b>, the most by one person in this group.</>;
    }
    case "firm": {
      const { history, def } = step.item;
      return <>This record combines the whole firm’s work. {history[0]
        ? <>Our best {def.period} was <b>{displayValue(def.metric, history[0].value)} {def.title.toLowerCase()}</b>.</>
        : <>The best {def.period} appears once results are confirmed.</>}</>;
    }
    case "individual":
      return <>These are the best weeks by <b>one person</b> in each role. Each entry shows the record holder, result and week.</>;
    case "winners":
      return <>{lesson.title} Ties share the title. Use the arrows to see earlier weeks.</>;
    case "claim":
      return <>Use <b>Claim</b> on a confirmed win or <b>Claim all</b> at the top. One firm claim counts for everyone. Practice here without saving.</>;
  }
}

// Anchor by award ID after the responsive grid has laid out. Keep the
// section heading in view whenever it fits above the highlighted trophy.
function spotlight(panel: HTMLElement, cabinet: HTMLElement, step: TourStop) {
  const main = cabinet.closest("main")!;
  const tile = step.item && cabinet.querySelector<HTMLElement>('.tr-piece[data-award-id="' + step.item.def.id + '"]');
  const section = tile?.closest<HTMLElement>(".tr-section")
    ?? main.querySelector<HTMLElement>(step.id === "individual" ? ".tr-book" : "#winners");
  if (!section) return;
  const target = tile ?? section;
  const stats = main.querySelector<HTMLElement>(".tr-stats");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const room = main.closest(".tr-room")!;
  section.dataset.touring = "true";
  if (tile) tile.dataset.guided = "true";
  let actor: ReturnType<typeof visitShelf>;
  let timer: number;
  let lastHeight = 0;
  function align() {
    const top = Math.max(...Array.from(room.querySelectorAll<HTMLElement>(".tr-mobile, .tr-topbar, .tr-stats"), el => {
      const style = getComputedStyle(el);
      return style.position === "sticky" ? (parseFloat(style.top) || 0) + el.offsetHeight : 0;
    })) + 12;
    const bottom = panel.getBoundingClientRect().top - 14;
    const space = bottom - top;
    if (lastHeight === space) return;
    const first = lastHeight === 0;
    lastHeight = space;
    const head = section!.getBoundingClientRect().top;
    const rect = target.getBoundingClientRect();
    const y = rect.bottom - head <= space + 4 || !tile ? head : rect.top - Math.max(0, (space - rect.height) / 2);
    const distance = y - top;
    window.scrollBy({ top: distance, behavior: first && !reduced ? "smooth" : "instant" });
    if (first && tile && !reduced) {
      timer = window.setTimeout(() => { actor = visitShelf(tile, "point"); }, Math.min(510, Math.abs(distance) * .55));
    }
  }
  align();
  const observer = new ResizeObserver(align);
  observer.observe(panel);
  if (stats) observer.observe(stats);
  window.addEventListener("resize", align);
  return () => {
    observer.disconnect();
    window.removeEventListener("resize", align);
    clearTimeout(timer);
    actor?.remove();
    delete section.dataset.touring;
    if (tile) delete tile.dataset.guided;
  };
}

export function TrophyTour({ tour, cabinet, columns, play, stop, preview, inspect }: {
  tour: Walkthrough; cabinet: RefObject<HTMLElement | null>; columns: number;
  play: () => RevealStyle; stop: () => void; preview: boolean; inspect: (id: string) => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [visit, revisit] = useState(0);
  const { setPersonId, wall } = useTrophyWall();
  const { current, stops, index, go, track, tracks, theme, practice } = tour;
  const choices = preview && track !== "firm" ? [...new Set([...tracks, ...Object.keys(ROLE_LABEL) as Track[]])] : tracks;
  const next = stops[index + 1];
  const item = current?.item;
  const Icon = current ? icons[current.id] : Compass;
  const claim = current?.id === "claim";
  const finish = () => {
    stop();
    tour.finish();
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".tr-tour-dock button, #shelves")?.focus({ preventScroll: true }));
  };

  useEffect(() => stop, [stop]);
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) finish();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  });
  useLayoutEffect(() => {
    if (theme || !panel.current || !cabinet.current) return;
    heading.current?.focus({ preventScroll: true });
    if (current) return spotlight(panel.current, cabinet.current, current);
  }, [current, columns, cabinet, theme, visit]);

  if (theme && wall) {
    const { award } = tourExamples(track, wall.currentWeek);
    return <AwardReveal items={[award]} theme={theme} firm={tour.firm} close={finish}
      preview={{ practice: true, shuffle: () => practice(play()), unavailable: false,
        back: () => { stop(); practice(undefined); } }} />;
  }

  return (
    <section className="tr-walk" ref={panel} aria-label="Trophy Room tour">
      <button className="tr-walk-close" type="button" aria-label="End tour" onClick={finish}><X size={18} /></button>
      <div className="tr-walk-main">
        <div className="tr-walk-art" aria-hidden>
          {current ? <Icon size={36} /> : <Image src="/trophy/laura.webp" width={160} height={160} alt="" unoptimized />}
        </div>
        <div className="tr-walk-info">
          <div className="tr-walk-label">
            <Compass size={15} aria-hidden />
            {current ? <>Trophy Room tour · {index + 1} of {stops.length}</> : "Guided walkthrough"}
            {!current && choices.length > 1 ? <select aria-label="Tour role" value={track} onChange={e => {
              const role = e.target.value as Track;
              if (preview && !tracks.includes(role)) setPersonId(role);
              tour.select(role);
            }}>
              {choices.map(role => <option key={role} value={role}>{tourLabels[role]}</option>)}
            </select> : <span>{tour.firm ? "Firm" : tourLabels[track]}</span>}
          </div>
          <h2 tabIndex={-1} ref={heading} aria-describedby="tr-walk-tip">{!current ? "Trophy Room tour" :
            claim ? "Try a practice claim" : item ? <>{current.label} <span>· {item.def.title}</span></> : current.label}</h2>
          <p id="tr-walk-tip">{current ? instructions(current, track) :
            <>Follow Laura around your shelves or pick a stop below. You can practice without changing any awards.</>}
            {item && !claim && <>{" "}<button type="button" onClick={() => inspect(item.def.id)}>View trophy</button></>}
          </p>
        </div>
        <div className="tr-walk-actions">
          {!current && <button type="button" onClick={finish}>Skip tour</button>}
          {current && <button type="button" onClick={() => go(stops[index - 1]?.id)}><ChevronLeft size={16} />Back</button>}
          {next ? <button type="button" className="tr-gold" onClick={() => go(next.id)}>
            {current ? "Next" : "Start tour"}<ChevronRight size={16} />
          </button> : <>
            {claim && <button type="button" className="tr-gold" onClick={() => practice(play())}>Try a claim</button>}
            <button type="button" onClick={finish}>Finish tour</button>
          </>}
        </div>
      </div>
      <nav aria-label="Tour stops">
        {stops.map(({ id, label }, i) => {
          const StepIcon = icons[id];
          return <button type="button" key={id} aria-current={index === i ? "step" : undefined}
            onClick={() => index === i ? revisit(n => n + 1) : go(id)} aria-label={"Step " + (i + 1) + " · " + label} title={label}>
            <StepIcon size={15} aria-hidden /><span>{label}</span>
          </button>;
        })}
      </nav>
    </section>
  );
}
