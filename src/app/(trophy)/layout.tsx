import { Nunito } from "next/font/google";
import { redirect } from "next/navigation";
import { TrophyShell } from "@/components/trophy/trophy-shell";
import { ensureProvisionedSessionUser } from "@/lib/auth/session";

const trophyFont = Nunito({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

export const metadata = {
  title: "RJL Rewards | Trophy Room",
  description: "Ramos James Law personal and firm trophies, streaks, records and weekly winners.",
};

export default async function TrophyLayout({ children }: { children: React.ReactNode }) {
  const sessionUser = await ensureProvisionedSessionUser();
  if (!sessionUser) {
    redirect("/login?next=/trophy");
  }

  return (
    <div className={trophyFont.className}>
      <TrophyShell sessionUser={sessionUser}>{children}</TrophyShell>
    </div>
  );
}
