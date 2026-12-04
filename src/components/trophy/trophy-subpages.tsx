import { Check, Lock } from "lucide-react";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import {
  DEMO_COLLECTIONS,
  DEMO_STICKERS,
  DEMO_STREAKS,
  DEMO_TEAM_TROPHIES,
  formatTrophyMetric,
  metricProgress,
} from "@/lib/trophy/catalog";
import { cn } from "@/lib/utils";

function Panel({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[28px] bg-white p-6 shadow-[0_12px_30px_rgba(17,28,68,0.08)] sm:p-8">
      <h1 className="text-2xl font-extrabold tracking-tight text-navy-950 sm:text-3xl">{title}</h1>
      {subtitle ? <p className="mt-2 max-w-2xl text-sm text-navy-800/65 sm:text-base">{subtitle}</p> : null}
      <div className="mt-6">{children}</div>
    </section>
  );
}

export function TrophyCollectionPage() {
  return (
    <Panel
      title="My Collection"
      subtitle="Stickers unlock as you hit trophies. Gray tiles are locked or waiting on a data feed."
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {DEMO_STICKERS.map((sticker) => {
          const locked = sticker.status !== "unlocked";
          return (
            <article
              key={sticker.id}
              className={cn(
                "relative overflow-hidden rounded-[22px] border bg-[#f4f7ff] p-4",
                locked ? "border-[#d5dcf3]" : "border-pink-200",
              )}
            >
              <div className={cn("mx-auto aspect-square w-full max-w-[140px]", locked && "grayscale opacity-60")}>
                <PlaceholderArt src={sticker.src} label={sticker.title} shape="square" />
              </div>
              <p className="mt-3 text-center text-sm font-bold text-navy-950">{sticker.title}</p>
              <p className="mt-1 text-center text-xs text-navy-800/55">
                {sticker.status === "unlocked"
                  ? "Unlocked"
                  : sticker.status === "coming_soon"
                    ? "Coming soon"
                    : sticker.hint ?? "Locked"}
              </p>
              {!locked ? (
                <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-pink-500 text-white">
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
              ) : (
                <span className="absolute bottom-3 right-3 rounded-full bg-[#0b1230] p-1.5 text-white">
                  <Lock className="h-3.5 w-3.5" />
                </span>
              )}
            </article>
          );
        })}
      </div>
    </Panel>
  );
}

export function TrophyAchievementsPage() {
  return (
    <Panel
      title="Achievements"
      subtitle="Production, contact, and communication meters. Numbers are demo stand-ins until weekly facts power the wall."
    >
      <div className="grid gap-4 lg:grid-cols-2">
        {DEMO_COLLECTIONS.map((collection) => (
          <article key={collection.id} className="rounded-[22px] border border-[#e4e9f8] bg-[#f8faff] p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold text-navy-950">{collection.title}</h2>
              <span className="rounded-full bg-pink-100 px-2.5 py-1 text-[11px] font-bold text-pink-600">
                Level {collection.level}
              </span>
            </div>
            {collection.metrics.length === 0 ? (
              <p className="mt-4 text-sm text-navy-800/60">
                Bud Light Spotlight and five-star reviews land here once those sources exist.
              </p>
            ) : (
              <ul className="mt-4 space-y-4">
                {collection.metrics.map((metric) => (
                  <li key={metric.id}>
                    <div className="mb-1.5 flex justify-between gap-3 text-sm">
                      <span className="font-medium">{metric.label}</span>
                      <span className="tabular-nums text-navy-800/65">{formatTrophyMetric(metric)}</span>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-[#dfe6fb]">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-pink-500 to-[#ff6bb5]"
                        style={{ width: `${metricProgress(metric)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>

      <div className="mt-6 rounded-[22px] bg-gradient-to-br from-pink-500 to-[#ff4fa3] p-5 text-white">
        <h2 className="text-lg font-extrabold">Active streaks</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {DEMO_STREAKS.map((streak) => (
            <li key={streak.id} className="rounded-2xl bg-white/15 px-4 py-3">
              <p className="text-sm font-semibold">{streak.collection}</p>
              <p className="text-xl font-extrabold tabular-nums">{streak.weeks} weeks</p>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}

export function TrophyTeamPage() {
  return (
    <Panel
      title="Team trophies"
      subtitle="Firm-wide unlocks and streaks. Demo values for layout — live rollups come from Case Tracker week close."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {DEMO_TEAM_TROPHIES.map((trophy) => {
          const open = trophy.status === "unlocked";
          return (
            <article
              key={trophy.id}
              className={cn(
                "rounded-[22px] border p-5",
                open ? "border-pink-200 bg-gradient-to-br from-[#fff5fb] to-white" : "border-[#d9e0f5] bg-[#f4f7ff]",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-extrabold text-navy-950">{trophy.title}</p>
                  <p className="mt-1 text-sm text-navy-800/65">{trophy.detail}</p>
                </div>
                <span
                  className={cn(
                    "rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide",
                    open ? "bg-pink-500 text-white" : "bg-[#dfe6fb] text-navy-800/55",
                  )}
                >
                  {open ? "Unlocked" : "Locked"}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </Panel>
  );
}

export function TrophyValuesPage() {
  const values = [
    { title: "Clients first", copy: "Stay reachable. Clear the needs-response queue. Keep contact under 30 days." },
    { title: "Own the week", copy: "Hit the scorecard. Protect streaks. Celebrate the weekly champions." },
    { title: "Lift the team", copy: "Firm trophies unlock together — signed cases, fees, settlements, lit events." },
    { title: "Play fair", copy: "Credit follows the same rules as Performance. No hand-typed awards on the wall." },
  ];

  return (
    <Panel
      title="Core values"
      subtitle="Placeholder copy for the game layer. Swap in the firm’s real values art and wording when ready."
    >
      <div className="grid gap-4 md:grid-cols-2">
        {values.map((value) => (
          <article key={value.title} className="rounded-[22px] border border-[#e4e9f8] bg-[#f8faff] p-5">
            <h2 className="text-lg font-extrabold text-navy-950">{value.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-navy-800/70">{value.copy}</p>
          </article>
        ))}
      </div>
    </Panel>
  );
}
