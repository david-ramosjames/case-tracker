"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  BookOpen,
  Flame,
  Home,
  LogOut,
  Menu,
  Settings2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import { TROPHY_ART, TROPHY_NAV, type TrophyViewId } from "@/lib/trophy/catalog";
import { canManageTrophyAwards } from "@/lib/trophy/access";
import { type SessionUser } from "@/lib/auth/types";
import { cn } from "@/lib/utils";

const ICONS: Record<TrophyViewId, typeof Home> = {
  home: Home,
  champions: Trophy,
  streaks: Flame,
  trophies: Award,
  records: BookOpen,
  team: Users,
  admin: Settings2,
};

function viewHref(id: TrophyViewId) {
  return id === "home" ? "/trophy" : `/trophy/${id}`;
}

function viewFromPath(pathname: string): TrophyViewId {
  if (pathname.startsWith("/trophy/champions")) return "champions";
  if (pathname.startsWith("/trophy/streaks")) return "streaks";
  if (pathname.startsWith("/trophy/trophies")) return "trophies";
  if (pathname.startsWith("/trophy/records")) return "records";
  if (pathname.startsWith("/trophy/team")) return "team";
  if (pathname.startsWith("/trophy/admin")) return "admin";
  return "home";
}

export function TrophyShell({
  sessionUser,
  children,
}: {
  sessionUser: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const active = viewFromPath(pathname);
  const [mobileOpen, setMobileOpen] = useState(false);
  const nav = useMemo(
    () =>
      TROPHY_NAV.filter((item) => !item.adminOnly || canManageTrophyAwards(sessionUser.role)),
    [sessionUser.role],
  );

  return (
    <div className="trophy-app min-h-screen bg-[#f4efe6] text-navy-950">
      <div className="mx-auto flex min-h-screen max-w-[1440px]">
        <aside className="relative hidden w-[248px] shrink-0 flex-col bg-[#0b1230] text-white lg:flex">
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
              const Icon = ICONS[item.id];
              const selected = active === item.id;
              return (
                <Link
                  key={item.id}
                  href={viewHref(item.id)}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition",
                    selected
                      ? "bg-gradient-to-r from-pink-500 to-[#ff4fa3] text-white shadow-[0_10px_24px_rgba(255,0,122,0.35)]"
                      : "text-white/70 hover:bg-white/5 hover:text-white",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="mt-auto px-4 pb-5 pt-6">
            <div className="h-24 overflow-hidden rounded-2xl bg-white/5">
              <PlaceholderArt src={TROPHY_ART.skyline} label="Austin skyline" shape="skyline" />
            </div>
            <p className="mt-3 text-center text-[11px] font-medium uppercase tracking-[0.16em] text-white/45">
              Austin, Texas
            </p>
            <form action="/auth/signout" method="post" className="mt-4">
              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white/55 transition hover:bg-white/5 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </form>
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-[#e4dcc8] bg-[#f4efe6]/95 px-4 py-3 backdrop-blur lg:hidden">
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#0b1230] text-white"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              onClick={() => setMobileOpen((open) => !open)}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">RJL Trophy Room</p>
              <p className="truncate text-xs text-navy-800/60">{sessionUser.name}</p>
            </div>
          </header>

          {mobileOpen ? (
            <div className="border-b border-[#d9e0f5] bg-[#0b1230] px-3 py-3 lg:hidden">
              <nav className="flex flex-col gap-1" aria-label="Trophy room mobile">
                {nav.map((item) => {
                  const Icon = ICONS[item.id];
                  const selected = active === item.id;
                  return (
                    <Link
                      key={item.id}
                      href={viewHref(item.id)}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold",
                        selected ? "bg-pink-500 text-white" : "text-white/75",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            </div>
          ) : null}

          <main className="flex-1 px-4 py-5 sm:px-6 lg:px-7 lg:py-7">{children}</main>
        </div>
      </div>
    </div>
  );
}
