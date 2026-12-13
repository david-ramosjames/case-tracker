"use client";

import { ChevronDown, Trophy } from "lucide-react";
import { ROLE_LABEL, TROPHY_ART } from "@/lib/trophy/catalog";
import type { TrophyWall } from "@/lib/trophy/wall";
import { useTrophyWall } from "./trophy-wall-context";

export function TrophyBanner({ wall, firm }: { wall: TrophyWall; firm: boolean }) {
  const { setPersonId } = useTrophyWall();
  return (
    <header className="relative isolate flex min-h-24 items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#111a3d] via-[#1b2b5c] to-[#3d2859] px-5 py-3 text-white shadow-sm sm:px-6">
      <div aria-hidden className="absolute bottom-0 right-0 -z-10 h-14 w-full bg-bottom bg-no-repeat opacity-60 sm:w-2/3 mix-blend-lighten"
        style={{ backgroundSize: "100% 110px", backgroundImage: `url(${TROPHY_ART.skyline})` }} />
      <div className="min-w-0">
        <p className="text-[11px] font-extrabold uppercase tracking-[.2em] text-[#ffacd5]">{firm ? "Firm Trophies" : "My Trophies"}</p>
        <h1 className="mt-0.5 truncate text-xl sm:text-2xl font-extrabold tracking-tight">
          {firm ? "Ramos James Law" : wall.people.length > 1 ? (
            <label className="relative inline-flex max-w-full cursor-pointer items-center gap-2 rounded-md focus-within:ring-2 focus-within:ring-pink-300">
              <span aria-hidden className="truncate">{wall.person.name}</span><ChevronDown className="h-5 w-5 shrink-0 text-pink-200" />
              <select aria-label="View trophies for" value={wall.person.id} onChange={(e) => setPersonId(e.target.value)}
                className="absolute inset-0 w-full cursor-pointer text-base text-slate-950 opacity-0">
                {wall.people.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.roles.map((role) => ROLE_LABEL[role]).join(" & ") || "Signing credit"}</option>)}
              </select>
            </label>
          ) : wall.person.name}
        </h1>
        <p className="text-sm font-semibold text-indigo-100">{firm ? "Shared by the whole firm" : wall.person.roles.map((role) => ROLE_LABEL[role]).join(" · ") || (wall.personal.length ? "Signing credit" : "")}</p>
      </div>
      <div aria-hidden className="ml-2 grid h-14 w-14 shrink-0 rotate-6 place-items-center rounded-2xl border-2 border-[#ffe6a9] bg-gradient-to-br from-[#fff1bf] to-[#efb74b] text-amber-950 shadow-[0_4px_0_#b37a24]">
        <Trophy size={30} strokeWidth={2.4} />
      </div>
    </header>
  );
}
