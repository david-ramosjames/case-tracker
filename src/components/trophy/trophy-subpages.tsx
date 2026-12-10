"use client";

import { useMemo, useState } from "react";
import { CollectionShelf } from "@/components/trophy/collection-shelf";
import { StreakCard, TRACKED_WEEKS } from "@/components/trophy/streak-card";
import { TrophyBanner } from "@/components/trophy/trophy-banner";
import { useWeeklyWinners, WeeklyWinnersPanel } from "@/components/trophy/weekly-winners-panel";
import { AwardTile, SectionHeading } from "@/components/trophy/award-tile";
import { awardState, awardsByKind, type AwardDef } from "@/lib/trophy/catalog";
import { wallSections, wallVisibleStreaks, wallInactiveStreaks } from "@/lib/trophy/wall-view";
import { type TrophyWall } from "@/lib/trophy/wall";
import { cn } from "@/lib/utils";

export function TrophyStreaksPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  const rows = useMemo(() => {
    const eligible = [...sections.streakRows, ...sections.inactiveStreaks];
    const byKey = new Map<string, (typeof eligible)[number]>();
    for (const award of eligible) {
      let key = award.id;
      if (award.id.includes("5star")) key = "personal-5star";
      else if (award.id.includes("streak-contact")) key = "personal-contact";
      else if (award.id.includes("streak-sentiment")) key = "personal-sentiment";
      const existing = byKey.get(key);
      if (
        !existing ||
        award.scope === "individual" ||
        (award.scope === "paralegal" && existing.scope !== "individual")
      ) {
        byKey.set(key, award);
      }
    }
    return [...byKey.values()].sort((a, b) => {
      const aActive = awardState(a, wall.states).earned ? 0 : 1;
      const bActive = awardState(b, wall.states).earned ? 0 : 1;
      return aActive - bActive || a.title.localeCompare(b.title);
    });
  }, [sections.inactiveStreaks, sections.streakRows, wall.states]);

  return (
    <div className="space-y-5">
      <TrophyBanner wall={wall} mode="streaks" />
      <div className="space-y-2">
        {rows.map((award) => (
          <StreakRow key={award.id} award={award} wall={wall} />
        ))}
        {!rows.length ? (
          <p className="rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-5 text-sm text-[#8a7b5f]">
            No streaks for this role set.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function StreakRow({ award, wall }: { award: AwardDef; wall: TrophyWall }) {
  const state = awardState(award, wall.states);
  const count = Number(state.value ?? 0) || 0;
  return (
    <StreakCard
      title={award.title}
      goal={streakGoalLabel(award.id, award.title)}
      count={count}
      best={state.best ?? count}
      detail={state.detail}
      maxWeeks={TRACKED_WEEKS}
    />
  );
}

function streakGoalLabel(id: string, title: string) {
  if (id.includes("discovery-2")) return "Send 2 discovery responses this week";
  if (id.includes("lit-3") && id.includes("para")) return "Schedule 3 lit events this week";
  if (id.includes("lit-completed-3")) return "Complete 3 lit events this week";
  if (id.includes("lit-scheduled-4")) return "Schedule 4 lit events this week";
  if (id.includes("signed-5")) return "Sign 5 cases this week";
  if (id.includes("over-100")) return "Hit 100%+ on your weekly scorecard (every goal met)";
  if (id.includes("demands")) return "Send 1 demand this week";
  if (id.includes("lawsuits")) return "Send 1 lawsuit this week";
  if (id.includes("settlement")) return "Close 1 settlement this week";
  if (id.includes("disbursement")) return "Complete 1 disbursement this week";
  if (id.includes("5star")) return "Earn 1 five-star review this week";
  if (id.includes("contact")) return "No clients over 30 days this week";
  if (id.includes("sentiment")) return "No negative sentiment this week";
  if (id.includes("available")) return "No days with >5 available unanswered";
  if (id.includes("signed")) return "Sign 1 case this week";
  return title.replace(/^Streak of weeks with\s+/i, "Each week: ");
}

export function TrophyRecordsPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  return (
    <div className="space-y-5">
      <TrophyBanner wall={wall} mode="records" />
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
    </div>
  );
}

export function TrophyTeamPage({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  const teamAwards = sections.teamAwards;
  const streakSeen = new Set<string>();
  const teamStreakRows = [
    ...wallVisibleStreaks(teamAwards, wall.states),
    ...wallInactiveStreaks(teamAwards, wall.states),
  ].filter((award) => {
    if (streakSeen.has(award.id)) return false;
    streakSeen.add(award.id);
    return true;
  });
  teamStreakRows.sort((a, b) => {
    const aActive = awardState(a, wall.states).earned ? 0 : 1;
    const bActive = awardState(b, wall.states).earned ? 0 : 1;
    return aActive - bActive || a.title.localeCompare(b.title);
  });
  const records = awardsByKind(teamAwards, "record");
  const winners = useWeeklyWinners(wall.weeklyWinners, wall.lastWeekStart);

  return (
    <div className="space-y-5">
      <TrophyBanner wall={wall} mode="team" corner={winners.label} />

      <section id="winners" className="scroll-mt-4">
        <SectionHeading title="Weekly winners" note="Step back as far as you like — older weeks load when you open them" />
        <WeeklyWinnersPanel winners={winners} highlightPersonId={wall.person.id} />
      </section>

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

      <section className="space-y-3">
        <SectionHeading title="Firm collections" />
        {sections.teamShelves.map((shelf) => (
          <CollectionShelf
            key={shelf.group ?? shelf.all.map((award) => award.id).join("-")}
            shelf={shelf}
            states={wall.states}
          />
        ))}
      </section>

      <section>
        <SectionHeading title="Team streaks" />
        <div className="space-y-2">
          {teamStreakRows.map((award) => {
            const state = awardState(award, wall.states);
            const count = Number(state.value ?? 0) || 0;
            return (
              <StreakCard
                key={award.id}
                title={award.title}
                goal={streakGoalLabel(award.id, award.title)}
                count={count}
                best={state.best ?? count}
                detail={state.detail}
                maxWeeks={TRACKED_WEEKS}
              />
            );
          })}
          {!teamStreakRows.length ? (
            <p className="rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-5 text-sm text-[#8a7b5f]">
              No team streaks defined.
            </p>
          ) : null}
        </div>
      </section>

      <section>
        <SectionHeading title="Team record book" />
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {records.map((award) => (
            <AwardTile key={award.id} award={award} states={wall.states} />
          ))}
        </div>
      </section>
    </div>
  );
}

export function TrophyUnlocksPage({ wall }: { wall: TrophyWall }) {
  // Legacy /trophy/trophies → My trophies (cabinet remaps view to home).
  void wall;
  return null;
}

export function TrophyChampionsPage({ wall }: { wall: TrophyWall }) {
  // Legacy /trophy/champions → Team winners (cabinet remaps view to team).
  void wall;
  return null;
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
