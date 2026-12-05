import {
  AWARD_CATALOG,
  awardsByKind,
  anyoneRecords,
  personalRecords,
  teamRecords,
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

export function personShelfRole(wall: TrophyWall): DemoRole {
  if (wall.person.roles.includes("paralegal")) return "paralegal";
  if (wall.person.roles.includes("attorney")) return "attorney";
  if (wall.person.roles.includes("legal_assistant")) return "legal_assistant";
  return "intake";
}

export function awardsOnWall(wall: TrophyWall) {
  return AWARD_CATALOG.filter((award) => {
    if (award.scope === "team") return true;
    if (award.scope === "individual") {
      return (
        wall.person.roles.includes("paralegal") ||
        wall.person.roles.includes("attorney") ||
        award.id === "ind-bud-light"
      );
    }
    return wall.person.roles.includes(award.scope as DemoRole);
  });
}

export function wallSections(wall: TrophyWall) {
  const source = awardsOnWall(wall);
  const shelfRole = personShelfRole(wall);
  return {
    role: shelfRole,
    champions: awardsByKind(source, "champion").filter((a) => a.scope !== "team"),
    teamUnlocks: awardsByKind(source, "unlock").filter((a) => a.scope === "team"),
    streaks: wallVisibleStreaks(
      source.filter((a) => a.scope !== "team"),
      wall.states,
    ),
    unlocks: awardsByKind(source, "unlock").filter((a) => a.scope !== "team"),
    personalRecords: personalRecords(shelfRole).filter((a) => source.some((s) => s.id === a.id)),
    anyoneRecords: anyoneRecords(shelfRole).filter((a) => source.some((s) => s.id === a.id)),
    teamRecords: teamRecords(),
    teamAwards: source.filter((a) => a.scope === "team"),
  };
}
