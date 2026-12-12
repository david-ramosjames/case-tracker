"use client";

import { useTrophyWall } from "./trophy-wall-context";
import { TrophyHome } from "./trophy-home";

export function TrophyCabinet() {
  const { wall, error, refresh, view, initialFilter } = useTrophyWall();
  if (view === "admin") return null;
  if (error) return (
    <div role="alert" className="rounded-2xl bg-white p-6">
      <p>Couldn’t load the Trophy Room. {error}</p>
      <button type="button" className="mt-3 font-bold text-pink-700" onClick={refresh}>Try again</button>
    </div>
  );
  if (!wall) return <p role="status" className="rounded-2xl bg-white p-6 font-bold">Loading trophies…</p>;
  return <TrophyHome key={view + wall.person.id + initialFilter} wall={wall} firm={view === "team"} initialFilter={initialFilter} />;
}