"use client";

import { useEffect, useMemo, useState } from "react";
import { TrophyEmblem } from "@/components/trophy/trophy-emblem";
import { awardState, type AwardDef, type AwardRuntimeState } from "@/lib/trophy/catalog";
import { type TrophyShelf } from "@/lib/trophy/wall-view";
import { cn } from "@/lib/utils";

const RECENT_EARNED = 3;
const VIEW_CHUNK = 5;

export function CollectionShelf({
  shelf,
  states,
}: {
  shelf: TrophyShelf;
  states: Record<string, AwardRuntimeState>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [browse, setBrowse] = useState(false);
  const [celebrateId, setCelebrateId] = useState<string | null>(null);

  const recentEarned = shelf.earned.slice(-RECENT_EARNED);
  const olderEarned = shelf.earned.slice(0, Math.max(0, shelf.earned.length - RECENT_EARNED));
  const glance = useMemo(
    () => [...recentEarned, ...(shelf.next ? [shelf.next] : [])],
    [recentEarned, shelf.next],
  );

  const browsePieces = useMemo(() => {
    if (!browse) return [];
    return [...olderEarned, ...shelf.upcoming].slice(0, VIEW_CHUNK);
  }, [browse, olderEarned, shelf.upcoming]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const key = `trophy-seen:${shelf.group ?? shelf.title}`;
    const earnedIds = shelf.earned.map((award) => award.id).join(",");
    const prev = window.sessionStorage.getItem(key);
    if (prev === earnedIds) return;
    const prevSet = new Set((prev ?? "").split(",").filter(Boolean));
    const fresh = shelf.earned.filter((award) => !prevSet.has(award.id));
    window.sessionStorage.setItem(key, earnedIds);
    if (!fresh.length) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setCelebrateId(fresh[fresh.length - 1]!.id);
    const timer = window.setTimeout(() => setCelebrateId(null), 900);
    return () => window.clearTimeout(timer);
  }, [shelf.earned, shelf.group, shelf.title]);

  return (
    <section className="overflow-hidden rounded-[24px] border border-[#e4dcc8] bg-[#fbf7ef] shadow-[0_12px_28px_rgba(51,36,14,0.06)]">
      <div className="flex flex-wrap items-end justify-between gap-2 px-4 pt-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8a7b5f]">
            {shelf.period}
          </p>
          <h3 className="mt-1 text-lg font-extrabold text-[#1a2450]">{shelf.title}</h3>
        </div>
        <p className="text-sm font-semibold tabular-nums text-[#5c5344]">
          {shelf.current} {shelf.noun} so far
        </p>
      </div>

      <div className="relative mt-4 px-4 pb-5">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {glance.map((award) => (
            <PieceButton
              key={award.id}
              award={award}
              shelf={shelf}
              states={states}
              selected={openId === award.id}
              celebrate={celebrateId === award.id}
              onToggle={() => setOpenId(openId === award.id ? null : award.id)}
            />
          ))}
          {browse
            ? browsePieces.map((award) => (
                <PieceButton
                  key={award.id}
                  award={award}
                  shelf={shelf}
                  states={states}
                  selected={openId === award.id}
                  celebrate={false}
                  onToggle={() => setOpenId(openId === award.id ? null : award.id)}
                />
              ))
            : null}
        </div>
        <div className="pointer-events-none absolute inset-x-3 bottom-2 h-2 rounded-full bg-gradient-to-b from-[#d8c9a8] to-[#b89b63] opacity-80 shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]" />
      </div>

      {olderEarned.length + shelf.upcoming.length > 0 ? (
        <div className="border-t border-[#e4dcc8]/80 px-4 py-3">
          <button
            type="button"
            className="text-xs font-bold uppercase tracking-[0.14em] text-[#6b4f12]"
            onClick={() => setBrowse((value) => !value)}
          >
            {browse
              ? "Hide tiers"
              : `View tiers · ${Math.min(VIEW_CHUNK, olderEarned.length + shelf.upcoming.length)} more`}
          </button>
        </div>
      ) : null}

      {openId
        ? (() => {
            const award = shelf.all.find((row) => row.id === openId);
            return award ? <ShelfDetail award={award} states={states} period={shelf.period} /> : null;
          })()
        : null}
    </section>
  );
}

function PieceButton({
  award,
  shelf,
  states,
  selected,
  celebrate,
  onToggle,
}: {
  award: AwardDef;
  shelf: TrophyShelf;
  states: Record<string, AwardRuntimeState>;
  selected: boolean;
  celebrate: boolean;
  onToggle: () => void;
}) {
  const state = awardState(award, states);
  const emblemState = state.earned ? "earned" : shelf.next?.id === award.id ? "next" : "locked";
  return (
    <button
      type="button"
      className={cn(
        "flex min-h-[8.5rem] w-full flex-col items-center justify-end gap-3 rounded-[18px] border px-2 pb-3 pt-4 text-center transition",
        selected ? "border-[#d4a84b] bg-white" : "border-transparent bg-white/50 hover:bg-white",
      )}
      aria-expanded={selected}
      onClick={onToggle}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onToggle();
        }
      }}
    >
      <TrophyEmblem
        state={emblemState}
        emblem={shelf.emblem}
        label={award.tierLabel ? `${award.tierLabel}+` : undefined}
        size="sm"
        celebrate={celebrate}
      />
      <p className="text-[11px] font-bold uppercase tracking-wide text-[#8a7b5f]">
        {state.earned ? "Earned" : shelf.next?.id === award.id ? "Next" : "Locked"}
      </p>
    </button>
  );
}

function ShelfDetail({
  award,
  states,
  period,
}: {
  award: AwardDef;
  states: Record<string, AwardRuntimeState>;
  period: string;
}) {
  const state = awardState(award, states);
  return (
    <div className="border-t border-[#e4dcc8] bg-white px-4 py-3">
      <p className="text-sm font-extrabold text-[#1a2450]">{award.title}</p>
      <p className="mt-1 text-sm text-[#5c5344]">
        Rule: ≥ {award.unlockTarget} {award.metricNoun} · {period}
      </p>
      <p className="mt-1 text-sm font-semibold tabular-nums text-[#1a2450]">{state.detail}</p>
      {state.earned ? (
        <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-emerald-700">
          Earned this period
        </p>
      ) : null}
    </div>
  );
}
