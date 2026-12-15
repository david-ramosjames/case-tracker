import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { eligibleClaim, parseClaimRequest } from "@/lib/trophy/claims";
import { loadTrophyWall } from "@/lib/trophy/load-wall";
import { trophyDb } from "@/lib/trophy/repository";

export const dynamic = "force-dynamic";

function reply(data: { keys: string[] } | { error: string }, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

// Keep acknowledgement history separate from the wall. The shelves can still
// load during a migration or a temporary outage of the claim service.
export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) return reply({ error: "Sign in to continue." }, 401);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return reply({ error: "Expected JSON." }, 415);
    }
    const input = parseClaimRequest(await request.json().catch(() => null));
    if (!input) return reply({ error: "Invalid trophy selection." }, 400);

    const { collection, keys } = input;
    const db = trophyDb();
    if (input.action === "check") {
      const { data, error } = collection === "firm"
        ? await db.from("trophy_firm_claims").select("win_key").in("win_key", keys)
        : await db.from("trophy_reveal_claims").select("win_key")
          .eq("user_id", user.id).eq("collection", collection).in("win_key", keys);
      if (error) throw error;
      return reply({ keys: data.map(row => row.win_key) });
    }

    const wall = await loadTrophyWall({ sessionUser: user });
    if (!eligibleClaim(wall, input)) return reply({ error: "The collection has changed. Refresh to see the latest results." }, 409);
    // Only RETURNING rows actually inserted by this request get a celebration.
    // A second tab or a retry will acknowledge the same keys without replaying.
    const { data, error } = collection === "firm"
      ? await db.from("trophy_firm_claims").upsert(keys.map(win_key => ({ win_key })), {
          onConflict: "win_key", ignoreDuplicates: true,
        }).select("win_key")
      : await db.from("trophy_reveal_claims").upsert(keys.map(win_key => ({ user_id: user.id, collection, win_key })), {
          onConflict: "user_id,collection,win_key", ignoreDuplicates: true,
        }).select("win_key");
    if (error) throw error;
    return reply({ keys: data.map(row => row.win_key) });
  } catch {
    return reply({ error: "Couldn’t sync trophy reveals." }, 503);
  }
}
