import { uniqueContact, type StaffContact } from "./staff";

// Never guess from a display name. A verified work email may fill a missing
// link for this delivery, but it must not override another contact's Slack ID.
export async function trophyRecipient(staff: StaffContact[], owner: string,
  lookup: (email: string) => Promise<string | null>) {
  const row = staff.find(s => s.id === owner);
  if (!row) return;
  const id = row.slackUserId?.trim().toUpperCase();
  if (id) return /^[UW][A-Z0-9]{7,}$/.test(id) && uniqueContact(staff, "slackUserId", id) === owner ? id : undefined;
  const email = row.email.trim().toLowerCase();
  if (!/^[^@\s]+@ramosjames\.com$/.test(email) || uniqueContact(staff, "email", email) !== owner) return;
  const resolved = (await lookup(email))?.trim().toUpperCase();
  if (!resolved || !/^[UW][A-Z0-9]{7,}$/.test(resolved) ||
      staff.some(s => s.slackUserId?.trim().toUpperCase() === resolved)) return;
  return resolved;
}
