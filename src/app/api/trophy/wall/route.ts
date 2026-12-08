import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/session";
import { loadTrophyWall } from "@/lib/trophy/load-wall";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const sessionUser = await requireSessionUser();
    const url = new URL(request.url);
    const personId = url.searchParams.get("person");
    const wall = await loadTrophyWall({
      sessionUser,
      personId,
    });
    return NextResponse.json(wall, {
      headers: {
        // Browser fetch uses no-store; this still helps intermediaries during the request.
        "Cache-Control": "private, max-age=0, stale-while-revalidate=30",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load trophy wall";
    const status = message.toLowerCase().includes("login") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
