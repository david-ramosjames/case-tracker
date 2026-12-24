"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { fmt, totals, type Bank, type StoreAction } from "@/lib/trophy/bank";
import { useTrophyWall } from "./trophy-wall-context";

type Account = {
  bank?: Bank;
  error: string;
  balance?: number;
  reload: () => void;
  save: (action: StoreAction) => Promise<void>;
};

const Context = createContext<Account | null>(null);

export function useAccount() {
  const account = useContext(Context);
  if (!account) throw new Error("Missing Trophy Room account.");
  return account;
}

export function TrophyAccount({ sample, children }: { sample?: Bank; children: ReactNode }) {
  const { view, wall } = useTrophyWall();
  const [live, setLive] = useState<Bank>();
  const [error, setError] = useState("");
  const current = useRef<AbortController | null>(null);
  const reload = useCallback(async () => {
    if (sample) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    try {
      const res = await fetch("/api/trophy/bank", { cache: "no-store", signal: controller.signal });
      if (!res.ok) throw new Error();
      const data: Bank = await res.json();
      if (!controller.signal.aborted) {
        setLive(data);
        setError("");
      }
    } catch {
      if (!controller.signal.aborted) {
        setLive(undefined);
        setError("Your points couldn’t be loaded. Try again.");
      }
    }
  }, [sample]);

  useEffect(() => {
    if (sample) return;
    void reload();
    function revisit() { if (!document.hidden) void reload(); }
    document.addEventListener("visibilitychange", revisit);
    const interval = view === "bank" || view === "store" ? window.setInterval(revisit, 60_000) : undefined;
    return () => {
      current.current?.abort();
      document.removeEventListener("visibilitychange", revisit);
      window.clearInterval(interval);
    };
  }, [sample, view, wall?.refreshedAt, reload]);

  async function save(action: StoreAction) {
    if (sample) throw new Error("Preview only.");
    try {
      const res = await fetch("/api/trophy/bank", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action),
      });
      const result = await res.json();
      if (!res.ok || !result.saved) throw new Error(result.error ?? "Please try again.");
    } finally {
      await reload();
    }
  }
  const bank = sample ?? live;
  return <Context.Provider value={{ bank, error, balance: bank?.linked && bank.firstWeek ? totals(bank).balance : undefined, reload, save }}>
    {children}
  </Context.Provider>;
}

export function PointCounter({ value, delay = 0 }: { value: number; delay?: number }) {
  const [display, setDisplay] = useState(0);
  const previous = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(value);
      previous.current = value;
      return;
    }
    const start = previous.current;
    const at = performance.now() + delay;
    let id: number;
    const tick = (time: number) => {
      const t = Math.min(1, Math.max(0, (time - at) / 1100));
      previous.current = Math.round(start + (value - start) * (1 - (1 - t) ** 3));
      setDisplay(previous.current);
      if (t < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [value, delay]);
  return <span className="tb-counter"><span aria-hidden>{fmt(display)}</span><span className="sr-only">{fmt(value)}</span></span>;
}
