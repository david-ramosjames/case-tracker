"use client";

import { useState } from "react";
import { TrophyEmblem } from "@/components/trophy/trophy-emblem";
import { awardState, type AwardDef, type AwardRuntimeState } from "@/lib/trophy/catalog";
import { type TrophyShelf } from "@/lib/trophy/wall-view";
import { cn } from "@/lib/utils";

export function CollectionShelf({
  shelf,
  states,
}: {
  shelf: TrophyShelf;
  states: Record<string, AwardRuntimeState>;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [showUpcoming, setShowUpcoming] = useState(false);
  const visible = [
    ...shelf.earned,
    ...(shelf.next ? [shelf.next] : []),
    ...(showUpcoming ? shelf.upcoming : []),
  ];

  return (
    <section className="rounded-[24px] border border-[#e4dcc8] bg-[#fbf7ef] p-4 shadow-[0_12px_28px_rgba(51,36,14,0.06)]">
      <div className="flex flex-wrap items-end justify-between gap-2">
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

      <div className="mt-4 flex flex-wrap gap-3">
        {visible.map((award) => {
          const state = awardState(award, states);
          const emblemState = state.earned ? "earned" : shelf.next?.id === award.id ? "next" : "locked";
          const selected = openId === award.id;
          return (
            <button
              key={award.id}
              type="button"
              className={cn(
                "min-w-[6.5rem] flex-1 rounded-[18px] border px-3 py-3 text-left transition",
                selected ? "border-[#d4a84b] bg-white" : "border-transparent bg-white/55 hover:bg-white",
              )}
              aria-expanded={selected}
              onClick={() => setOpenId(selected ? null : award.id)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  setOpenId(selected ? null : award.id);
                }
              }}
            >
              <div className="flex flex-col items-center gap-3">
                <TrophyEmblem
                  state={emblemState}
                  label={award.tierLabel ? `${award.tierLabel}+` : undefined}
                  size="sm"
                />
                <div className="text-center">
                  <p className="text-sm font-extrabold text-[#1a2450]">
                    {award.tierLabel ? `${award.tierLabel}+` : award.title}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#8a7b5f]">
                    {state.earned ? "Earned" : shelf.next?.id === award.id ? "Next" : "Locked"}
                  </p>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {shelf.upcoming.length ? (
        <button
          type="button"
          className="mt-3 text-xs font-bold uppercase tracking-[0.14em] text-[#6b4f12]"
          onClick={() => setShowUpcoming((value) => !value)}
        >
          {showUpcoming ? "Hide upcoming tiers" : `Browse ${shelf.upcoming.length} upcoming`}
        </button>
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
    <div className="mt-3 rounded-[18px] border border-[#e4dcc8] bg-white px-4 py-3">
      <p className="text-sm font-extrabold text-[#1a2450]">{award.title}</p>
      <p className="mt-1 text-sm text-[#5c5344]">
        Rule: ≥ {award.unlockTarget ?? state.target ?? "—"} {award.metricNoun ?? "items"} · {period}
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
