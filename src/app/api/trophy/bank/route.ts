import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { isAdminRole } from "@/lib/auth/access";
import { weekStartMondayCt } from "@/lib/performance/weeks";
import { storeAction, type Bank } from "@/lib/trophy/bank";
import { trophyDb } from "@/lib/trophy/repository";
import { trophyStaff, uniqueContact } from "@/lib/trophy/staff";

export const dynamic = "force-dynamic";
const reply = (body: Bank | { error: string } | { saved: true }, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function handle(request?: Request) {
  try {
    const viewer = await getSessionUser();
    if (!viewer) return reply({ error: "Sign in to see your points." }, 401);
    const live = process.env.VERCEL_ENV === "production";
    const admin = live && isAdminRole(viewer.role);
    // Account ownership always comes from the authenticated viewer. Admin room
    // switching and user-provided contact IDs never select a balance or buyer.
    const owner = uniqueContact(await trophyStaff(), "email", viewer.email);
    const db = trophyDb();
    if (!request) {
      const { data, error } = await db.rpc("trophy_bank", { p_owner: owner ?? null, p_manage: admin });
      const pending = error?.code === "PGRST202" || error?.code === "42883";
      if (error && !pending) throw error;
      return reply({
        ...(pending ? { firstWeek: null, credits: [], purchases: [], items: [] } : data),
        currentWeek: weekStartMondayCt(), linked: !!owner, manage: admin && !pending, canBuy: !!owner && live && !pending,
      });
    }
    if (!live) return reply({ error: "The store is read-only in previews." }, 403);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return reply({ error: "Expected JSON." }, 415);
    }
    const input = storeAction(await request.json().catch(() => null));
    if (!input) return reply({ error: "Check the item and price." }, 400);
    if (input.action === "buy") {
      if (!owner) return reply({ error: "Your staff account isn’t linked." }, 403);
      const { data, error } = await db.rpc("trophy_buy", {
        p_owner: owner, p_item: input.item, p_price: input.price, p_request: input.request,
      });
      if (error) throw error;
      if (data !== "purchased") return reply({ error: data === "insufficient"
        ? "You don’t have enough points for this reward." : "This offer changed. Check the store and try again." }, 409);
    } else {
      if (!admin) return reply({ error: "Administrator access required." }, 403);
      const items = db.from("trophy_store_items");
      const { error } = input.action === "list"
        ? await items.update({ listed: input.listed }).eq("id", input.item).select("id").single()
        : await items.insert({ name: input.name, description: input.description, price: input.price, created_by: viewer.id });
      if (error) throw error;
    }
    return reply({ saved: true });
  } catch {
    return reply({ error: "Couldn’t verify this update. Check your balance and purchase history before retrying." }, 503);
  }
}
export function GET() { return handle(); }
export function POST(request: Request) { return handle(request); }
