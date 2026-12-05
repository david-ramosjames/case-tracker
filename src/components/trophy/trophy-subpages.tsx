"use client";

import { Suspense } from "react";
import { AwardTile, SectionHeading } from "@/components/trophy/award-tile";
import { TrophyPeopleSwitcher } from "@/components/trophy/people-switcher";
import { awardState, awardsByKind } from "@/lib/trophy/catalog";
import { wallSections, wallVisibleStreaks } from "@/lib/trophy/wall-view";
import { type TrophyWall } from "@/lib/trophy/wall";

function PageFrame({
  title,
  subtitle,
  wall,
  children,
}: {
  title: string;
  subtitle: string;
  wall: TrophyWall;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <header className="rounded-[28px] bg-gradient-to-br from-[#101938] to-[#1c2b5c] p-6 text-white shadow-[0_12px_30px_rgba(17,28,68,0.12)] sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-white/70 sm:text-base">{subtitle}</p>
          </div>
          <Suspense fallback={null}>
            <TrophyPeopleSwitcher people={wall.people} selectedId={wall.person.id} />
          </Suspense>
        </div>
      </header>
      {children}
    </div>
  );
}

export function TrophyChampionsPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  return (
    <PageFrame
      title="Last week champions"
      subtitle={`${wall.lastWeekLabel}. Weekly champions stay on the wall until the next week closes.`}
      wall={wall}
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {sections.champions.map((award) => (
          <AwardTile key={award.id} award={award} states={wall.states} />
        ))}
      </div>
    </PageFrame>
  );
}

export function TrophyStreaksPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  return (
    <PageFrame
      title="Active streaks"
      subtitle="A broken streak leaves this wall. Longest streaks stay in the record book."
      wall={wall}
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {sections.streaks.map((award) => (
          <AwardTile key={award.id} award={award} states={wall.states} />
        ))}
      </div>
    </PageFrame>
  );
}

export function TrophyUnlocksPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  return (
    <PageFrame
      title="Personal trophies"
      subtitle="Gray trophies unlock when the week or month crosses the line."
      wall={wall}
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {sections.unlocks.map((award) => (
          <AwardTile key={award.id} award={award} states={wall.states} />
        ))}
      </div>
    </PageFrame>
  );
}

export function TrophyRecordsPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  return (
    <PageFrame
      title="Record book"
      subtitle="Personal bests, anyone’s best, and firm bests. Records always stay visible."
      wall={wall}
    >
      <div className="grid gap-5 xl:grid-cols-3">
        <RecordList title="Personal record book" awards={sections.personalRecords} states={wall.states} />
        <RecordList title="Individual record book" awards={sections.anyoneRecords} states={wall.states} />
        <RecordList title="Team record book" awards={sections.teamRecords} states={wall.states} />
      </div>
    </PageFrame>
  );
}

export function TrophyTeamPage({ wall }: { wall: TrophyWall }) {
  const teamAwards = wallSections(wall).teamAwards;
  const unlocks = awardsByKind(teamAwards, "unlock");
  const streaks = wallVisibleStreaks(teamAwards, wall.states);
  const records = awardsByKind(teamAwards, "record");

  return (
    <PageFrame
      title="Team trophies"
      subtitle="Firm-wide unlocks, goal streaks, and record book lines."
      wall={wall}
    >
      <section>
        <SectionHeading title="Unlocks" note="Gray until the period crosses the line" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {unlocks.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      </section>
      <section className="mt-6">
        <SectionHeading title="Active streaks" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {streaks.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      </section>
      <section className="mt-6">
        <SectionHeading title="Team record book" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {records.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      </section>
    </PageFrame>
  );
}

function RecordList({
  title,
  awards,
  states,
}: {
  title: string;
  awards: ReturnType<typeof wallSections>["personalRecords"];
  states: TrophyWall["states"];
}) {
  return (
    <section className="rounded-[24px] bg-white p-5 shadow-[0_12px_30px_rgba(17,28,68,0.08)]">
      <h2 className="text-base font-extrabold text-navy-950">{title}</h2>
      <ul className="mt-3 space-y-3">
        {awards.map((award) => {
          const state = awardState(award, states);
          return (
            <li key={award.id} className="border-t border-[#e7eaf5] pt-3 first:border-t-0 first:pt-0">
              <p className="text-sm font-bold text-navy-950">{award.title}</p>
              <p className="mt-1 text-sm tabular-nums text-navy-800/70">
                {state.value ? <span className="mr-2 font-extrabold text-pink-600">{state.value}</span> : null}
                {state.holder ? `${state.holder} · ` : ""}
                {state.detail}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
