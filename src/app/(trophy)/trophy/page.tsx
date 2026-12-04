import { TrophyHome } from "@/components/trophy/trophy-home";
import { getSessionUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function TrophyPage() {
  const sessionUser = await getSessionUser();
  return <TrophyHome playerName={sessionUser?.name ?? "there"} />;
}
