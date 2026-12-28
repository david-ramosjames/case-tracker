"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { type NavBadges } from "@/lib/navigation/nav-config";

const NavBadgeContext = createContext<{
  badges: NavBadges;
  setBadges: (badges: NavBadges) => void;
}>({
  badges: {},
  setBadges: () => {},
});

export function NavBadgeProvider({ children }: { children: React.ReactNode }) {
  const [badges, setBadges] = useState<NavBadges>({});
  return <NavBadgeContext.Provider value={{ badges, setBadges }}>{children}</NavBadgeContext.Provider>;
}

export function useNavBadges() {
  return useContext(NavBadgeContext).badges;
}

export function SetNavBadges({ badges }: { badges: NavBadges }) {
  const { setBadges } = useContext(NavBadgeContext);
  const suggestions = badges.suggestions ?? 0;
  const contact = badges.contact ?? 0;
  const needsResponse = badges.needsResponse ?? 0;

  useEffect(() => {
    setBadges({ suggestions, contact, needsResponse });
  }, [contact, needsResponse, setBadges, suggestions]);

  return null;
}
