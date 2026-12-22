"use client";

import Image from "next/image";
import { ChevronLeft, ChevronRight, Flame, Gift, Sparkles, Target, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Sticker } from "@/lib/trophy/achievements";
import { guideLine, guidePicks, type Topic } from "@/lib/trophy/guide";
import { visitShelf } from "./laura";
import { useTrophyWall } from "./trophy-wall-context";
import "./trophy-guide.css";

function Laura() {
  return (
    <span className="tr-guide-art" aria-hidden>
      <Image src="/trophy/laura.webp" width={900} height={900} alt="" unoptimized />
      <i>✦</i>
    </span>
  );
}

export function GuideInvitation({ start }: { start: () => void }) {
  return (
    <button className="tr-talk" type="button" onClick={start}>
      <Laura />
      <span>Talk to Laura</span>
    </button>
  );
}

// Measure after scrolling. Start at the light in the guide and fly to the
// matching figure, even when several awards share the same artwork.
function leadToShelf(dialog: HTMLElement, tile: HTMLElement, position: RefObject<number | undefined>) {
  const target = tile.querySelector<HTMLElement>(".tr-examine")!;
  const star = dialog.querySelector<HTMLElement>(".tr-guide-art i")!;
  const pinned = tile.closest(".tr-room")!.querySelectorAll<HTMLElement>(".tr-mobile, .tr-topbar, .tr-stats");
  const top = Math.max(...Array.from(pinned, el => {
    const style = getComputedStyle(el);
    return style.position === "sticky" ? (parseFloat(style.top) || 0) + el.offsetHeight : 0;
  }));
  const rect = target.getBoundingClientRect();
  const guide = dialog.getBoundingClientRect();
  const available = (guide.left >= rect.right ? window.innerHeight : guide.top) - top;
  window.scrollBy({ top: rect.top - top - Math.max(8, (available - rect.height) / 2), behavior: "instant" });
  tile.dataset.guided = "true";
  const laura = visitShelf(tile, "point", position.current);
  const arrival = Math.max(720, laura?.arrival ?? 0);
  const animations: Animation[] = [];
  if (typeof star.animate === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const from = star.getBoundingClientRect();
    const to = target.querySelector(".tr-figure")!.getBoundingClientRect();
    const dx = to.left + to.width / 2 - from.left - from.width / 2;
    const dy = to.top + to.height / 2 - from.top - from.height / 2;
    const trail = dialog.querySelectorAll<HTMLElement>(".tr-guide-flight i");
    const curve = Math.min(95, Math.abs(dy) / 3);
    trail.forEach((spark, i) => {
      const path = Array.from({ length: 22 }, (_, frame) => {
        const t = frame / 21;
        const x = dx * t + (dx > 0 ? 1 : -1) * Math.sin(t * Math.PI) * 37;
        const y = dy * t - 4 * curve * t * (1 - t);
        return {
          transform: "translate(" + x + "px," + y + "px) rotate(" + 210 * t + "deg) scale(" + (1 - i / 10) + ")",
          opacity: t === 1 ? 0 : 1 - i / 11,
        };
      });
      animations.push(spark.animate(path, { duration: arrival, delay: i * 23, easing: "ease-in-out" }));
    });
    animations.push(target.querySelector(".tr-figure")!.animate([
      { filter: "brightness(2) drop-shadow(0 0 25px #ffcf59)", transform: "translateY(-7px)" },
      { transform: "translateY(0)" },
    ], { duration: 790, delay: arrival, easing: "ease-out" }));
  }
  return () => {
    delete tile.dataset.guided;
    position.current = laura?.position();
    laura?.remove();
    animations.forEach(animation => animation.cancel());
  };
}

const questions = [
  { id: "close", label: "What’s close?", icon: Target },
  { id: "streak", label: "Check streaks", icon: Flame },
  { id: "win", label: "Find a win", icon: Gift },
] as const;

export function TrophyGuide({ firm, items, pending, cabinet, columns, view, close, sound }: {
  columns: number;
  firm: boolean; items: Sticker[]; pending: Sticker[]; cabinet: RefObject<HTMLElement | null>;
  view: (id: string) => void; close: () => void; sound: (cue: "navigate" | "open") => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const position = useRef<number | undefined>(undefined);
  const { wall, navigate } = useTrophyWall();
  const visiting = !firm && wall && wall.person.id !== wall.viewerId ? wall.person.name : undefined;
  const emptyRoom = !firm && items.length === 0;
  const picks = guidePicks(items, pending);
  const [choice, setChoice] = useState<{ topic: Topic; id: string }>();
  const group = choice && picks[choice.topic];
  const selected = group?.find(s => s.def.id === choice?.id);
  const options = questions.filter(q => picks[q.id].length);
  const noPicks = !options.length;
  const id = selected?.def.id;

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("dialog[open]")) finish();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  });

  useLayoutEffect(() => {
    const node = panel.current!;
    node.focus({ preventScroll: true });
    if (!id) return;
    const tile = cabinet.current?.querySelector<HTMLElement>('.tr-piece[data-award-id="' + id + '"]');
    if (tile) return leadToShelf(node, tile, position);
  }, [id, cabinet, choice, columns]);

  function choose(topic: Topic, item: Sticker) {
    sound("navigate");
    setChoice({ topic, id: item.def.id });
  }
  function surprise() {
    const candidates = options.flatMap(q => picks[q.id].filter(s => s.def.id !== id).map(s => ({ topic: q.id, item: s })));
    const pick = candidates[Math.floor(Math.random() * candidates.length)];
    if (pick) choose(pick.topic, pick.item);
    else if (selected) view(selected.def.id);
  }
  function finish() {
    const focus = cabinet.current?.querySelector<HTMLElement>("[data-guided] .tr-examine") ??
      cabinet.current?.closest("main")?.querySelector<HTMLElement>(".tr-talk");
    close();
    requestAnimationFrame(() => focus?.focus({ preventScroll: true }));
  }

  return (
    <section ref={panel} tabIndex={-1} aria-label="Laura’s Trophy Room guide" className="tr-guide">
      <button className="tr-guide-close" onClick={finish} type="button" aria-label="Close guide"><X size={18} /></button>
      <button className="tr-guide-lucky" onClick={surprise} type="button" aria-label="Surprise me" title="Surprise me" disabled={noPicks}>
        <span className={selected ? "tr-guide-art tr-compass" : "tr-guide-art"} aria-hidden>
          {!selected && <span className="tr-laura-body" />}
          <i>✦</i>
        </span>
        <span className="tr-guide-flight" aria-hidden>{Array.from({ length: 8 }, (_, i) => <i key={i}>✦</i>)}</span>
      </button>
      <div className="tr-guide-copy">
        <b className="tr-label">Laura Ramos James</b>
        <div aria-live="polite" aria-atomic="true">
          {selected && choice ? <>
            <h2>{selected.def.title}</h2>
            <p>{guideLine(choice.topic, selected, firm, pending.includes(selected), visiting)}</p>
          </> : <>
            <h2>{noPicks ? "Welcome to the Trophy Room!" : "What should we look at together?"}</h2>
            <p>{emptyRoom ? "There are no individual trophies here yet. Let’s see what the firm has earned together."
              : noPicks ? "Open a trophy to see how to earn it." : "Pick a question and I’ll walk you to a trophy. Tap my star for a surprise."}</p>
          </>}
        </div>
        <div className="tr-guide-actions">
          {selected && group && choice ? <>
            <button onClick={() => setChoice(undefined)} type="button"><ChevronLeft />Back</button>
            <button onClick={() => { sound("open"); view(selected.def.id); }} type="button"><Sparkles />View trophy</button>
            {group.length > 1 && <button onClick={() => choose(choice.topic, group[(group.indexOf(selected) + 1) % group.length])}
              type="button">Next<ChevronRight /></button>}
          </> : options.map(({ id: topic, label, icon: Icon }) => (
            <button type="button" key={topic} onClick={() => choose(topic, picks[topic][0])}><Icon />{label}</button>
          ))}
          {emptyRoom ? <button type="button" onClick={() => { close(); navigate("team"); }}>View Firm Trophies<ChevronRight /></button>
            : noPicks && <button onClick={finish} type="button">Explore shelves<ChevronRight /></button>}
        </div>
      </div>
    </section>
  );
}
