import { cache } from "react";
import { redirect } from "next/navigation";
import { buildViewerContext, filterRecordsForViewer } from "@/lib/auth/access";
import { getSessionUser } from "@/lib/auth/session";
import {
  getAttorneyGoals,
  getCases,
  getSettings,
  getUsers,
} from "@/lib/supabase/services";

/** Session, staff, and goals — no full case list. Use this on a single-case page. */
export async function loadViewerDirectory() {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");
  const [users, goals] = await Promise.all([getUsers(), getAttorneyGoals()]);
  return { sessionUser, users, goals };
}

/**
 * Deduped per request so layout badges + page data share one case load.
 * @param includeQuo Pass true for client-contact / needs-response Quo deep links.
 *   Off by default — firm-wide Quo enrichment is expensive and unused by
 *   Performance / nav badges / most list pages. Primitive arg keeps React.cache stable.
 *
 * Sign Flow is not joined live here: signature dates belong on
 * `case_tracker_entries.date_signed_override` (persisted by the morning cron).
 */
export const loadViewerCaseBundle = cache(async (includeQuo = false) => {
  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");
  const [allRecords, users, settings, goals] = await Promise.all([
    getCases({ includeQuo, includeSignFlow: false }),
    getUsers(),
    getSettings(),
    getAttorneyGoals(),
  ]);

  const viewer = buildViewerContext(sessionUser, users);
  const records = filterRecordsForViewer(allRecords, sessionUser, users, goals);

  return { sessionUser, records, allRecords, users, settings, goals, viewer };
});
