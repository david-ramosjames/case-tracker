import type { SessionUser } from "@/lib/auth/types";
import { canBrowseTrophyRooms, trophyOwnerId } from "./access";
import { ATTORNEY_SCHEDULED_MONTH, CATALOG, HISTORY_START, METRICS, periodThresholds } from "./catalog";
import { trophyClock } from "./clock";
import { pages } from "./paging";
import { trophyDb } from "./repository";
import { compileProgress, type FirmProgress, type Frame, type PersonalProgress } from "./snapshots";
import { trophyStaff, uniqueContact } from "./staff";
import { reportingStart, type TrophyPerson, type TrophyWall } from "./wall";
import { criteria, type Sticker } from "./achievements";

export function wallFromProgress(
  firm: FirmProgress, account: PersonalProgress | undefined, viewer: TrophyPerson, selectable: TrophyPerson[],
  refreshedAt: string, now = new Date(),
): TrophyWall {
  const clock = trophyClock(now);
  const person = account?.person ?? viewer;
  const stale = firm.currentWeek !== clock.current;
  // Refresh cached display copy without changing the published results or claim keys.
  function displaySticker(item: Sticker) {
    const { def } = item;
    if (def.metric === "lawsuit_filed" && def.title !== METRICS.lawsuit_filed) {
      item = { ...item, def: { ...def, title: METRICS.lawsuit_filed }, criteria: criteria(def) };
    }
    if (item.periodStart || def.kind !== "award" || def.rule === "manual") return item;
    const calendar = def.roles.includes("firm") && (def.metric === "signed" || def.metric === "fees");
    return { ...item, periodStart: reportingStart(calendar ? clock.today : firm.currentWeek, def.period) };
  }
  return {
    viewerId: viewer.id, person, people: selectable, currentWeek: firm.currentWeek, refreshedAt,
    individualRecords: firm.individualRecords.map(record => record.metric === "lawsuit_filed"
      ? { ...record, title: METRICS.lawsuit_filed } : record),
    score: account?.score, care: account?.care, personal: account?.personal
      .filter(item => item.def.metric !== "spotlight" || !person.roles.includes("attorney")).map(displaySticker) ?? [],
    lastWeekScore: stale || firm.prior !== clock.prior ? undefined : account?.lastWeekScore,
    winners: firm.winners, quarter: firm.quarter, firm: firm.firm.map(displaySticker), historySince: firm.historySince,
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
  let firm: FirmProgress = shared.payload;
  let account: PersonalProgress | undefined = data.find((r) =>
    r.owner_key === selected && r.revision === shared.revision && r.payload?.person?.id === selected)?.payload;
  // Rebuild stale shelves from Trophy Room snapshots until the next scheduled
  // publication. Never write from a page request.
  const oldClosingShelf = account?.personal.some(item =>
    item.def.id === "legal_assistant-run-disbursement" && !item.def.closingOnly);
  const oldSchedulingGoals = account?.personal.some(item =>
    item.def.id === ATTORNEY_SCHEDULED_MONTH && item.def.thresholds?.[0] === 15);
  const oldFirmGoals = firm.firm.some(({ def, periodStart }) => {
    const current = CATALOG.find(entry => entry.id === def.id);
    if (!current?.thresholds) return false;
    const targets = periodThresholds(current, periodStart ?? firm.currentWeek, true);
    return targets?.length !== def.thresholds?.length || targets?.some((target, i) => target !== def.thresholds?.[i]);
  });
  if (oldFirmGoals || oldSchedulingGoals || oldClosingShelf || !firm.individualRecords || firm.historySince < HISTORY_START) {
    const rows = await pages((from, to) => db.from("trophy_weekly_snapshots").select("snapshot")
      .gte("week_start", HISTORY_START).lte("week_start", firm.currentWeek).order("week_start").range(from, to));
    const compiled = compileProgress(rows.map(row => row.snapshot as Frame), trophyClock(new Date(shared.refreshed_at)));
    firm = compiled.firm;
    account = account && selected ? compiled.personal.get(selected) : undefined;
  }
  if (account && account.person.id !== id) {
    // An administrator can inspect standings without reading the recipient's leadership note.
    for (const sticker of account.personal) if (sticker.def.rule === "manual") {
      sticker.history = sticker.history.map((win) => ({ ...win, note: undefined }));
    }
  }
  return wallFromProgress(firm, account, viewer, browse ? people : [], shared.refreshed_at);
}
