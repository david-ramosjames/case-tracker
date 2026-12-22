"use client";

import { useTrophyWall } from "./trophy-wall-context";
import { TrophyHome } from "./trophy-home";
import { useRoom } from "./trophy-shell";

export function TrophyCabinet() {
  const { wall, error, refresh, view, award } = useTrophyWall();
  const { tour } = useRoom();
  if (view === "admin") return null;
  if (error) return (
    <div role="alert" className="tr-notice">
      <p>Couldn’t load the Trophy Room. {error}</p>
      <button type="button" className="mt-3 font-bold text-amber-200" onClick={refresh}>Try again</button>
    </div>
  );
  if (!wall) return <p role="status" className="tr-notice font-bold">Loading trophies…</p>;
  const firm = tour?.firm ?? view === "team";
  return <TrophyHome key={[firm, wall.viewerId, wall.person.id, award].join("/")} wall={wall} firm={firm}
    award={tour ? undefined : award} />;
}
