import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { trophyDb } from "@/lib/trophy/repository";
import { acceptanceRecord } from "@/lib/trophy/terms-acceptance";

export async function POST(request: Request) {
  const fail = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (process.env.VERCEL_ENV !== "production") return fail("Agreements are disabled in previews.", 403);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return fail("Expected JSON.", 415);
  }
  if (request.headers.get("sec-fetch-site") === "cross-site") return fail("Open Trophy Room to continue.", 403);
  try {
    const user = await getSessionUser();
    if (!user) return fail("Sign in again to continue.", 401);
    const row = acceptanceRecord(user, await request.json().catch(() => null));
    if (!row) return fail("Reload to review the current terms for your account.", 409);
    // First submission wins, including two tabs opened before either submitted.
    const { error } = await trophyDb().from("trophy_terms_acceptances")
      .upsert(row, { onConflict: "user_id", ignoreDuplicates: true });
    if (error) throw error;
    return NextResponse.json({ accepted: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return fail("Couldn’t save your agreement. Please try again.", 503);
  }
}
