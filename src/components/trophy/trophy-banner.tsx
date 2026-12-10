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
  corner,
}: {
  wall: TrophyWall;
  mode: "personal" | "team" | "streaks" | "records";
  /** Small label pinned to the top-right (e.g. the week being viewed). */
  corner?: string;
}) {
  const roles = personShelfRoles(wall);
  const roleLabel = roles.map((role) => scopeLabel(role)).join(" · ");
  const canSwitch = wall.people.length > 1;
  const isSelf = wall.viewerId === wall.person.id;
  const displayName = isSelf ? firstName(wall.person.name) : wall.person.name;

  const title =
    mode === "team"
      ? "Team trophies"
      : mode === "streaks"
        ? "Streaks"
        : mode === "records"
          ? "Record book"
          : "Trophy Room";

  return (
    <header className="relative overflow-hidden rounded-[22px] bg-[#121a38] text-white shadow-[0_12px_26px_rgba(17,28,68,0.14)]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(240,212,138,0.18),transparent_55%),linear-gradient(180deg,#1a2450_0%,#121a38_70%)]" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 opacity-45 sm:h-16">
        <PlaceholderArt
          src={TROPHY_ART.skyline}
          label="Austin skyline"
          shape="banner"
          className="h-full object-cover"
          imgClassName="h-full object-cover object-bottom opacity-80"
        />
      </div>
      <div className="pointer-events-none absolute -right-2 bottom-2 flex h-16 w-16 items-end justify-center sm:right-4 sm:h-20 sm:w-20">
        <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-b from-[#fff4d2] to-[#d4a84b] text-[#6b4f12] shadow-[0_8px_18px_rgba(176,126,24,0.35)] ring-2 ring-[#f0d48a]/80 sm:h-14 sm:w-14">
          <Trophy className="h-6 w-6 sm:h-7 sm:w-7" />
          <span className="absolute -bottom-1 h-2 w-10 rounded-full bg-[#f0d48a]/70 blur-[1px]" />
        </div>
      </div>

      {corner ? (
        <p className="absolute right-3 top-3 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-[#f0d48a] sm:right-4">
          {corner}
        </p>
      ) : null}
      <div className="relative px-4 py-3.5 pr-16 sm:px-5 sm:py-4 sm:pr-24">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f0d48a]">{title}</p>
        {mode === "personal" ? (
          <div className="mt-1 min-w-0">
            {canSwitch ? (
              <TrophyPeopleSwitcher
                people={wall.people}
                selectedId={wall.person.id}
                tone="dark"
                variant="name"
              />
            ) : (
              <h1 className="truncate text-2xl font-extrabold tracking-tight sm:text-[1.7rem]">
                {displayName}
              </h1>
            )}
            <p className="mt-0.5 text-sm text-white/65">{roleLabel}</p>
          </div>
        ) : mode === "team" ? (
          <p className="mt-1 max-w-xl text-sm text-white/70">
            Weekly winners, firm goals, team streaks, and firm records.
          </p>
        ) : mode === "streaks" ? (
          <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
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
              <p className="mt-0.5 text-sm text-white/65">{roleLabel}</p>
            </div>
          </div>
        ) : (
          <div className="mt-1 flex flex-wrap items-end justify-between gap-3">
            <p className="max-w-xl text-sm text-white/70">My best beside best by anyone.</p>
            {canSwitch ? (
              <TrophyPeopleSwitcher people={wall.people} selectedId={wall.person.id} tone="dark" />
            ) : null}
          </div>
        )}
      </div>
    </header>
  );
}
