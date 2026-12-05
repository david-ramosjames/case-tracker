import {
  AWARD_CATALOG,
  awardsByKind,
  anyoneRecords,
  personalRecords,
  teamRecords,
  unlockTierRows,
  type AwardDef,
  type AwardRuntimeState,
  type DemoRole,
} from "@/lib/trophy/catalog";
import { type TrophyWall } from "@/lib/trophy/wall";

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

export function awardsOnWall(wall: TrophyWall) {
  const roles = new Set(personShelfRoles(wall));
  return AWARD_CATALOG.filter((award) => {
    if (award.scope === "team") return true;
    if (award.scope === "individual") {
      return (
        roles.has("paralegal") ||
        roles.has("attorney") ||
        award.id === "ind-bud-light"
      );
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
      label: personal.title.replace(/\s*\(personal\)\s*$/i, "").replace(/^Highest weekly score ever$/, "Highest weekly score"),
      mine: personal,
      anyone: match,
    });
  }

  for (const other of anyone) {
    if (usedAnyone.has(other.id)) continue;
    pairs.push({
      key: recordPairKey(other),
      label: other.title.replace(/\s*\(anyone\)\s*$/i, ""),
      mine: null,
      anyone: other,
    });
  }

  return pairs;
}

export function displayChampions(wall: TrophyWall) {
  const source = awardsOnWall(wall);
  return awardsByKind(source, "champion")
    .filter((award) => award.scope !== "team")
    .filter((award) => wall.states[award.id]?.detail !== "__duplicate__");
}

export function wallSections(wall: TrophyWall) {
  const source = awardsOnWall(wall);
  const roles = personShelfRoles(wall);
  const personalUnlocks = awardsByKind(source, "unlock").filter((award) => award.scope !== "team");
  const personalStreaks = source.filter((award) => award.scope !== "team" && award.kind === "streak");
  const care = awardsByKind(source, "care");

  return {
    roles,
    champions: displayChampions(wall),
    care,
    streakRows: wallVisibleStreaks(personalStreaks, wall.states),
    inactiveStreaks: wallInactiveStreaks(personalStreaks, wall.states),
    unlockRows: unlockTierRows(personalUnlocks),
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
    teamUnlocks: awardsByKind(source, "unlock").filter((award) => award.scope === "team"),
    collectionWins: wall.collectionWins,
  };
}
