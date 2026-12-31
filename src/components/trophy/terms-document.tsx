import { ScrollText } from "lucide-react";
import { rewardsTerms } from "@/lib/trophy/rewards-terms";
import "./terms-document.css";

export function TermsDocument() {
  return <>
    <header>
      <div className="tr-label"><ScrollText size={18} aria-hidden />Ramos James Law</div>
      <h1>Rewards Program Terms &amp; Conditions</h1>
    </header>
    <ol>{rewardsTerms.sections.map(({ title, text }) =>
      <li key={title}><h2>{title}</h2><p>{text}</p></li>)}</ol>
  </>;
}
