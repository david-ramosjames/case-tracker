"use client";

import { useTrophyWall } from "@/components/trophy/trophy-wall-context";
import { cn } from "@/lib/utils";

export function TrophyModeTabs({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const { view, navigate } = useTrophyWall();
  const myActive = view === "home";
  const teamActive = view === "team";

  return (
    <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Trophy room mode">
      <ModeTab
        active={myActive}
        tone={tone}
        label="My trophies"
        onSelect={() => navigate("home")}
      />
      <ModeTab
        active={teamActive}
        tone={tone}
        label="Team trophies"
        onSelect={() => navigate("team")}
      />
    </div>
  );
}

function ModeTab({
  active,
  tone,
  label,
  onSelect,
}: {
  active: boolean;
  tone: "dark" | "light";
  label: string;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onSelect}
      className={cn(
        "rounded-2xl px-4 py-2.5 text-center text-sm font-extrabold transition sm:py-3",
        tone === "dark" &&
          (active
            ? "bg-[#f0d48a] text-[#1a2450] shadow-[0_10px_24px_rgba(240,212,138,0.28)]"
            : "bg-white/10 text-white/75 ring-1 ring-white/15 hover:bg-white/15 hover:text-white"),
        tone === "light" &&
          (active
            ? "bg-[#0b1230] text-white shadow-[0_10px_24px_rgba(11,18,48,0.22)]"
            : "bg-white/70 text-navy-800/70 ring-1 ring-[#d5dcf3] hover:bg-white"),
      )}
    >
      {label}
    </button>
  );
}
