import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type AppUser } from "@/lib/types";
import {
  coveringAttorneyForLitEvent,
  currentAttorneyIdsByTitleInitials,
  departedAttorneyIds,
  departedAttorneyInitials,
  isLitAttendanceType,
  titleAttorneySuffix,
} from "./lit-event-credit";

function attorney(partial: Partial<AppUser> & Pick<AppUser, "id" | "name">): AppUser {
  return {
    email: `${partial.id}@example.test`,
    role: "attorney",
    roles: ["attorney"],
    avatarInitials: partial.name.slice(0, 1),
    active: true,
    listed: true,
    ...partial,
  };
}

const users = [
  attorney({ id: "erin", name: "Erin" }),
  attorney({ id: "ryan", name: "Ryan Toomey" }),
  attorney({ id: "mike", name: "Mike" }),
  attorney({ id: "travis", name: "Travis Witherspoon", listed: false }),
];

function covering(title: string, extras: string[] = []) {
  return coveringAttorneyForLitEvent({
    assignedAttorneyId: "travis",
    departedAttorneyIds: departedAttorneyIds(users),
    departedInitials: departedAttorneyInitials(users),
    currentAttorneyIdsByInitials: currentAttorneyIdsByTitleInitials(users),
    currentAttorneyIds: new Set(["erin", "ryan", "mike"]),
    event: { title, extraInternalContactIds: extras },
  });
}

describe("lit event credit", () => {
  it("keeps attendance types separate from settlements", () => {
    assert.equal(isLitAttendanceType("deposition"), true);
    assert.equal(isLitAttendanceType("settlement"), false);
    assert.equal(isLitAttendanceType("disbursement"), false);
  });

  it("reads the DocketFlow attorney suffix", () => {
    assert.equal(titleAttorneySuffix("Plaintiff's Deposition Via Zoom - EH"), "EH");
    assert.equal(titleAttorneySuffix("D's Huerta's Deposition - TW"), "TW");
  });

  it("credits Erin when a departed attorney's case is calendared to EH", () => {
    assert.equal(covering("Plaintiff's Deposition Via Zoom - EH", ["ryan", "erin"]), "erin");
  });

  it("credits full attorney names from EH and MT titles", () => {
    const fullNameUsers = [
      attorney({ id: "erin", name: "Erin Hamilton" }),
      attorney({ id: "ryan", name: "Ryan Toomey" }),
      attorney({ id: "mike", name: "Michael Tucker" }),
      attorney({ id: "matt", name: "Matt", listed: false }),
      attorney({ id: "travis", name: "Travis Witherspoon", listed: false }),
    ];
    const credit = (title: string) =>
      coveringAttorneyForLitEvent({
        assignedAttorneyId: "travis",
        departedAttorneyIds: departedAttorneyIds(fullNameUsers),
        departedInitials: departedAttorneyInitials(fullNameUsers),
        currentAttorneyIdsByInitials: currentAttorneyIdsByTitleInitials(fullNameUsers),
        currentAttorneyIds: new Set(["erin", "ryan", "mike"]),
        event: { title, extraInternalContactIds: [] },
      });
    assert.equal(credit("Plaintiff's Deposition Via Zoom - EH"), "erin");
    assert.equal(credit("Hearing - MT"), "mike");
    assert.equal(credit("Trial - MR"), "travis");
  });

  it("leaves credit with the departed attorney while the title still says TW", () => {
    assert.equal(covering("D's Huerta's Deposition - TW", ["ryan"]), "travis");
  });

  it("does not move credit on a current attorney's own case", () => {
    const credit = coveringAttorneyForLitEvent({
      assignedAttorneyId: "ryan",
      departedAttorneyIds: departedAttorneyIds(users),
      departedInitials: departedAttorneyInitials(users),
      currentAttorneyIdsByInitials: currentAttorneyIdsByTitleInitials(users),
      currentAttorneyIds: new Set(["erin", "ryan", "mike"]),
      event: { title: "Hearing - EH", extraInternalContactIds: ["erin"] },
    });
    assert.equal(credit, "ryan");
  });

  it("uses a single current extra attendee only when the title has no attorney suffix", () => {
    assert.equal(covering("Plaintiff's Deposition", ["erin"]), "erin");
    assert.equal(covering("Plaintiff's Deposition", ["erin", "ryan"]), "travis");
  });
});
