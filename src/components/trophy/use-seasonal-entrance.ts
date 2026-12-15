"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { austinSeason, SEASONS, seasonVisit, type Season } from "@/lib/trophy/showcase";

async function firstVisit(preview: boolean): Promise<Season | null> {
  if (preview) {
    const { season, key } = seasonVisit(new Date());
    if (location.hash === "#reveals") return null;
    if (location.hash === "#entrance") return season;
    try {
      if (localStorage.getItem("rjl-demo:" + key)) return null;
      localStorage.setItem("rjl-demo:" + key, "1");
    } catch { /* The offline demo also works without storage. */ }
    return season;
  }
  try {
    const response = await fetch("/api/trophy/welcome", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "enter" }), cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });
    if (response.ok) {
      const { entrance } = await response.json();
      if (SEASONS.includes(entrance)) return entrance;
    }
  } catch { /* A slow or unavailable welcome service must not block the room. */ }
  return null;
}

export function useSeasonalEntrance(eligible: boolean, preview: boolean, choice: Season | "auto") {
  const [entrance, setEntrance] = useState<Season | null>();
  const request = useRef<Promise<Season | null> | null>(null);
  useEffect(() => {
    if (!eligible || entrance !== undefined) return;
    let cancelled = false;
    function visit() {
      if (document.hidden) return;
      // Reuse the result if React remounts the effect during the first request.
      request.current ??= firstVisit(preview);
      void request.current.then(result => { if (!cancelled) setEntrance(result); });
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
    close,
    replay: () => setEntrance(choice === "auto" ? austinSeason(new Date()) : choice),
  };
}
