"use client";

import { Suspense } from "react";
import { Flame } from "lucide-react";
import { CollectionShelf } from "@/components/trophy/collection-shelf";
import { TrophyEmblem } from "@/components/trophy/trophy-emblem";
import { TrophyModeTabs } from "@/components/trophy/trophy-mode-tabs";
import { TrophyPeopleSwitcher } from "@/components/trophy/people-switcher";
import { awardState, firstName, scopeLabel, TROPHY_ART } from "@/lib/trophy/catalog";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import { wallSections } from "@/lib/trophy/wall-view";
import { type TrophyWall } from "@/lib/trophy/wall";
import { cn } from "@/lib/utils";

export function TrophyHome({ wall }: { wall: TrophyWall }) {
  const sections = wallSections(wall);
  const isSelf = wall.viewerId === wall.person.id;
  const featured = sections.featured;
  const featuredState = featured ? awardState(featured.award, wall.states) : null;
  const roleLabel = sections.roles.map((role) => scopeLabel(role)).join(" · ");

  return (
    <div className="space-y-5">
      <header className="relative overflow-hidden rounded-[22px] bg-[#121a38] text-white shadow-[0_12px_26px_rgba(17,28,68,0.14)]">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 opacity-40">
          <PlaceholderArt
            src={TROPHY_ART.skyline}
            label="Austin skyline"
            shape="banner"
            className="h-full object-cover"
            imgClassName="h-full object-cover object-bottom opacity-80"
          />
        </div>
        <div className="relative px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f0d48a]">
                Trophy cabinet
              </p>
              <h1 className="mt-0.5 truncate text-2xl font-extrabold tracking-tight sm:text-[1.7rem]">
                {isSelf ? firstName(wall.person.name) : wall.person.name}
              </h1>
              <p className="mt-0.5 text-sm text-white/65">{roleLabel}</p>
            </div>
            <Suspense fallback={null}>
              <TrophyPeopleSwitcher people={wall.people} selectedId={wall.person.id} tone="dark" />
            </Suspense>
          </div>
          <div className="mt-3">
            <Suspense fallback={null}>
              <TrophyModeTabs tone="dark" />
            </Suspense>
          </div>
        </div>
      </header>

      <section
        className={cn(
          "grid gap-3",
          featured && sections.topStreak && "lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]",
        )}
      >
        {featured && featuredState ? (
          <div className="rounded-[24px] border border-[#e4dcc8] bg-[#fbf7ef] p-4 shadow-[0_12px_28px_rgba(51,36,14,0.06)] sm:p-5">
            <div className="flex flex-wrap items-start gap-4">
              <TrophyEmblem
                state={featured.mode === "complete" ? "earned" : featured.mode === "next" ? "next" : "locked"}
                label={featured.award.tierLabel ? `${featured.award.tierLabel}+` : undefined}
                size="lg"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8a7b5f]">
                  {featured.mode === "complete"
                    ? "Collection complete"
                    : featured.mode === "starter"
                      ? "Starter trophy"
                      : "Next trophy"}
                </p>
                <h2 className="mt-1 text-xl font-extrabold text-[#1a2450]">{featured.award.title}</h2>
                <p className="mt-1 text-sm text-[#5c5344]">
                  {featured.award.thresholdLabel ?? "Current earning period"}
                </p>
                <ProgressBar
                  current={featuredState.current ?? 0}
                  target={featured.award.unlockTarget ?? featuredState.target ?? 1}
                />
                <p className="mt-2 text-sm font-semibold tabular-nums text-[#1a2450]">{featuredState.detail}</p>
                {featured.mode === "starter" ? (
                  <p className="mt-1 text-sm text-[#5c5344]">
                    Send your first qualifying {featured.award.metricNoun ?? "items"} this period to start
                    filling the shelf.
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {sections.topStreak ? (
          <div className="space-y-3">
            <div className="rounded-[24px] border border-pink-200 bg-gradient-to-br from-[#fff7fb] to-white p-4 shadow-[0_10px_24px_rgba(17,28,68,0.06)]">
              <div className="flex items-center gap-3">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-pink-100 text-pink-600">
                  <Flame className="h-7 w-7" />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-pink-700/70">
                    Strongest streak
                  </p>
                  <p className="mt-1 text-3xl font-extrabold tabular-nums text-[#1a2450]">
                    {sections.topStreak.weeks || "—"}
                  </p>
                </div>
              </div>
              <p className="mt-3 text-sm font-extrabold text-[#1a2450]">{sections.topStreak.award.title}</p>
              <p className="mt-1 text-sm text-navy-800/65">
                {sections.topStreak.weeks
                  ? `${sections.topStreak.weeks} weeks running · ${streakActionPhrase(sections.topStreak.award.title)}`
                  : sections.topStreak.state.detail}
              </p>
            </div>
            <div className="rounded-[24px] border border-[#dfe6f5] bg-white p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-navy-800/45">
                Other active streaks
              </p>
              <ul className="mt-3 space-y-2">
                {sections.streakRows
                  .filter((award) => award.id !== sections.topStreak?.award.id)
                  .slice(0, 4)
                  .map((award) => {
                    const state = awardState(award, wall.states);
                    return (
                      <li key={award.id} className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-semibold text-navy-950">{award.title}</span>
                        <span className="shrink-0 tabular-nums text-navy-800/60">{state.detail}</span>
                      </li>
                    );
                  })}
                {sections.streakRows.length <= 1 ? (
                  <li className="text-sm text-navy-800/55">No other active streaks.</li>
                ) : null}
              </ul>
              {sections.inactiveStreaks.length ? (
                <details className="mt-3">
                  <summary className="cursor-pointer text-xs font-bold uppercase tracking-[0.14em] text-navy-800/55">
                    How to start a streak
                  </summary>
                  <ul className="mt-2 space-y-1 text-sm text-navy-800/65">
                    {sections.inactiveStreaks.slice(0, 6).map((award) => (
                      <li key={award.id}>{award.title}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>

      <section className="space-y-3">
        <SectionLabel title="Collection shelves" note="Earned pieces stay · next tier is outlined" />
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

      {sections.collectionWins.length ? (
        <section>
          <SectionLabel title="Collection history" note="Newest periods first" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[...sections.collectionWins]
              .sort((a, b) => b.periodLabel.localeCompare(a.periodLabel))
              .slice(0, 9)
              .map((win) => (
                <div
                  key={`${win.awardId}-${win.periodLabel}`}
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

      <section>
        <SectionLabel title="Last week champions" note={wall.lastWeekLabel} />
        <div className="overflow-hidden rounded-[20px] border border-[#f0d48a]/70 bg-[#fffaf0]">
          {sections.champions.map((award, index) => {
            const state = awardState(award, wall.states);
            return (
              <div
                key={award.id}
                className={cn(
                  "grid gap-1 px-4 py-3 sm:grid-cols-[minmax(0,1.4fr)_1fr_auto]",
                  index > 0 && "border-t border-[#f0d48a]/45",
                )}
              >
                <p className="text-sm font-extrabold text-[#1a2450]">{award.title}</p>
                <p className="text-sm font-semibold text-navy-800/70">
                  {state.holder ?? "Pending"}
                  {state.badges?.length ? ` · ${state.badges.join(" + ")}` : ""}
                </p>
                <p className="text-sm font-extrabold tabular-nums text-[#6b4f12]">
                  {state.value ?? state.detail}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <SectionLabel title="Record book" note="My best beside best by anyone" />
        <div className="space-y-2">
          {sections.recordPairs.map((pair) => (
            <div
              key={pair.key}
              className="grid gap-2 rounded-[18px] border border-[#dfe6f5] bg-white px-4 py-3 md:grid-cols-[minmax(0,1.1fr)_1fr_1fr]"
            >
              <p className="text-sm font-extrabold text-navy-950">{pair.label}</p>
              <RecordCell label="My best" award={pair.mine} states={wall.states} />
              <RecordCell label="Best by anyone" award={pair.anyone} states={wall.states} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function streakActionPhrase(title: string) {
  const raw = title.replace(/^Streak of weeks with\s+/i, "").replace(/^a\s+/i, "").trim();
  if (/lawsuit/i.test(raw)) return "Lawsuit sent every week";
  if (/demand/i.test(raw)) return "Demand sent every week";
  if (/five-star|5-star/i.test(raw)) return "Five-star review every week";
  if (/settlement/i.test(raw)) return "Settlement every week";
  if (/disbursement/i.test(raw)) return "Disbursement every week";
  if (/lit/i.test(raw)) return "Lit event every week";
  if (/signed/i.test(raw)) return "Case signed every week";
  if (/no clients over 30/i.test(raw)) return "Board stayed clean every week";
  if (/negative/i.test(raw)) return "No negative sentiment every week";
  const cleaned = raw.charAt(0).toUpperCase() + raw.slice(1);
  return `${cleaned} every week`;
}

function ProgressBar({ current, target }: { current: number; target: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((current / Math.max(target, 1)) * 100)));
  return (
    <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#e8dfcf]">
      <div className="h-full rounded-full bg-gradient-to-r from-[#d4a84b] to-[#f0d48a]" style={{ width: `${pct}%` }} />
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

function RecordCell({
  label,
  award,
  states,
}: {
  label: string;
  award: ReturnType<typeof wallSections>["recordPairs"][number]["mine"];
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
      <p className="mt-1 text-sm tabular-nums text-navy-900">
        {state.value ? <span className="mr-2 font-extrabold text-[#6b4f12]">{state.value}</span> : null}
        {state.holder ? `${state.holder} · ` : ""}
        {state.detail}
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
