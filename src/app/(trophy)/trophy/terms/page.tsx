import { ArrowLeft } from "lucide-react";
import { TermsDocument } from "@/components/trophy/terms-document";

export const metadata = { title: "Rewards Program Terms & Conditions | RJL Trophy Room" };

export default function RewardsTermsPage() {
  return <article className="tr-terms">
    <a href="/trophy/store"><ArrowLeft size={16} aria-hidden />Points Store</a>
    <TermsDocument />
    <a href="/trophy/points">See how points work</a>
  </article>;
}
