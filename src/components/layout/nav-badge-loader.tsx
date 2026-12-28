import { SetNavBadges } from "@/components/layout/nav-badge-state";
import { canViewAllNeedsResponse } from "@/lib/auth/access";
import { getDashboardNavMetrics, toNavBadges } from "@/lib/dashboard/nav-metrics";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";
import { type NavBadges } from "@/lib/navigation/nav-config";

export async function NavBadgeLoader() {
  let badges: NavBadges = {};
  try {
    const { records, viewer } = await loadViewerCaseBundle();
    const metrics = await getDashboardNavMetrics(records, {
      needsResponseFirmwide: canViewAllNeedsResponse(viewer),
    });
    badges = toNavBadges(metrics);
  } catch {
    badges = {};
  }
  return <SetNavBadges badges={badges} />;
}
