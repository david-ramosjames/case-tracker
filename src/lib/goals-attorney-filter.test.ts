import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { goalsAttorneyFilterPeople } from "./goals-attorney-filter";
import { type AppUser } from "./types";

function attorney(input: Partial<AppUser> & Pick<AppUser, "id" | "name">): AppUser {
  return {
    email: `${input.id}@example.com`,
    role: "attorney",
    roles: ["attorney"],
    avatarInitials: "A",
    active: input.listed !== false,
    listed: true,
    ...input,
  };
}

describe("goals attorney filter", () => {
  it("includes listed attorneys even when their current commission-year goal is missing", () => {
    const people = goalsAttorneyFilterPeople(
      [
        attorney({ id: "erin", name: "Erin" }),
        attorney({ id: "laura", name: "Laura Ramos James" }),
        attorney({ id: "ryan", name: "Ryan Toomey" }),
        attorney({ id: "referred", name: "Referred" }),
        attorney({ id: "travis", name: "Travis Witherspoon", listed: false }),
        attorney({ id: "kody", name: "Kody Garza", listed: false }),
      ],
      ["erin", "travis"],
    );

    assert.deepEqual(
      people.map((person) => person.name),
      ["Erin", "Laura Ramos James", "Ryan Toomey", "Travis Witherspoon"],
    );
  });
});
