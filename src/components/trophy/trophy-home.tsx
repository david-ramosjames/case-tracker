import { Check, Flame, Lock } from "lucide-react";
import { PlaceholderArt } from "@/components/trophy/placeholder-art";
import {
  DEMO_COLLECTIONS,
  DEMO_LOCKED_AWARDS,
  DEMO_PLAYER,
  DEMO_STICKERS,
  DEMO_STREAKS,
  TROPHY_ART,
  firstName,
  formatTrophyMetric,
  metricProgress,
} from "@/lib/trophy/catalog";
import { cn } from "@/lib/utils";

function ProgressBar({
  value,
  max,
  className,
  barClassName,
}: {
  value: number;
  max: number;
  className?: string;
  barClassName?: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={cn("h-3 overflow-hidden rounded-full bg-[#dfe6fb]", className)}>
      <div
        className={cn("h-full rounded-full bg-gradient-to-r from-pink-500 to-[#ff6bb5]", barClassName)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function TrophyHome({ playerName }: { playerName: string }) {
  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
      <div className="space-y-6">
        <section className="relative overflow-hidden rounded-[28px] bg-[#1a2450] text-white shadow-[0_18px_40px_rgba(17,28,68,0.18)]">
          <div className="absolute inset-0">
            <PlaceholderArt
              src={TROPHY_ART.heroBanner}
              label="Austin sunset hero"
              shape="banner"
              className="object-cover"
              imgClassName="object-cover opacity-90"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#0b1230]/92 via-[#0b1230]/55 to-transparent" />
          </div>
          <div className="relative grid gap-4 px-6 py-7 sm:px-8 sm:py-9 md:grid-cols-[1fr_auto] md:items-end">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-pink-200">
                RJL Rewards
              </p>
              <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">
                Welcome back, {firstName(playerName)}!
              </h1>
              <p className="mt-2 max-w-md text-sm text-white/75 sm:text-base">
                Earn achievements, level up and collect RJL stickers along the way.
              </p>
            </div>
            <div className="h-36 w-36 justify-self-end overflow-hidden sm:h-44 sm:w-44">
              <PlaceholderArt
                src={TROPHY_ART.mascot}
                label="Armadillo mascot"
                shape="square"
                className="drop-shadow-xl"
              />
            </div>
          </div>
        </section>

        <section className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="rounded-[24px] bg-white p-5 shadow-[0_12px_30px_rgba(17,28,68,0.08)] sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pink-500">
                  Current rank
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <span className="inline-flex h-12 items-center rounded-2xl bg-gradient-to-br from-pink-500 to-[#ff4fa3] px-4 text-lg font-extrabold text-white">
                    Level {DEMO_PLAYER.level}
                  </span>
                  <div>
                    <p className="text-xl font-extrabold text-navy-950">{DEMO_PLAYER.title}</p>
                    <p className="text-sm text-navy-800/60">
                      {DEMO_PLAYER.xp.toLocaleString()} / {DEMO_PLAYER.xpToNext.toLocaleString()} XP
                    </p>
                  </div>
                </div>
              </div>
            </div>
            <ProgressBar value={DEMO_PLAYER.xp} max={DEMO_PLAYER.xpToNext} className="mt-5 h-4" />
          </div>

          <div className="rounded-[24px] bg-gradient-to-br from-[#101938] to-[#1c2b5c] p-5 text-white shadow-[0_12px_30px_rgba(17,28,68,0.12)] sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pink-300">
              Next level goals
            </p>
            <h2 className="mt-2 text-lg font-extrabold">
              Level {DEMO_PLAYER.nextLevel} · {DEMO_PLAYER.nextTitle}
            </h2>
            <ul className="mt-4 space-y-3">
              {DEMO_PLAYER.goals.map((goal) => (
                <li key={goal.id} className="flex items-start gap-3 text-sm">
                  <span
                    className={cn(
                      "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full",
                      goal.done
                        ? "bg-pink-500 text-white"
                        : "border border-white/30 bg-white/5 text-transparent",
                    )}
                  >
                    {goal.done ? <Check className="h-3 w-3" strokeWidth={3} /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={goal.done ? "text-white/55 line-through" : ""}>{goal.label}</span>
                    {goal.progressLabel ? (
                      <span className="ml-2 rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold text-pink-100">
                        {goal.progressLabel}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <h2 className="text-lg font-extrabold text-navy-950">Category levels</h2>
            <p className="text-xs font-medium text-navy-800/55">Demo progress · live metrics next</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {DEMO_COLLECTIONS.map((collection) => (
              <article
                key={collection.id}
                className="rounded-[22px] bg-white p-4 shadow-[0_10px_24px_rgba(17,28,68,0.07)]"
              >
                <p className="text-sm font-bold text-navy-950">{collection.title}</p>
                <p className="mt-1 text-xs font-semibold text-pink-500">Level {collection.level}</p>
                <ProgressBar value={collection.xp} max={collection.xpToNext} className="mt-3" />
                <p className="mt-2 text-[11px] text-navy-800/55">
                  {collection.xp} / {collection.xpToNext} XP
                </p>
              </article>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-lg font-extrabold text-navy-950">Current achievements by collection</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {DEMO_COLLECTIONS.filter((c) => c.metrics.length > 0).map((collection) => (
              <article
                key={collection.id}
                className="rounded-[24px] bg-white p-5 shadow-[0_10px_24px_rgba(17,28,68,0.07)]"
              >
                <div className="mb-4 flex items-center justify-between gap-2">
                  <h3 className="font-extrabold text-navy-950">{collection.title}</h3>
                  <span className="rounded-full bg-pink-100 px-2.5 py-1 text-[11px] font-bold text-pink-600">
                    Lv {collection.level}
                  </span>
                </div>
                <ul className="space-y-3">
                  {collection.metrics.map((metric) => (
                    <li key={metric.id}>
                      <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium text-navy-900">{metric.label}</span>
                        <span className="tabular-nums text-navy-800/65">{formatTrophyMetric(metric)}</span>
                      </div>
                      <ProgressBar value={metricProgress(metric)} max={100} className="h-2.5" />
                    </li>
                  ))}
                </ul>
              </article>
            ))}

            <article className="rounded-[24px] border border-dashed border-[#c9d2ef] bg-[#f7f9ff] p-5 lg:col-span-2">
              <h3 className="font-extrabold text-navy-950">Locked awards</h3>
              <p className="mt-1 text-sm text-navy-800/60">
                These need a source before they can unlock automatically.
              </p>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {DEMO_LOCKED_AWARDS.map((award) => (
                  <div
                    key={award.id}
                    className="flex items-center gap-3 rounded-2xl bg-white/80 px-3 py-3 shadow-sm"
                  >
                    <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#e8edfb] grayscale">
                      <PlaceholderArt src={award.src} label={award.title} shape="square" />
                      <span className="absolute bottom-1 right-1 rounded-full bg-[#0b1230] p-1 text-white">
                        <Lock className="h-3 w-3" />
                      </span>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-navy-950">{award.title}</p>
                      <p className="text-xs font-semibold uppercase tracking-wide text-navy-800/45">
                        {award.hint}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </div>
        </section>
      </div>

      <aside className="space-y-6">
        <section className="rounded-[24px] bg-white p-5 shadow-[0_12px_30px_rgba(17,28,68,0.08)]">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-extrabold text-navy-950">My Collection</h2>
            <span className="text-xs font-semibold text-navy-800/50">
              {DEMO_STICKERS.filter((s) => s.status === "unlocked").length}/{DEMO_STICKERS.length}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {DEMO_STICKERS.map((sticker) => {
              const locked = sticker.status !== "unlocked";
              return (
                <div
                  key={sticker.id}
                  className={cn(
                    "relative aspect-square overflow-hidden rounded-2xl border bg-[#f4f7ff] p-2",
                    locked ? "border-[#d5dcf3]" : "border-pink-200",
                  )}
                  title={sticker.hint ?? sticker.title}
                >
                  <div className={cn("h-full w-full", locked && "grayscale opacity-55")}>
                    <PlaceholderArt src={sticker.src} label={sticker.title} shape="square" />
                  </div>
                  {!locked ? (
                    <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-pink-500 text-white">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  ) : (
                    <span className="absolute bottom-1.5 right-1.5 rounded-full bg-[#0b1230]/85 p-1 text-white">
                      <Lock className="h-3 w-3" />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-[24px] bg-gradient-to-br from-pink-500 to-[#ff4fa3] p-5 text-white shadow-[0_12px_30px_rgba(255,0,122,0.25)]">
          <div className="mb-3 flex items-center gap-2">
            <Flame className="h-5 w-5" />
            <h2 className="text-lg font-extrabold">Active streaks</h2>
          </div>
          <ul className="space-y-3">
            {DEMO_STREAKS.map((streak) => (
              <li
                key={streak.id}
                className="flex items-center justify-between rounded-2xl bg-white/15 px-3 py-3"
              >
                <span className="text-sm font-semibold">{streak.collection}</span>
                <span className="text-sm font-extrabold tabular-nums">{streak.weeks} weeks</span>
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
