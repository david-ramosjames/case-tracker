import { after } from "next/server";
import { HISTORY_START } from "./catalog";
import { trophyClock } from "./clock";
import { collectFrames } from "./collect";
import { pages } from "./paging";
import { changedFinalWeeks, correctionReasons, type SourceChanges } from "./reconcile";
import { recoverPhoneResults } from "./quo-facts";
import { dailyQuoReports, listFiveStarReviewsSince, listSpotlightsSince, trophyDb } from "./repository";
import { applyReviewCredits } from "./reviews";
import { publicationNotices } from "./slack";
import { deliverTrophyPosts, liveSlackGeneration } from "./slack-delivery";
import { compileProgress, correctFrame, eventRows, type Correction, type Frame } from "./snapshots";
import { trophyStaff } from "./staff";

type Action =
  | { kind: "refresh"; activityKey?: string; checkOnly?: boolean }
  | { kind: "recover"; week: string; actor: string; reason: string }
  | { kind: "phones"; week: string; actor: string; reason: string }
  | { kind: "correct"; change: Correction; actor: string }
  | { kind: "recognition"; actor: string; reason: string };

export async function readFrame(start: string): Promise<Frame | undefined> {
  const { data, error } = await trophyDb().from("trophy_weekly_snapshots").select("snapshot")
    .eq("week_start", start).maybeSingle();
  if (error) throw error;
  return data?.snapshot;
}

// Keep administrative updates from being accepted and then silently skipped between
// the 1 PM snapshot and its publication. A moved review affects both reporting weeks.
export async function recognitionLocked(week?: string, reviewId?: string) {
  const db = trophyDb();
  const affected = new Set(week ? [week] : []);
  if (reviewId) {
    const { data, error } = await db.from("trophy_five_star_reviews").select("week_start").eq("id", reviewId).maybeSingle();
    if (error) throw error;
    if (data) affected.add(data.week_start);
  }
  if (!affected.size) return false;
  const clock = trophyClock();
  if (affected.has(clock.prior) && !clock.reviewing && !clock.publish) return true;
  const { data, error } = await db.from("trophy_weekly_snapshots").select("week_start")
    .in("week_start", [...affected]).eq("stage", "sealed");
  if (error) throw error;
  return data.length > 0;
}

// Manual recognitions may be assigned after a meeting. Rebuild only those fields,
// including the old week when a review was moved, leaving production and service frozen.
async function updateRecognition(frames: Frame[]) {
  const [stars, spots] = await Promise.all([
    listFiveStarReviewsSince(frames[0].start), listSpotlightsSince(frames[0].start),
  ]);
  const changes: Frame[] = [];
  for (const original of frames) {
    if (original.stage === "sealed") continue;
    const frame = structuredClone(original);
    const rows = stars.filter((r) => r.weekStart === frame.start);
    const spot = spots.find((s) => s.weekStart === frame.start);
    frame.spotlight = spot ? { name: frame.staff[spot.contactId]?.person.name ?? "Staff",
      contactId: spot.contactId, note: spot.note } : undefined;
    applyReviewCredits(frame, rows);
    if (JSON.stringify(frame) !== JSON.stringify(original)) changes.push(frame);
  }
  return changes;
}

async function publish(action: Action, now: Date) {
  const db = trophyDb();
  const clock = trophyClock(now);
  const { data: head, error: headError } = await db.from("trophy_progress").select("revision")
    .eq("owner_key", "firm").maybeSingle();
  if (headError) throw headError;
  let sources: SourceChanges = {};
  async function sourceChanges(): Promise<SourceChanges> {
    const result = await db.rpc("trophy_source_changes", { p_current: clock.current });
    if (result.error) throw result.error;
    return result.data;
  }
  if (action.kind === "refresh" && action.checkOnly) {
    sources = await sourceChanges();
    if (!Object.keys(sources).length) return { skipped: true };
  }
  const rows = await pages((from, to) => db.from("trophy_weekly_snapshots").select("snapshot")
    .gte("week_start", HISTORY_START).order("week_start").range(from, to));
  const stored: Frame[] = rows.map((r) => r.snapshot);
  const frames = new Map(stored.map((f) => [f.start, f]));
  let changes: Frame[];
  let diagnostics;
  if (action.kind === "correct") {
    const target = frames.get(action.change.week);
    if (!target) throw new Error("Snapshot missing.");
    changes = [correctFrame(target, action.change)];
  } else if (action.kind === "phones") {
    const saved = frames.get(action.week);
    if (!saved || action.week !== clock.prior || !clock.publish) throw new Error("Select last week's final results.");
    const [staff, reports] = await Promise.all([trophyStaff(), dailyQuoReports(action.week, clock.current)]);
    const repaired = reports && recoverPhoneResults(saved, staff, reports);
    if (!repaired) throw new Error("Check the seven Quo reports, staff matches and existing phone results.");
    changes = [repaired];
  } else if (action.kind === "recognition") {
    if (!stored.length) return { initialized: false };
    changes = await updateRecognition(stored);
  } else if (action.kind === "refresh" && clock.publish && frames.get(clock.prior)?.stage === "sealed") {
    // Publication is independent of live systems. The sealed 1 PM batch includes the new week.
    sources = {};
    changes = [{ ...frames.get(clock.prior)!, stage: "final" }];
  } else {
    if (action.kind === "recover") {
      const existing = frames.get(action.week);
      if (action.week >= clock.current || (action.week === clock.prior && !clock.publish) ||
        existing?.stage === "sealed" || existing?.stage === "final") {
        throw new Error("Only a missed close can be recovered.");
      }
    }
    // The scheduled publication of a sealed week above needs no live source query.
    if (action.kind === "refresh" && !action.checkOnly) sources = await sourceChanges();
    // Never acknowledge a version for a missed or sealed week we did not read.
    for (const week of Object.keys(sources)) {
      const frame = frames.get(week);
      if (frame?.stage !== "final" && week !== clock.current &&
        !(week === clock.prior && (clock.seal || clock.reviewing) && frame?.stage !== "sealed")) delete sources[week];
    }
    ({ changes, diagnostics } = await collectFrames(stored, clock, now,
      action.kind === "recover" ? action.week : undefined, sources));
    const open = changes.find(f => f.start === clock.current);
    if (open && action.kind === "refresh" && action.activityKey) open.activityKey = action.activityKey;
  }
  for (const frame of changes) frames.set(frame.start, frame);
  // Older installations can still publish trophies before the points migration.
  const program = await db.from("trophy_point_program").select("first_week").eq("singleton", true).maybeSingle();
  if (program.error && !["42P01", "PGRST205"].includes(program.error.code)) throw program.error;
  const firstWeek = program.data?.first_week as string | undefined;
  const room = compileProgress([...frames.values()], clock, firstWeek);
  const progress = { firm: room.firm, ...Object.fromEntries(room.personal) };
  const events = [
    ...eventRows("firm", room.firm.firm),
    ...Array.from(room.personal, ([id, row]) => eventRows(id, row.personal)).flat(),
  ];
  // The correction RPC reconciles missing events for each rebuilt achievement.
  // Keep the older archive intact while excluding it from the published room.
  if (action.kind !== "refresh") {
    const archive = await pages((from, to) => db.from("trophy_award_events")
      .select("owner_key,achievement,period_start,result").lt("period_start", HISTORY_START)
      .order("owner_key").order("achievement").order("period_start").range(from, to));
    events.push(...archive);
  }
  const args = {
    p_expected: head?.revision ?? null, p_frames: changes, p_progress: progress, p_events: events,
    p_actor: action.kind === "refresh" ? null : action.actor,
    p_reason: action.kind === "refresh" ? null : action.kind === "correct" ? action.change.reason : action.reason,
  };
  const generation = head?.revision && await liveSlackGeneration();
  const notifications = generation ? publicationNotices(room, clock, action.kind === "recognition") : [];
  const delivery = { p_generation: generation ?? null, p_notifications: notifications };
  const corrected = changedFinalWeeks(stored, sources);
  const { data: revision, error } = firstWeek
    ? await db.rpc("trophy_reconcile_publish", { ...args, ...delivery, p_credits: room.credits,
      p_sources: sources, p_causes: correctionReasons(stored, changes),
      p_reason: args.p_reason ?? (corrected.length ? "Case Tracker correction for " + corrected.join(", ") : null) })
    : generation ? await db.rpc("trophy_publish_with_slack", { ...args, ...delivery })
      : await db.rpc("trophy_publish", args);
  if (error) throw error;
  if (generation) after(async () => {
    try { await deliverTrophyPosts(room, generation, revision); }
    catch { console.error("Trophy Slack delivery unavailable. Check the bot and channel access."); }
  });
  return { updatedWeeks: changes.length, previousWeek: frames.get(clock.prior)?.stage ?? "missing", diagnostics };
}

export async function publishTrophies(action: Action = { kind: "refresh" }, now = new Date()) {
  try {
    return await publish(action, now);
  } catch (error) {
    if ((error as { code?: string })?.code !== "40001") throw error;
    // Reload after a concurrent publish. A sealed or final week cannot be reopened.
    return publish(action, now);
  }
}

export async function refreshRecognition(actor: string, reason: string) {
  return publishTrophies({ kind: "recognition", actor, reason });
}
