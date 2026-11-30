"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type HeaderFilterOption = { value: string; label: string };

export function HeaderFilter({
  label,
  value,
  onChange,
  options,
  className,
  ariaLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: HeaderFilterOption[];
  className?: string;
  ariaLabel?: string;
}) {
  const isActive = value !== "all";

  return (
    <div className={cn("relative flex min-w-0 flex-col gap-1", className)}>
      <span className={cn("text-[10px] font-semibold uppercase leading-none tracking-wide", isActive ? "text-pink-600" : "text-muted-foreground")}>
        {label}
      </span>
      <Select
        className={cn("h-8 min-w-0 px-2 py-0 text-xs", isActive && "border-pink-300 bg-pink-50/50")}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel ?? `Filter by ${label}`}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

export function HeaderMultiFilter({
  label,
  selected,
  onChange,
  options,
  className,
}: {
  label: string;
  selected: string[];
  onChange: (values: string[]) => void;
  options: HeaderFilterOption[];
  className?: string;
}) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  // Draft selection while open so checkbox clicks stay instant; commit on close.
  const [draft, setDraft] = useState<string[]>(selected);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const selectedKey = selected.join("\0");
  const draftKey = draft.join("\0");

  useEffect(() => {
    if (!open) setDraft(selected);
  }, [open, selectedKey, selected]);

  const display = open ? draft : selected;
  const isActive = display.length > 0;
  const summaryLabel = !isActive
    ? "All"
    : display.length === 1
      ? (options.find((option) => option.value === display[0])?.label ?? "1 selected")
      : `${display.length} selected`;

  function commitIfChanged(next: string[]) {
    const nextKey = next.join("\0");
    if (nextKey !== selectedKey) onChange(next);
  }

  function toggleValue(value: string, checked: boolean) {
    setDraft((current) => {
      const next = checked
        ? current.includes(value)
          ? current
          : [...current, value]
        : current.filter((item) => item !== value);
      draftRef.current = next;
      return next;
    });
  }

  function handleToggle(event: { currentTarget: HTMLDetailsElement }) {
    const nextOpen = event.currentTarget.open;
    if (!nextOpen && open) {
      commitIfChanged(draftRef.current);
    } else if (nextOpen && !open) {
      setDraft(selected);
      draftRef.current = selected;
    }
    setOpen(nextOpen);
  }

  // Close + commit when clicking outside (details alone only toggles on summary).
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const el = detailsRef.current;
      if (!el || el.contains(event.target as Node)) return;
      el.open = false;
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const panelId = useId();

  return (
    <div className={cn("relative flex min-w-0 flex-col gap-1", className)}>
      <span className={cn("text-[10px] font-semibold uppercase leading-none tracking-wide", isActive ? "text-pink-600" : "text-muted-foreground")}>
        {label}
      </span>
      <details ref={detailsRef} className="group" onToggle={handleToggle}>
        <summary
          className={cn(
            "flex h-8 cursor-pointer list-none items-center justify-between rounded-md border bg-white px-2 text-xs",
            isActive && "border-pink-300 bg-pink-50/50",
          )}
          aria-controls={panelId}
        >
          <span className="truncate">{summaryLabel}</span>
          <span className="ml-2 text-muted-foreground">▾</span>
        </summary>
        <div
          id={panelId}
          className="absolute left-0 top-full z-50 mt-1 max-h-56 min-w-[12rem] overflow-y-auto rounded-md border bg-white p-2 shadow-lg"
          onClick={(event) => event.stopPropagation()}
        >
          {options.map((option) => (
            <label key={option.value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-xs hover:bg-slate-50">
              <input
                type="checkbox"
                className="h-3.5 w-3.5"
                checked={draft.includes(option.value)}
                onChange={(event) => toggleValue(option.value, event.target.checked)}
              />
              <span className="truncate">{option.label}</span>
            </label>
          ))}
          <div className="mt-1 flex gap-1 border-t pt-1">
            <button
              type="button"
              className="flex-1 rounded px-2 py-1 text-left text-xs text-slate-600 hover:bg-slate-50"
              onClick={() => setDraft(options.map((option) => option.value))}
            >
              Select all
            </button>
            {draft.length > 0 || selected.length > 0 ? (
              <button
                type="button"
                className="flex-1 rounded px-2 py-1 text-left text-xs text-pink-600 hover:bg-pink-50"
                onClick={() => {
                  setDraft([]);
                  commitIfChanged([]);
                  if (detailsRef.current) detailsRef.current.open = false;
                  setOpen(false);
                }}
              >
                Clear
              </button>
            ) : null}
          </div>
          <button
            type="button"
            className="mt-1 w-full rounded bg-slate-900 px-2 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            onClick={() => {
              commitIfChanged(draft);
              if (detailsRef.current) detailsRef.current.open = false;
              setOpen(false);
            }}
          >
            Apply{draftKey !== selectedKey ? ` (${draft.length || "all"})` : ""}
          </button>
        </div>
      </details>
    </div>
  );
}
