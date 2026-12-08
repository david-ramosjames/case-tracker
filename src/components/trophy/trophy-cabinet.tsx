"use client";

import { TrophyHome } from "@/components/trophy/trophy-home";
import {
  TrophyChampionsPage,
  TrophyRecordsPage,
  TrophyStreaksPage,
  TrophyTeamPage,
  TrophyUnlocksPage,
} from "@/components/trophy/trophy-subpages";
import { useTrophyWall } from "@/components/trophy/trophy-wall-context";
import { type TrophyWall } from "@/lib/trophy/wall";

export function TrophyCabinet() {
  const { wall, loading, error, refresh, view } = useTrophyWall();

  if (view === "admin") return null;

  if (loading && !wall) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse rounded-[24px] bg-[#e8dfcf]" />
        <div className="h-40 animate-pulse rounded-[24px] bg-[#efe7d8]" />
        <div className="h-56 animate-pulse rounded-[24px] bg-[#efe7d8]" />
      </div>
    );
  }

  if (error && !wall) {
    return (
      <div className="rounded-[24px] border border-rose-200 bg-rose-50 px-4 py-5 text-sm text-rose-900">
        <p className="font-semibold">Couldn’t load the trophy room.</p>
        <p className="mt-1">{error}</p>
        <button
          type="button"
          className="mt-3 text-xs font-bold uppercase tracking-[0.14em] text-rose-800"
          onClick={refresh}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!wall) return null;

  return (
    <>
      {loading ? (
        <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-navy-800/45">
          Updating…
        </p>
      ) : null}
      <TrophyCabinetView view={view} wall={wall} />
    </>
  );
}

function TrophyCabinetView({
  view,
  wall,
}: {
  view: ReturnType<typeof useTrophyWall>["view"];
  wall: TrophyWall;
}) {
  switch (view) {
    case "team":
      return <TrophyTeamPage wall={wall} />;
    case "champions":
      return <TrophyChampionsPage wall={wall} />;
    case "streaks":
      return <TrophyStreaksPage wall={wall} />;
    case "trophies":
      return <TrophyUnlocksPage wall={wall} />;
    case "records":
      return <TrophyRecordsPage wall={wall} />;
    case "home":
    default:
      return <TrophyHome wall={wall} />;
  }
}
