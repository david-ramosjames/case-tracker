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
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to load trophy wall";
    const status = message.toLowerCase().includes("login") ? 401 : 500;
    return NextResponse.json({ error: status === 401 ? "Sign in to continue." : "The Trophy Room is waiting for a refresh." }, { status });
  }
}
