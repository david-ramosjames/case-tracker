"use client";

import { CollectionShelf } from "@/components/trophy/collection-shelf";
import { TrophyBanner } from "@/components/trophy/trophy-banner";
import { TrophyEmblem } from "@/components/trophy/trophy-emblem";
import { awardState } from "@/lib/trophy/catalog";
import { personShelfRoles, wallSections } from "@/lib/trophy/wall-view";
import { titlesForRoles } from "@/lib/trophy/weekly-winners";
import { type TrophyWall } from "@/lib/trophy/wall";
import { cn } from "@/lib/utils";

export function TrophyHome({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  const featured = sections.featured;
  const featuredState = featured ? awardState(featured.award, wall.states) : null;

  return (
    <div className="space-y-5">
      <TrophyBanner wall={wall} mode="personal" />

      {featured && featuredState ? (
        <section className="rounded-[24px] border border-[#e4dcc8] bg-[#fbf7ef] p-4 shadow-[0_12px_28px_rgba(51,36,14,0.06)]">
          <div className="flex items-start gap-4">
            <TrophyEmblem
              state={featured.mode === "complete" ? "earned" : featured.mode === "next" ? "next" : "locked"}
              emblem={featured.award.emblem}
              label={featured.award.tierLabel ? `${featured.award.tierLabel}+` : undefined}
              size="lg"
            />
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-extrabold text-[#1a2450]">{featured.copy.headline}</h2>
              <p className="mt-1 text-sm font-semibold tabular-nums text-[#1a2450]">
                {featured.copy.progress}
              </p>
              <ProgressBar
                current={featuredState.current ?? 0}
                target={featured.award.unlockTarget ?? featuredState.target ?? 1}
              />
              <p className="mt-2 text-sm text-[#5c5344]">{featured.copy.line}</p>
            </div>
          </div>
        </section>
      ) : null}

      <section id="shelves" className="scroll-mt-4 space-y-3">
        <SectionLabel title="Trophy shelves" note="Earned pieces stay · next tier is outlined" />
        {sections.shelves.length === 0 ? (
          <EmptyNote text="No personal unlock collections for this role set." />
        ) : (
          sections.shelves.map((shelf) => (
            <CollectionShelf
              key={shelf.group ?? shelf.all.map((award) => award.id).join("-")}
              shelf={shelf}
              states={wall.states}
            />
          ))
        )}
      </section>

      <WeeklyTitles wall={wall} />

      {sections.specials.length ? (
        <section className="space-y-2">
          <SectionLabel title="Special awards" note="Period goals with real progress" />
          {sections.specials.map((award) => {
            const state = awardState(award, wall.states);
            return (
              <div
                key={award.id}
                className="rounded-[20px] border border-[#e4dcc8] bg-[#fbf7ef] px-4 py-3"
              >
                <p className="text-sm font-extrabold text-[#1a2450]">{award.title}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[#5c5344]">{state.detail}</p>
              </div>
            );
          })}
        </section>
      ) : null}

      {sections.collectionWins.length ? (
        <section>
          <SectionLabel title="Collection history" note="Newest periods first" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {sections.collectionWins.slice(0, 9).map((win) => (
              <div
                key={`${win.awardId}-${win.periodStart ?? win.periodLabel}`}
                className="rounded-[20px] border border-[#e4dcc8] bg-[#fbf7ef] px-4 py-3"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8a7b5f]">
                  {win.periodLabel}
                </p>
                <p className="mt-1 text-sm font-extrabold text-[#1a2450]">{win.title}</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[#6b4f12]">{win.value}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section>
        <SectionLabel title="Client care" note="Today and this week stay distinct" />
        <div className="space-y-2">
          {sections.careRows.map((row) => (
            <div
              key={row.key}
              className="grid gap-2 rounded-[18px] border border-[#dfe6f5] bg-white px-4 py-3 sm:grid-cols-[minmax(0,1.2fr)_1fr_1fr]"
            >
              <p className="text-sm font-extrabold text-navy-950">{row.label}</p>
              <CareCell label="Today" award={row.today} states={wall.states} />
              <CareCell label="This week" award={row.week} states={wall.states} />
            </div>
          ))}
          {!sections.careRows.length ? <EmptyNote text="No client-care measures for this role." /> : null}
        </div>
      </section>
    </div>
  );
}

function WeeklyTitles({ wall }: { wall: TrophyWall }) {
  const roles = personShelfRoles(wall);
  const latest = wall.weeklyWinners[0];
  if (!latest) return null;
  const baseTitle = (title: string) => title.split(" · ")[0]!;
  const seenTitles = new Set<string>();
  const titles = titlesForRoles(latest.rows, roles).filter((row) => {
    const base = baseTitle(row.title);
    if (seenTitles.has(base)) return false;
    seenTitles.add(base);
    return true;
  });
  const wins = wall.personWins;
  if (!titles.length && !wins.length) return null;

  return (
    <section>
      <SectionLabel
        title="Weekly titles"
        note="Wins over the last 25 weeks · older weeks on Team trophies"
      />
      <div className="grid gap-2 sm:grid-cols-2">
        {titles.map((row) => {
          const mine = wins.filter((win) => baseTitle(win.title) === baseTitle(row.title));
          const count = mine.length;
          return (
            <div
              key={row.key}
              className={cn(
                "rounded-[20px] border px-4 py-3",
                count > 0 ? "border-[#f0d48a] bg-[#fffaf0]" : "border-[#e4dcc8] bg-[#fbf7ef]",
              )}
            >
              <p className="text-sm font-extrabold text-[#1a2450]">{row.title}</p>
              <p className="mt-1 text-sm font-semibold text-[#5c5344]">
                {count > 0
                  ? `Won ${count} time${count === 1 ? "" : "s"} · last ${mine[0]!.label}${mine[0]!.value ? ` (${mine[0]!.value})` : ""}`
                  : "Not won yet — a new week starts every Monday"}
              </p>
            </div>
          );
        })}
        {wins.some((win) => win.metric === "spotlight") ? (
          <div className="rounded-[20px] border border-[#f0d48a] bg-[#fffaf0] px-4 py-3">
            <p className="text-sm font-extrabold text-[#1a2450]">Bud Light Spotlight</p>
            <p className="mt-1 text-sm font-semibold text-[#5c5344]">
              Picked {wins.filter((win) => win.metric === "spotlight").length} time
              {wins.filter((win) => win.metric === "spotlight").length === 1 ? "" : "s"}
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function ProgressBar({ current, target }: { current: number; target: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((current / Math.max(target, 1)) * 100)));
  return (
    <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#e8dfcf]">
      <div
        className="h-full rounded-full bg-gradient-to-r from-[#d4a84b] to-[#f0d48a]"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function CareCell({
  label,
  award,
  states,
}: {
  label: string;
  award: ReturnType<typeof wallSections>["careRows"][number]["today"];
  states: TrophyWall["states"];
}) {
  if (!award) {
    return (
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-800/45">{label}</p>
        <p className="mt-1 text-sm text-navy-800/45">—</p>
      </div>
    );
  }
  const state = awardState(award, states);
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-navy-800/45">{label}</p>
      <p className={cn("mt-1 text-sm font-semibold", state.earned ? "text-emerald-700" : "text-amber-800")}>
        {state.earned ? "Clear" : state.detail}
      </p>
    </div>
  );
}

function SectionLabel({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
      <h2 className="text-lg font-extrabold text-[#1a2450]">{title}</h2>
      {note ? <p className="text-xs font-medium text-navy-800/50">{note}</p> : null}
    </div>
  );
}

function EmptyNote({ text }: { text: string }) {
  return (
    <div className="rounded-[18px] border border-dashed border-[#d7cbb3] bg-[#fbf7ef] px-4 py-5 text-sm text-[#8a7b5f]">
      {text}
    </div>
  );
}
