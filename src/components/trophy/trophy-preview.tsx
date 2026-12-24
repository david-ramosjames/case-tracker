"use client";

import { Nunito } from "next/font/google";
import { useMemo, useState } from "react";
import { sampleBank, trophyFixture } from "@/lib/trophy/fixtures";
import { TrophyAccount } from "./trophy-account";
import { TrophyBank } from "./trophy-bank";
import type { TrophyViewId } from "@/lib/trophy/catalog";
import { TrophyWallContext } from "./trophy-wall-context";
import { TrophyCabinet } from "./trophy-cabinet";
import { TrophyPoints } from "./trophy-points";
import { TrophyShellChrome } from "./trophy-shell";

const trophyFont = Nunito({ subsets: ["latin"], weight: ["500", "600", "700", "800"] });

export function TrophyPreview() {
  const [id, setPersonId] = useState("paralegal");
  const [view, navigate] = useState<TrophyViewId>("home");
  const [review, setReview] = useState(false);
  const wall = useMemo(() => trophyFixture(id, review), [id, review]);
  const bank = useMemo(() => sampleBank(wall), [wall]);
  return (
    <div className={trophyFont.className}>
      <TrophyWallContext.Provider value={{ wall, view, navigate, setPersonId, refresh: () => {} }}>
        <TrophyAccount sample={bank}>
          <TrophyShellChrome preview sessionUser={{ name: "Sample data", email: "", id, role: null, avatarInitials: "" }}>
            {view === "points" ? <TrophyPoints /> : view === "bank" || view === "store" ? <TrophyBank /> : <>
              <label className="tr-preview flex items-center gap-2 text-xs font-bold text-slate-300">
                <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />
                Preview Monday review
              </label>
              <TrophyCabinet />
            </>}
          </TrophyShellChrome>
        </TrophyAccount>
      </TrophyWallContext.Provider>
    </div>
  );
}
