"use client";

import { useState } from "react";
import { MessageSquare } from "lucide-react";
import type { SlackSettings } from "@/lib/trophy/slack-delivery";
import { heading, panel } from "./sticker";

export function TrophySlackSetting({ initial }: { initial: (SlackSettings & { channelName?: string }) | null }) {
  const [settings, set] = useState<SlackSettings | null>(initial);
  const destination = initial?.channelName ? "#" + initial.channelName : "the linked Slack channel";
  const [saving, save] = useState(false);
  const [error, report] = useState("");
  async function toggle() {
    if (!settings || saving) return;
    if (!settings.enabled && !window.confirm("Announce new trophies in " + destination + "? Winners will be tagged. Past awards will stay private.")) return;
    save(true);
    report("");
    try {
      const res = await fetch("/api/trophy/slack", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !settings.enabled, generation: settings.generation }),
      });
      const result = await res.json();
      if (res.ok) set(result);
      else report(result.error || "Check Slack access and try again.");
    } catch { report("Couldn’t confirm the change. Refresh to check the setting."); }
    finally { save(false); }
  }

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={heading + " flex items-center gap-2"}><MessageSquare size={19} />Slack announcements</h2>
        {settings && <button type="button" role="switch" aria-checked={settings.enabled} disabled={saving}
          aria-label={"Announce trophies in " + destination} onClick={toggle}
          className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-extrabold text-slate-800 disabled:opacity-60">
          {saving ? "Saving…" : settings.enabled ? "On" : "Off"}
          <span className={"flex h-6 w-11 items-center rounded-full p-1 " + (settings.enabled ? "justify-end bg-emerald-700" : "bg-slate-400")}>
            <span className="h-4 w-4 rounded-full bg-white" />
          </span>
        </button>}
      </div>
      <p className="mt-2 text-sm text-slate-600">{settings
        ? <>New awards go to <strong>{destination}</strong>. Each winner gets one mention per update with trophy images, points earned and claim links. Shared wins get one firm post without tagging everyone.</>
        : "Slack controls are unavailable. Check the production Trophy Room setup."}</p>
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </section>
  );
}
