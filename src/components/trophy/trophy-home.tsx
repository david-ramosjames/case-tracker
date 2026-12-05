"use client";

import { Suspense } from "react";
import { AwardTile, SectionHeading, UnlockTierRow } from "@/components/trophy/award-tile";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import { TrophyPeopleSwitcher } from "@/components/trophy/people-switcher";
import { awardState, firstName, TROPHY_ART } from "@/lib/trophy/catalog";
import { wallSections } from "@/lib/trophy/wall-view";
import { type TrophyWall } from "@/lib/trophy/wall";

export function TrophyHome({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  const isSelf = wall.viewerId === wall.person.id;
  const roleNote =
    sections.roles.length > 1
      ? `Showing ${sections.roles.join(" + ")} awards together`
      : `${sections.roles[0]} board`;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-[28px] bg-[#1a2450] text-white shadow-[0_18px_40px_rgba(17,28,68,0.18)]">
        <div className="absolute inset-0">
          <PlaceholderArt
            src={TROPHY_ART.heroBanner}
            label="Austin sunset hero"
            shape="banner"
            className="object-cover"
            imgClassName="object-cover opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0b1230]/92 via-[#0b1230]/55 to-transparent" />
        </div>
        <div className="relative grid gap-4 px-6 py-7 sm:px-8 sm:py-9 md:grid-cols-[1fr_auto] md:items-end">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-pink-200">My trophies</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
              {isSelf
                ? `Welcome back, ${firstName(wall.person.name)}!`
                : `${wall.person.name}'s trophies`}
            </h1>
            <p className="mt-2 max-w-lg text-sm text-white/75 sm:text-base">
              Start with what you can earn next. Team trophies live on their own tab.
            </p>
            <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-white/55">{roleNote}</p>
            <div className="mt-4">
              <Suspense fallback={null}>
                <TrophyPeopleSwitcher people={wall.people} selectedId={wall.person.id} />
              </Suspense>
            </div>
          </div>
          <div className="h-36 w-36 justify-self-end overflow-hidden sm:h-44 sm:w-44">
            <PlaceholderArt
              src={TROPHY_ART.mascot}
              label="Armadillo mascot"
              shape="square"
              className="drop-shadow-xl"
            />
          </div>
        </div>
      </section>

      {wall.guidance.length ? (
        <div className="rounded-[20px] border border-dashed border-[#c9d2ef] bg-[#f7f9ff] px-4 py-3 text-sm text-navy-800/70">
          {wall.guidance.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}

      <section>
        <SectionHeading
          title="Earn next"
          note="Gray trophies wait for this month · N or more unlocks at the number"
        />
        {sections.unlockRows.length === 0 ? (
          <EmptyNote text="No personal unlock trophies for this role set." />
        ) : (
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
        )}
      </section>

      {sections.collectionWins.length ? (
        <section>
          <SectionHeading
            title="Collection history"
            note="Prior months stay on the shelf after the current slots reset"
          />
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sections.collectionWins.slice(0, 9).map((win) => (
              <div
                key={`${win.awardId}-${win.periodLabel}`}
                className="rounded-[20px] border border-pink-100 bg-white px-4 py-3 shadow-[0_10px_24px_rgba(17,28,68,0.05)]"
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

      <section>
        <SectionHeading title="Client care today" note="Celebrate the board right now — separate from streaks" />
        {sections.care.length === 0 ? (
          <EmptyNote text="No client-care trophies for this role set." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sections.care.map((award) => (
              <AwardTile key={award.id} award={award} states={wall.states} />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionHeading title="Active streaks" note="Only runs that are still going stay on the wall" />
        {sections.streakRows.length === 0 ? (
          <EmptyNote text="No active streaks right now." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sections.streakRows.map((award) => (
              <AwardTile key={award.id} award={award} states={wall.states} />
            ))}
          </div>
        )}
        {sections.inactiveStreaks.length ? (
          <details className="mt-4 rounded-[18px] border border-dashed border-[#c9d2ef] bg-[#f7f9ff] px-4 py-3">
            <summary className="cursor-pointer text-sm font-bold text-navy-900">
              How to start a streak
            </summary>
            <ul className="mt-3 space-y-2 text-sm text-navy-800/70">
              {sections.inactiveStreaks.map((award) => (
                <li key={award.id}>
                  <span className="font-semibold text-navy-950">{award.title}</span>
                  {award.thresholdLabel ? ` — ${award.thresholdLabel}` : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <section>
        <SectionHeading
          title="Last week champions"
          note={`${wall.lastWeekLabel} · overlapping titles for one person show once`}
        />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sections.champions.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      </section>

      <section>
        <SectionHeading title="Record book" note="My best beside best by anyone · team totals live in Team trophies" />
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
      </section>
    </div>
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

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="rounded-[20px] border border-dashed border-[#c9d2ef] bg-[#f7f9ff] px-4 py-6 text-sm text-navy-800/60">
      {text}
    </div>
  );
}
