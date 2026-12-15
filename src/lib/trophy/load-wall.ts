import type { SessionUser } from "@/lib/auth/types";
import { canBrowseTrophyRooms, trophyOwnerId } from "./access";
import { trophyClock } from "./clock";
import { trophyDb } from "./repository";
import type { FirmProgress, PersonalProgress } from "./snapshots";
import { trophyStaff, uniqueContact } from "./staff";
import { reportingStart, type TrophyPerson, type TrophyWall } from "./wall";
import type { Sticker } from "./achievements";

export function wallFromProgress(
  firm: FirmProgress, account: PersonalProgress | undefined, viewer: TrophyPerson, selectable: TrophyPerson[],
  refreshedAt: string, now = new Date(),
): TrophyWall {
  const clock = trophyClock(now);
  const person = account?.person ?? viewer;
  const stale = firm.currentWeek !== clock.current;
  // Older cached walls omit the open period until the next scheduled refresh.
  function withPeriod(item: Sticker) {
    const { def } = item;
    if (item.periodStart || def.kind !== "award" || def.rule === "manual") return item;
    const calendar = def.roles.includes("firm") && (def.metric === "signed" || def.metric === "fees");
    return { ...item, periodStart: reportingStart(calendar ? clock.today : firm.currentWeek, def.period) };
  }
  return {
    viewerId: viewer.id, person, people: selectable, currentWeek: firm.currentWeek, refreshedAt,
    score: account?.score, care: account?.care, personal: account?.personal.map(withPeriod) ?? [],
    lastWeekScore: stale || firm.prior !== clock.prior ? undefined : account?.lastWeekScore,
    winners: firm.winners, quarter: firm.quarter, firm: firm.firm.map(withPeriod), historySince: firm.historySince,
    review: !firm.published || stale ? {
      week: clock.prior, stage: clock.reviewing ? "review" : clock.publish ? "waiting" : "publishing",
      personal: stale ? {} : account?.pending ?? {}, firm: stale ? {} : firm.pending ?? {},
      care: stale ? undefined : account?.meetingCare,
    } : undefined,
  };
}

export async function loadTrophyWall(input: { sessionUser: SessionUser; personId?: string | null }): Promise<TrophyWall> {
  const { sessionUser: user, personId } = input;
  const db = trophyDb();
  const browse = canBrowseTrophyRooms(user.role);
  const staff = await trophyStaff();
  const id = uniqueContact(staff, "email", user.email);
  const viewer: TrophyPerson = { id: id ?? user.id, name: user.name, roles: [] };
  const options = browse ? await db.from("trophy_progress").select("payload->person").neq("owner_key", "firm") : undefined;
  if (options?.error) throw options.error;
  const listed = new Set(staff.map((p) => p.id));
  const people = (options?.data ?? []).map((r) => r.person as TrophyPerson)
    .filter((p) => p && listed.has(p.id)).sort((a, b) => a.name.localeCompare(b.name));
  // Always land on the signed-in person's room. An unlinked account has an empty shelf.
  const selected = trophyOwnerId(user.role, id, personId, people);
  if (browse && !people.some(p => p.id === viewer.id)) people.unshift(viewer);
  const query = db.from("trophy_progress").select("owner_key,payload,refreshed_at,revision");
  const { data, error } = await query.in("owner_key", selected ? ["firm", selected] : ["firm"]);
  if (error) throw error;
  const shared = data.find((r) => r.owner_key === "firm");
  if (!shared) throw new Error("The first Trophy Room refresh is pending.");
  const account: PersonalProgress | undefined = data.find((r) =>
    r.owner_key === selected && r.revision === shared.revision && r.payload?.person?.id === selected)?.payload;
  if (account && account.person.id !== id) {
    // An administrator can inspect standings without reading the recipient's leadership note.
    for (const sticker of account.personal) if (sticker.def.rule === "manual") {
      sticker.history = sticker.history.map((win) => ({ ...win, note: undefined }));
    }
  }
  return wallFromProgress(shared.payload, account, viewer, browse ? people : [], shared.refreshed_at);
}
