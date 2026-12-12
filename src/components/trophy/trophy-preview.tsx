"use client";

import { Nunito } from "next/font/google";
import { useMemo, useState } from "react";
import { TrophyHome } from "@/components/trophy/trophy-home";
import {
  TrophyRecordsPage,
  TrophyStreaksPage,
  TrophyTeamPage,
} from "@/components/trophy/trophy-subpages";
import { TROPHY_FIXTURE_IDS, trophyFixture, type TrophyFixtureId } from "@/lib/trophy/fixtures";

const trophyFont = Nunito({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const VIEWS = [
  ["home", "My trophies"],
  ["streaks", "Streaks"],
  ["team", "Firm trophies"],
  ["records", "Record book"],
] as const;

export function TrophyPreview() {
  const [fixture, setFixture] = useState<TrophyFixtureId>("paralegal");
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("home");
  const wall = useMemo(() => trophyFixture(fixture), [fixture]);
  const label = `Fixture · ${fixture.replace("_", " ")}`;

  return (
    <div className={`${trophyFont.className} min-h-screen bg-[#f4efe6] text-navy-950`}>
      <div className="mx-auto max-w-[1440px] px-6 py-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#6b4f12]">
            Development preview · labeled fixtures
          </p>
          {TROPHY_FIXTURE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setFixture(id)}
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                fixture === id ? "bg-[#1a2450] text-white" : "bg-white text-[#1a2450]"
              }`}
            >
              {id.replace("_", " ")}
            </button>
          ))}
          {VIEWS.map(([id, labelText]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                view === id ? "bg-pink-500 text-white" : "bg-white text-[#1a2450]"
              }`}
            >
              {labelText}
            </button>
          ))}
        </div>
        {view === "home" ? <TrophyHome wall={wall} fixtureLabel={label} /> : null}
        {view === "streaks" ? <TrophyStreaksPage wall={wall} fixtureLabel={label} /> : null}
        {view === "team" ? <TrophyTeamPage wall={wall} fixtureLabel={label} fixtureWeeks /> : null}
        {view === "records" ? <TrophyRecordsPage wall={wall} fixtureLabel={label} /> : null}
      </div>
    </div>
  );
}
