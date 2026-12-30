import { ArrowLeft, ScrollText } from "lucide-react";
import { rewardsTerms } from "@/lib/trophy/rewards-terms";
import "./terms.css";

export const metadata = { title: "Rewards Program Terms & Conditions | RJL Trophy Room" };

export default function RewardsTermsPage() {
  return <article className="tr-terms">
    <a href="/trophy/store"><ArrowLeft size={16} aria-hidden />Points Store</a>
    <header>
      <div className="tr-label"><ScrollText size={18} aria-hidden />Ramos James Law · {rewardsTerms.version}</div>
      <h1>Rewards Program Terms &amp; Conditions</h1>
      <strong>{rewardsTerms.status}</strong>
      <p>{rewardsTerms.introduction}</p>
    </header>
    <ol>{rewardsTerms.sections.map(({ title, text }) =>
      <li key={title}><h2>{title}</h2><p>{text}</p></li>)}</ol>
    <a href="/trophy/points">See how points work</a>
  </article>;
}
