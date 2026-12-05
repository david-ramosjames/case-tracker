"use client";

import { Suspense } from "react";
import { AwardTile, SectionHeading } from "@/components/trophy/award-tile";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import { TrophyPeopleSwitcher } from "@/components/trophy/people-switcher";
import { awardState, firstName, TROPHY_ART } from "@/lib/trophy/catalog";
import { wallSections } from "@/lib/trophy/wall-view";
import { type TrophyWall } from "@/lib/trophy/wall";

export function TrophyHome({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  const isSelf = wall.viewerId === wall.person.id;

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
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-pink-200">Trophy room</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
              {isSelf
                ? `Welcome back, ${firstName(wall.person.name)}!`
                : `${wall.person.name}'s trophies`}
            </h1>
            <p className="mt-2 max-w-lg text-sm text-white/75 sm:text-base">
              Champions, streaks, unlocks, and record books — live from Case Tracker where we can, demo-blocked where we still need a feed.
            </p>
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
          title="Last week champions"
          note={`${wall.lastWeekLabel} · stay up until the next week closes`}
        />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sections.champions.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      </section>

      <section>
        <SectionHeading
          title="Team trophies"
          note="Firm unlocks — gray until the month or quarter crosses the line"
        />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sections.teamUnlocks.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      </section>

      <section>
        <SectionHeading
          title="Active streaks"
          note="Only streaks that are still going — broken ones leave the wall"
        />
        {sections.streaks.length === 0 ? (
          <EmptyNote text="No active streaks on this board right now." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sections.streaks.map((award) => (
              <AwardTile key={award.id} award={award} states={wall.states} />
            ))}
          </div>
        )}
      </section>

      <section>
        <SectionHeading
          title="Personal trophies"
          note="“More than” unlocks for this person’s roles — gray until earned"
        />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {sections.unlocks.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <RecordColumn title="Personal record book" awards={sections.personalRecords} states={wall.states} />
        <RecordColumn title="Individual record book" awards={sections.anyoneRecords} states={wall.states} />
        <RecordColumn title="Team record book" awards={sections.teamRecords} states={wall.states} />
      </section>
    </div>
  );
}

function RecordColumn({
  title,
  awards,
  states,
}: {
  title: string;
  awards: ReturnType<typeof wallSections>["personalRecords"];
  states: TrophyWall["states"];
}) {
  return (
    <div className="rounded-[24px] bg-white p-5 shadow-[0_12px_30px_rgba(17,28,68,0.08)]">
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
