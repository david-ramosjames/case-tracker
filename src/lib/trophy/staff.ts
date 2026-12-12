import { hasContactRole } from "@/lib/contacts/roles";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { AppUser } from "@/lib/types";
import type { Role } from "./catalog";
import type { TrophyPerson } from "./wall";

type StaffContact = { id: string; name: string; email: string; role: string; roles?: string[] | null; active?: boolean };

export function trophyPeopleFromUsers(users: StaffContact[]): TrophyPerson[] {
  return users.flatMap((user) => {
    const roles: Role[] = [];
    if (hasContactRole(user, "paralegal") || hasContactRole(user, "paralegal_manager")) roles.push("paralegal");
    if (hasContactRole(user, "attorney")) roles.push("attorney");
    if (hasContactRole(user, "legal_assistant")) roles.push("legal_assistant");
    if (hasContactRole(user, "intake")) roles.push("intake");
    return user.active === false || !roles.length ? [] : [{ id: user.id, name: user.name, roles }];
  }).sort((a, b) => a.name.localeCompare(b.name));
}

// getUsers currently filters Intake out of the shared contact roles. Read only
// explicit Intake assignments, never infer a job or permission from activity.
export async function trophyStaff(users: AppUser[]) {
  const contacts = new Map<string, StaffContact>(users.map((user) => [user.id, user]));
  const admin = createSupabaseAdminClient();
  if (admin) {
    const { data } = await admin.from("contacts").select("id,name,email,role,roles")
      .or("role.eq.intake,roles.cs.{intake}");
    for (const row of data ?? []) {
      if (row.name && hasContactRole(row, "intake")) contacts.set(row.id, { ...row, email: row.email ?? "" });
    }
  }
  return [...contacts.values()];
}