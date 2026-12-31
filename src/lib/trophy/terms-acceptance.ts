import { createHash } from "node:crypto";
import type { SessionUser } from "@/lib/auth/types";
import { rewardsTerms } from "./rewards-terms";

// Bind the page to the account and exact copy it displayed. A stale tab must
// never record an agreement for a different person or a different document.
export function termsRevision(userId: string) {
  return createHash("sha256").update(JSON.stringify([userId, rewardsTerms])).digest("hex");
}

export function acceptanceRecord(user: SessionUser, input: unknown) {
  if (!input || typeof input !== "object" || !("accepted" in input) || input.accepted !== true) return;
  if (!("revision" in input) || input.revision !== termsRevision(user.id)) return;
  return {
    user_id: user.id, display_name: user.name, email: user.email,
    terms_version: rewardsTerms.version, terms_snapshot: rewardsTerms,
  };
}
