"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { TrophyWall } from "@/lib/trophy/wall";
import { trophyDestination, type Filter, type TrophyViewId } from "@/lib/trophy/catalog";

type Room = {
  wall: TrophyWall | null;
  error?: string;
  view: TrophyViewId;
  initialFilter?: Filter;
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
  const admin = view === "admin";

  useEffect(() => {
    if (admin) return;
    const controller = new AbortController();
    setWall(null);
    setError(undefined);
    const query = person ? "?person=" + encodeURIComponent(person) : "";
    void fetch("/api/trophy/wall" + query, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Try again when the results are available.");
        const data: TrophyWall = await res.json();
        if (!controller.signal.aborted) setWall(data);
      })
      .catch((e) => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [person, admin, revision]);

  useEffect(() => {
    if (!wall || admin) return;
    const id = anchor ?? window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [wall, anchor, initialFilter, path, admin]);

  const href = (next: TrophyViewId, id: string | null) =>
    (next === "home" ? "/trophy" : "/trophy/" + next) + (id ? "?person=" + encodeURIComponent(id) : "");

  return (
    <TrophyWallContext.Provider value={{
      wall, view, initialFilter, error,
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