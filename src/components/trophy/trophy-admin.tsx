"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { type AppUser } from "@/lib/types";
import { type TrophyFiveStarReview, type TrophySpotlight } from "@/lib/trophy/repository";

export function TrophyAdminView({
  weekStart,
  weekLabel,
  people,
  spotlight,
  fiveStars,
}: {
  weekStart: string;
  weekLabel: string;
  people: AppUser[];
  spotlight: TrophySpotlight | null;
  fiveStars: TrophyFiveStarReview[];
}) {
  const router = useRouter();
  const [contactId, setContactId] = useState(spotlight?.contactId ?? "");
  const [caseNumber, setCaseNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function saveSpotlight(clear = false) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/trophy/spotlight", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          weekStart,
          contactId: clear ? null : contactId,
          clear,
        }),
      });
      if (!response.ok) throw new Error(await response.text());
      setMessage(clear ? "Spotlight cleared." : "Bud Light Spotlight saved.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save spotlight.");
    } finally {
      setBusy(false);
    }
  }

  async function addFiveStar() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/trophy/five-star", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStart, caseNumber }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Could not save review.");
      setCaseNumber("");
      setMessage("Five-star review logged. Credit goes to staff on that case.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save review.");
    } finally {
      setBusy(false);
    }
  }

  async function removeFiveStar(id: string) {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/trophy/five-star", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error(await response.text());
      setMessage("Review removed.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not remove review.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-[28px] bg-gradient-to-br from-[#101938] to-[#1c2b5c] p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pink-200">Trophy admin</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight">Week awards</h1>
        <p className="mt-2 max-w-2xl text-sm text-white/70">
          Assign Bud Light Spotlight and log five-star reviews for {weekLabel}. Review credit follows
          whoever is on the case.
        </p>
      </header>

      {message ? (
        <div className="rounded-2xl border border-[#d5dcf3] bg-white px-4 py-3 text-sm text-navy-900">{message}</div>
      ) : null}

      <section className="rounded-[24px] bg-white p-6 shadow-[0_12px_30px_rgba(17,28,68,0.08)]">
        <h2 className="text-lg font-extrabold text-navy-950">Bud Light Spotlight</h2>
        <p className="mt-1 text-sm text-navy-800/65">One person for the week.</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-semibold text-navy-800/70">Staff</span>
            <select
              className="min-w-[16rem] rounded-xl border px-3 py-2"
              value={contactId}
              onChange={(event) => setContactId(event.target.value)}
            >
              <option value="">Select someone</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy || !contactId}
            onClick={() => void saveSpotlight(false)}
            className="rounded-xl bg-pink-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            Save spotlight
          </button>
          <button
            type="button"
            disabled={busy || !spotlight}
            onClick={() => void saveSpotlight(true)}
            className="rounded-xl border px-4 py-2 text-sm font-bold text-navy-900 disabled:opacity-50"
          >
            Clear
          </button>
        </div>
        {spotlight ? (
          <p className="mt-3 text-sm text-navy-800/70">
            Current: {people.find((person) => person.id === spotlight.contactId)?.name ?? spotlight.contactId}
          </p>
        ) : null}
      </section>

      <section className="rounded-[24px] bg-white p-6 shadow-[0_12px_30px_rgba(17,28,68,0.08)]">
        <h2 className="text-lg font-extrabold text-navy-950">Five-star reviews</h2>
        <p className="mt-1 text-sm text-navy-800/65">
          Enter the case number. Attorney, paralegal, and legal assistant on that case get credit for the week.
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-semibold text-navy-800/70">Case number</span>
            <input
              className="min-w-[12rem] rounded-xl border px-3 py-2"
              value={caseNumber}
              onChange={(event) => setCaseNumber(event.target.value)}
              placeholder="1185"
            />
          </label>
          <button
            type="button"
            disabled={busy || !caseNumber.trim()}
            onClick={() => void addFiveStar()}
            className="rounded-xl bg-pink-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
          >
            Log review
          </button>
        </div>
        <ul className="mt-5 space-y-3">
          {fiveStars.length === 0 ? (
            <li className="text-sm text-navy-800/55">No five-star reviews logged for this week yet.</li>
          ) : (
            fiveStars.map((review) => (
              <li
                key={review.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7eaf5] px-4 py-3"
              >
                <div>
                  <p className="text-sm font-bold text-navy-950">
                    Case {review.caseNumber}
                    {review.clientNameSnapshot ? ` · ${review.clientNameSnapshot}` : ""}
                  </p>
                  <p className="text-xs text-navy-800/55">Week of {review.weekStart}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void removeFiveStar(review.id)}
                  className="rounded-lg border px-3 py-1.5 text-xs font-bold text-navy-900"
                >
                  Remove
                </button>
              </li>
            ))
          )}
        </ul>
      </section>
    </div>
  );
}
