"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Compact table-header filter with checkboxes (pick several values at once).
 * The checkbox panel is portaled + fixed-positioned so scrolling table wrappers don't clip it.
 */
export function ColumnMultiFilter({
  label,
  options,
  selected,
  onChange,
  className,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (values: string[]) => void;
  className?: string;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; minWidth: number } | null>(null);
  const panelId = useId();

  function place() {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.bottom + 4, left: rect.left, minWidth: Math.max(rect.width, 176) });
  }

  useEffect(() => {
    if (!open) return;
    place();
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    function onScrollOrResize(event: Event) {
      // Scrolling inside the checkbox list must not close it.
      if (event.target instanceof Node && panelRef.current?.contains(event.target)) return;
      setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onScrollOrResize, true);
    window.addEventListener("resize", onScrollOrResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScrollOrResize, true);
      window.removeEventListener("resize", onScrollOrResize);
    };
  }, [open]);

  const isActive = selected.length > 0;
  const summary = !isActive ? "All" : selected.length === 1 ? selected[0] : `${selected.length} selected`;

  function toggle(value: string, checked: boolean) {
    onChange(checked ? [...selected.filter((v) => v !== value), value] : selected.filter((v) => v !== value));
  }

  return (
    <div className={cn("relative min-w-0", className)}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`Filter ${label}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        className={cn(
          "flex h-7 w-full min-w-0 items-center justify-between gap-1 rounded-md border border-input bg-white py-0 pl-1.5 pr-1 text-left text-[11px] font-normal normal-case tracking-normal",
          isActive ? "border-pink-300 bg-pink-50/60 text-navy-900" : "text-muted-foreground",
        )}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <span className="truncate">{summary}</span>
        <ChevronDown className="h-3 w-3 shrink-0 text-slate-500" aria-hidden />
      </button>
      {open && pos && typeof document !== "undefined"
        ? createPortal(
            <div
              ref={panelRef}
              id={panelId}
              role="listbox"
              aria-multiselectable="true"
              style={{ position: "fixed", top: pos.top, left: pos.left, minWidth: pos.minWidth }}
              className="z-[100] max-h-64 max-w-xs overflow-y-auto rounded-md border bg-white p-1.5 text-xs font-normal normal-case tracking-normal text-navy-900 shadow-lg"
            >
              {options.length === 0 ? (
                <p className="px-2 py-1.5 text-muted-foreground">No values</p>
              ) : (
                options.map((option) => (
                  <label
                    key={option}
                    className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 shrink-0"
                      checked={selected.includes(option)}
                      onChange={(event) => toggle(option, event.target.checked)}
                    />
                    <span className="truncate" title={option}>
                      {option.length > 48 ? `${option.slice(0, 45)}…` : option}
                    </span>
                  </label>
                ))
              )}
              {isActive ? (
                <button
                  type="button"
                  className="mt-1 w-full rounded border-t px-2 py-1.5 text-left text-xs text-pink-600 hover:bg-pink-50"
                  onClick={() => onChange([])}
                >
                  Clear
                </button>
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
