import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { trophyDb } from "@/lib/trophy/repository";
import { noticeDestination } from "@/lib/trophy/slack";
import { trophyStaff, uniqueContact } from "@/lib/trophy/staff";

export const dynamic = "force-dynamic";

// Keep the opaque ID in the path through Google sign-in. A link in a public
// channel never selects another person's room, even for an administrator.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) redirect("/trophy");
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/trophy/claim/" + id);
  const { data } = await trophyDb().from("trophy_slack_outbox").select("owner_key,win_key")
    .eq("id", id).maybeSingle();
  if (!data) redirect("/trophy");
  const viewer = data.owner_key === "firm" ? undefined : uniqueContact(await trophyStaff(), "email", user.email);
  redirect(noticeDestination(data, viewer));
}
