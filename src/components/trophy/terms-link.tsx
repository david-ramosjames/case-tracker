import { ExternalLink, ScrollText } from "lucide-react";

// Keep a pending redemption and its request ID intact while reading the draft.
export function TermsLink({ separate = false }: { separate?: boolean }) {
  return <a className="tr-terms-link" href="/trophy/terms" target={separate ? "_blank" : undefined}
    rel={separate ? "noopener noreferrer" : undefined}>
    <ScrollText size={16} aria-hidden />Rewards Program Terms &amp; Conditions
    {separate && <><ExternalLink size={14} aria-hidden /><span className="sr-only"> (opens in a new tab)</span></>}
  </a>;
}
