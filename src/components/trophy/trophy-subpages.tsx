"use client";

import { useMemo } from "react";
import { CollectionShelf } from "@/components/trophy/collection-shelf";
import { StreakBoard } from "@/components/trophy/streak-board";
import { TrophyBanner } from "@/components/trophy/trophy-banner";
import { useWeeklyWinners, WeeklyWinnersPanel } from "@/components/trophy/weekly-winners-panel";
import { awardState, awardsByKind } from "@/lib/trophy/catalog";
import { wallSections, wallVisibleStreaks, wallInactiveStreaks } from "@/lib/trophy/wall-view";
import { type TrophyWall } from "@/lib/trophy/wall";

export function TrophyStreaksPage({ wall, fixtureLabel }: { wall: TrophyWall; fixtureLabel?: string }) {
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
      const aActive = Number(awardState(a, wall.states).value ?? 0) > 0 ? 0 : 1;
      const bActive = Number(awardState(b, wall.states).value ?? 0) > 0 ? 0 : 1;
      return aActive - bActive || a.title.localeCompare(b.title);
    });
  }, [sections.inactiveStreaks, sections.streakRows, wall.states]);

  return (
    <div className="space-y-5">
      <TrophyBanner wall={wall} mode="streaks" fixtureLabel={fixtureLabel} />
      <StreakBoard awards={rows} wall={wall} empty="No streaks for this role set." />
    </div>
  );
}

export function TrophyRecordsPage({ wall, fixtureLabel }: { wall: TrophyWall; fixtureLabel?: string }) {
  const sections = wallSections(wall);
  const viewingOther = wall.viewerId !== wall.person.id;
  const personalLabel = viewingOther ? `${wall.person.name} · best week` : "My best week";

  return (
    <div className="space-y-5">
      <TrophyBanner wall={wall} mode="records" fixtureLabel={fixtureLabel} />
      <div className="hidden grid-cols-[minmax(0,1.1fr)_1fr_1fr] gap-2 px-4 text-[10px] font-bold uppercase tracking-[0.14em] text-[#8a7b5f] md:grid">
        <span>Record</span>
        <span>{personalLabel}</span>
        <span>Best by anyone</span>
      </div>
      <div className="space-y-2">
        {sections.recordPairs.map((pair) => {
          const scoreRow = pair.key.includes("highest-score") || pair.label.toLowerCase().includes("weekly score");
          return (
            <div
              key={pair.key}
              className="grid gap-2 rounded-[18px] border border-[#dfe6f5] bg-white px-4 py-3 md:grid-cols-[minmax(0,1.1fr)_1fr_1fr]"
            >
              <p className="text-sm font-extrabold text-navy-950">{pair.label}</p>
              <RecordCell label={personalLabel} award={pair.mine} states={wall.states} />
              <RecordCell
                label={scoreRow ? "Highest individual score" : "Best by anyone"}
                award={pair.anyone}
                states={wall.states}
              />
            </div>
          );
        })}
        {!sections.recordPairs.length ? (
          <p className="rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-5 text-sm text-[#8a7b5f]">
            No personal records for this role set.
          </p>
        ) : null}
      </div>
    </div>
  );
}

export function TrophyTeamPage({
  wall,
  fixtureLabel,
  fixtureWeeks,
}: {
  wall: TrophyWall;
  fixtureLabel?: string;
  fixtureWeeks?: boolean;
}) {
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
    const aActive = Number(awardState(a, wall.states).value ?? 0) > 0 ? 0 : 1;
    const bActive = Number(awardState(b, wall.states).value ?? 0) > 0 ? 0 : 1;
    return aActive - bActive || a.title.localeCompare(b.title);
  });
  const records = awardsByKind(teamAwards, "record");
  const winners = useWeeklyWinners(wall.weeklyWinners, wall.lastWeekStart, { localOnly: fixtureWeeks });
  const fees = awardState(
    { id: "team-fees-goal", title: "", scope: "team", kind: "unlock" },
    wall.states,
  );

  return (
    <div className="space-y-5">
      <TrophyBanner wall={wall} mode="team" fixtureLabel={fixtureLabel} />

      <nav className="flex flex-wrap gap-2" aria-label="Firm trophy sections">
        {[
          ["winners", "Weekly performance & winners"],
          ["milestones", "Firm milestones"],
          ["firm-streaks", "Firm streaks"],
          ["firm-records", "Firm records"],
        ].map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            className="rounded-full border border-[#e4dcc8] bg-white px-3 py-1 text-xs font-bold text-[#1a2450]"
          >
            {label}
          </a>
        ))}
      </nav>

      <section id="winners" className="scroll-mt-4">
        <SectionHeading
          title="Weekly performance & winners"
          note="The week selector changes only these historical results"
        />
        <WeeklyWinnersPanel winners={winners} highlightPersonId={wall.person.id} />
      </section>

      <section id="milestones" className="scroll-mt-4 space-y-3">
        <SectionHeading title="Firm milestones" note="Whole firm · one period at a time" />
        <div className="rounded-[20px] border border-[#e4dcc8] bg-[#fbf7ef] px-4 py-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8a7b5f]">
            Whole firm · this quarter
          </p>
          <p className="mt-1 text-sm font-extrabold text-[#1a2450]">Quarterly disbursed attorney-fees goal</p>
          <p className="mt-1 text-sm font-semibold tabular-nums text-[#5c5344]">{fees.detail}</p>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {sections.teamShelves.map((shelf) => (
            <CollectionShelf
              key={shelf.group ?? shelf.all.map((award) => award.id).join("-")}
              shelf={shelf}
              states={wall.states}
              scope="firm"
            />
          ))}
        </div>
      </section>

      <section id="firm-streaks" className="scroll-mt-4">
        <SectionHeading title="Firm streaks" note="Whole firm · consecutive qualifying periods" />
        <StreakBoard awards={teamStreakRows} wall={wall} empty="No firm streaks defined." />
      </section>

      <section id="firm-records" className="scroll-mt-4">
        <SectionHeading title="Firm records" note="Whole firm · highest marks with units and dates" />
        <div className="grid gap-3 md:grid-cols-2">
          {records.map((award) => {
            const state = awardState(award, wall.states);
            return (
              <div key={award.id} className="rounded-[18px] border border-[#dfe6f5] bg-white px-4 py-3">
                <p className="text-sm font-extrabold text-navy-950">{firmRecordLabel(award.id, award.title)}</p>
                <p className="mt-1 text-sm tabular-nums text-navy-900">
                  {state.value ? <span className="mr-2 font-extrabold text-[#6b4f12]">{state.value}</span> : null}
                  {firmRecordUnit(award.id)}
                  {state.detail ? ` · ${state.detail}` : ""}
                </p>
              </div>
            );
          })}
          <div className="rounded-[18px] border border-[#dfe6f5] bg-white px-4 py-3">
            <p className="text-sm font-extrabold text-navy-950">Best firm week</p>
            <p className="mt-1 text-sm font-semibold text-[#5c5344]">Firm score unavailable</p>
            <p className="mt-1 text-xs text-navy-800/55">
              Needs a verified series of firm-wide completion scores. Individual scores are not used here.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function firmRecordLabel(id: string, title: string) {
  if (id === "team-record-fees-quarter") return "Highest quarterly disbursed fees";
  if (id === "team-record-signed-month") return "Most cases signed in a month";
  if (id === "team-record-lit-completed-week") return "Most completed litigation events in a week";
  if (id === "team-record-settlements-week") return "Most settlements in a week";
  if (id === "team-record-disbursements-week") return "Most disbursements in a week";
  return title;
}

function firmRecordUnit(id: string) {
  if (id === "team-record-fees-quarter") return "disbursed attorney fees";
  if (id === "team-record-signed-month") return "cases signed";
  if (id === "team-record-lit-completed-week") return "litigation events completed";
  if (id === "team-record-settlements-week") return "settlements";
  if (id === "team-record-disbursements-week") return "disbursements";
  return "";
}

export function TrophyUnlocksPage({ wall }: { wall: TrophyWall }) {
  void wall;
  return null;
}

export function TrophyChampionsPage({ wall }: { wall: TrophyWall }) {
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
        {state.value ? <span className="mr-2 font-extrabold text-[#6b4f12]">{state.value}</span> : <span className="mr-2 text-navy-800/45">—</span>}
        {state.holder ? `${state.holder} · ` : ""}
        {state.detail}
      </p>
    </div>
  );
}

function SectionHeading({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
      <h2 className="text-lg font-extrabold text-navy-950">{title}</h2>
      {note ? <p className="text-xs font-medium text-navy-800/55">{note}</p> : null}
    </div>
  );
}
