import { hasContactRole } from "@/lib/contacts/roles";
import type { Role } from "./catalog";
import { pages } from "./paging";
import { trophyDb } from "./repository";
import type { TrophyPerson } from "./wall";

export type StaffContact = {
  id: string; name: string; email: string; role: string; roles?: string[] | null; active?: boolean;
  slackUserId?: string | null; slackDisplayName?: string | null; intakeAccess?: boolean;
};

export function trophyPeopleFromUsers(users: StaffContact[], signers = new Set<string>()): TrophyPerson[] {
  return users.flatMap((user) => {
    const roles: Role[] = [];
    if (hasContactRole(user, "paralegal") || hasContactRole(user, "paralegal_manager")) roles.push("paralegal");
    if (hasContactRole(user, "attorney")) roles.push("attorney");
    if (hasContactRole(user, "legal_assistant")) roles.push("legal_assistant");
    if (hasContactRole(user, "intake") || user.intakeAccess) roles.push("intake");
    return user.active === false || (!roles.length && !signers.has(user.id)) ? [] : [{ id: user.id, name: user.name, roles }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

// Additional Intake eligibility never changes a DocketFlow contact or a login role.
// Read the same listed contacts as Intake Manager, including staff listed as "other".
export async function trophyStaff() {
  const admin = trophyDb();
  const [contacts, seats] = await Promise.all([
    pages((from, to) => admin.from("contacts").select("id,name,email,role,roles,listed,slack_user_id,slack_display_name")
      .order("id").range(from, to)),
    admin.from("trophy_intake_members").select("contact_id"),
  ]);
  if (seats.error && seats.error.code !== "PGRST205" && seats.error.code !== "42P01") throw seats.error;
  const members = new Set(seats.data?.map((s) => s.contact_id));
  return contacts.flatMap((row): StaffContact[] => {
    if (!row.name || /^(referred|legal assistant)$/i.test(row.name.trim())) return [];
    if (!row.listed && !["paralegal","attorney","legal_assistant","paralegal_manager","intake"]
      .some((role) => hasContactRole(row, role))) return [];
    return [{ id: row.id, name: row.name.trim(), role: row.role, roles: row.roles, email: row.email ?? "",
      slackUserId: row.slack_user_id, slackDisplayName: row.slack_display_name, intakeAccess: members.has(row.id) }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export function uniqueContact(staff: StaffContact[], key: "email" | "name" | "slackUserId" | "slackDisplayName", value?: string | null) {
  const clean = (v?: string | null) => v?.trim().replace(/\s+/g, " ").toLowerCase();
  const wanted = clean(value);
  if (!wanted) return;
  const matches = staff.filter((p) => clean(p[key]) === wanted);
  return matches.length === 1 ? matches[0].id : undefined;
}

// Ana's closing duties are an account-specific exception, independent of her
// paralegal or assistant directory label. Never backdate the assignment.
export function disbursementAssistantId(staff: StaffContact[], people: TrophyPerson[], weekStart: string) {
  if (weekStart < "2026-12-21") return;
  const id = uniqueContact(staff, "email", "ana@ramosjames.com");
  return people.find(p => p.id === id && !p.roles.includes("attorney") &&
    (p.roles.includes("paralegal") || p.roles.includes("legal_assistant")))?.id;
}
