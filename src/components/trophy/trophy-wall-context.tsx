"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type TrophyWall } from "@/lib/trophy/wall";
import { type TrophyViewId } from "@/lib/trophy/catalog";

type TrophyWallContextValue = {
  wall: TrophyWall | null;
  loading: boolean;
  error: string | null;
  view: TrophyViewId;
  personId: string | null;
  navigate: (view: TrophyViewId) => void;
  setPersonId: (personId: string) => void;
  refresh: () => void;
};

const TrophyWallContext = createContext<TrophyWallContextValue | null>(null);

const WALL_VIEWS = new Set<TrophyViewId>([
  "home",
  "champions",
  "streaks",
  "trophies",
  "records",
  "team",
]);

function viewFromPath(pathname: string): TrophyViewId {
  if (pathname.startsWith("/trophy/champions")) return "champions";
  if (pathname.startsWith("/trophy/streaks")) return "streaks";
  if (pathname.startsWith("/trophy/trophies")) return "trophies";
  if (pathname.startsWith("/trophy/records")) return "records";
  if (pathname.startsWith("/trophy/team")) return "team";
  if (pathname.startsWith("/trophy/admin")) return "admin";
  return "home";
}

function hrefForView(view: TrophyViewId, personId: string | null) {
  const base = view === "home" ? "/trophy" : `/trophy/${view}`;
  if (!personId) return base;
  return `${base}?person=${encodeURIComponent(personId)}`;
}

const wallCache = new Map<string, { wall: TrophyWall; savedAt: number }>();
const CACHE_MS = 60_000;

export function TrophyWallProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const personFromUrl = searchParams.get("person");
  const pathView = viewFromPath(pathname);
  const [clientView, setClientView] = useState<TrophyViewId | null>(null);
  const view = clientView && WALL_VIEWS.has(clientView) ? clientView : pathView;
  const [wall, setWall] = useState<TrophyWall | null>(() => {
    const cached = wallCache.get(personFromUrl ?? "self");
    return cached && Date.now() - cached.savedAt < CACHE_MS ? cached.wall : null;
  });
  const [loading, setLoading] = useState(() => !wall && pathView !== "admin");
  const [error, setError] = useState<string | null>(null);
  const [personId, setPersonIdState] = useState<string | null>(personFromUrl);
  const fetchGen = useRef(0);

  useEffect(() => {
    // Hard navigation / back-forward to a real Next route wins.
    setClientView(null);
  }, [pathname]);

  const loadWall = useCallback(async (nextPersonId: string | null, opts?: { force?: boolean }) => {
    const cacheKey = nextPersonId ?? "self";
    const cached = wallCache.get(cacheKey);
    if (!opts?.force && cached && Date.now() - cached.savedAt < CACHE_MS) {
      setWall(cached.wall);
      setPersonIdState(cached.wall.person.id);
      setLoading(false);
      setError(null);
      return cached.wall;
    }

    const gen = ++fetchGen.current;
    setLoading(true);
    setError(null);
    try {
      const qs = nextPersonId ? `?person=${encodeURIComponent(nextPersonId)}` : "";
      const res = await fetch(`/api/trophy/wall${qs}`, {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Trophy wall failed (${res.status})`);
      }
      const data = (await res.json()) as TrophyWall;
      if (gen !== fetchGen.current) return null;
      wallCache.set(cacheKey, { wall: data, savedAt: Date.now() });
      setWall(data);
      setPersonIdState(data.person.id);
      setLoading(false);
      return data;
    } catch (err) {
      if (gen !== fetchGen.current) return null;
      setError(err instanceof Error ? err.message : "Failed to load trophy room");
      setLoading(false);
      return null;
    }
  }, []);

  useEffect(() => {
    if (view === "admin") {
      setLoading(false);
      return;
    }
    void loadWall(personFromUrl);
  }, [loadWall, personFromUrl, view]);

  useEffect(() => {
    const onPopState = () => setClientView(null);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback(
    (next: TrophyViewId) => {
      // Admin is a separate server page — use a real Next navigation into/out of it.
      if (next === "admin" || pathView === "admin") {
        setClientView(null);
        router.push(hrefForView(next, personId));
        return;
      }
      // Instant UI switch — keep URL in sync without a server round-trip.
      setClientView(next);
      window.history.pushState({ trophyView: next }, "", hrefForView(next, personId));
    },
    [pathView, personId, router],
  );

  const setPersonId = useCallback(
    (nextPersonId: string) => {
      setPersonIdState(nextPersonId);
      const href = hrefForView(view === "admin" ? "home" : view, nextPersonId);
      window.history.replaceState(window.history.state, "", href);
      void loadWall(nextPersonId, { force: true });
    },
    [loadWall, view],
  );

  const refresh = useCallback(() => {
    void loadWall(personId, { force: true });
  }, [loadWall, personId]);

  const value = useMemo(
    () => ({
      wall,
      loading,
      error,
      view,
      personId,
      navigate,
      setPersonId,
      refresh,
    }),
    [wall, loading, error, view, personId, navigate, setPersonId, refresh],
  );

  return <TrophyWallContext.Provider value={value}>{children}</TrophyWallContext.Provider>;
}

export function useTrophyWall() {
  const ctx = useContext(TrophyWallContext);
  if (!ctx) throw new Error("useTrophyWall must be used within TrophyWallProvider");
  return ctx;
}
