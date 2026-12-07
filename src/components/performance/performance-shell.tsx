"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { cn } from "@/lib/utils";

const tabs = [
  { href: "/performance/overview", label: "Overview" },
  { href: "/performance/team", label: "Team" },
  { href: "/performance/identify", label: "Identify Work" },
  { href: "/performance/my-work", label: "Paralegals" },
  { href: "/performance/attorney", label: "Attorneys" },
  { href: "/performance/history", label: "History" },
  { href: "/performance/settings", label: "Settings" },
] as const;

function tabHref(base: string, person: string | null, week: string | null) {
  const params = new URLSearchParams();
  if (person) params.set("person", person);
  if (week) params.set("week", week);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

function PerformanceTabs({ showSettings }: { showSettings?: boolean }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const person = searchParams.get("person");
  const week = searchParams.get("week");
  const visible = useMemo(
    () => tabs.filter((tab) => tab.href !== "/performance/settings" || showSettings),
    [showSettings],
  );

  return (
    <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
      {visible.map((tab) => {
        const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.href}
            href={tabHref(tab.href, person, week)}
            className={cn(
              "rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-navy-950",
              active && "bg-navy-950 text-white hover:bg-navy-950 hover:text-white",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}

export function PerformanceShell({
  children,
  showSettings,
}: {
  children: React.ReactNode;
  showSettings?: boolean;
}) {
  return (
    <div className="space-y-6">
      <Suspense
        fallback={
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            {tabs
              .filter((tab) => tab.href !== "/performance/settings" || showSettings)
              .map((tab) => (
                <span
                  key={tab.href}
                  className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground"
                >
                  {tab.label}
                </span>
              ))}
          </div>
        }
      >
        <PerformanceTabs showSettings={showSettings} />
      </Suspense>
      {children}
    </div>
  );
}
