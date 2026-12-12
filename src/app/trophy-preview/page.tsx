import { notFound } from "next/navigation";
import { TrophyPreview } from "@/components/trophy/trophy-preview";

export const dynamic = "force-dynamic";

export default function TrophyPreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <TrophyPreview />;
}
