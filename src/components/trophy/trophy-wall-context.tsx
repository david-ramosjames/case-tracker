"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { TrophyWall } from "@/lib/trophy/wall";
import { hasTrophyShelves, trophyDestination, type Filter, type TrophyViewId } from "@/lib/trophy/catalog";

type Room = {
  wall: TrophyWall | null;
  error?: string;
  view: TrophyViewId;
  initialFilter?: Filter;
  award?: string;
  navigate: (next: TrophyViewId) => void;
  setPersonId: (id: string) => void;
  refresh: () => void;
};

export const TrophyWallContext = createContext<Room | null>(null);

export function TrophyWallProvider({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const person = params.get("person");
  const { view, filter: initialFilter, anchor } = trophyDestination(path);
  const [wall, setWall] = useState<TrophyWall | null>(null);
  const [error, setError] = useState<string>();
  const [revision, setRevision] = useState(0);
  const needsWall = hasTrophyShelves(view);
  const needsProfile = needsWall || view === "points";

  useEffect(() => {
    if (!needsProfile) return;
    const controller = new AbortController();
    setWall(null);
    setError(undefined);
    const query = person ? "?person=" + encodeURIComponent(person) : "";
    void fetch("/api/trophy/wall" + query, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) throw new Error("Sign in again to see your trophies.");
        if (!res.ok) throw new Error("Try again when the results are available.");
        const data: TrophyWall = await res.json();
        if (!controller.signal.aborted) setWall(data);
      })
      .catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [person, needsProfile, revision]);

  useEffect(() => {
    if (!wall || !needsWall) return;
    // Keep a meeting tab up to date without interrupting a trophy reveal.
    const query = person ? "?person=" + encodeURIComponent(person) : "";
    const controller = new AbortController();
    const poll = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/trophy/wall" + query, { cache: "no-store", signal: controller.signal });
        if (response.status === 401 || response.status === 403) {
          if (!controller.signal.aborted) {
            setWall(null);
            setError("Sign in again to see your trophies.");
          }
          return;
        }
        if (!response.ok) return;
        const next: TrophyWall = await response.json();
        if (!controller.signal.aborted && (next.viewerId !== wall.viewerId || next.person.id !== wall.person.id ||
          next.people.length !== wall.people.length || next.refreshedAt !== wall.refreshedAt ||
          next.review?.stage !== wall.review?.stage)) setWall(next);
      } catch { /* Keep the last verified result while reconnecting. */ }
    };
    const timer = window.setInterval(poll, wall.review ? 60_000 : 300_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [needsWall, wall, person]);

  const ready = !!wall;
  useEffect(() => {
    if (!ready || !needsWall) return;
    const id = initialFilter && initialFilter !== "all" ? "tr-" + initialFilter : anchor ?? window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [ready, anchor, initialFilter, path, needsWall]);

  const href = (next: TrophyViewId, id: string | null) =>
    (next === "home" ? "/trophy" : "/trophy/" + next) + (id ? "?person=" + encodeURIComponent(id) : "");

  return (
    <TrophyWallContext.Provider value={{
      wall, view, initialFilter, error, award: params.get("award") ?? undefined,
      navigate: (next) => router.push(href(next, person)),
      setPersonId: (id) => router.replace(href("home", id)),
      refresh: () => setRevision((n) => n + 1),
    }}>
      {children}
    </TrophyWallContext.Provider>
  );
}

export function useTrophyWall() {
  const value = useContext(TrophyWallContext);
  if (!value) throw new Error("Missing trophy room provider.");
  return value;
}
