"use client";

import { Nunito } from "next/font/google";
import { useMemo, useState } from "react";
import { trophyFixture } from "@/lib/trophy/fixtures";
import type { TrophyViewId } from "@/lib/trophy/catalog";
import { TrophyWallContext } from "./trophy-wall-context";
import { TrophyCabinet } from "./trophy-cabinet";
import { TrophyShellChrome } from "./trophy-shell";

const trophyFont = Nunito({ subsets: ["latin"], weight: ["500", "600", "700", "800"] });

export function TrophyPreview() {
  const [id, setPersonId] = useState("paralegal");
  const [view, navigate] = useState<TrophyViewId>("home");
  const wall = useMemo(() => trophyFixture(id), [id]);
  return (
    <div className={trophyFont.className}>
      <TrophyWallContext.Provider value={{ wall, view, navigate, setPersonId, refresh: () => {} }}>
        <TrophyShellChrome preview sessionUser={{ name: "Sample data", email: "", id, role: null, avatarInitials: "" }}>
          <TrophyCabinet />
        </TrophyShellChrome>
      </TrophyWallContext.Provider>
    </div>
  );
}