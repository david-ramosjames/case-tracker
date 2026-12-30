import { ExpectedThisQuarterTable } from "@/components/performance/expected-this-quarter-table";
import { OverviewPeriodSelect } from "@/components/performance/overview-period-select";
import { SettledUndisbursedTable } from "@/components/performance/settled-undisbursed-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type ExpectedDisbursementQuarterCase,
  type QuarterlyFeeProjection,
  type SignedCasePacing,
  type SettledUndisbursedCase,
} from "@/lib/performance/pacing";

function money(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

function pct(n: number | null) {
  if (n == null) return "—";
  return `${Math.round(n * 100)}%`;
}

function sumFees(rows: Array<{ expectedAttorneyFees: number }>) {
  return rows.reduce((total, row) => total + row.expectedAttorneyFees, 0);
}

const BAR = {
  actual: "#2563eb", // blue
  pending: "#d97706", // amber — signed, not yet a case number
  settled: "#64748b", // slate — settled not disbursed
  unsettled: "#cbd5e1", // light slate — expected, not settled
  projected: "#9ca3af", // gray (signed pacing)
  goal: "#16a34a", // green
} as const;

export function OverviewView({
  signed,
  signedPending,
  feeProjection,
  settledUndisbursed,
  expectedThisQuarter,
  tablesFirmWide,
  agingTargetDays,
  agingWarnDays,
  quarterLabel,
  monthKey,
  monthLabel,
  monthComplete,
  quarterClosed,
  monthOptions,
  quarterOptions,
  quarterKey,
}: {
  signed: SignedCasePacing;
  signedPending: Array<{ id: string; name: string; signedOn: string }>;
  feeProjection: QuarterlyFeeProjection;
  settledUndisbursed: SettledUndisbursedCase[];
  expectedThisQuarter: ExpectedDisbursementQuarterCase[];
  tablesFirmWide: boolean;
  agingTargetDays: number;
  agingWarnDays: number;
  quarterLabel: string;
  monthKey: string;
  monthLabel: string;
  monthComplete: boolean;
  quarterClosed: boolean;
  monthOptions: Array<{ value: string; label: string }>;
  quarterOptions: Array<{ value: string; label: string }>;
  quarterKey: string;
}) {
  const settledUndisbursedTotal = sumFees(settledUndisbursed);
  const expectedThisQuarterTotal = sumFees(expectedThisQuarter);
  const signedProjected = signed.projectedMonthEnd ?? 0;
  const signedCasesCreated = Math.max(0, signed.signedMtd - signedPending.length);
  const tablesScopeLabel = tablesFirmWide ? "firm-wide" : "your cases";

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardDescription>Signed cases · firm-wide · {monthLabel}</CardDescription>
              <OverviewPeriodSelect
                label="Month"
                name="month"
                value={monthKey}
                options={monthOptions}
                month={monthKey}
                quarter={quarterKey}
              />
            </div>
            <CardTitle className="text-2xl text-navy-950">
              {monthComplete ? "Month result" : "Month-end pacing"} {pct(signed.projectedAttainment)}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              Variance {signed.variance != null ? signed.variance.toFixed(1) : "—"} vs goal
            </p>
          </CardHeader>
          <CardContent>
            <ComparisonBarChart
              bars={[
                {
                  label: "Actual",
                  value: signed.signedMtd,
                  color: BAR.actual,
                  format: "number",
                  segments: [
                    { label: "Cases", value: signedCasesCreated, color: BAR.actual },
                    { label: "TBD", value: signedPending.length, color: BAR.pending },
                  ],
                },
                { label: monthComplete ? "Result" : "Pacing", value: signedProjected, color: BAR.projected, format: "number" },
                { label: "Goal", value: signed.monthlyGoal, color: BAR.goal, format: "number" },
              ]}
            />
            {signedPending.length > 0 ? (
              <p className="mt-2 text-xs text-muted-foreground">
                TBD: {signedPending.map((row) => row.name).join(", ")}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <LegendSwatch color={BAR.actual} label="Already have a case" />
              <LegendSwatch color={BAR.pending} label="Signed, not yet a case number" />
            </div>
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Actual counts signed cases by signing date. Pacing uses the total.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardDescription>Attorney fees ({quarterLabel}) · firm-wide</CardDescription>
              <OverviewPeriodSelect
                label="Quarter"
                name="quarter"
                value={quarterKey}
                options={quarterOptions}
                month={monthKey}
                quarter={quarterKey}
              />
            </div>
            <CardTitle className="text-2xl text-navy-950">
              {quarterClosed ? "Attainment" : "Projected attainment"} {pct(feeProjection.attainment)}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {quarterClosed
                ? "Fees disbursed in this quarter, compared with that quarter's goal."
                : "Disbursed + settled planned this quarter (not yet disbursed) + unsettled expected this quarter. Same firm totals for every role — goal from Performance Settings, not individual /goals."}
            </p>
          </CardHeader>
          <CardContent>
            <ComparisonBarChart
              bars={[
                {
                  label: "Actual",
                  value: feeProjection.feesDisbursedInQuarter,
                  color: BAR.actual,
                  format: "money",
                },
                {
                  label: quarterClosed ? "Result" : "Projected",
                  value: feeProjection.projectedQuarterlyFees,
                  color: BAR.projected,
                  format: "money",
                  segments: [
                    {
                      label: "Actual",
                      value: feeProjection.feesDisbursedInQuarter,
                      color: BAR.actual,
                    },
                    {
                      label: "Settled not disbursed",
                      value: feeProjection.eligibleSettledUndisbursedFees,
                      color: BAR.settled,
                    },
                    {
                      label: "Expected unsettled",
                      value: feeProjection.unsettledExpectedFees,
                      color: BAR.unsettled,
                    },
                  ],
                },
                {
                  label: "Goal",
                  value: feeProjection.quarterlyGoal,
                  color: BAR.goal,
                  format: "money",
                },
              ]}
            />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <LegendSwatch color={BAR.actual} label="Actual" />
              <LegendSwatch color={BAR.settled} label="Settled not disbursed" />
              <LegendSwatch color={BAR.unsettled} label="Expected unsettled" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardDescription>Settled, not disbursed · {tablesScopeLabel}</CardDescription>
          <CardTitle className="text-2xl">{money(settledUndisbursedTotal)}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {settledUndisbursed.length} settlements · default sort: days (high → low) ·{" "}
            {agingTargetDays}-day operating target
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <SettledUndisbursedTable
            rows={settledUndisbursed}
            agingTargetDays={agingTargetDays}
            agingWarnDays={agingWarnDays}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardDescription>
            Expected disbursement ({quarterLabel}) · {tablesScopeLabel}
          </CardDescription>
          <CardTitle className="text-2xl">{money(expectedThisQuarterTotal)}</CardTitle>
          <p className="text-sm text-muted-foreground">
            {expectedThisQuarter.length} unsettled cases with Expected disbursement quarter = {quarterLabel}{" "}
            (settled outstanding is in the list above)
          </p>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <ExpectedThisQuarterTable rows={expectedThisQuarter} currentQuarterLabel={quarterLabel} />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-5 py-4 shadow-soft">
        <div>
          <p className="font-semibold text-navy-950">{monthLabel} signed cases</p>
          <p className="text-sm text-muted-foreground">
            CSV of the {signed.signedMtd} signed cases counted on this page
            {monthComplete ? "." : ", through today."}
          </p>
        </div>
        <a
          href={`/api/performance/signed-cases?month=${monthKey}`}
          className="inline-flex h-10 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-navy-800"
        >
          Download CSV
        </a>
      </div>
    </div>
  );
}

function LegendSwatch({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

function ComparisonBarChart({
  bars,
}: {
  bars: Array<{
    label: string;
    value: number;
    color: string;
    format: "money" | "number";
    segments?: Array<{ label: string; value: number; color: string }>;
  }>;
}) {
  const segmentText = (format: "money" | "number", value: number) =>
    format === "money" ? money(value) : Number.isInteger(value) ? String(value) : value.toFixed(1);
  const max = Math.max(...bars.map((b) => b.value), 1);
  const chartHeight = 140;

  return (
    <div className="flex h-[180px] items-end justify-around gap-4 px-2">
      {bars.map((bar) => {
        const height = Math.max(4, Math.round((bar.value / max) * chartHeight));
        const valueLabel =
          bar.format === "money"
            ? money(bar.value)
            : Number.isInteger(bar.value)
              ? String(bar.value)
              : bar.value.toFixed(1);
        const segments = (bar.segments ?? []).filter((segment) => segment.value > 0);
        const segmentTotal = segments.reduce((sum, segment) => sum + segment.value, 0);

        return (
          <div key={bar.label} className="flex w-full max-w-[6rem] flex-col items-center gap-1.5">
            <span className="text-xs font-semibold text-navy-950">{valueLabel}</span>
            {segments.length > 0 && segmentTotal > 0 ? (
              <div
                className="flex w-14 flex-col-reverse overflow-hidden rounded-t-sm"
                style={{ height }}
                title={segments
                  .map((segment) => `${segment.label}: ${segmentText(bar.format, segment.value)}`)
                  .join(" · ")}
              >
                {segments.map((segment) => {
                  const segmentHeight = Math.max(
                    2,
                    Math.round((segment.value / segmentTotal) * height),
                  );
                  return (
                    <div
                      key={segment.label}
                      style={{ height: segmentHeight, backgroundColor: segment.color }}
                      title={`${segment.label}: ${segmentText(bar.format, segment.value)}`}
                    />
                  );
                })}
              </div>
            ) : (
              <div
                className="w-14 rounded-t-sm"
                style={{ height, backgroundColor: bar.color }}
                title={`${bar.label}: ${valueLabel}`}
              />
            )}
            <span className="text-xs text-muted-foreground">{bar.label}</span>
          </div>
        );
      })}
    </div>
  );
}
