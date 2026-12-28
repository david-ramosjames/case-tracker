import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { NavBadgeLoader } from "@/components/layout/nav-badge-loader";
import { NavBadgeProvider } from "@/components/layout/nav-badge-state";
import { ensureProvisionedSessionUser } from "@/lib/auth/session";

export default async function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const sessionUser = await ensureProvisionedSessionUser();
  if (!sessionUser) {
    redirect("/login");
  }

  return (
    <NavBadgeProvider>
      <Suspense fallback={null}>
        <NavBadgeLoader />
      </Suspense>
      <AppShell sessionUser={sessionUser}>{children}</AppShell>
    </NavBadgeProvider>
  );
}
