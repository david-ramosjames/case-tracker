"use client";

import { useMemo, useState } from "react";
import { TrophyEmblem } from "@/components/trophy/trophy-emblem";
import { awardState, type AwardDef, type AwardRuntimeState } from "@/lib/trophy/catalog";
import { type TrophyShelf } from "@/lib/trophy/wall-view";
import { cn } from "@/lib/utils";

/** Two or three consecutive milestone slots: last earned, next, and the one after. */
export function glanceSlots(shelf: TrophyShelf) {
  const slots: AwardDef[] = [];
  const lastEarned = shelf.earned[shelf.earned.length - 1];
  if (lastEarned) slots.push(lastEarned);
  if (shelf.next) slots.push(shelf.next);
  for (const award of shelf.upcoming) {
    if (slots.length >= 3) break;
    slots.push(award);
  }
  if (slots.length < 2) {
    for (const award of shelf.all) {
      if (slots.some((row) => row.id === award.id)) continue;
      slots.push(award);
      if (slots.length >= 2) break;
    }
  }
  return slots.slice(0, 3);
}

export function CollectionShelf({
  shelf,
  states,
  scope = "yours",
}: {
  shelf: TrophyShelf;
  states: Record<string, AwardRuntimeState>;
  scope?: "yours" | "firm";
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [browse, setBrowse] = useState(false);
  const slots = useMemo(() => glanceSlots(shelf), [shelf]);
  const nextTarget = shelf.next?.unlockTarget ?? shelf.all[shelf.all.length - 1]?.unlockTarget ?? 0;
  const noun = shelf.group === "signed|month|team" ? "cases signed" : shelf.noun;
  const progressLine = `${shelf.current} of ${nextTarget} ${noun} ${shelf.period}`;

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-[20px] border border-[#e4dcc8] bg-[#fbf7ef]">
      <div className="flex items-start justify-between gap-2 px-3 pt-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8a7b5f]">
            {scope === "firm" ? "Whole firm" : "Yours"} · {shelf.period}
          </p>
          <h3 className="mt-0.5 text-base font-extrabold text-[#1a2450]">{shelf.title}</h3>
        </div>
        <p className="shrink-0 text-right text-xs font-semibold tabular-nums text-[#5c5344]">
          {shelf.current} {shelf.noun}
        </p>
      </div>
      <p className="px-3 pt-1 text-sm font-semibold tabular-nums text-[#1a2450]">{progressLine}</p>

      <div className="relative mt-3 px-3 pb-4">
        <div className="grid grid-cols-3 gap-2">
          {slots.map((award) => (
            <PieceButton
              key={award.id}
              award={award}
              shelf={shelf}
              states={states}
              selected={openId === award.id}
              onToggle={() => setOpenId(openId === award.id ? null : award.id)}
            />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-x-2 bottom-2 h-1.5 rounded-full bg-gradient-to-b from-[#d8c9a8] to-[#b89b63] opacity-80" />
      </div>

      {browse ? (
        <div className="grid grid-cols-3 gap-2 px-3 pb-3 sm:grid-cols-4">
          {shelf.all
            .filter((award) => !slots.some((slot) => slot.id === award.id))
            .map((award) => (
              <PieceButton
                key={award.id}
                award={award}
                shelf={shelf}
                states={states}
                selected={openId === award.id}
                onToggle={() => setOpenId(openId === award.id ? null : award.id)}
              />
            ))}
        </div>
      ) : null}

      <div className="mt-auto border-t border-[#e4dcc8]/80 px-3 py-2">
        <button
          type="button"
          className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#6b4f12]"
          onClick={() => setBrowse((value) => !value)}
        >
          {browse ? "Hide tiers" : "View all tiers"}
        </button>
      </div>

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
  onToggle,
}: {
  award: AwardDef;
  shelf: TrophyShelf;
  states: Record<string, AwardRuntimeState>;
  selected: boolean;
  onToggle: () => void;
}) {
  const state = awardState(award, states);
  const emblemState = state.earned ? "earned" : shelf.next?.id === award.id ? "next" : "locked";
  const status = state.earned ? "Earned" : shelf.next?.id === award.id ? "Next" : "Locked";
  return (
    <button
      type="button"
      className={cn(
        "flex min-h-[7.25rem] w-full flex-col items-center justify-end gap-2 rounded-[16px] border px-1 pb-2 pt-3 text-center",
        selected ? "border-[#d4a84b] bg-white" : "border-transparent bg-white/60 hover:bg-white",
        emblemState === "locked" && "opacity-80",
      )}
      aria-expanded={selected}
      aria-label={`${award.tierLabel ?? award.title} ${status}`}
      onClick={onToggle}
    >
      <TrophyEmblem
        state={emblemState}
        emblem={shelf.emblem}
        label={award.tierLabel ? `${award.tierLabel}+` : undefined}
        size="sm"
      />
      <p
        className={cn(
          "text-[10px] font-bold uppercase tracking-wide",
          emblemState === "earned" && "text-emerald-700",
          emblemState === "next" && "text-[#6b4f12]",
          emblemState === "locked" && "text-[#6f7a93]",
        )}
      >
        {status}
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
    <div className="border-t border-[#e4dcc8] bg-white px-3 py-2">
      <p className="text-sm font-extrabold text-[#1a2450]">{award.title}</p>
      <p className="mt-1 text-xs text-[#5c5344]">
        Rule: {award.unlockTarget} or more {award.metricNoun} · {period}
      </p>
      <p className="mt-1 text-sm font-semibold tabular-nums text-[#1a2450]">{state.detail}</p>
    </div>
  );
}
