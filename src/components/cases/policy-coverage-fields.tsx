"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  buildPolicyCoverageChangePatch,
  buildPolicyCoverageConfirmPatch,
} from "@/lib/policy-coverage-actions";
import {
  isPolicyCoverageStatus,
  isPolicyCoverageValidationDue,
  POLICY_COVERAGE_OPTIONS,
  policyCoverageLabel,
  policyLimitsAmountLabel,
  policyLimitsAreReadOnly,
  type PolicyCoverageStatus,
  validatePolicyLimitsForCoverage,
} from "@/lib/policy-coverage";
import { type TrackerEntry, type TrackerUpdateInput } from "@/lib/types";
import { cn } from "@/lib/utils";

type Fields = "all" | "coverage" | "limits";

type Props = {
  tracker: TrackerEntry;
  actorContactId?: string | null;
  compact?: boolean;
  /** Which controls to render. Case table uses separate columns via coverage | limits. */
  fields?: Fields;
  onPatch: (patch: TrackerUpdateInput) => void | Promise<void>;
};

export function PolicyCoverageFields({
  tracker,
  actorContactId,
  compact,
  fields = "all",
  onPatch,
}: Props) {
  const status = tracker.policyCoverage;
  const readOnlyLimits = policyLimitsAreReadOnly(status);
  const amountLabel = policyLimitsAmountLabel(status);
  const due = isPolicyCoverageValidationDue(tracker);
  const limitsError = validatePolicyLimitsForCoverage(status, tracker.policyLimits);
  const showCoverage = fields === "all" || fields === "coverage";
  const showLimits = fields === "all" || fields === "limits";
  const [limitsDraft, setLimitsDraft] = useState(
    tracker.policyLimits == null ? "" : String(tracker.policyLimits),
  );

  useEffect(() => {
    setLimitsDraft(tracker.policyLimits == null ? "" : String(tracker.policyLimits));
  }, [tracker.policyLimits]);

  async function onCoverageChange(next: string) {
    if (!next) {
      await onPatch({
        policyCoverage: null,
        policyCoverageNeedsClassification: tracker.policyLimits != null,
        policyCoverageValidatedAt: null,
        policyCoverageValidatedBy: null,
        policyCoverageNextDueAt: null,
      });
      return;
    }
    if (!isPolicyCoverageStatus(next)) return;
    await onPatch(
      buildPolicyCoverageChangePatch({
        status: next,
        current: tracker,
        actorContactId,
      }),
    );
  }

  async function onLimitsChange(value: number | null) {
    if (readOnlyLimits) return;
    await onPatch({ policyLimits: value });
  }

  async function confirmValidation() {
    if (!status) return;
    await onPatch(
      buildPolicyCoverageConfirmPatch({
        status,
        actorContactId,
        notes: tracker.policyVerificationNotes,
      }),
    );
  }

  const canConfirm = status === "pending" || status === "coverage_exists";

  const notices = (
    <>
      {tracker.policyCoverageNeedsClassification ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-950">
          Legacy policy amount on file — classify Policy Coverage (amount preserved).
        </p>
      ) : null}
      {due && canConfirm ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-950">
          Revalidation due
          {tracker.policyCoverageNextDueAt ? ` (since ${tracker.policyCoverageNextDueAt})` : ""}. Confirm or
          update coverage — viewing the case does not reset the clock.
        </p>
      ) : null}
    </>
  );

  const confirmControl = canConfirm ? (
    compact ? (
      <Button
        type="button"
        size="icon"
        variant="outline"
        className={cn(
          "h-7 w-7 shrink-0",
          due && "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100",
        )}
        title="Confirm coverage still accurate"
        aria-label="Confirm coverage still accurate"
        onClick={() => void confirmValidation()}
      >
        <Check className="h-3.5 w-3.5" aria-hidden />
      </Button>
    ) : (
      <Button type="button" size="sm" variant="outline" onClick={() => void confirmValidation()}>
        Confirm coverage still accurate
      </Button>
    )
  ) : null;

  const meta = compact ? (
    <div className="flex flex-nowrap items-center gap-1.5 text-[11px] leading-tight text-muted-foreground">
      {tracker.policyCoverageValidatedAt ? (
        <span className="truncate" title={`Last validated ${tracker.policyCoverageValidatedAt.slice(0, 10)}`}>
          {tracker.policyCoverageValidatedAt.slice(0, 10)}
        </span>
      ) : null}
      {tracker.policyCoverageNextDueAt ? (
        <span className="truncate" title={`Next due ${tracker.policyCoverageNextDueAt}`}>
          → {tracker.policyCoverageNextDueAt}
        </span>
      ) : null}
      {due ? (
        <span className="shrink-0 font-medium text-amber-800" title="Revalidation due">
          Due
        </span>
      ) : null}
      {tracker.policyCoverageNeedsClassification ? (
        <span className="shrink-0 font-medium text-amber-800" title="Classify Policy Coverage">
          Classify
        </span>
      ) : null}
    </div>
  ) : (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span>
        Status: <strong className="text-navy-950">{policyCoverageLabel(status)}</strong>
      </span>
      {tracker.policyCoverageValidatedAt ? (
        <span>Last validated {tracker.policyCoverageValidatedAt.slice(0, 10)}</span>
      ) : null}
      {tracker.policyCoverageNextDueAt ? <span>Next due {tracker.policyCoverageNextDueAt}</span> : null}
      {confirmControl}
    </div>
  );

  const coverageSelect = (
    <Select value={status ?? ""} onChange={(event) => void onCoverageChange(event.target.value)}>
      <option value="">Select coverage…</option>
      {POLICY_COVERAGE_OPTIONS.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </Select>
  );

  return (
    <div className={compact ? "space-y-1" : "space-y-3"}>
      {showCoverage && !compact ? notices : null}

      {showCoverage ? (
        compact ? (
          <div className="flex items-center gap-1.5">
            <div className="min-w-0 flex-1">{coverageSelect}</div>
            {confirmControl}
          </div>
        ) : (
          <label className="block space-y-1 text-sm">
            {fields === "all" ? <span className="font-medium">Policy Coverage</span> : null}
            {coverageSelect}
          </label>
        )
      ) : null}

      {showLimits ? (
        <label className="block space-y-1 text-sm">
          {fields === "all" ? <span className="font-medium">Policy Limits ($)</span> : null}
          <Input
            inputMode="decimal"
            value={limitsDraft}
            disabled={readOnlyLimits || !status}
            onChange={(event) => setLimitsDraft(event.target.value)}
            onBlur={() => {
              const trimmed = limitsDraft.trim();
              if (!trimmed) {
                void onLimitsChange(null);
                return;
              }
              const parsed = Number(trimmed.replace(/,/g, ""));
              if (Number.isFinite(parsed)) void onLimitsChange(parsed);
              else setLimitsDraft(tracker.policyLimits == null ? "" : String(tracker.policyLimits));
            }}
          />
          {amountLabel ? <span className="block text-xs text-muted-foreground">{amountLabel}</span> : null}
          {limitsError ? <span className="block text-xs text-rose-700">{limitsError}</span> : null}
        </label>
      ) : null}

      {fields === "all" && !compact ? (
        <label className="block space-y-1 text-sm">
          <span className="font-medium">Verification notes (optional)</span>
          <Input
            value={tracker.policyVerificationNotes ?? ""}
            placeholder="Declarations page, affidavit, carrier email…"
            onChange={(event) =>
              void onPatch({ policyVerificationNotes: event.target.value || null })
            }
          />
        </label>
      ) : null}

      {showCoverage ? meta : null}
    </div>
  );
}

export type { PolicyCoverageStatus };
