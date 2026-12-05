"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";

export function TrophyModeTabs({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const qs = searchParams.toString();
  const suffix = qs ? `?${qs}` : "";
  const myActive = pathname === "/trophy" || pathname === "/trophy/";
  const teamActive = pathname.startsWith("/trophy/team");

  return (
    <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Trophy room mode">
      <ModeTab
        href={`/trophy${suffix}`}
        active={myActive}
        tone={tone}
        label="My trophies"
      />
      <ModeTab
        href={`/trophy/team${suffix}`}
        active={teamActive}
        tone={tone}
        label="Team trophies"
      />
    </div>
  );
}

function ModeTab({
  href,
  active,
  tone,
  label,
}: {
  href: string;
  active: boolean;
  tone: "dark" | "light";
  label: string;
}) {
  return (
    <Link
      href={href}
      role="tab"
      aria-selected={active}
      className={cn(
        "rounded-2xl px-4 py-2.5 text-center text-sm font-extrabold transition sm:py-3",
        tone === "dark" &&
          (active
            ? "bg-[#f0d48a] text-[#1a2450] shadow-[0_10px_24px_rgba(240,212,138,0.28)]"
            : "bg-white/10 text-white/75 ring-1 ring-white/15 hover:bg-white/15 hover:text-white"),
        tone === "light" &&
          (active
            ? "bg-[#0b1230] text-white shadow-[0_10px_24px_rgba(11,18,48,0.22)]"
            : "bg-white/70 text-navy-800/70 ring-1 ring-[#d5dcf3] hover:bg-white"),
      )}
    >
      {label}
    </Link>
  );
}
