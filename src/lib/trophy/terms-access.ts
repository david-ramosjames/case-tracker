import { cache } from "react";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { trophyDb } from "./repository";

// Preview deployments share the production database. They cannot collect real agreements.
export const hasAcceptedTerms = cache(async (userId: string) => {
  if (process.env.VERCEL_ENV !== "production") return true;
  const { data, error } = await trophyDb().from("trophy_terms_acceptances")
    .select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return !!data;
});

// The page gate is also enforced on direct user requests. Scheduled scoring
// and award notifications continue independently of a first visit.
export async function trophyViewer() {
  const headers = { "Cache-Control": "private, no-store" };
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to continue." }, { status: 401, headers });
  try {
    if (await hasAcceptedTerms(user.id)) return user;
    return NextResponse.json({ error: "Open the Trophy Room to review and accept the rewards terms." }, { status: 403, headers });
  } catch {
    return NextResponse.json({ error: "Couldn’t verify your agreement. Please try again." }, { status: 503, headers });
  }
}
