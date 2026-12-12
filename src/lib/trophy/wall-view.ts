import {
  AWARD_CATALOG,
  awardsByKind,
  anyoneRecords,
  personalRecords,
  teamRecords,
  unlockTierRows,
  awardState,
  type AwardDef,
  type AwardRuntimeState,
  type DemoRole,
} from "@/lib/trophy/catalog";
import { type TrophyWall } from "@/lib/trophy/wall";
import {
  findLadderByCollectionKey,
  featuredCopy,
  sortWinsByPeriodDesc,
  type UnlockEmblem,
} from "@/lib/trophy/unlock-collections";

export function wallVisibleStreaks(awards: AwardDef[], states: Record<string, AwardRuntimeState>) {
  return awards.filter((award) => {
    if (award.kind !== "streak") return false;
    if (award.availability && award.availability !== "ready") return true;
    return Boolean(states[award.id]?.earned);
  });
}

export function wallInactiveStreaks(awards: AwardDef[], states: Record<string, AwardRuntimeState>) {
  return awards.filter((award) => {
    if (award.kind !== "streak") return false;
    if (award.availability && award.availability !== "ready") return false;
    return !states[award.id]?.earned;
  });
}

export function personShelfRoles(wall: TrophyWall): DemoRole[] {
  const roles = wall.person.roles.filter((role): role is DemoRole =>
    ["paralegal", "attorney", "legal_assistant", "intake"].includes(role),
  );
  return roles.length ? roles : ["paralegal"];
}

/** Individual awards that every non-intake role can earn (no scorecard needed). */
const UNIVERSAL_INDIVIDUAL_COLLECTION = "five-star-reviews|month|personal";

export function awardsOnWall(wall: TrophyWall) {
  const roles = new Set(personShelfRoles(wall));
  const scored = roles.has("paralegal") || roles.has("attorney");
  const reviewEligible = scored || roles.has("legal_assistant");
  return AWARD_CATALOG.filter((award) => {
    if (award.scope === "team") return true;
    if (award.scope === "individual") {
      if (award.id === "ind-bud-light") return true;
      if (award.collectionKey === UNIVERSAL_INDIVIDUAL_COLLECTION) return reviewEligible;
      // Weekly-scorecard awards (over 100%, perfect month/quarter, best score) need a scorecard.
      return scored;
    }
    return roles.has(award.scope as DemoRole);
  });
}

function uniqueById(awards: AwardDef[]) {
  const seen = new Set<string>();
  const out: AwardDef[] = [];
  for (const award of awards) {
    if (seen.has(award.id)) continue;
    seen.add(award.id);
    out.push(award);
  }
  return out;
}

function recordPairKey(award: AwardDef) {
  return award.id
    .replace(/-personal$/, "")
    .replace(/-anyone$/, "")
    .replace(/^ind-highest-score-personal$/, "ind-highest-score")
    .replace(/^ind-highest-score-anyone$/, "ind-highest-score");
}

export function recordBookPairs(wall: TrophyWall) {
  const roles = personShelfRoles(wall);
  const sourceIds = new Set(awardsOnWall(wall).map((award) => award.id));
  const mine = uniqueById(roles.flatMap((role) => personalRecords(role))).filter((award) =>
    sourceIds.has(award.id),
  );
  const anyone = uniqueById(roles.flatMap((role) => anyoneRecords(role))).filter((award) =>
    sourceIds.has(award.id),
  );
  const anyoneByKey = new Map(anyone.map((award) => [recordPairKey(award), award]));
  const usedAnyone = new Set<string>();
  const pairs: Array<{ key: string; label: string; mine: AwardDef | null; anyone: AwardDef | null }> = [];

  for (const personal of mine) {
    const key = recordPairKey(personal);
    const match = anyoneByKey.get(key) ?? null;
    if (match) usedAnyone.add(match.id);
    pairs.push({
      key,
      label: personal.title
        .replace(/\s*\(personal\)\s*$/i, "")
        .replace(/^Highest weekly score ever$/, "Highest weekly score"),
      mine: personal,
      anyone: match,
    });
  }

  for (const other of anyone) {
    if (usedAnyone.has(other.id)) continue;
    const personalId = `personal:${other.id}`;
    const personalState = wall.states[personalId];
    const holderIsPerson =
      wall.states[other.id]?.holder != null &&
      wall.states[other.id]?.holder === wall.person.name;
    pairs.push({
      key: recordPairKey(other),
      label: other.title.replace(/\s*\(anyone\)\s*$/i, ""),
      mine: personalState
        ? { ...other, id: personalId, title: other.title }
        : holderIsPerson
          ? other
          : null,
      anyone: other,
    });
  }

  return pairs;
}

export function displayChampions(wall: TrophyWall) {
  // Team-wide winners list — not limited to the viewed person's roles.
  const personalOnly = new Set(["la-signed-last-week"]);
  return AWARD_CATALOG.filter((award) => award.kind === "champion" && award.scope !== "team")
    .filter((award) => !personalOnly.has(award.id))
    .filter((award) => wall.states[award.id]?.detail !== "__duplicate__");
}

export function lastWeekWinnerRows(wall: TrophyWall) {
  const champions = displayChampions(wall).filter((award) => award.id !== "ind-bud-light");
  const spotlight = AWARD_CATALOG.find((award) => award.id === "ind-bud-light") ?? null;
  return { champions, spotlight };
}

export type TrophyShelf = {
  group: string | null;
  title: string;
  noun: string;
  period: string;
  current: number;
  earned: AwardDef[];
  next: AwardDef | null;
  upcoming: AwardDef[];
  all: AwardDef[];
  emblem: UnlockEmblem;
};

export function compactShelves(
  unlocks: AwardDef[],
  states: Record<string, AwardRuntimeState>,
): TrophyShelf[] {
  return unlockTierRows(unlocks).map((row) => {
    const sorted = [...row.awards].sort((a, b) => (a.unlockTarget ?? 0) - (b.unlockTarget ?? 0));
    const earned = sorted.filter((award) => awardState(award, states).earned);
    const locked = sorted.filter((award) => !awardState(award, states).earned);
    const next = locked[0] ?? null;
    const upcoming = locked.slice(1);
    const focus = next ?? earned[earned.length - 1] ?? sorted[0]!;
    const focusState = awardState(focus, states);
    const ladder = row.group ? findLadderByCollectionKey(row.group) : null;
    const weekly = ladder?.period === "week" || Boolean(focus.thresholdLabel?.includes("week"));
    const lastWeekPeriod =
      row.group === "signed|week|intake" ||
      row.group === "five-star-reviews|week|team" ||
      row.group === "lit-completed|week|attorney";
    return {
      group: row.group,
      title:
        row.group === "lit-completed|week|attorney"
          ? "Lit events completed · weekly"
          : (ladder?.title ?? row.title),
      noun: focus.metricNoun ?? ladder?.metricNoun ?? "items",
      period: weekly ? (lastWeekPeriod ? "last week" : "this week") : "this month",
      current: focusState.current ?? 0,
      earned,
      next,
      upcoming,
      all: sorted,
      emblem: focus.emblem ?? ladder?.emblem ?? "trophy",
    };
  });
}

export function specialUnlocks(awards: AwardDef[]) {
  return awards.filter(
    (award) =>
      award.kind === "unlock" &&
      typeof award.unlockTarget !== "number" &&
      (award.id.startsWith("ind-perfect") ||
        award.id === "team-fees-goal" ||
        award.id === "la-clean-available"),
  );
}

/** Eligible unearned tier with the highest percent complete; else starter or completed. */
export function pickFeaturedTrophy(
  unlocks: AwardDef[],
  states: Record<string, AwardRuntimeState>,
): {
  award: AwardDef;
  mode: "next" | "starter" | "complete";
  copy: ReturnType<typeof featuredCopy>;
} | null {
  if (!unlocks.length) return null;
  const measurable = unlocks.filter(
    (award) => typeof award.unlockTarget === "number" && award.unlockTarget > 0,
  );
  const pool = measurable.length ? measurable : unlocks;

  const unearned = pool
    .map((award) => {
      const state = awardState(award, states);
      const target = award.unlockTarget ?? state.target ?? 0;
      const current = state.current ?? 0;
      const pct = target > 0 ? current / target : 0;
      return { award, state, target, current, pct };
    })
    .filter((row) => !row.state.earned);

  const shelfTitle = (award: AwardDef) => {
    const ladder = award.collectionKey ? findLadderByCollectionKey(award.collectionKey) : null;
    return ladder?.title ?? award.title;
  };
  const periodLabel = (award: AwardDef) =>
    award.thresholdLabel?.includes("week") ? "this week" : "this month";

  if (unearned.length) {
    const allZero = unearned.every((row) => row.current <= 0);
    if (allZero) {
      const starter = [...unearned].sort((a, b) => a.target - b.target)[0]!;
      return {
        award: starter.award,
        mode: "starter",
        copy: featuredCopy({
          title: shelfTitle(starter.award),
          noun: starter.award.metricNoun ?? "items",
          period: periodLabel(starter.award),
          current: starter.current,
          target: starter.target,
          mode: "starter",
        }),
      };
    }
    unearned.sort((a, b) => b.pct - a.pct || a.target - b.target || b.current - a.current);
    const pick = unearned[0]!;
    return {
      award: pick.award,
      mode: "next",
      copy: featuredCopy({
        title: shelfTitle(pick.award),
        noun: pick.award.metricNoun ?? "items",
        period: periodLabel(pick.award),
        current: pick.current,
        target: pick.target,
        mode: "next",
      }),
    };
  }

  const completed = [...pool]
    .filter((award) => awardState(award, states).earned)
    .sort((a, b) => (b.unlockTarget ?? 0) - (a.unlockTarget ?? 0))[0];
  if (completed) {
    const state = awardState(completed, states);
    return {
      award: completed,
      mode: "complete",
      copy: featuredCopy({
        title: shelfTitle(completed),
        noun: completed.metricNoun ?? "items",
        period: periodLabel(completed),
        current: state.current ?? completed.unlockTarget ?? 0,
        target: completed.unlockTarget ?? state.target ?? 0,
        mode: "complete",
      }),
    };
  }
  return null;
}

export function strongestStreak(awards: AwardDef[], states: Record<string, AwardRuntimeState>) {
  const active = wallVisibleStreaks(awards, states);
  if (!active.length) return null;
  const scored = active.map((award) => {
    const state = awardState(award, states);
    const weeks = Number(
      state.value ?? (state.detail.match(/(\d+)\s*-?\s*week/i) ?? [])[1] ?? 0,
    );
    return { award, state, weeks };
  });
  scored.sort((a, b) => b.weeks - a.weeks);
  return scored[0] ?? null;
}

export type CareMeasureRow = {
  key: string;
  label: string;
  today: AwardDef | null;
  week: AwardDef | null;
};

export function careMeasureRows(care: AwardDef[]): CareMeasureRow[] {
  const byId = new Map(care.map((award) => [award.id, award]));
  const rows: CareMeasureRow[] = [];
  const used = new Set<string>();

  const pairs: Array<{
    key: string;
    label: string;
    todayId: string | null;
    weekId: string | null;
  }> = [
    {
      key: "para-contact",
      label: "Clients over 30 days",
      todayId: "para-clean-contact",
      weekId: "para-current-contact",
    },
    {
      key: "para-sentiment",
      label: "Negative sentiment",
      todayId: "para-clean-sentiment",
      weekId: "para-current-sentiment",
    },
    {
      key: "att-contact",
      label: "Clients over 30 days",
      todayId: null,
      weekId: "att-current-contact",
    },
    {
      key: "att-sentiment",
      label: "Negative sentiment",
      todayId: null,
      weekId: "att-current-sentiment",
    },
    {
      key: "la-contact",
      label: "Clients over 30 days",
      todayId: null,
      weekId: "la-current-contact",
    },
  ];

  for (const pair of pairs) {
    const today = pair.todayId ? byId.get(pair.todayId) ?? null : null;
    const week = pair.weekId ? byId.get(pair.weekId) ?? null : null;
    if (!today && !week) continue;
    if (today) used.add(today.id);
    if (week) used.add(week.id);
    rows.push({ key: pair.key, label: pair.label, today, week });
  }

  for (const award of care) {
    if (used.has(award.id)) continue;
    // Live snapshot / needs-response style care stays under Today.
    rows.push({ key: award.id, label: award.title, today: award, week: null });
  }

  // Multi-role staff can have the same care measure twice. Keep one row per label.
  const byLabel = new Map<string, CareMeasureRow>();
  for (const row of rows) {
    const existing = byLabel.get(row.label);
    if (!existing) {
      byLabel.set(row.label, row);
      continue;
    }
    byLabel.set(row.label, {
      key: existing.key,
      label: row.label,
      today: existing.today ?? row.today,
      week: existing.week ?? row.week,
    });
  }
  return [...byLabel.values()];
}

export function wallSections(wall: TrophyWall) {
  const source = awardsOnWall(wall);
  const roles = personShelfRoles(wall);
  const personalUnlocks = awardsByKind(source, "unlock").filter((award) => award.scope !== "team");
  const ladderUnlocks = personalUnlocks.filter((award) => typeof award.unlockTarget === "number");
  const personalStreaks = source.filter((award) => award.scope !== "team" && award.kind === "streak");
  const care = awardsByKind(source, "care");
  const streakRows = wallVisibleStreaks(personalStreaks, wall.states);
  const weeklyAttorneyUnlocks = ladderUnlocks.filter(
    (award) => award.collectionKey === "lit-completed|week|attorney",
  );
  const monthlyLadderUnlocks = ladderUnlocks.filter(
    (award) => award.collectionKey !== "lit-completed|week|attorney",
  );
  const shelves = compactShelves(monthlyLadderUnlocks, wall.states);
  const weeklyShelves = compactShelves(weeklyAttorneyUnlocks, wall.states);
  const teamLadderUnlocks = awardsByKind(source, "unlock").filter(
    (award) => award.scope === "team" && typeof award.unlockTarget === "number",
  );

  return {
    roles,
    champions: displayChampions(wall),
    winners: lastWeekWinnerRows(wall),
    care,
    careRows: careMeasureRows(care),
    streakRows,
    topStreak: strongestStreak(personalStreaks, wall.states),
    inactiveStreaks: wallInactiveStreaks(personalStreaks, wall.states),
    unlockRows: unlockTierRows(ladderUnlocks),
    shelves,
    weeklyShelves,
    specials: specialUnlocks(personalUnlocks),
    teamSpecials: specialUnlocks(source.filter((award) => award.scope === "team")),
    featured: pickFeaturedTrophy(ladderUnlocks, wall.states),
    unlocks: personalUnlocks,
    recordPairs: recordBookPairs(wall),
    personalRecords: uniqueById(roles.flatMap((role) => personalRecords(role))).filter((award) =>
      source.some((row) => row.id === award.id),
    ),
    anyoneRecords: uniqueById(roles.flatMap((role) => anyoneRecords(role))).filter((award) =>
      source.some((row) => row.id === award.id),
    ),
    teamRecords: teamRecords(),
    teamAwards: source.filter((award) => award.scope === "team"),
    teamUnlocks: teamLadderUnlocks,
    teamShelves: compactShelves(teamLadderUnlocks, wall.states),
    collectionWins: sortWinsByPeriodDesc(wall.collectionWins),
  };
}
