"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import { type AppUser } from "@/lib/types";
import {
  DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS,
  DEFAULT_CONTACT_GAP_MIN_CASE_AGE_DAYS,
  type ContactGapScript,
  type ContactGapSettings,
} from "@/lib/sms/contact-gap";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

type ContactGapSettingsCardProps = {
  attorneys: AppUser[];
};

export function ContactGapSettingsCard({ attorneys }: ContactGapSettingsCardProps) {
  const [settings, setSettings] = useState<ContactGapSettings>({
    enabled: true,
    checkpointDays: DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS,
    minCaseAgeDays: DEFAULT_CONTACT_GAP_MIN_CASE_AGE_DAYS,
    excludedAttorneyContactIds: [],
  });
  const [scripts, setScripts] = useState<ContactGapScript[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingStep, setSavingStep] = useState<number | null>(null);
  const [expandedStep, setExpandedStep] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/sms-contact-gap");
      const body = (await response.json()) as {
        settings?: ContactGapSettings;
        scripts?: ContactGapScript[];
        error?: string;
      };
      if (!response.ok) throw new Error(body.error ?? "Unable to load contact check-in settings.");
      if (body.settings) setSettings(body.settings);
      setScripts(body.scripts ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load contact check-in settings.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function toggleSkippedAttorney(attorneyId: string) {
    setSettings((current) => ({
      ...current,
      excludedAttorneyContactIds: current.excludedAttorneyContactIds.includes(attorneyId)
        ? current.excludedAttorneyContactIds.filter((id) => id !== attorneyId)
        : [...current.excludedAttorneyContactIds, attorneyId],
    }));
  }

  async function saveSettings() {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/sms-contact-gap", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: settings.enabled,
          checkpointDays: settings.checkpointDays,
          minCaseAgeDays: settings.minCaseAgeDays,
          excludedAttorneyContactIds: settings.excludedAttorneyContactIds,
        }),
      });
      const body = (await response.json()) as { settings?: ContactGapSettings; error?: string };
      if (!response.ok) throw new Error(body.error ?? "Unable to save settings.");
      if (body.settings) setSettings(body.settings);
      setMessage("Contact check-in settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save settings.");
    } finally {
      setSaving(false);
    }
  }

  async function saveScript(script: ContactGapScript) {
    setSavingStep(script.step);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/sms-contact-gap", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ script }),
      });
      const body = (await response.json()) as { script?: ContactGapScript; error?: string };
      if (!response.ok) throw new Error(body.error ?? "Unable to save script.");
      if (body.script) {
        setScripts((current) =>
          current.map((row) => (row.step === body.script!.step ? body.script! : row)),
        );
      }
      setMessage(`Check-in #${script.step} saved.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save script.");
    } finally {
      setSavingStep(null);
    }
  }

  function updateScript(step: number, patch: Partial<ContactGapScript>) {
    setScripts((current) =>
      current.map((row) => (row.step === step ? { ...row, ...patch } : row)),
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Client contact check-ins</CardTitle>
            <CardDescription className="mt-1.5">
              Rotating 12-message sequence for active cases when Client Contact goes quiet. Starts only after the case
              is at least {settings.minCaseAgeDays} days old, then queues the next script every{" "}
              {settings.checkpointDays} days without qualifying contact. Approvals queue on weekdays only (Central);
              weekend due dates wait until Monday. Each send goes to Slack for approval (shows N of 12). Dead-time
              CasePath video is appended from the YouTube/video URL fields.
            </CardDescription>
          </div>
          <Badge variant={settings.enabled ? "success" : "secondary"}>
            {settings.enabled ? "Enabled" : "Disabled"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        {loading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-sm font-medium text-navy-950">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={settings.enabled}
                  onChange={(e) => setSettings((current) => ({ ...current, enabled: e.target.checked }))}
                />
                Enabled
              </label>
              <div className="space-y-1">
                <label className="text-sm font-medium text-navy-950">Checkpoint days</label>
                <Input
                  type="number"
                  min={1}
                  className="w-28"
                  value={settings.checkpointDays}
                  onChange={(e) =>
                    setSettings((current) => ({
                      ...current,
                      checkpointDays: Number(e.target.value) || DEFAULT_CONTACT_GAP_CHECKPOINT_DAYS,
                    }))
                  }
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium text-navy-950">Min case age (days)</label>
                <Input
                  type="number"
                  min={0}
                  className="w-28"
                  value={settings.minCaseAgeDays}
                  onChange={(e) =>
                    setSettings((current) => ({
                      ...current,
                      minCaseAgeDays: Number(e.target.value) || 0,
                    }))
                  }
                />
              </div>
              <div className="self-end">
                <Button onClick={() => void saveSettings()} disabled={saving}>
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Save settings
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-navy-950">Skip these attorneys</label>
              <p className="text-xs text-muted-foreground">
                On for every attorney&apos;s active cases. Select someone here to exclude their book.
              </p>
              <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-md border p-2">
                {attorneys.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No attorneys found.</p>
                ) : (
                  attorneys.map((attorney) => {
                    const selected = settings.excludedAttorneyContactIds.includes(attorney.id);
                    return (
                      <button
                        key={attorney.id}
                        type="button"
                        className={`rounded-full border px-3 py-1 text-xs ${
                          selected
                            ? "border-pink-500 bg-pink-50 text-pink-700"
                            : "border-border text-muted-foreground"
                        }`}
                        onClick={() => toggleSkippedAttorney(attorney.id)}
                      >
                        {attorney.name}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-navy-950">Playlist (1 → 12, then wraps)</p>
              {scripts.map((script) => {
                const open = expandedStep === script.step;
                return (
                  <div key={script.step} className="rounded-lg border">
                    <button
                      type="button"
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left"
                      onClick={() => setExpandedStep(open ? null : script.step)}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-navy-950">#{script.step}</span>
                        <Badge variant={script.enabled ? "success" : "secondary"}>
                          {script.enabled ? "On" : "Off"}
                        </Badge>
                        <span className="truncate text-xs text-muted-foreground">
                          {script.messageEn.slice(0, 80)}
                          {script.messageEn.length > 80 ? "…" : ""}
                        </span>
                      </div>
                      {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </button>
                    {open ? (
                      <div className="space-y-3 border-t px-3 py-3">
                        <label className="flex items-center gap-2 text-sm">
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            checked={script.enabled}
                            onChange={(e) => updateScript(script.step, { enabled: e.target.checked })}
                          />
                          Enabled
                        </label>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-navy-950">English</label>
                          <textarea
                            className="min-h-28 w-full rounded-md border px-3 py-2 text-sm"
                            value={script.messageEn}
                            onChange={(e) => updateScript(script.step, { messageEn: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-navy-950">Spanish</label>
                          <textarea
                            className="min-h-28 w-full rounded-md border px-3 py-2 text-sm"
                            value={script.messageEs}
                            onChange={(e) => updateScript(script.step, { messageEs: e.target.value })}
                          />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-navy-950">Video URL (EN)</label>
                            <Input
                              value={script.youtubeUrlEn ?? ""}
                              onChange={(e) =>
                                updateScript(script.step, { youtubeUrlEn: e.target.value || null })
                              }
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-xs font-medium text-navy-950">Video URL (ES)</label>
                            <Input
                              value={script.youtubeUrlEs ?? ""}
                              onChange={(e) =>
                                updateScript(script.step, { youtubeUrlEs: e.target.value || null })
                              }
                            />
                          </div>
                        </div>
                        <Button
                          size="sm"
                          onClick={() => void saveScript(script)}
                          disabled={savingStep === script.step}
                        >
                          {savingStep === script.step ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          ) : null}
                          Save message #{script.step}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {error ? <p className="text-sm text-red-600 whitespace-pre-wrap">{error}</p> : null}
        {message ? <p className="text-sm text-emerald-700 whitespace-pre-wrap">{message}</p> : null}
      </CardContent>
    </Card>
  );
}
