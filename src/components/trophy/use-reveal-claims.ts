"use client";

import { useEffect, useRef, useState } from "react";
import type { Sticker } from "@/lib/trophy/achievements";
import type { ClaimRequest } from "@/lib/trophy/claims";
import { claimScope, pendingWins, winKey } from "@/lib/trophy/showcase";
import type { TrophyWall } from "@/lib/trophy/wall";

const syncError = "Couldn’t sync your reveals. Your trophies are safe.";

function localClaims(scope: string) {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(scope) ?? "[]");
    if (Array.isArray(saved)) return new Set<string>(saved.filter(k => typeof k === "string"));
  } catch { /* Storage is optional for imports and the sample room. */ }
  return new Set<string>();
}

async function sync(input: ClaimRequest, signal?: AbortSignal): Promise<string[]> {
  const response = await fetch("/api/trophy/claims", {
    method: "POST", headers: { "Content-Type": "application/json" },
    cache: "no-store", body: JSON.stringify(input), signal,
  });
  if (response.status === 409) throw new Error("Your awards changed. Refresh the room to see the latest results.");
  if (!response.ok) throw new Error(syncError);
  const result = await response.json();
  if (!Array.isArray(result.keys)) throw new Error(syncError);
  return result.keys;
}

export function useRevealClaims(wall: TrophyWall, firm: boolean, preview: boolean, readOnly = false) {
  const collection = firm ? "firm" : "personal";
  const items = wall[collection];
  const scope = claimScope(wall.viewerId, wall.person.id, firm, preview);
  const [confirmed, setConfirmed] = useState<Set<string> | null>(null);
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const signature = JSON.stringify(items.map(winKey).filter(Boolean).sort());

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const pending = !readOnly && scope && confirmed ? pendingWins(items, confirmed) : [];
  const hasPendingFirmWins = firm && pending.length > 0;

  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    const { signal } = controller;
    const keys: string[] = JSON.parse(signature);
    async function check() {
      if (!scope || inFlight.current) return;
      if (preview) {
        setConfirmed(localClaims(scope));
        return;
      }
      try {
        const saved = keys.length ? await sync({ action: "check", collection, keys }, signal) : [];
        // Honor the previous browser-only rollout on the first visit from that
        // browser. Import only currently verified wins, never a colleague's.
        const legacy = localClaims(firm ? "rjl-reveals-v1:live:" + wall.viewerId + ":firm" : scope);
        const imports = readOnly ? [] : keys.filter(key => legacy.has(key) && !saved.includes(key));
        if (imports.length) await sync({ action: "claim", collection, keys: imports }, signal);
        if (signal.aborted) return;
        setConfirmed(previous => new Set([...(previous ?? []), ...saved, ...imports]));
        setError("");
      } catch {
        if (!signal.aborted) setError(syncError);
      }
    }
    function revisit() {
      if (!document.hidden) void check();
    }
    void check();
    if (preview) window.addEventListener("storage", revisit);
    document.addEventListener("visibilitychange", revisit);
    return () => {
      controller.abort();
      window.removeEventListener("storage", revisit);
      document.removeEventListener("visibilitychange", revisit);
    };
  }, [scope, signature, collection, attempt, preview, wall.viewerId, wall.refreshedAt, firm, readOnly]);

  // Another employee may open a firm trophy while this room stays on screen.
  useEffect(() => {
    if (!hasPendingFirmWins || preview) return;
    const timer = window.setInterval(() => {
      if (!document.hidden && !inFlight.current) retry(n => n + 1);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [hasPendingFirmWins, preview]);

  async function save(requested: Sticker[]) {
    if (readOnly || !scope || !confirmed || inFlight.current) return [];
    const wins = pendingWins(requested, confirmed);
    if (!wins.length) return [];
    const keys = wins.map(item => winKey(item)!);
    inFlight.current = true;
    setSaving(true);
    try {
      let inserted: string[];
      if (preview) {
        const seen = localClaims(scope);
        inserted = keys.filter(key => !seen.has(key));
        try { localStorage.setItem(scope, JSON.stringify([...new Set([...seen, ...keys])])); } catch { /* Demo only. */ }
      } else {
        inserted = await sync({ action: "claim", collection, keys });
      }
      if (!mounted.current) return [];
      setConfirmed(previous => new Set([...(previous ?? []), ...keys]));
      setError("");
      return wins.filter(item => inserted.includes(winKey(item)!));
    } catch (e) {
      if (mounted.current) setError(e instanceof Error && e.message.includes("awards changed") ? e.message : syncError);
      return [];
    } finally {
      inFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  }

  return {
    claimed: (item: Sticker) => !!scope && !!confirmed?.has(winKey(item) ?? ""),
    pending, save, saving, error, retry: () => retry(n => n + 1),
  };
}
