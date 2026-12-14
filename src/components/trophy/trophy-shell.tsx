"use client";

import {
  Home,
  LogOut,
  Menu,
  Settings2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { Suspense, useMemo, useState } from "react";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import { TrophyWallProvider, useTrophyWall } from "@/components/trophy/trophy-wall-context";
import { TROPHY_ART, TROPHY_NAV, type TrophyViewId } from "@/lib/trophy/catalog";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { type SessionUser } from "@/lib/auth/types";
import { cn } from "@/lib/utils";

const ICONS: Partial<Record<TrophyViewId, typeof Home>> = {
  home: Trophy,
  team: Users,
  admin: Settings2,
};

export function TrophyShellChrome({
  preview,
  sessionUser,
  children,
}: {
  preview?: boolean;
  sessionUser: SessionUser;
  children: React.ReactNode;
}) {
  const { view, navigate } = useTrophyWall();
  const [mobileOpen, setMobileOpen] = useState(false);
  const nav = useMemo(
    () =>
      TROPHY_NAV.filter((item) => !item.adminOnly || canManageTrophyAwards(sessionUser.role)),
    [sessionUser.role],
  );

  return (
    <div className="trophy-app min-h-screen bg-[#f7f5ef] text-navy-950">
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        <aside className="sticky top-0 hidden h-screen w-[218px] shrink-0 flex-col bg-[#0b1230] text-white lg:flex">
          <div className="px-6 pb-4 pt-7">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 overflow-hidden rounded-xl bg-white/10">
                <PlaceholderArt src={TROPHY_ART.logoMark} label="RJL mark" shape="square" />
              </div>
              <div>
                <p className="text-sm font-bold tracking-wide">RJL</p>
                <p className="text-xs text-white/60">Ramos James Law</p>
              </div>
            </div>
            <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-pink-300">
              Trophy room
            </p>
          </div>

          <nav className="flex flex-1 flex-col gap-1 px-3" aria-label="Trophy room">
            {nav.map((item) => {
              const Icon = ICONS[item.id] ?? Home;
              const selected = view === item.id;
              return (
                <button
                  key={item.id}
                  aria-current={selected ? "page" : undefined}
                  type="button"
                  onClick={() => navigate(item.id)}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-semibold transition",
                    selected
                      ? "bg-gradient-to-r from-pink-500 to-[#ff4fa3] text-white shadow-[0_10px_24px_rgba(255,0,122,0.35)]"
                      : "text-white/70 hover:bg-white/5 hover:text-white",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="mt-auto px-4 pb-5 pt-6">
            <div className="h-14 overflow-hidden rounded-2xl bg-white/5">
              <PlaceholderArt src={TROPHY_ART.skyline} label="Austin skyline" shape="skyline" imgClassName="object-cover object-bottom" className="h-24 -translate-y-10" />
            </div>
            <p className="mt-3 text-center text-[11px] font-medium uppercase tracking-[0.16em] text-white/45">
              Austin, Texas
            </p>
            {preview ? <p className="mt-4 text-center text-xs text-amber-200">Preview · Sample data</p> :
            <form action="/auth/signout" method="post" className="mt-4">
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white/55 transition hover:bg-white/5 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </form>}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-[#e4dcc8] bg-[#f7f5ef]/95 px-4 py-3 backdrop-blur lg:hidden">
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0b1230] text-white"
              aria-expanded={mobileOpen}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">RJL Trophy Room</p>
              <p className="truncate text-xs text-navy-800/60">{preview ? "Preview · Sample data" : "Ramos James Law"}</p>
            </div>
          </header>

          {mobileOpen ? (
            <div className="sticky top-16 z-20 border-b border-[#d9e0f5] bg-[#0b1230] px-3 py-3 lg:hidden">
              <nav className="flex flex-col gap-1" aria-label="Trophy room mobile">
                {nav.map((item) => {
                  const Icon = ICONS[item.id] ?? Home;
                  const selected = view === item.id;
                  return (
                    <button
                      key={item.id}
                  aria-current={selected ? "page" : undefined}
                      type="button"
                      onClick={() => {
                        setMobileOpen(false);
                        navigate(item.id);
                        window.scrollTo(0, 0);
                      }}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold",
                        selected ? "bg-pink-500 text-white" : "text-white/75",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </div>
          ) : null}

          <main className="flex-1 px-4 py-5 sm:px-6 lg:px-7 lg:py-5">{children}</main>
        </div>
      </div>
    </div>
  );
}

export function TrophyShell({
  sessionUser,
  children,
}: {
  sessionUser: SessionUser;
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f7f5ef]" />}>
      <TrophyWallProvider>
        <TrophyShellChrome sessionUser={sessionUser}>{children}</TrophyShellChrome>
      </TrophyWallProvider>
    </Suspense>
  );
}