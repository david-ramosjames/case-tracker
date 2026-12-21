"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { austinSeason, SEASONS, seasonVisit, TOUR_KEY, type Season } from "@/lib/trophy/showcase";

type Invitations = { entrance: Season | null; tour: boolean };
const none: Invitations = { entrance: null, tour: false };

async function firstVisit(preview: boolean): Promise<Invitations> {
  if (preview) {
    const { season, key } = seasonVisit(new Date());
    if (location.hash === "#reveals") return none;
    if (location.hash === "#tour") return { ...none, tour: true };
    if (location.hash === "#entrance") return { ...none, entrance: season };
    try {
      const entrance = localStorage.getItem("rjl-demo:" + key) ? null : season;
      const tour = !localStorage.getItem("rjl-demo:" + TOUR_KEY);
      localStorage.setItem("rjl-demo:" + key, "1");
      localStorage.setItem("rjl-demo:" + TOUR_KEY, "1");
      return { entrance, tour };
    } catch { return { entrance: season, tour: true }; }
  }
  try {
    const response = await fetch("/api/trophy/welcome", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "enter", tour: true }), cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) {
      const { entrance, tour } = await response.json();
      return { entrance: SEASONS.includes(entrance) ? entrance : null, tour: tour === true };
    }
  } catch { /* A slow or unavailable welcome service must not block the room. */ }
  return none;
}

export function useSeasonalEntrance(eligible: boolean, preview: boolean, choice: Season | "auto") {
  const [entrance, setEntrance] = useState<Season | null>();
  const [tour, setTour] = useState(false);
  const request = useRef<Promise<Invitations> | null>(null);
  useEffect(() => {
    if (!eligible || entrance !== undefined) return;
    let cancelled = false;
    function visit() {
      if (document.hidden) return;
      // Reuse the result if React remounts the effect during the first request.
      request.current ??= firstVisit(preview);
      void request.current.then(result => {
        if (cancelled) return;
        setEntrance(result.entrance);
        setTour(result.tour);
      });
    }
    visit();
    document.addEventListener("visibilitychange", visit);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", visit);
    };
  }, [eligible, entrance, preview]);

  const close = useCallback(() => setEntrance(null), []);
  return {
    checking: eligible && entrance === undefined,
    scene: eligible && entrance,
    // Only the viewer's own room requests a first visit. A manual replay
    // also works while an admin is looking at a staff member's shelves.
    tour: !entrance && tour,
    setTour,
    close,
    replay: () => setEntrance(choice === "auto" ? austinSeason(new Date()) : choice),
  };
}
