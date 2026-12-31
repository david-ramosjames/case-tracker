import { Nunito } from "next/font/google";
import { redirect } from "next/navigation";
import { TrophyShell } from "@/components/trophy/trophy-shell";
import { TermsEntry } from "@/components/trophy/terms-entry";
import { hasAcceptedTerms } from "@/lib/trophy/terms-access";
import { termsRevision } from "@/lib/trophy/terms-acceptance";
import { austinSeason } from "@/lib/trophy/showcase";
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

  const accepted = await hasAcceptedTerms(sessionUser.id).catch(() => null);
  return (
    <div className={trophyFont.className}>
      {accepted ? <TrophyShell sessionUser={sessionUser}>{children}</TrophyShell> :
        <TermsEntry email={sessionUser.email} season={austinSeason(new Date())}
          revision={accepted === null ? null : termsRevision(sessionUser.id)} />}
    </div>
  );
}
