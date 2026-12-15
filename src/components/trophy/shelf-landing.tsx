"use client";

import { useLayoutEffect, useRef } from "react";
import type { Sticker } from "@/lib/trophy/achievements";
import { figure, landsInHistory, streakTier } from "@/lib/trophy/showcase";
import { Figurine } from "./sticker";

export type Landing = {
  items: Sticker[];
  sources: Map<string, DOMRect>;
  next?: Sticker[];
};

// Read the podium before closing its dialog. Several awards share artwork,
// so only a matching definition ID can identify a destination on the wall.
export function capturePodium(cabinet: HTMLElement | null, items: Sticker[], next?: Sticker[]): Landing | undefined {
  if (!cabinet || !cabinet.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const podium = cabinet.parentElement?.querySelector(".tr-podium");
  if (!podium) return;
  const sources = new Map<string, DOMRect>();
  for (const art of podium.querySelectorAll<HTMLElement>("[data-award-id]")) {
    sources.set(art.dataset.awardId!, art.getBoundingClientRect());
  }
  return { items, sources, next };
}

function center(rect: DOMRect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export function ShelfLanding({ scene, done, chime }: {
  scene: Landing; done: () => void; chime: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const actions = useRef({ done, chime });
  useLayoutEffect(() => { actions.current = { done, chime }; }, [done, chime]);

  useLayoutEffect(() => {
    let finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      actions.current.done();
    }
    const overlay = layer.current!;
    const room = overlay.parentElement!;
    const pieces = new Map(Array.from(room.querySelectorAll<HTMLElement>(".tr-piece"), node => [node.dataset.awardId, node]));
    const targets = scene.items.flatMap((item, i) => {
      const piece = pieces.get(item.def.id);
      const selector = landsInHistory(item) ? ".tr-history-link .tr-figure" : ".tr-niche .tr-figure";
      const target = piece?.querySelector<HTMLElement>(selector);
      return piece && target ? [{ item, piece, target, i }] : [];
    });
    if (!targets.length) { finish(); return; }

    // Scroll at most once, even for a whole collection. Measure after the
    // sticky header and the responsive shelf grid have settled.
    const stats = room.querySelector(".tr-stats");
    const visible = ({ target }: typeof targets[number]) => {
      const rect = target.getBoundingClientRect();
      return rect.width > 0 && rect.top >= Math.max(0, stats?.getBoundingClientRect().bottom ?? 0) && rect.bottom <= innerHeight;
    };
    if (!targets.some(visible)) {
      (targets.find(({ item }) => !landsInHistory(item)) ?? targets[0]).target.scrollIntoView({ block: "center", behavior: "instant" });
    }
    const inView = targets.filter(visible);
    if (!inView.length) { finish(); return; }

    const animations: Animation[] = [];
    function play(node: Element, frames: Keyframe[], duration: number, delay = 0) {
      const animation = node.animate(frames, { duration, delay });
      animations.push(animation);
      return animation;
    }
    const startScroll = window.scrollY;
    const lit = new Set<HTMLElement>();
    const duration = 770;
    const stagger = Math.min(90, 380 / inView.length);
    for (const [index, { item, piece, target, i }] of inView.entries()) {
      const flight = overlay.children[2 * i] as HTMLElement;
      const ripple = overlay.children[2 * i + 1] as HTMLElement;
      const rect = target.getBoundingClientRect();
      const end = center(rect);
      const source = scene.sources.get(item.def.id);
      // The podium displays up to three distinct trophies. Fan the remaining
      // ones out toward their own columns instead of stacking them at center.
      const onStage = source && source.width > 28;
      const start = onStage ? center(source) : {
        x: innerWidth / 2 + (end.x - innerWidth / 2) * .56,
        y: innerHeight * .3 + end.y * .25,
      };
      const size = onStage ? source.width : Math.min(136, innerWidth * .27);
      const delay = stagger * index;
      const impact = duration + delay;
      const dx = start.x - end.x;
      const dy = start.y - end.y;
      const lift = Math.min(140, Math.max(54, Math.abs(dx) * .26), Math.min(start.y, end.y) * .48);
      // Render at podium size and shrink down. Scaling up a 25px history
      // icon would magnify every particle and blur the flying trophy.
      const scale = rect.width / size;
      Object.assign(flight.style, { left: end.x - size / 2 + "px", top: end.y - size / 2 + "px", width: size + "px" });
      play(target, [{ opacity: 0 }, { opacity: 0 }], impact);
      const arc = Array.from({ length: 25 }, (_, step) => {
        const t = step / 24;
        const p = t * t * (3 - 2 * t);
        const rise = 4 * t * (1 - t);
        const x = dx * (1 - p);
        const y = dy * (1 - p) - rise * lift;
        const appear = onStage ? 1 : Math.min(1, t * 4);
        const zoom = (1 + (scale - 1) * p) * (.45 + .55 * appear);
        return {
          transform: `translate3d(${x}px,${y}px,0) rotate(${-Math.sign(dx) * rise * 9}deg) scale(${zoom})`,
          opacity: appear,
        };
      });
      const descent = play(flight, arc, duration, delay);
      if (!index) descent.onfinish = () => { if (!finished) actions.current.chime(); };
      for (const [j, spark] of Array.from(flight.children).slice(1).entries()) {
        const x = (j % 2 ? 1 : -1) * (18 + j * 8);
        play(spark, [{ opacity: 0 }, { opacity: 1, offset: .2 },
          { opacity: 0, transform: `translate(${x}px, ${28 + j * 6}px) scale(.2)` }], 320, delay + j * 55);
      }
      const width = Math.max(68, rect.width);
      Object.assign(ripple.style, { left: end.x - width / 2 + "px", top: rect.bottom - 15 + "px", width: width + "px", height: "22px" });
      play(ripple, [
        { opacity: .97, transform: "scale(.2)" },
        { opacity: .75, transform: "scale(1.28,1)", offset: .34 },
        { opacity: 0, transform: "scale(3.3,2.2)" },
      ], 530, impact);
      play(target, [
        { transform: "scale(1.1,.86)", filter: "brightness(1.8) drop-shadow(0 0 14px #ffca62)" },
        { transform: "scale(.96,1.08)", offset: .36 },
        { transform: "scale(1)" },
      ], 410, impact);
      for (const neighbor of [piece.previousElementSibling, piece.nextElementSibling]) {
        const art = neighbor?.querySelector<HTMLElement>(".tr-niche .tr-figure");
        if (!art || lit.has(art) || inView.some(t => t.target === art)) continue;
        lit.add(art);
        const filter = getComputedStyle(art).filter;
        play(art, [{ filter }, { filter: filter + " brightness(1.48) drop-shadow(0 0 12px #ffbf4d)", offset: .35 }, { filter }],
          485, impact + 110);
      }
    }

    const last = window.setTimeout(finish, duration + stagger * (inView.length - 1) + 620);
    const onScroll = () => { if (Math.abs(window.scrollY - startScroll) > 2) finish(); };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", finish);
    return () => {
      finished = true;
      clearTimeout(last);
      animations.forEach(animation => animation.cancel());
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", finish);
    };
  }, [scene]);

  return <div ref={layer} className="tr-landings" aria-hidden>
    {scene.items.map(item => <Flight key={item.def.id} item={item} />)}
  </div>;
}

function Flight({ item }: { item: Sticker }) {
  return <>
    <div className="tr-flight">
      <Figurine index={figure(item)} tier={streakTier(item, "reveal")} />
      {Array.from({ length: 8 }, (_, i) => <i key={i} />)}
    </div>
    <div className="tr-impact" />
  </>;
}
