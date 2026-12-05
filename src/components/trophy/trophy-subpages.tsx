"use client";

import { Suspense } from "react";
import { CollectionShelf } from "@/components/trophy/collection-shelf";
import { TrophyModeTabs } from "@/components/trophy/trophy-mode-tabs";
import { TrophyPeopleSwitcher } from "@/components/trophy/people-switcher";
import { AwardTile, SectionHeading } from "@/components/trophy/award-tile";
import { awardState, awardsByKind } from "@/lib/trophy/catalog";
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
      <header className="rounded-[24px] bg-[#121a38] p-5 text-white shadow-[0_12px_30px_rgba(17,28,68,0.12)]">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-white/70 sm:text-base">{subtitle}</p>
          </div>
          <Suspense fallback={null}>
            <TrophyPeopleSwitcher people={wall.people} selectedId={wall.person.id} tone="dark" />
          </Suspense>
        </div>
        <div className="mt-4">
          <Suspense fallback={null}>
            <TrophyModeTabs tone="dark" />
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
      <div className="overflow-hidden rounded-[20px] border border-[#f0d48a]/70 bg-[#fffaf0]">
        {sections.champions.map((award, index) => {
          const state = awardState(award, wall.states);
          return (
            <div
              key={award.id}
              className={`grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1.4fr)_1fr_auto] ${index ? "border-t border-[#f0d48a]/45" : ""}`}
            >
              <p className="text-sm font-extrabold text-[#1a2450]">{award.title}</p>
              <p className="text-sm font-semibold text-navy-800/70">{state.holder ?? "Pending"}</p>
              <p className="text-sm font-extrabold tabular-nums text-[#6b4f12]">{state.value ?? state.detail}</p>
            </div>
          );
        })}
      </div>
    </PageFrame>
  );
}

export function TrophyStreaksPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  return (
    <PageFrame
      title="Active streaks"
      subtitle="Only runs that are still going stay here. Client care lives on My trophies."
      wall={wall}
    >
      {sections.streakRows.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sections.streakRows.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      ) : (
        <p className="rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-5 text-sm text-[#8a7b5f]">
          No active streaks right now.
        </p>
      )}
      {sections.inactiveStreaks.length ? (
        <details className="mt-4 rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-3">
          <summary className="cursor-pointer text-sm font-bold text-navy-900">How to start a streak</summary>
          <ul className="mt-3 space-y-2 text-sm text-navy-800/70">
            {sections.inactiveStreaks.map((award) => (
              <li key={award.id}>{award.title}</li>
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
      subtitle="Tiered shelves keep earned pieces and outline the next trophy."
      wall={wall}
    >
      <div className="space-y-3">
        {sections.shelves.map((shelf) => (
          <CollectionShelf
            key={shelf.group ?? shelf.all.map((award) => award.id).join("-")}
            shelf={shelf}
            states={wall.states}
          />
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
      subtitle="My best beside best by anyone. Team totals belong in Team trophies."
      wall={wall}
    >
      <div className="space-y-2">
        {sections.recordPairs.map((pair) => (
          <div
            key={pair.key}
            className="grid gap-2 rounded-[18px] border border-[#dfe6f5] bg-white px-4 py-3 md:grid-cols-[minmax(0,1.1fr)_1fr_1fr]"
          >
            <p className="text-sm font-extrabold text-navy-950">{pair.label}</p>
            <RecordCell label="My best" award={pair.mine} states={wall.states} />
            <RecordCell label="Best by anyone" award={pair.anyone} states={wall.states} />
          </div>
        ))}
      </div>
    </PageFrame>
  );
}

export function TrophyTeamPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  const teamAwards = sections.teamAwards;
  const streaks = wallVisibleStreaks(teamAwards, wall.states);
  const inactive = wallInactiveStreaks(teamAwards, wall.states);
  const records = awardsByKind(teamAwards, "record");

  return (
    <PageFrame
      title="Team trophies"
      subtitle="Firm goals, team streaks, and team record book lines."
      wall={wall}
    >
      {sections.teamSpecials.length ? (
        <section className="space-y-2">
          <SectionHeading title="Special firm goals" />
          {sections.teamSpecials.map((award) => {
            const state = awardState(award, wall.states);
            return (
              <div
                key={award.id}
                className="rounded-[20px] border border-[#e4dcc8] bg-[#fbf7ef] px-4 py-3"
              >
                <p className="text-sm font-extrabold text-[#1a2450]">{award.title}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[#5c5344]">{state.detail}</p>
              </div>
            );
          })}
        </section>
      ) : null}
      <section className="mt-6 space-y-3">
        <SectionHeading title="Firm collections" />
        {sections.teamShelves.map((shelf) => (
          <CollectionShelf
            key={shelf.group ?? shelf.all.map((award) => award.id).join("-")}
            shelf={shelf}
            states={wall.states}
          />
        ))}
      </section>
      <section className="mt-6">
        <SectionHeading title="Active team streaks" />
        {streaks.length ? (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {streaks.map((award) => (
              <AwardTile key={award.id} award={award} states={wall.states} />
            ))}
          </div>
        ) : (
          <p className="rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-5 text-sm text-[#8a7b5f]">
            No active team streaks.
          </p>
        )}
        {inactive.length ? (
          <details className="mt-4 rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-3">
            <summary className="cursor-pointer text-sm font-bold text-navy-900">How to start a streak</summary>
            <ul className="mt-3 space-y-2 text-sm text-navy-800/70">
              {inactive.map((award) => (
                <li key={award.id}>{award.title}</li>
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
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-800/45">{label}</p>
        <p className="mt-1 text-sm text-navy-800/45">—</p>
      </div>
    );
  }
  const state = awardState(award, states);
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-800/45">{label}</p>
      <p className="mt-1 text-sm tabular-nums text-navy-900">
        {state.value ? <span className="mr-2 font-extrabold text-[#6b4f12]">{state.value}</span> : null}
        {state.holder ? `${state.holder} · ` : ""}
        {state.detail}
      </p>
    </div>
  );
}
