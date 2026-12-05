import { Lock, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";

export type EmblemState = "locked" | "earned" | "next";

export function TrophyEmblem({
  label,
  state,
  size = "md",
}: {
  label?: string;
  state: EmblemState;
  size?: "sm" | "md" | "lg";
}) {
  const dim = size === "lg" ? "h-20 w-20" : size === "sm" ? "h-12 w-12" : "h-16 w-16";
  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center rounded-[22px]",
        dim,
        state === "earned" &&
          "bg-gradient-to-b from-[#fff4d2] to-[#f0d48a] text-[#6b4f12] shadow-[0_8px_18px_rgba(176,126,24,0.28)] ring-2 ring-[#d4a84b]",
        state === "next" &&
          "bg-[#e8edf8] text-navy-800/55 shadow-[0_0_0_2px_rgba(212,168,75,0.55)] ring-1 ring-[#c5d0ef]",
        state === "locked" && "bg-[#cfd6e6] text-[#6f7a93] shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]",
      )}
      aria-hidden
    >
      <div
        className={cn(
          "absolute inset-[3px] rounded-[18px] border",
          state === "earned" ? "border-[#f7e7b4]/90" : "border-white/25",
        )}
      />
      <Trophy className={cn(size === "lg" ? "h-9 w-9" : size === "sm" ? "h-5 w-5" : "h-7 w-7")} />
      {label ? (
        <span
          className={cn(
            "absolute -bottom-2 rounded-full px-2 py-0.5 text-[10px] font-extrabold tabular-nums",
            state === "earned" ? "bg-[#6b4f12] text-[#fff4d2]" : "bg-[#0b1230] text-white",
          )}
        >
          {label}
        </span>
      ) : null}
      {state === "locked" ? (
        <span className="absolute -right-1 -top-1 rounded-full bg-[#0b1230] p-1 text-white shadow">
          <Lock className="h-3 w-3" />
        </span>
      ) : null}
      {state === "earned" ? (
        <span className="absolute -right-1 -top-1 rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white shadow">
          Won
        </span>
      ) : null}
    </div>
  );
}
