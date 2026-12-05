import { TrophyStreaksPage } from "@/components/trophy/trophy-subpages";
import { requireSessionUser } from "@/lib/auth/session";
import { loadTrophyWall } from "@/lib/trophy/load-wall";

export const dynamic = "force-dynamic";

export default async function TrophyStreaksRoute({
  searchParams,
}: {
  searchParams?: Promise<{ person?: string }>;
}) {
  const sessionUser = await requireSessionUser();
  const params = searchParams ? await searchParams : {};
  const wall = await loadTrophyWall({ sessionUser, personId: params.person });
  return <TrophyStreaksPage wall={wall} />;
}
