"use client";

import { Trophy } from "lucide-react";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import { TrophyPeopleSwitcher } from "@/components/trophy/people-switcher";
import { firstName, scopeLabel, TROPHY_ART } from "@/lib/trophy/catalog";
import { type TrophyWall } from "@/lib/trophy/wall";
import { personShelfRoles } from "@/lib/trophy/wall-view";

export function TrophyBanner({
  wall,
  mode,
  fixtureLabel,
}: {
  wall: TrophyWall;
  mode: "personal" | "team" | "streaks" | "records";
  corner?: string;
  fixtureLabel?: string;
}) {
  const roles = personShelfRoles(wall);
  const roleLabel = roles.map((role) => scopeLabel(role)).join(" · ");
  const canSwitch = wall.people.length > 1;
  const isSelf = wall.viewerId === wall.person.id;
  const displayName = isSelf ? wall.person.name : wall.person.name;
  void firstName;
  const personal = mode !== "team";

  const title =
    mode === "team"
      ? "Firm trophies"
      : mode === "streaks"
        ? "Streaks"
        : mode === "records"
          ? "Record book"
          : "My trophies";

  return (
    <header className="relative overflow-hidden rounded-[18px] bg-[#121a38] text-white shadow-[0_8px_18px_rgba(17,28,68,0.12)]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(240,212,138,0.18),transparent_55%),linear-gradient(180deg,#1a2450_0%,#121a38_70%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 opacity-40">
        <PlaceholderArt
          src={TROPHY_ART.skyline}
          label="Austin skyline"
          shape="banner"
          className="h-full object-cover"
          imgClassName="h-full object-cover object-bottom opacity-80"
        />
      </div>
      <div className="pointer-events-none absolute right-3 top-2 hidden h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-b from-[#fff4d2] to-[#d4a84b] text-[#6b4f12] sm:flex">
        <Trophy className="h-5 w-5" />
      </div>

      {fixtureLabel ? (
        <p className="absolute right-14 top-2 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#f0d48a]">
          {fixtureLabel}
        </p>
      ) : null}

      <div className="relative flex flex-wrap items-end justify-between gap-3 px-4 py-3 pr-16">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f0d48a]">{title}</p>
          {personal ? (
            <div className="mt-0.5 min-w-0">
              {canSwitch ? (
                <TrophyPeopleSwitcher
                  people={wall.people}
                  selectedId={wall.person.id}
                  tone="dark"
                  variant="name"
                />
              ) : (
                <h1 className="truncate text-xl font-extrabold tracking-tight">{displayName}</h1>
              )}
              <p className="text-sm text-white/65">{roleLabel}</p>
            </div>
          ) : (
            <p className="mt-0.5 text-sm text-white/70">Whole firm · weekly results, milestones, streaks, and records</p>
          )}
        </div>
      </div>
    </header>
  );
}
