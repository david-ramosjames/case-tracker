"use client";

import { Suspense } from "react";
import { AwardTile, SectionHeading, UnlockTierRow } from "@/components/trophy/award-tile";
import { TrophyPeopleSwitcher } from "@/components/trophy/people-switcher";
import { awardState, awardsByKind, unlockTierRows } from "@/lib/trophy/catalog";
import { wallSections, wallVisibleStreaks, wallInactiveStreaks } from "@/lib/trophy/wall-view";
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
      subtitle={`${wall.lastWeekLabel}. Weekly champions stay on the wall until the next week closes. One person can hold overlapping titles once.`}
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
      subtitle="A broken streak leaves this wall. Client care trophies live on My trophies as today celebrations."
      wall={wall}
    >
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {sections.streakRows.map((award) => (
          <AwardTile key={award.id} award={award} states={wall.states} />
        ))}
      </div>
      {sections.inactiveStreaks.length ? (
        <details className="mt-4 rounded-[18px] border border-dashed border-[#c9d2ef] bg-[#f7f9ff] px-4 py-3">
          <summary className="cursor-pointer text-sm font-bold text-navy-900">How to start a streak</summary>
          <ul className="mt-3 space-y-2 text-sm text-navy-800/70">
            {sections.inactiveStreaks.map((award) => (
              <li key={award.id}>
                <span className="font-semibold text-navy-950">{award.title}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </PageFrame>
  );
}

export function TrophyUnlocksPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  return (
    <PageFrame
      title="Collection"
      subtitle="Tiered unlocks sit together. When a new month starts, current slots reset and prior wins stay in history."
      wall={wall}
    >
      <div className="grid gap-3 xl:grid-cols-2">
        {sections.unlockRows.map((row) => (
          <UnlockTierRow
            key={row.group ?? row.awards.map((award) => award.id).join("-")}
            title={row.title}
            awards={row.awards}
            states={wall.states}
          />
        ))}
      </div>
      {sections.collectionWins.length ? (
        <section className="mt-6">
          <SectionHeading title="Collection history" />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sections.collectionWins.map((win) => (
              <div
                key={`${win.awardId}-${win.periodLabel}`}
                className="rounded-[20px] border border-pink-100 bg-white px-4 py-3"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-800/45">
                  {win.periodLabel}
                </p>
                <p className="mt-1 text-sm font-extrabold text-navy-950">{win.title}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-pink-600">{win.value}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </PageFrame>
  );
}

export function TrophyRecordsPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  return (
    <PageFrame
      title="Record book"
      subtitle="My best beside best by anyone. Team totals belong in Team trophies."
      wall={wall}
    >
      <div className="space-y-3">
        {sections.recordPairs.map((pair) => (
          <div
            key={pair.key}
            className="grid gap-3 rounded-[24px] bg-white p-4 shadow-[0_12px_30px_rgba(17,28,68,0.08)] md:grid-cols-[minmax(0,1.1fr)_1fr_1fr]"
          >
            <div className="flex items-center">
              <h3 className="text-sm font-extrabold text-navy-950">{pair.label}</h3>
            </div>
            <RecordCell label="My best" award={pair.mine} states={wall.states} />
            <RecordCell label="Best by anyone" award={pair.anyone} states={wall.states} />
          </div>
        ))}
      </div>
    </PageFrame>
  );
}

export function TrophyTeamPage({ wall }: { wall: TrophyWall }) {
  const teamAwards = wallSections(wall).teamAwards;
  const unlockRows = unlockTierRows(awardsByKind(teamAwards, "unlock"));
  const streaks = wallVisibleStreaks(teamAwards, wall.states);
  const inactive = wallInactiveStreaks(teamAwards, wall.states);
  const records = awardsByKind(teamAwards, "record");

  return (
    <PageFrame
      title="Team trophies"
      subtitle="Firm-wide unlocks, goal streaks, and team record book lines."
      wall={wall}
    >
      <section>
        <SectionHeading title="Unlocks" note="Gray until the period crosses the line" />
        <div className="grid gap-3 xl:grid-cols-2">
          {unlockRows.map((row) => (
            <UnlockTierRow
              key={row.group ?? row.awards.map((award) => award.id).join("-")}
              title={row.title}
              awards={row.awards}
              states={wall.states}
            />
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
        {inactive.length ? (
          <details className="mt-4 rounded-[18px] border border-dashed border-[#c9d2ef] bg-[#f7f9ff] px-4 py-3">
            <summary className="cursor-pointer text-sm font-bold text-navy-900">How to start a streak</summary>
            <ul className="mt-3 space-y-2 text-sm text-navy-800/70">
              {inactive.map((award) => (
                <li key={award.id}>
                  <span className="font-semibold text-navy-950">{award.title}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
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

function RecordCell({
  label,
  award,
  states,
}: {
  label: string;
  award: ReturnType<typeof wallSections>["recordPairs"][number]["mine"];
  states: TrophyWall["states"];
}) {
  if (!award) {
    return (
      <div className="rounded-[16px] border border-dashed border-[#d5dcf3] bg-[#f7f9ff] px-3 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-800/45">{label}</p>
        <p className="mt-1 text-sm text-navy-800/50">—</p>
      </div>
    );
  }
  const state = awardState(award, states);
  return (
    <div className="rounded-[16px] border border-[#e7eaf5] bg-[#fbfcff] px-3 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-800/45">{label}</p>
      <p className="mt-1 text-sm tabular-nums text-navy-900">
        {state.value ? <span className="mr-2 font-extrabold text-pink-600">{state.value}</span> : null}
        {state.holder ? `${state.holder} · ` : ""}
        {state.detail}
      </p>
    </div>
  );
}
