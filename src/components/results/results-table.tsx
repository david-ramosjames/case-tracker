"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  Loader2,
} from "lucide-react";
import { CaseNumberLink } from "@/components/cases/case-number-link";
import { deriveCaseStatusFromTracker } from "@/lib/case-status";
import { type ViewerContext } from "@/lib/auth/access";
import { compareCaseNumbers } from "@/lib/csv/parse";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { HeaderFilter, HeaderMultiFilter } from "@/components/ui/header-filter";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  applyDerivedSettlementResult,
  coerceReductionsStatus,
  REDUCTIONS_MANUAL_STATUS_OPTIONS,
  CHECK_STATUS_OPTIONS,
  CLOSING_STATUS_OPTIONS,
  DISBURSED_STATUS_OPTIONS,
  RELEASE_STATUS_OPTIONS,
  getTargetPeriodOptions,
  getTargetPeriodSelectOptions,
  toStandardTargetPeriodLabel,
} from "@/lib/case-options";
import {
  getCommissionYearResultAmounts,
  isResultsTabCase,
} from "@/lib/results-commission-year";
import { daysBetweenYmd } from "@/lib/performance/pacing";
import { asYmdPrefix, chicagoTodayYmd } from "@/lib/performance/weeks";
import {
  getCaseTotalAmounts,
  recordHasMultipleDisbursementParties,
  recordIsFullySettled,
} from "@/lib/results-period";
import {
  DISBURSEMENT_PLAN_OPTIONS,
  daysSinceSettlementClass,
  disbursementPlanClass,
  coerceDisbursementPlan,
  workflowSelectClass,
} from "@/lib/results-workflow-ui";
import {
  type AppUser,
  type AttorneyGoal,
  type CaseRecord,
  type CaseTrackerSettings,
  type CaseStatus,
  type CheckStatus,
  type ClosingStatus,
  type DisbursedStatus,
  type DisbursementPlan,
  type ReductionsStatus,
  type ReleaseStatus,
  type SettlementResult,
  type TrackerEntry,
} from "@/lib/types";
import { cn, formatCurrency } from "@/lib/utils";
import { createSyncedHorizontalScroll } from "@/lib/ui/synced-horizontal-scroll";
import { useEffect, useMemo, useRef, useState } from "react";

type SortKey =
  | "caseNumber"
  | "clientName"
  | "settlementDate"
  | "daysSinceSettlement"
  | "settlementAmount"
  | "attorneyFees";
type SortDirection = "asc" | "desc";
type RowSaveStatus = "saving" | "saved";
type FullySettledFilter = "all" | "yes" | "no";

function daysSinceSettlement(record: CaseRecord, asOfYmd = chicagoTodayYmd()) {
  const settlementYmd = asYmdPrefix(record.tracker.result.settlementDate);
  if (!settlementYmd) return null;
  return Math.max(0, daysBetweenYmd(settlementYmd, asOfYmd));
}

type ResultPersistPatch = {
  result?: SettlementResult;
  trackerFields?: {
    targetResolutionQuarter?: string | null;
    targetResolutionQuarterValidatedAt?: string | null;
  };
};

const SAVED_INDICATOR_MS = 2500;

function isRowPinnedBySaveFeedback(caseId: string, rowSaveStatus: Record<string, RowSaveStatus>) {
  const status = rowSaveStatus[caseId];
  return status === "saving" || status === "saved";
}

function buildNextResultRecord(
  record: CaseRecord,
  goals: AttorneyGoal[],
  updater: (result: SettlementResult) => SettlementResult,
): CaseRecord | null {
  const result = applyDerivedSettlementResult(updater(record.tracker.result), record.tracker, {
    skipDisbursementAggregation: true,
  });
  const nextRecord: CaseRecord = {
    ...record,
    tracker: {
      ...record.tracker,
      result,
    },
  };
  if (!isResultsTabCase(nextRecord, goals)) return null;
  return nextRecord;
}

export function ResultsTable({
  records,
  goals,
  users,
  settings: _settings,
  viewer,
  initialDisbursed = "all",
}: {
  records: CaseRecord[];
  goals: AttorneyGoal[];
  users: AppUser[];
  settings: CaseTrackerSettings;
  viewer: ViewerContext;
  initialDisbursed?: string;
}) {
  const [workingRecords, setWorkingRecords] = useState(() =>
    records.filter((record) => isResultsTabCase(record, goals)),
  );
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [rowSaveErrors, setRowSaveErrors] = useState<Record<string, string>>({});
  const [rowSaveStatus, setRowSaveStatus] = useState<Record<string, RowSaveStatus>>({});
  const pendingPatchesRef = useRef(new Map<string, ResultPersistPatch>());
  const preEditSnapshotsRef = useRef(new Map<string, CaseRecord>());
  const persistChainRef = useRef(new Map<string, Promise<void>>());
  const savedIndicatorTimersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const recordsRef = useRef(workingRecords);
  const recordsVersion = useMemo(
    () => records.map((record) => `${record.shared.id}:${record.tracker.updatedAt}:${record.tracker.result.disbursedStatus}`).join("|"),
    [records],
  );
  const [search, setSearch] = useState("");
  const [caseStatus, setCaseStatus] = useState<"all" | CaseStatus>("Active");
  const [attorneyIds, setAttorneyIds] = useState<string[]>([]);
  const [release, setRelease] = useState("all");
  const [closing, setClosing] = useState("all");
  const [check, setCheck] = useState("all");
  const [disbursed, setDisbursed] = useState(initialDisbursed);
  const [reductions, setReductions] = useState("all");
  const [plan, setPlan] = useState("all");
  const [quarter, setQuarter] = useState("all");
  const [fullySettled, setFullySettled] = useState<FullySettledFilter>("yes");
  const [sortKey, setSortKey] = useState<SortKey>("daysSinceSettlement");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [showSettlementDate, setShowSettlementDate] = useState(false);
  const [showResultQuarter, setShowResultQuarter] = useState(false);
  const [showDisburseDate, setShowDisburseDate] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const topScrollRef = useRef<HTMLDivElement>(null);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const tableRef = useRef<HTMLTableElement>(null);
  const [scrollWidth, setScrollWidth] = useState(2832);
  const syncScroll = useMemo(() => createSyncedHorizontalScroll(), []);
  const todayYmd = useMemo(() => chicagoTodayYmd(), []);

  useEffect(() => {
    setDisbursed(initialDisbursed);
  }, [initialDisbursed]);

  const attorneys = users.filter((user) => user.role === "attorney");
  const quarters = Array.from(new Set([...getTargetPeriodOptions(), ...workingRecords.map((record) => record.tracker.result.resultQuarter).filter(Boolean)]));

  const activeFilterCount = [
    caseStatus !== "Active",
    viewer.canViewAllCases && attorneyIds.length > 0,
    release,
    closing,
    check,
    disbursed,
    reductions,
    plan,
    quarter,
    fullySettled !== "yes",
  ].filter((value) => value !== "all" && value !== false).length;

  const filteredRecords = useMemo(() => {
    const normalizedSearch = search.toLowerCase();

    return workingRecords
      .filter((record) => isResultsTabCase(record, goals))
      .filter((record) => {
        const result = record.tracker.result;
        const matchesSearch =
          record.shared.caseNumber.toLowerCase().includes(normalizedSearch) ||
          record.shared.clientName.toLowerCase().includes(normalizedSearch);

        if (!matchesSearch) return false;
        const status = deriveCaseStatusFromTracker(record.tracker.caseStage, record.tracker.result);
        if (caseStatus !== "all" && status !== caseStatus) return false;
        if (attorneyIds.length > 0) {
          const attorneyKey = record.shared.attorneyId || "unassigned-attorney";
          if (!attorneyIds.includes(attorneyKey)) return false;
        }
        const pinRow = isRowPinnedBySaveFeedback(record.shared.id, rowSaveStatus);
        if (release !== "all" && result.releaseStatus !== release && !pinRow) return false;
        if (closing !== "all" && result.closingStatus !== closing && !pinRow) return false;
        if (check !== "all" && result.checkStatus !== check && !pinRow) return false;
        if (disbursed !== "all" && result.disbursedStatus !== disbursed && !pinRow) return false;
        if (reductions !== "all" && coerceReductionsStatus(result.reductionsStatus) !== reductions && !pinRow) return false;
        if (plan !== "all" && coerceDisbursementPlan(result.disbursementPlan) !== plan && !pinRow) return false;
        if (quarter !== "all" && result.resultQuarter !== quarter && !pinRow) return false;
        if (fullySettled !== "all") {
          const isFull = recordIsFullySettled(record);
          if (fullySettled === "yes" && !isFull && !pinRow) return false;
          if (fullySettled === "no" && isFull && !pinRow) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const dir = sortDirection === "asc" ? 1 : -1;
        const tieBreak = () => compareCaseNumbers(a.shared.caseNumber, b.shared.caseNumber);

        if (sortKey === "caseNumber") {
          return dir * compareCaseNumbers(a.shared.caseNumber, b.shared.caseNumber);
        }

        if (sortKey === "clientName") {
          const cmp = a.shared.clientName.localeCompare(b.shared.clientName);
          return cmp !== 0 ? dir * cmp : tieBreak();
        }

        if (sortKey === "settlementDate") {
          const aTime = a.tracker.result.settlementDate ? new Date(a.tracker.result.settlementDate).getTime() : 0;
          const bTime = b.tracker.result.settlementDate ? new Date(b.tracker.result.settlementDate).getTime() : 0;
          const cmp = aTime - bTime;
          return cmp !== 0 ? dir * cmp : tieBreak();
        }

        if (sortKey === "daysSinceSettlement") {
          const aDays = daysSinceSettlement(a, todayYmd) ?? -1;
          const bDays = daysSinceSettlement(b, todayYmd) ?? -1;
          const cmp = aDays - bDays;
          return cmp !== 0 ? dir * cmp : tieBreak();
        }

        if (sortKey === "settlementAmount") {
          const aValue = getCommissionYearResultAmounts(a, goals).settlementAmount;
          const bValue = getCommissionYearResultAmounts(b, goals).settlementAmount;
          const cmp = aValue - bValue;
          return cmp !== 0 ? dir * cmp : tieBreak();
        }

        const aFees = getCommissionYearResultAmounts(a, goals).attorneyFees;
        const bFees = getCommissionYearResultAmounts(b, goals).attorneyFees;
        const cmp = aFees - bFees;
        return cmp !== 0 ? dir * cmp : tieBreak();
      });
  }, [
    attorneyIds,
    caseStatus,
    check,
    closing,
    disbursed,
    fullySettled,
    goals,
    plan,
    quarter,
    reductions,
    release,
    rowSaveStatus,
    search,
    sortDirection,
    sortKey,
    todayYmd,
    workingRecords,
  ]);

  useEffect(() => {
    recordsRef.current = workingRecords;
  }, [workingRecords]);

  useEffect(() => {
    setWorkingRecords((current) => {
      const pendingCaseIds = new Set(pendingPatchesRef.current.keys());
      const currentById = new Map(current.map((record) => [record.shared.id, record]));
      return records
        .filter((record) => isResultsTabCase(record, goals))
        .map((record) => {
          if (pendingCaseIds.has(record.shared.id)) {
            return currentById.get(record.shared.id) ?? record;
          }
          const currentRecord = currentById.get(record.shared.id);
          if (currentRecord && currentRecord.tracker.updatedAt > record.tracker.updatedAt) {
            return currentRecord;
          }
          return record;
        });
    });
  }, [goals, recordsVersion]);

  useEffect(() => {
    function updateScrollWidth() {
      setScrollWidth(tableRef.current?.scrollWidth ?? 2832);
    }

    updateScrollWidth();
    window.addEventListener("resize", updateScrollWidth);
    return () => window.removeEventListener("resize", updateScrollWidth);
  }, [filteredRecords.length]);

  function clearFilters() {
    setCaseStatus("Active");
    setAttorneyIds([]);
    setRelease("all");
    setClosing("all");
    setCheck("all");
    setDisbursed("all");
    setReductions("all");
    setPlan("all");
    setQuarter("all");
    setFullySettled("yes");
  }

  function requestSort(nextKey: SortKey) {
    if (nextKey === sortKey) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(nextKey);
    setSortDirection(nextKey === "clientName" ? "asc" : "desc");
  }

  function markRowSaving(caseId: string) {
    const existing = savedIndicatorTimersRef.current.get(caseId);
    if (existing) {
      clearTimeout(existing);
      savedIndicatorTimersRef.current.delete(caseId);
    }
    setRowSaveStatus((current) => ({ ...current, [caseId]: "saving" }));
  }

  function markRowSaved(caseId: string) {
    setRowSaveStatus((current) => ({ ...current, [caseId]: "saved" }));
    const existing = savedIndicatorTimersRef.current.get(caseId);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      savedIndicatorTimersRef.current.delete(caseId);
      setRowSaveStatus((current) => {
        if (current[caseId] !== "saved") return current;
        const next = { ...current };
        delete next[caseId];
        return next;
      });
    }, SAVED_INDICATOR_MS);
    savedIndicatorTimersRef.current.set(caseId, timer);
  }

  function clearRowSaveStatus(caseId: string) {
    const existing = savedIndicatorTimersRef.current.get(caseId);
    if (existing) {
      clearTimeout(existing);
      savedIndicatorTimersRef.current.delete(caseId);
    }
    setRowSaveStatus((current) => {
      if (!current[caseId]) return current;
      const next = { ...current };
      delete next[caseId];
      return next;
    });
  }

  function ensurePreEditSnapshot(caseId: string) {
    if (preEditSnapshotsRef.current.has(caseId)) return;
    const record = recordsRef.current.find((entry) => entry.shared.id === caseId);
    if (record) preEditSnapshotsRef.current.set(caseId, structuredClone(record));
  }

  function mergePersistPatch(caseId: string, patch: ResultPersistPatch) {
    const existing = pendingPatchesRef.current.get(caseId) ?? {};
    pendingPatchesRef.current.set(caseId, {
      result: patch.result ?? existing.result,
      trackerFields: { ...existing.trackerFields, ...patch.trackerFields },
    });
  }

  function queuePersist(caseId: string, patch: ResultPersistPatch) {
    ensurePreEditSnapshot(caseId);
    mergePersistPatch(caseId, patch);
    markRowSaving(caseId);
    setRowSaveErrors((current) => {
      if (!current[caseId]) return current;
      const next = { ...current };
      delete next[caseId];
      return next;
    });
    const prior = persistChainRef.current.get(caseId) ?? Promise.resolve();
    const next = prior.then(() => flushPersist(caseId));
    persistChainRef.current.set(caseId, next);
  }

  async function flushPersist(caseId: string) {
    while (true) {
      const patch = pendingPatchesRef.current.get(caseId);
      if (!patch) return;

      const trackerPayload = {
        ...(patch.result ? { result: patch.result } : {}),
        ...(patch.trackerFields ?? {}),
      };
      if (Object.keys(trackerPayload).length === 0) {
        pendingPatchesRef.current.delete(caseId);
        return;
      }

      pendingPatchesRef.current.delete(caseId);
      const snapshotBefore =
        preEditSnapshotsRef.current.get(caseId) ?? recordsRef.current.find((record) => record.shared.id === caseId);
      if (!snapshotBefore) continue;

      setSaveMessage(null);

      try {
        const response = await fetch(`/api/tracker/${caseId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tracker: trackerPayload,
            changeInput: trackerPayload,
            markReviewed: true,
          }),
        });

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? "Unable to save result update.");
        }

        const body = (await response.json()) as { tracker?: TrackerEntry };
        // Don't clobber newer local edits that queued while this request was in flight.
        if (body.tracker && !pendingPatchesRef.current.has(caseId)) {
          setWorkingRecords((current) =>
            current.map((record) =>
              record.shared.id === caseId ? { ...record, tracker: body.tracker! } : record,
            ),
          );
        }

        if (!pendingPatchesRef.current.has(caseId)) {
          preEditSnapshotsRef.current.delete(caseId);
          markRowSaved(caseId);
        }
      } catch (error) {
        clearRowSaveStatus(caseId);
        preEditSnapshotsRef.current.delete(caseId);
        const message = error instanceof Error ? error.message : "Unable to save result update.";
        if (snapshotBefore) {
          setWorkingRecords((current) =>
            current.map((record) => (record.shared.id === caseId ? snapshotBefore : record)),
          );
        }
        setSaveMessage(message);
        setRowSaveErrors((current) => ({ ...current, [caseId]: message }));
      }
    }
  }

  function updateResult(recordId: string, updater: (result: SettlementResult) => SettlementResult) {
    const record = recordsRef.current.find((entry) => entry.shared.id === recordId);
    if (!record) return;

    const nextRecord = buildNextResultRecord(record, goals, updater);
    if (!nextRecord) {
      setWorkingRecords((current) => current.filter((entry) => entry.shared.id !== recordId));
      return;
    }

    setWorkingRecords((current) =>
      current.map((entry) => (entry.shared.id === recordId ? nextRecord : entry)),
    );
    queuePersist(recordId, { result: nextRecord.tracker.result });
  }

  function updateExpectedDisburseQuarter(recordId: string, value: string) {
    const record = recordsRef.current.find((entry) => entry.shared.id === recordId);
    if (!record) return;

    const now = new Date().toISOString();
    const nextQuarter = value.trim() || null;
    const nextRecord: CaseRecord = {
      ...record,
      tracker: {
        ...record.tracker,
        targetResolutionQuarter: nextQuarter,
        targetResolutionQuarterValidatedAt: now,
      },
    };

    setWorkingRecords((current) =>
      current.map((entry) => (entry.shared.id === recordId ? nextRecord : entry)),
    );
    queuePersist(recordId, {
      trackerFields: {
        targetResolutionQuarter: nextQuarter,
        targetResolutionQuarterValidatedAt: now,
      },
    });
  }

  function updateResultWorkflow<K extends "releaseStatus" | "closingStatus" | "checkStatus" | "disbursedStatus">(
    recordId: string,
    key: K,
    value: SettlementResult[K],
  ) {
    const now = new Date().toISOString();
    updateResult(recordId, (current) => {
      const result = { ...current, [key]: value };
      if (key === "releaseStatus") {
        result.releaseSignedAt =
          value === "Signed by Client" || value === "Returned" ? (result.releaseSignedAt ?? now) : null;
      }
      if (key === "closingStatus") result.closingSignedAt = value === "Signed" ? (result.closingSignedAt ?? now) : null;
      if (key === "checkStatus") result.checkDepositedAt = value === "Deposited" ? (result.checkDepositedAt ?? now) : null;
      if (key === "disbursedStatus") result.checkDisbursedAt = value === "Yes" ? (result.checkDisbursedAt ?? now) : null;
      return result;
    });
  }

  useEffect(() => {
    return () => {
      for (const timer of savedIndicatorTimersRef.current.values()) clearTimeout(timer);
      savedIndicatorTimersRef.current.clear();
    };
  }, []);

  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <Input className="sm:max-w-md" placeholder="Search results..." value={search} onChange={(event) => setSearch(event.target.value)} />
          {activeFilterCount > 0 ? (
            <Button variant="ghost" onClick={clearFilters}>
              Clear column filters
            </Button>
          ) : null}
          <p className="text-sm text-muted-foreground sm:ml-auto">
            Showing {filteredRecords.length} of {workingRecords.length} settled cases. Use column headers to filter; click labels to sort.
          </p>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Columns:</span>
          <ColumnToggle
            label="Settlement date"
            shown={showSettlementDate}
            onToggle={() => setShowSettlementDate((v) => !v)}
          />
          <ColumnToggle
            label="Result quarter"
            shown={showResultQuarter}
            onToggle={() => setShowResultQuarter((v) => !v)}
          />
          <ColumnToggle
            label="Disburse date"
            shown={showDisburseDate}
            onToggle={() => setShowDisburseDate((v) => !v)}
          />
          <ColumnToggle label="Actions" shown={showActions} onToggle={() => setShowActions((v) => !v)} />
        </div>
        {saveMessage ? <p className="mt-3 text-sm font-medium text-pink-600">{saveMessage}</p> : null}
        <p className="mt-3 text-xs text-muted-foreground">
          Changes save automatically. Days since settlement: green &lt;23, yellow 23–30, red &gt;30.
        </p>

        <div className="mt-4 rounded-lg border bg-white">
          <div className="border-b bg-muted/40 px-3 py-1.5">
            <div
              ref={topScrollRef}
              className="table-top-h-scroll"
              onScroll={(event) => syncScroll(event, tableScrollRef)}
            >
              <div style={{ width: scrollWidth, height: 1 }} aria-hidden />
            </div>
          </div>
          <div className="relative">
            <div className="pointer-events-none absolute right-0 top-0 z-30 h-full w-12 bg-gradient-to-l from-white to-transparent" />
            <div
              ref={tableScrollRef}
              className="table-main-scroll max-h-[calc(100dvh-12rem)] min-h-[36rem]"
              onScroll={(event) => syncScroll(event, topScrollRef)}
            >
          <Table ref={tableRef} className="min-w-[2832px] table-fixed">
            <TableHeader className="sticky top-0 z-20 bg-slate-50 shadow-sm">
              <TableRow>
                <TableHead className="sticky left-0 z-40 w-24 bg-slate-50 align-top shadow-[1px_0_0_0_hsl(var(--border))]">
                  <HeaderFilter
                    label="Open/Closed"
                    value={caseStatus}
                    onChange={(value) => setCaseStatus(value as "all" | CaseStatus)}
                    options={[
                      { value: "all", label: "All" },
                      { value: "Active", label: "Open" },
                      { value: "Closed", label: "Closed" },
                    ]}
                  />
                </TableHead>
                <SortableHead label="Case #" sortKey="caseNumber" active={sortKey} direction={sortDirection} onSort={requestSort} className="sticky left-24 z-40 w-28 bg-slate-50 shadow-[1px_0_0_0_hsl(var(--border))]" />
                <SortableHead label="Client" sortKey="clientName" active={sortKey} direction={sortDirection} onSort={requestSort} className="sticky left-[13rem] z-40 w-44 bg-slate-50 shadow-[1px_0_0_0_hsl(var(--border))]" />
                <TableHead className="w-40 align-top">
                  {viewer.canViewAllCases ? (
                    <HeaderMultiFilter
                      label="Attorney"
                      selected={attorneyIds}
                      onChange={setAttorneyIds}
                      options={[
                        { value: "unassigned-attorney", label: "Unassigned" },
                        ...attorneys.map((item) => ({ value: item.id, label: item.name })),
                      ]}
                    />
                  ) : (
                    <span className="text-xs font-semibold uppercase text-muted-foreground">Attorney</span>
                  )}
                </TableHead>
                <TableHead className="w-36">Paralegal</TableHead>
                {showSettlementDate ? (
                  <SortableHead label="Settlement Date" sortKey="settlementDate" active={sortKey} direction={sortDirection} onSort={requestSort} className="w-48" />
                ) : null}
                <SortableHead
                  label="Days since settlement"
                  sortKey="daysSinceSettlement"
                  active={sortKey}
                  direction={sortDirection}
                  onSort={requestSort}
                  className="w-28"
                />
                <TableHead className="w-28 align-top">
                  <HeaderFilter
                    label="Fully settled"
                    value={fullySettled}
                    onChange={(value) => setFullySettled(value as FullySettledFilter)}
                    options={[
                      { value: "all", label: "All" },
                      { value: "yes", label: "Yes" },
                      { value: "no", label: "No (partial)" },
                    ]}
                  />
                </TableHead>
                <SortableHead
                  label="Gross Settlement $"
                  sortKey="settlementAmount"
                  active={sortKey}
                  direction={sortDirection}
                  onSort={requestSort}
                  className="w-40"
                />
                <TableHead className="w-24">Fee Percent</TableHead>
                <SortableHead
                  label="RJL Fees"
                  sortKey="attorneyFees"
                  active={sortKey}
                  direction={sortDirection}
                  onSort={requestSort}
                  className="w-36"
                />
                <TableHead className="w-52 align-top">
                  <HeaderFilter
                    label="Release"
                    value={release}
                    onChange={setRelease}
                    options={[
                      { value: "all", label: "All" },
                      ...RELEASE_STATUS_OPTIONS.map((item) => ({ value: item, label: item })),
                    ]}
                  />
                </TableHead>
                <TableHead className="w-48 align-top">
                  <HeaderFilter
                    label="Reductions"
                    value={reductions}
                    onChange={setReductions}
                    options={[
                      { value: "all", label: "All" },
                      ...REDUCTIONS_MANUAL_STATUS_OPTIONS.map((item) => ({ value: item, label: item })),
                    ]}
                  />
                </TableHead>
                <TableHead className="w-40 align-top">
                  <HeaderFilter
                    label="Check"
                    value={check}
                    onChange={setCheck}
                    options={[
                      { value: "all", label: "All" },
                      ...CHECK_STATUS_OPTIONS.map((item) => ({ value: item, label: item })),
                    ]}
                  />
                </TableHead>
                <TableHead className="w-40 align-top">
                  <HeaderFilter
                    label="Closing"
                    value={closing}
                    onChange={setClosing}
                    options={[
                      { value: "all", label: "All" },
                      ...CLOSING_STATUS_OPTIONS.map((item) => ({ value: item, label: item })),
                    ]}
                  />
                </TableHead>
                <TableHead className="w-36 align-top">
                  <HeaderFilter
                    label="Plan"
                    value={plan}
                    onChange={setPlan}
                    options={[
                      { value: "all", label: "All" },
                      ...DISBURSEMENT_PLAN_OPTIONS.map((item) => ({ value: item, label: item })),
                    ]}
                  />
                </TableHead>
                <TableHead className="w-32 align-top">
                  <HeaderFilter
                    label="Disbursed"
                    value={disbursed}
                    onChange={setDisbursed}
                    options={[
                      { value: "all", label: "All" },
                      ...DISBURSED_STATUS_OPTIONS.map((item) => ({ value: item, label: item })),
                    ]}
                  />
                </TableHead>
                {showResultQuarter ? (
                  <TableHead className="w-36 align-top">
                    <HeaderFilter
                      label="Result quarter"
                      value={quarter}
                      onChange={setQuarter}
                      options={[
                        { value: "all", label: "All" },
                        ...quarters.map((item) => ({ value: item ?? "", label: item ?? "" })),
                      ]}
                    />
                  </TableHead>
                ) : null}
                {showDisburseDate ? <TableHead className="w-48">Disburse Date</TableHead> : null}
                <TableHead className="w-36">Exp. disburse Q</TableHead>
                <TableHead className="w-56">Status</TableHead>
                {showActions ? <TableHead className="w-28">Actions</TableHead> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRecords.map((record) => {
                const result = record.tracker.result;
                const saveStatus = rowSaveStatus[record.shared.id];
                const saveError = rowSaveErrors[record.shared.id];
                const commissionAmounts = getCommissionYearResultAmounts(record, goals);
                const caseTotals = getCaseTotalAmounts(record);
                const caseTotalSettlement = caseTotals.settlementAmount;
                const caseTotalFees = caseTotals.attorneyFees;
                const showCaseTotalHint =
                  commissionAmounts.settlementAmount !== caseTotalSettlement ||
                  commissionAmounts.attorneyFees !== caseTotalFees;
                const isMultiDisbursement = recordHasMultipleDisbursementParties(record);
                const fullySettledValue = recordIsFullySettled(record);
                const days = daysSinceSettlement(record, todayYmd);
                const plan = coerceDisbursementPlan(result.disbursementPlan);
                const reductionsValue = coerceReductionsStatus(result.reductionsStatus);

                return (
                  <TableRow key={record.shared.id}>
                    <TableCell className="sticky left-0 z-10 w-24 bg-white shadow-[1px_0_0_0_hsl(var(--border))]">
                      <ResultCaseStatusBadge record={record} />
                    </TableCell>
                    <TableCell className="sticky left-24 z-10 w-28 bg-white shadow-[1px_0_0_0_hsl(var(--border))]">
                      <CaseNumberLink caseId={record.shared.id} caseNumber={record.shared.caseNumber} openInNewTab />
                    </TableCell>
                    <TableCell className="sticky left-[13rem] z-10 w-44 bg-white font-medium text-navy-950 shadow-[1px_0_0_0_hsl(var(--border))]">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{record.shared.clientName}</span>
                        {isMultiDisbursement ? (
                          <Badge variant="outline" className="text-[10px]" title="Multiple disbursement parties — open case detail for per-party breakdown">
                            Multi
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="w-40 font-medium text-navy-950">{record.attorney.name}</TableCell>
                    <TableCell className="w-36">{record.paralegal.name}</TableCell>
                    {showSettlementDate ? (
                      <TableCell className="w-48">
                        <Input className="h-9 w-full text-xs" type="date" value={toDateInput(result.settlementDate)} onChange={(event) => updateResult(record.shared.id, (current) => ({ ...current, settlementDate: fromDateInput(event.target.value) }))} />
                      </TableCell>
                    ) : null}
                    <TableCell className={cn("w-28 tabular-nums", daysSinceSettlementClass(days))}>
                      {days == null ? "—" : days}
                    </TableCell>
                    <TableCell className="w-28">
                      <span
                        title={
                          fullySettledValue
                            ? "Every party has a settlement date (disbursement may still be open)"
                            : "Not every party is settled yet — or Full Settlement (column G) is still N"
                        }
                      >
                        {fullySettledValue ? "Yes" : "No"}
                      </span>
                    </TableCell>
                    <TableCell className="w-40">
                      <div className="space-y-0.5">
                        <p className="whitespace-nowrap font-medium text-navy-950">
                          {formatCurrency(commissionAmounts.settlementAmount)}
                        </p>
                        {showCaseTotalHint && caseTotalSettlement > 0 ? (
                          <p className="text-[10px] text-muted-foreground" title="Full case total">
                            Case total {formatCurrency(caseTotalSettlement)}
                          </p>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="w-24 whitespace-nowrap text-sm text-muted-foreground">
                      {commissionAmounts.feePercent != null
                        ? `${Math.round(commissionAmounts.feePercent * 100)}%`
                        : result.feePercent != null
                          ? `${Math.round(result.feePercent * 100)}%`
                          : "—"}
                    </TableCell>
                    <TableCell className="w-36">
                      <div className="space-y-0.5">
                        <p className="whitespace-nowrap font-medium text-navy-950">
                          {formatCurrency(commissionAmounts.attorneyFees)}
                        </p>
                        {showCaseTotalHint && caseTotalFees > 0 ? (
                          <p className="text-[10px] text-muted-foreground" title="Full case total">
                            Case total {formatCurrency(caseTotalFees)}
                          </p>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell className="w-52">
                      <InlineSelect
                        value={result.releaseStatus}
                        toneClass={workflowSelectClass(RELEASE_STATUS_OPTIONS, result.releaseStatus)}
                        onChange={(value) => updateResultWorkflow(record.shared.id, "releaseStatus", value as ReleaseStatus)}
                      >
                        {RELEASE_STATUS_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </InlineSelect>
                    </TableCell>
                    <TableCell className="w-48">
                      <InlineSelect
                        value={reductionsValue}
                        toneClass={workflowSelectClass(REDUCTIONS_MANUAL_STATUS_OPTIONS, reductionsValue)}
                        onChange={(value) =>
                          updateResult(record.shared.id, (current) => ({
                            ...current,
                            reductionsStatus: value as ReductionsStatus,
                          }))
                        }
                      >
                        {REDUCTIONS_MANUAL_STATUS_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </InlineSelect>
                    </TableCell>
                    <TableCell className="w-40">
                      <InlineSelect
                        value={result.checkStatus}
                        toneClass={workflowSelectClass(CHECK_STATUS_OPTIONS, result.checkStatus)}
                        onChange={(value) => updateResultWorkflow(record.shared.id, "checkStatus", value as CheckStatus)}
                      >
                        {CHECK_STATUS_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </InlineSelect>
                    </TableCell>
                    <TableCell className="w-40">
                      <InlineSelect
                        value={result.closingStatus}
                        toneClass={workflowSelectClass(CLOSING_STATUS_OPTIONS, result.closingStatus)}
                        onChange={(value) => updateResultWorkflow(record.shared.id, "closingStatus", value as ClosingStatus)}
                      >
                        {CLOSING_STATUS_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </InlineSelect>
                    </TableCell>
                    <TableCell className="w-36">
                      <InlineSelect
                        value={plan}
                        toneClass={disbursementPlanClass(plan)}
                        onChange={(value) =>
                          updateResult(record.shared.id, (current) => ({
                            ...current,
                            disbursementPlan: value as DisbursementPlan,
                          }))
                        }
                      >
                        {DISBURSEMENT_PLAN_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </InlineSelect>
                    </TableCell>
                    <TableCell className="w-32">
                      <InlineSelect
                        value={result.disbursedStatus}
                        toneClass={workflowSelectClass(DISBURSED_STATUS_OPTIONS, result.disbursedStatus)}
                        onChange={(value) => updateResultWorkflow(record.shared.id, "disbursedStatus", value as DisbursedStatus)}
                      >
                        {DISBURSED_STATUS_OPTIONS.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </InlineSelect>
                    </TableCell>
                    {showResultQuarter ? (
                      <TableCell className="w-36 whitespace-nowrap text-sm text-muted-foreground">
                        {result.resultQuarter ?? "—"}
                      </TableCell>
                    ) : null}
                    {showDisburseDate ? (
                      <TableCell className="w-48">
                        <Input className="h-9 w-full text-xs" type="date" value={toDateInput(result.disburseDate)} onChange={(event) => updateResult(record.shared.id, (current) => ({ ...current, disburseDate: fromDateInput(event.target.value) }))} />
                      </TableCell>
                    ) : null}
                    <TableCell className="w-36">
                      <InlineSelect
                        value={toStandardTargetPeriodLabel(record.tracker.targetResolutionQuarter) ?? ""}
                        onChange={(value) => updateExpectedDisburseQuarter(record.shared.id, value)}
                      >
                        <option value="">Not set</option>
                        {getTargetPeriodSelectOptions(record.tracker.targetResolutionQuarter).map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </InlineSelect>
                    </TableCell>
                    <TableCell className="w-56">
                      <InlineTextInput
                        value={result.disbursementStatusNote ?? ""}
                        placeholder="Meeting note…"
                        onCommit={(value) =>
                          updateResult(record.shared.id, (current) => ({
                            ...current,
                            disbursementStatusNote: value.trim() || null,
                          }))
                        }
                      />
                    </TableCell>
                    {showActions ? (
                      <TableCell className="w-28">
                        <div className="flex flex-col gap-1">
                          <div className="flex items-center gap-2">
                            {saveStatus === "saving" ? (
                              <span className="inline-flex w-5 shrink-0 justify-center" title="Saving…">
                                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
                                <span className="sr-only">Saving</span>
                              </span>
                            ) : saveStatus === "saved" ? (
                              <span className="inline-flex w-5 shrink-0 justify-center" title="Saved">
                                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden />
                                <span className="sr-only">Saved</span>
                              </span>
                            ) : (
                              <span className="w-5 shrink-0" aria-hidden />
                            )}
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/cases/${record.shared.id}`} target="_blank" rel="noopener noreferrer">
                                <Eye className="h-4 w-4" />
                                View
                              </Link>
                            </Button>
                          </div>
                          {saveError ? <p className="max-w-32 text-xs font-medium text-pink-600">{saveError}</p> : null}
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ResultCaseStatusBadge({ record }: { record: Pick<CaseRecord, "tracker"> }) {
  const status = deriveCaseStatusFromTracker(record.tracker.caseStage, record.tracker.result);
  const label = status === "Active" ? "Open" : "Closed";
  return <Badge variant={status === "Active" ? "success" : "secondary"}>{label}</Badge>;
}

function SortableHead({
  label,
  sortKey,
  active,
  direction,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  active: SortKey;
  direction: SortDirection;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const isActive = active === sortKey;
  const Icon = !isActive ? ArrowUpDown : direction === "asc" ? ArrowUp : ArrowDown;

  return (
    <TableHead className={cn("align-middle", className)}>
      <button
        type="button"
        className="inline-flex max-w-full items-center gap-1 whitespace-normal text-left text-xs font-semibold uppercase leading-tight text-muted-foreground"
        onClick={() => onSort(sortKey)}
      >
        {label}
        <Icon className={isActive ? "h-3.5 w-3.5 text-pink-500" : "h-3.5 w-3.5"} />
      </button>
    </TableHead>
  );
}

/** Local draft text field — commit on blur so keystrokes are not raced by autosave. */
function InlineTextInput({
  value,
  placeholder,
  onCommit,
}: {
  value: string;
  placeholder?: string;
  onCommit: (value: string) => void;
}) {
  const [isFocused, setIsFocused] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!isFocused) setDraft(value);
  }, [isFocused, value]);

  function commit() {
    const next = draft;
    setIsFocused(false);
    if (next === value) return;
    onCommit(next);
  }

  return (
    <Input
      className="h-9 w-full text-xs"
      value={draft}
      placeholder={placeholder}
      onChange={(event) => setDraft(event.target.value)}
      onFocus={() => setIsFocused(true)}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setDraft(value);
          setIsFocused(false);
          event.currentTarget.blur();
        }
      }}
    />
  );
}

function InlineSelect({
  value,
  onChange,
  children,
  toneClass,
}: {
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
  toneClass?: string;
}) {
  return (
    <Select
      className={cn("h-9 w-full min-w-0 truncate text-xs font-medium", toneClass)}
      title={value}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    >
      {children}
    </Select>
  );
}

function ColumnToggle({
  label,
  shown,
  onToggle,
}: {
  label: string;
  shown: boolean;
  onToggle: () => void;
}) {
  return (
    <Button type="button" size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={onToggle}>
      {shown ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      {label} {shown ? "(shown)" : "(hidden)"}
    </Button>
  );
}

function toDateInput(value: string | null) {
  if (!value) return "";
  return value.slice(0, 10);
}

function fromDateInput(value: string) {
  if (!value) return null;
  return new Date(`${value}T10:00:00.000Z`).toISOString();
}
