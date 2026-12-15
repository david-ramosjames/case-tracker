import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { litEventKindLabel } from "@/lib/performance/deliverable-categories";
import type { PersonWeekScorecard } from "@/lib/performance/person-scorecard";
import { DELIVERABLE_TYPE_LABELS, type PerformanceDeliverable } from "@/lib/performance/types";

const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function itemDescription(item: PerformanceDeliverable, metricKey: string) {
  const kind = metricKey === "lit_completed_combined"
    ? DELIVERABLE_TYPE_LABELS[item.deliverableType]
    : litEventKindLabel(item.hearingType);
  const parts = [
    kind,
    item.litPersonName,
    item.documentLabel,
    item.roundNumber != null ? "Round " + item.roundNumber : null,
    item.recipientLabel,
  ].map((value) => value?.trim()).filter(Boolean);
  return [...new Set(parts)].join(" · ") || item.identityLabel?.trim();
}

export function CompletedScorecardItems({
  card,
  personName,
  deliverables,
  nameById,
}: {
  card: PersonWeekScorecard;
  personName: string;
  deliverables: PerformanceDeliverable[];
  nameById?: Record<string, string>;
}) {
  const byId = useMemo(() => new Map(deliverables.map((item) => [item.id, item])), [deliverables]);
  const items = card.countedItems ?? [];
  const rows = card.rows.flatMap((metric) =>
    items.filter((entry) => entry.metricKey === metric.key).flatMap((entry) => {
      const item = byId.get(entry.id);
      if (!item?.completedAt) return [];
      const owner = card.role === "attorney" ? item.attorneyUserId : item.assigneeUserId;
      return [{ item, metric, owner, credit: entry.credit, day: item.completedAt.slice(0, 10) }];
    }).sort((a, b) => a.day.localeCompare(b.day)),
  );
  const credits = rows.reduce((sum, row) => sum + row.credit, 0);
  const imported = card.hasImportedActuals;
  return (
    <details className="group min-w-0 rounded-lg border bg-card shadow-soft">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-lg px-5 py-4 hover:bg-muted/50 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" />
        <span className="flex flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span className="font-semibold text-navy-950">
            Completed items{!imported && " (" + rows.length + ")"}
          </span>
          <span className="text-sm text-muted-foreground">{personName} · {card.weekLabel}</span>
        </span>
      </summary>
      {imported && (
        <p className="px-5 pb-4 text-sm text-muted-foreground">
          {rows.length ? "Only itemized work is shown. " : ""}
          {rows.length ? "Some scores" : "Scores"} for this week were imported as totals without individual case records.
        </p>
      )}
      {items.length > rows.length && (
        <p className="px-5 pb-4 text-sm text-muted-foreground">Some counted records are unavailable.</p>
      )}
      {!imported && !items.length && (
        <p className="px-5 pb-4 text-sm text-muted-foreground">No completed items counted toward performance this week.</p>
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto border-t">
          <Table className="max-md:[&_td]:px-2 max-md:[&_th]:px-2" aria-label={"Completed items for " + personName + " · " + card.weekLabel}>
            <TableHeader className="bg-slate-50">
              <TableRow>
                <TableHead>Metric and work</TableHead>
                <TableHead>Case</TableHead>
                <TableHead className="hidden md:table-cell">Client</TableHead>
                {nameById && <TableHead>{card.role === "attorney" ? "Attorney" : "Paralegal"}</TableHead>}
                <TableHead><span className="md:hidden">Date</span><span className="hidden md:inline">Completed</span></TableHead>
                <TableHead className="text-right">Credit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ item, day, credit, metric, owner }) => {
                const description = itemDescription(item, metric.key);
                return (
                  <TableRow key={item.id}>
                    <TableCell className="max-w-md break-words">
                      <div className="font-medium">{metric.label}</div>
                      {description && <div className="text-sm text-muted-foreground">{description}</div>}
                    </TableCell>
                    <TableCell>
                      {item.caseId ? (
                        <Link prefetch={false} className="font-medium text-pink-700 hover:underline" href={"/cases/" + item.caseId}>
                          {item.caseNumber || "View case"}
                        </Link>
                      ) : item.caseNumber || "—"}
                      <div className="md:hidden">{item.clientNameSnapshot}</div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{item.clientNameSnapshot || "—"}</TableCell>
                    {nameById && <TableCell>{owner ? nameById[owner] || "—" : "—"}</TableCell>}
                    <TableCell className="whitespace-nowrap"><time dateTime={day}>{monthDay.format(new Date(day))}</time></TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{credit}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          {credits > rows.length && (
            <p className="border-t px-5 py-3 text-sm text-muted-foreground">
              {credits} credits across {rows.length} {rows.length === 1 ? "item" : "items"}. Settlements and disbursements count once per client.
            </p>
          )}
        </div>
      )}
    </details>
  );
}
