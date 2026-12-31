"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, LoaderCircle } from "lucide-react";
import { rewardsTerms } from "@/lib/trophy/rewards-terms";
import type { Season } from "@/lib/trophy/showcase";
import { TermsDocument } from "./terms-document";
import { TermsLink } from "./terms-link";
import "./terms-entry.css";

export function TermsEntry({ email, revision, season }: { email: string; revision: string | null; season: Season }) {
  const path = usePathname();
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(revision === null);
  const [error, setError] = useState(revision === null ? "We couldn’t check your agreement. Please reload." : "");

  // Reading the full text never accepts it, starts the tour or consumes a claim.
  if (path === "/trophy/terms") return <main className="tr-room tr-before-entry">
    <article className="tr-terms">
      <a href="/trophy"><ArrowLeft size={16} aria-hidden />Trophy Room</a>
      <TermsDocument />
    </article>
  </main>;

  async function accept() {
    if (!revision || saving) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/trophy/terms", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted: true, revision }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.accepted !== true) {
        setRetry(response.redirected || response.status === 401 || response.status === 409);
        throw new Error(result?.error || "Couldn’t confirm your agreement. Please try again.");
      }
      // Keep the exact destination, including a Slack link to a specific trophy.
      window.location.reload();
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Connection interrupted. Please try again.");
    }
  }

  return <main className="tr-room tr-before-entry">
    <section className="tr-terms-entry" aria-labelledby="tr-entry-title">
      <div className="tr-terms-art" style={{ backgroundImage: "url(/trophy/" + season + ".webp)" }} aria-hidden />
      <div className="tr-label">Ramos James Law</div>
      <h1 id="tr-entry-title">Welcome to the Trophy Room</h1>
      <p>Review how you earn points, how corrections work and how to redeem rewards.</p>
      <TermsLink separate />
      {error && <p role="alert">{error}</p>}
      {retry ? <button type="button" className="tr-gold" onClick={() => window.location.reload()}>Reload</button> :
        <label className="tr-agreement">
          <input type="checkbox" checked={saving} disabled={saving} aria-describedby="tr-entry-note"
            onChange={event => { if (event.target.checked) void accept(); }} />
          {rewardsTerms.agreement}
        </label>}
      <p id="tr-entry-note" role="status">
        {saving ? <><LoaderCircle size={16} aria-hidden /> Saving your agreement…</> :
          !retry && <>Checking the box records your agreement as <b>{email}</b> and opens the Trophy Room.</>}
      </p>
      <Link href="/" prefetch={false} className="tr-entry-back"><ArrowLeft size={15} aria-hidden />Back to Case Tracker</Link>
    </section>
  </main>;
}
