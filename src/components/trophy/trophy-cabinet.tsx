"use client";

import { useTrophyWall } from "./trophy-wall-context";
import { TrophyHome } from "./trophy-home";

export function TrophyCabinet() {
  const { wall, error, refresh, view } = useTrophyWall();
  if (view === "admin") return null;
  if (error) return (
    <div role="alert" className="tr-notice">
      <p>Couldn’t load the Trophy Room. {error}</p>
      <button type="button" className="mt-3 font-bold text-amber-200" onClick={refresh}>Try again</button>
    </div>
  );
  if (!wall) return <p role="status" className="tr-notice font-bold">Loading trophies…</p>;
  return <TrophyHome key={[view, wall.viewerId, wall.person.id].join("/")} wall={wall} firm={view === "team"} />;
}
