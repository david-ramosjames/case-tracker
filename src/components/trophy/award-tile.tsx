import { Flame, Lock, Trophy } from "lucide-react";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import {
  awardState,
  scopeLabel,
  type AwardDef,
  type AwardKind,
  type AwardRuntimeState,
} from "@/lib/trophy/catalog";
import { cn } from "@/lib/utils";

function availabilityNote(award: AwardDef) {
  if (award.availability === "needs_review_feed") return "Needs 5-star review feed";
  if (award.availability === "needs_spotlight_rule") return "Needs Spotlight rule";
  return null;
}

export function AwardTile({
  award,
  states,
  compact = false,
}: {
  award: AwardDef;
  states?: Record<string, AwardRuntimeState>;
  compact?: boolean;
}) {
  const state = awardState(award, states);
  const blocked = Boolean(availabilityNote(award));
  const locked =
    blocked ||
    (award.kind === "unlock" && !state.earned) ||
    (award.kind === "streak" && !state.earned);

  return (
    <article
      className={cn(
        "relative flex gap-3 rounded-[20px] border p-3.5",
        locked
          ? "border-[#d5dcf3] bg-[#eef2ff]/80"
          : award.kind === "streak"
            ? "border-pink-200 bg-gradient-to-br from-[#fff5fb] to-white"
            : award.kind === "champion"
              ? "border-[#f0d48a] bg-gradient-to-br from-[#fff8e8] to-white"
              : "border-pink-100 bg-white",
        compact && "p-3",
      )}
    >
      <div
        className={cn(
          "relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl",
          locked ? "bg-[#dfe6fb] grayscale" : "bg-[#f4f7ff]",
        )}
      >
        {award.art ? (
          <PlaceholderArt src={award.art} label={award.title} shape="square" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-pink-500">
            {award.kind === "streak" ? <Flame className="h-6 w-6" /> : <Trophy className="h-6 w-6" />}
          </div>
        )}
        {locked ? (
          <span className="absolute bottom-1 right-1 rounded-full bg-[#0b1230] p-1 text-white">
            <Lock className="h-3 w-3" />
          </span>
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <KindChip kind={award.kind} />
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-800/45">
            {scopeLabel(award.scope)}
          </span>
        </div>
        <h3 className="mt-1 text-sm font-extrabold leading-snug text-navy-950">{award.title}</h3>
        {availabilityNote(award) || award.thresholdLabel ? (
          <p className="mt-1 text-xs text-navy-800/65">
            {[availabilityNote(award), award.thresholdLabel].filter(Boolean).join(" · ")}
          </p>
        ) : null}
        <p className="mt-1 text-sm font-semibold tabular-nums text-navy-900">
          {state.value ? <span className="mr-2 text-base font-extrabold text-pink-600">{state.value}</span> : null}
          {state.holder ? <span>{state.holder} · </span> : null}
          {state.detail}
        </p>
      </div>
    </article>
  );
}

function KindChip({ kind }: { kind: AwardKind }) {
  const label =
    kind === "champion" ? "Champion" : kind === "streak" ? "Streak" : kind === "unlock" ? "Unlock" : "Record";
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        kind === "champion" && "bg-[#f0d48a]/70 text-[#6b4f12]",
        kind === "streak" && "bg-pink-100 text-pink-700",
        kind === "unlock" && "bg-[#e8edfb] text-navy-800/70",
        kind === "record" && "bg-navy-900 text-white",
      )}
    >
      {label}
    </span>
  );
}

export function SectionHeading({
  title,
  note,
}: {
  title: string;
  note?: string;
}) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <h2 className="text-lg font-extrabold text-navy-950">{title}</h2>
      {note ? <p className="text-xs font-medium text-navy-800/55">{note}</p> : null}
    </div>
  );
}
