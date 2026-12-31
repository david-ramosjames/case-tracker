import { NextResponse } from "next/server";
import { trophyViewer } from "@/lib/trophy/terms-access";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { HISTORY_START } from "@/lib/trophy/catalog";
import { isMonday } from "@/lib/trophy/clock";
import { publishTrophies, readFrame } from "@/lib/trophy/publish";
import { trophyDb } from "@/lib/trophy/repository";
import { allowedCorrections } from "@/lib/trophy/snapshots";
import { trophyStaff } from "@/lib/trophy/staff";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  const user = await trophyViewer();
  if (user instanceof NextResponse) return user;
  if (!canManageTrophyAwards(user.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
  const body = await request.json().catch(() => null);
  if (!body) return bad("Enter a valid action.");
  const actor = user.id;
  try {
    if (body.action === "refresh") return NextResponse.json(await publishTrophies());
    if (body.action === "intake") {
      const id = body.contactId;
      const contact = (await trophyStaff()).find((p) => p.id === id);
      if (!contact || typeof body.enabled !== "boolean") return bad("Select an employee.");
      if (contact.role === "intake" || contact.roles?.includes("intake")) return bad("Intake is already set on this contact.");
      const table = trophyDb().from("trophy_intake_members");
      const { error } = await (body.enabled
        ? table.upsert({ contact_id: id, assigned_by: actor }, { onConflict: "contact_id" })
        : table.delete().eq("contact_id", id));
      if (error) throw error;
      try {
        await publishTrophies();
        return NextResponse.json({ saved: true });
      } catch {
        return NextResponse.json({ saved: true, pending: true });
      }
    }
    const week = String(body.week ?? "");
    if (week < HISTORY_START) return bad("Trophy Room results start in January 2026.");
    const reason = String(body.reason ?? "").trim();
    if (!isMonday(week) || !reason || reason.length > 500) return bad("Choose a week and give a reason.");
    if (body.action === "recover") {
      return NextResponse.json(await publishTrophies({ kind: "recover", actor, week, reason }));
    }
    if (body.action === "phones") {
      return NextResponse.json(await publishTrophies({ kind: "phones", actor, week, reason }));
    }
    if (body.action !== "correct") return bad("Unknown action.");
    const frame = await readFrame(week);
    const owner = String(body.owner ?? "");
    const value = body.value;
    const metric = body.metric;
    if (frame?.stage !== "final" || !allowedCorrections(frame, owner).includes(metric) ||
      !Number.isFinite(value) || value < 0 || value > 1000000 || (metric === "coverage" && value > 7) ||
      (["coverage","calls","texts","contact","sentiment","responses","signed"].includes(metric) && !Number.isInteger(value))) {
      return bad("Select a finalized result and enter a valid value.");
    }
    const change = { week, owner, metric, reason, value: metric === "overall" ? value / 100 : value };
    return NextResponse.json(await publishTrophies({ kind: "correct", change, actor }));
  } catch (error) {
    const message = error instanceof Error && ["Only a missed close can be recovered.",
      "Check the seven Quo reports, staff matches and existing phone results.", "Select last week's final results."].includes(error.message)
      ? error.message : "Could not publish the change. Check the Trophy Room data sources and try again.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
