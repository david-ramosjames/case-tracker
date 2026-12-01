"use client";

import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  DISENGAGEMENT_REASON_OPTIONS,
  type DisengagementReason,
} from "@/lib/disengagement";
import { cn } from "@/lib/utils";

export type DisengageConfirmResult = {
  reason: DisengagementReason;
  noticeConfirmed: true;
};

type Props = {
  open: boolean;
  caseNumber: string;
  clientName: string;
  onCancel: () => void;
  onConfirm: (result: DisengageConfirmResult) => void;
};

export function DisengageConfirmDialog({
  open,
  caseNumber,
  clientName,
  onCancel,
  onConfirm,
}: Props) {
  const titleId = useId();
  const [reason, setReason] = useState<DisengagementReason | "">("");
  const [noticeSent, setNoticeSent] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReason("");
    setNoticeSent(false);
  }, [open, caseNumber]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const canSubmit = Boolean(reason) && noticeSent;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-navy-950/40 p-4"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg rounded-xl border bg-white p-5 shadow-xl"
      >
        <h2 id={titleId} className="text-lg font-semibold text-navy-950">
          Disengage case #{caseNumber}?
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{clientName}</p>

        <div className="mt-4 space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-950">
            <p className="font-medium">Written notice must already be sent</p>
            <p className="mt-1 text-amber-900/90">
              Do not disengage until the client has been told in writing — email, text, or mail — that we are
              ending representation. Drafting a letter or saving a note is not enough; it has to have been{" "}
              <span className="font-semibold">actually sent</span>.
            </p>
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm hover:bg-slate-50">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4"
              checked={noticeSent}
              onChange={(event) => setNoticeSent(event.target.checked)}
            />
            <span>
              I confirm written disengagement communication has been <strong>sent</strong> to the client
              (not just drafted).
            </span>
          </label>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-navy-950" htmlFor={`${titleId}-reason`}>
              Disengagement reason
            </label>
            <Select
              id={`${titleId}-reason`}
              value={reason}
              onChange={(event) => setReason(event.target.value as DisengagementReason | "")}
            >
              <option value="">Select a reason…</option>
              {DISENGAGEMENT_REASON_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="pink"
            disabled={!canSubmit}
            className={cn(!canSubmit && "opacity-50")}
            onClick={() => {
              if (!reason || !noticeSent) return;
              onConfirm({ reason, noticeConfirmed: true });
            }}
          >
            Confirm disengage
          </Button>
        </div>
      </div>
    </div>
  );
}
