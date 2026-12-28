"use client";

import { Award, Clock3, Crown, Flame, Trophy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CATEGORIES, METRICS, type Metric } from "@/lib/trophy/catalog";
import { displayValue, type Sticker } from "@/lib/trophy/achievements";
import { weekLabel } from "@/lib/trophy/compute";
import { trophyAwardPublishLabel, trophyReviewCloseLabel } from "@/lib/trophy/clock";
import type { RevealStyle } from "@/lib/trophy/reveals";
import { useRevealClaims } from "./use-reveal-claims";
import { isLit, shelves, winKey } from "@/lib/trophy/showcase";
import type { TrophyWall } from "@/lib/trophy/wall";
import { AwardReveal, StickerDetail, StickerTile } from "./sticker";
import { TrophyBanner } from "./trophy-banner";
import { revealPoints } from "@/lib/trophy/bank";
import { useAccount } from "./trophy-account";
import { TrophyGuide } from "./trophy-guide";
import { TrophyTour } from "./trophy-tour";
import { useShelfVisits } from "./laura";
import { IndividualRecords } from "./individual-records";
import { useRoom } from "./trophy-shell";
import { capturePodium, ShelfLanding, type Landing } from "./shelf-landing";
import { WeeklyWinnersPanel } from "./weekly-winners-panel";

function WeeklyReview({ wall, firm }: { wall: TrophyWall; firm: boolean }) {
  const review = wall.review;
  if (!review) return null;
  const values = firm ? review.firm : review.personal;
  const visible = new Set((firm ? wall.firm : wall.personal).map((s) => s.def.metric));
  const metrics = (Object.keys(values) as Metric[]).filter((m) =>
    m !== "contact" && m !== "sentiment" && (firm || m !== "overall") && visible.has(m) && values[m] != null);
  const updating = review.stage === "review";
  return (
    <aside className="tr-review" aria-label="Weekly review">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h2 className="flex items-center gap-2 text-sm font-extrabold">
          <Clock3 size={17} />{updating ? "Last week is under review" :
            review.stage === "publishing" ? "Finalizing last week’s awards" : "Waiting for last week’s results"}
        </h2>
        <span className="text-xs font-semibold">{weekLabel(review.week)}</span>
        <span className="text-xs font-semibold sm:ml-auto">{updating
          ? `Corrections until ${trophyReviewCloseLabel(review.week)} · Awards at ${trophyAwardPublishLabel(review.week)}` : "Awards appear after the results are verified."}</span>
      </div>
      {metrics.length > 0 && <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-2 border-t border-amber-200/20 pt-2">
        {metrics.map((key) => <div key={key} className="flex items-baseline gap-1.5">
          <dt className="text-xs">{key === "coverage" ? "Days over 5 misses" : METRICS[key]}</dt>
          <dd className="font-extrabold tabular-nums">{displayValue(key, values[key]!)}</dd>
        </div>)}
      </dl>}
    </aside>
  );
}

const sections = {
  award: { label: CATEGORIES.award, icon: Award },
  streak: { label: "Streaks", icon: Flame },
  record: { label: "Records", icon: Trophy },
  champion: { label: "Weekly titles", icon: Crown },
};

// Divide the collection evenly across complete shelves, without a lone
// trophy on the last row when there's room to balance them.
function rows(items: Sticker[], columns: number) {
  const count = Math.ceil(items.length / columns);
  return Array.from({ length: count }, (_, i) => items.slice(
    Math.ceil(i * items.length / count), Math.ceil((i + 1) * items.length / count)
  ));
}

export function TrophyHome({ wall, firm, award }: { wall: TrophyWall; firm: boolean; award?: string }) {
  const items = firm ? wall.firm : wall.personal;
  const { preview, sound, prepareReveal, playReveal, stopReveal, tour } = useRoom();
  const { bank } = useAccount();
  const { pending, claimed, save, saving, error, retry } = useRevealClaims(wall, firm, preview, !!tour);
  // A Slack link opens the exact award once. Claiming still takes a tap
  // and the server's existing ownership and eligibility checks.
  const linked = award && (firm || wall.person.id === wall.viewerId)
    ? items.find(item => winKey(item) === award) : undefined;
  const [detailId, open] = useState(linked?.def.id);
  const [reveal, show] = useState<{ items: Sticker[]; theme: RevealStyle; replay?: number }>();
  const cabinet = useRef<HTMLDivElement>(null);
  const [landing, setLanding] = useState<Landing>();
  const [columns, setColumns] = useState(6);
  const [guiding, guide] = useState(false);
  // Laura is available from every banner. Keep automatic shelf visits
  // limited to the viewer’s own collection and the shared firm room.
  const autoVisits = !!items.length && (firm || wall.person.id === wall.viewerId);
  useShelfVisits(cabinet, autoVisits && !tour && !guiding && !detailId && !reveal && !landing, columns);
  const detail = items.find(item => item.def.id === detailId);
  useEffect(() => {
    const node = cabinet.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setColumns(Math.max(2, Math.min(6, Math.floor(entry.contentRect.width / 176)))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => stopReveal, [stopReveal]);

  // A replay is local playback of a confirmed win. Never write to the claim ledger.
  function replay(item: Sticker) {
    guide(false);
    show({ items: [item], theme: playReveal(), replay: (reveal?.replay ?? 0) + 1 });
  }

  function present(wins?: Sticker[]) {
    setLanding(undefined);
    if (wins) show({ items: wins, theme: playReveal() });
  }

  function place(next?: Sticker[]) {
    if (!reveal) return;
    const scene = capturePodium(cabinet.current, reveal.items, next);
    stopReveal();
    show(undefined);
    open(undefined);
    if (scene) setLanding(scene);
    else present(next);
  }

  async function claim(requested: Sticker[]) {
    prepareReveal();
    const wins = await save(requested);
    if (!wins.length) return;
    guide(false);
    if (reveal) return place(wins);
    open(undefined);
    present(wins);
  }

  return (
    <>
      {autoVisits && <>
        <link rel="preload" as="image" href="/trophy/laura-shelf.webp" media="(prefers-reduced-motion: no-preference)" fetchPriority="low" />
        <link rel="preload" as="image" href="/trophy/laura-applause.webp" media="(prefers-reduced-motion: no-preference)" fetchPriority="low" />
      </>}
      <TrophyBanner wall={wall} firm={firm} count={pending.length} saving={saving || !!landing?.next} onClaim={() => claim(pending)}
        onGuide={!tour ? () => {
          sound("open");
          guide(true);
        } : undefined} />
      {error && <p className="tr-notice" role="alert">{error}{" "}
        <button type="button" className="underline" onClick={retry}>Retry sync</button>
      </p>}
      <WeeklyReview wall={wall} firm={firm} />
      {award && !linked && <p className="tr-notice" role="status">This award has changed. Check the latest trophies below.</p>}
      {firm && <WeeklyWinnersPanel key={wall.winners[0]?.weekStart} weeks={wall.winners} reviewing={!!wall.review} />}
      <div ref={cabinet} id="shelves" tabIndex={-1}>
        {!items.length && <p className="tr-notice">No eligible role is linked to this account. You can still view Firm Trophies.</p>}
        {shelves(items).map(group => {
          const { label, icon: Icon } = sections[group.kind];
          return (
            <section className="tr-section" id={"tr-" + group.kind} key={group.kind}>
              <div className="tr-section-title">
                <Icon size={23} />
                <h2>{group.kind === "record" ? firm ? "Firm records" : "Personal records" : label}</h2>
                <i aria-hidden />
                <span>{group.items.filter(isLit).length} / {group.items.length} {group.kind === "streak" ?
                  "active" : group.kind === "record" ? "set" : group.kind === "champion" ? "held" : "earned this period"}</span>
              </div>
              {group.kind === "award" && group.items.some(item => item.def.closingOnly) &&
                <p className="tr-record-caption">Every firm disbursement counts. Five-star reviews count on any case when dated after settlement.</p>}
              {group.kind === "record" && <p className="tr-record-caption">{firm
                ? "The best totals achieved by the whole firm."
                : group.items.some(item => item.def.compareRole)
                  ? "Your best weeks alongside the highest result by one person in your role."
                  : "Your best week for completed disbursements across the firm."}</p>}
              {rows(group.items, columns).map((row, i) =>
                <div key={i} className="tr-shelf" style={{ gridTemplateColumns: "repeat(" + row.length + ", minmax(0, 1fr))" }}>
                  {row.map(item => <StickerTile key={item.def.id} item={item} claimed={claimed(item)}
                    onOpen={() => { if (!landing?.next) { setLanding(undefined); open(item.def.id); sound("open"); } }}
                    onPractice={tour?.current?.id === "claim" && tour.current.item === item ? () => tour.practice(playReveal()) : undefined}
                    saving={saving || !!landing?.next} onClaim={pending.includes(item) ? () => claim([item]) : undefined} />)}
                </div>)}
            </section>
          );
        })}
        {firm && <IndividualRecords records={wall.individualRecords} />}
      </div>
      <footer className="tr-footer">
        {wall.refreshedAt && <span>Updated {new Date(wall.refreshedAt).toLocaleString("en-US", {
          timeZone: "America/Chicago", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
        })}</span>}
      </footer>
      {tour && <TrophyTour tour={tour} cabinet={cabinet} columns={columns} play={playReveal} stop={stopReveal}
        preview={preview} inspect={open} />}
      {!tour && guiding && <TrophyGuide firm={firm} items={items} pending={pending} cabinet={cabinet} columns={columns}
        close={() => guide(false)} view={open} sound={sound} />}
      {detail && !reveal && <StickerDetail item={detail} close={() => open(undefined)} since={wall.historySince}
        replay={claimed(detail) ? () => replay(detail) : undefined}
        saving={saving} error={error} claim={pending.includes(detail) ? () => claim([detail]) : undefined} />}
      {reveal && <AwardReveal key={winKey(reveal.items[0]) + "/" + (reveal.replay ?? 0)} items={reveal.items} theme={reveal.theme}
        points={!firm && !reveal.replay && wall.person.id === wall.viewerId && bank
          ? revealPoints(reveal.items, bank.credits) : 0}
        close={() => { if (reveal.replay) { stopReveal(); show(undefined); } else place(); }}
        place={() => place()} firm={firm} saving={saving} error={error}
        replay={reveal.replay ? () => replay(reveal.items[0]) : undefined}
        next={pending.length ? () => claim([pending[0]]) : undefined} />}
      {landing && <ShelfLanding scene={landing} done={() => present(landing.next)} chime={() => sound("open")} />}
    </>
  );
}
