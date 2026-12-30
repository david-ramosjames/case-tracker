"use client";

import { useRouter } from "next/navigation";

export function OverviewPeriodSelect({
  label,
  name,
  value,
  options,
  month,
  quarter,
}: {
  label: string;
  name: "month" | "quarter";
  value: string;
  options: Array<{ value: string; label: string }>;
  month: string;
  quarter: string;
}) {
  const router = useRouter();

  return (
    <label className="inline-flex items-center gap-2 text-sm">
      <span className="font-medium text-muted-foreground">{label}</span>
      <select
        aria-label={label}
        className="rounded-md border bg-white px-3 py-1.5 text-sm"
        value={value}
        onChange={(event) => {
          const params = new URLSearchParams();
          params.set("month", name === "month" ? event.target.value : month);
          params.set("quarter", name === "quarter" ? event.target.value : quarter);
          router.push(`/performance/overview?${params.toString()}`);
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
