"use client";

import { useEffect, type RefObject } from "react";
import { SHELF_CHEER_MS, SHELF_FLIGHT_MS, shelfRoute } from "@/lib/trophy/shelf-route";
import "./laura.css";

// A single transparent 4 × 4 atlas. The first eight frames cover both
// footfalls. The other rows turn, wave, point and jump.
const idle = 8, ready = 11, point = 12, crouch = 13, cheer = 14, jump = 15;

function frame(index: number) {
  return (index % 4) * 100 / 3 + "% " + Math.floor(index / 4) * 100 / 3 + "%";
}

export function visitShelf(piece: HTMLElement, action: "point" | "cheer", previous?: number) {
  const shelf = piece.closest<HTMLElement>(".tr-shelf");
  const niche = piece.querySelector<HTMLElement>(".tr-niche");
  const cup = niche?.querySelector<HTMLElement>(".tr-figure");
  if (!shelf || !niche || !cup || !shelf.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const celebrating = action === "cheer";
  // Keep the entire walk below any claim buttons, including on the way
  // past neighboring tiles. The buttons stay in place and remain clickable.
  const button = shelf.querySelector<HTMLElement>(".tr-claim");
  const clearance = button ? button.offsetTop + button.offsetHeight : 0;
  if (!piece.offsetWidth || niche.offsetHeight <= clearance) return;
  const route = shelfRoute(shelf.clientWidth, piece.offsetLeft + piece.offsetWidth / 2,
    piece.offsetWidth, niche.offsetHeight - clearance, cup.offsetWidth, previous, celebrating);
  const { start, end, height, facing, steps, duration } = route;
  const actor = document.createElement("span");
  actor.className = "tr-walker";
  actor.setAttribute("aria-hidden", "true");
  actor.style.height = height + "px";
  actor.style.left = (end / shelf.clientWidth) * 100 + "%";
  const body = document.createElement("span");
  body.className = "tr-laura-body";
  body.style.backgroundPosition = frame(celebrating ? cheer : point);
  body.style.transform = "scaleX(" + facing + ")";
  actor.append(body);
  shelf.append(actor);

  // Animate the travel and the drawings on the same clock. No render loop
  // runs while she is standing still. Pin her feet to the wooden ledge.
  const animations: Animation[] = [];
  function play(node: Element, keyframes: Keyframe[], length: number, delay = 0) {
    animations.push(node.animate(keyframes, { duration: length, delay }));
  }
  function pose(index: number, offset: number): Keyframe {
    return { backgroundPosition: frame(index), offset, easing: "step-end" };
  }
  if (steps) {
    const direction = Math.sign(end - start);
    const strides = Array.from({ length: steps * 4 }, (_, i) => ({
      ...pose(i % 8, i / (steps * 4)), transform: "scaleX(" + direction + ")",
    }));
    play(actor, [{ translate: start - end + "px 0" }, { translate: "0 0" }], duration);
    play(body, [...strides, { ...pose(idle, 1), transform: "scaleX(" + direction + ")" }], duration);
  }
  if (!celebrating && previous == null) play(actor, [{ opacity: 0 }, { opacity: 1 }], 150);

  if (celebrating) {
    // Stage the crouch, lift and landing around the trophy's actual flight.
    const liftOff = SHELF_FLIGHT_MS - duration;
    const jumpLength = 540;
    const sequence = liftOff + SHELF_CHEER_MS;
    const cue = (index: number, ms: number) => pose(index, (liftOff + ms) / sequence);
    play(body, [pose(ready, 0), cue(point, -570), cue(crouch, -260), cue(cheer, -70), cue(jump, 0),
      cue(crouch, jumpLength), cue(cheer, jumpLength + 145), pose(cheer, 1)], sequence, duration);
    play(body, [{ translate: "0 0", easing: "ease-out" }, { translate: "0 -16%", offset: .46, easing: "ease-in" },
      { translate: "0 0" }], jumpLength, SHELF_FLIGHT_MS);
    actor.style.opacity = "0";
    play(actor, [{ opacity: 0 }, { opacity: 1, offset: .08 }, { opacity: 1, offset: .91 },
      { opacity: 0 }], SHELF_FLIGHT_MS + SHELF_CHEER_MS);
  } else {
    play(body, [pose(idle, 0), pose(ready, .32), pose(point, 1)], 205, duration);
    actor.style.setProperty("--reach", duration + 205 + "ms");
    actor.dataset.facing = facing === 1 ? "right" : "left";
  }

  return {
    arrival: duration + 205,
    position: () => actor.getBoundingClientRect().left + actor.offsetWidth / 2 - shelf.getBoundingClientRect().left,
    remove() {
      animations.forEach(animation => animation.cancel());
      actor.remove();
    },
  };
}

// A short pause distinguishes looking at a trophy from crossing the page.
// The guided tour and award reveal take exclusive control of Laura.
export function useShelfVisits(cabinet: RefObject<HTMLElement | null>, enabled: boolean, columns: number) {
  useEffect(() => {
    const wall = cabinet.current;
    if (!wall || !enabled || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let current: ReturnType<typeof visitShelf>;
    let target: HTMLElement | undefined;
    let timer: number;
    function clear() {
      window.clearTimeout(timer);
      current?.remove();
      current = undefined;
      target = undefined;
    }
    function look(event: FocusEvent | PointerEvent) {
      if (event instanceof PointerEvent && event.pointerType !== "mouse") return;
      if (!(event.target instanceof Element)) return;
      if (event.type === "focusin" && !event.target.matches(":focus-visible")) return;
      const piece = event.target.closest<HTMLElement>(".tr-piece");
      if (!piece) return clear();
      if (piece === target) return;
      target = piece;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const from = current?.position();
        current?.remove();
        current = visitShelf(piece, "point", from);
        timer = window.setTimeout(clear, 3200);
      }, 420);
    }
    function onScroll() {
      // Tabbing to another row can itself move the viewport.
      if (!target?.querySelector(":focus-visible")) clear();
    }
    wall.addEventListener("pointerover", look);
    wall.addEventListener("focusin", look);
    wall.addEventListener("pointerleave", clear);
    wall.addEventListener("focusout", clear);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clear();
      wall.removeEventListener("pointerover", look);
      wall.removeEventListener("focusin", look);
      wall.removeEventListener("pointerleave", clear);
      wall.removeEventListener("focusout", clear);
      window.removeEventListener("scroll", onScroll);
    };
  }, [cabinet, enabled, columns]);
}
