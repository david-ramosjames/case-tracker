"use client";

import { useRouter } from "next/navigation";

export function CommissionYearSwitcher({
  years,
  selectedYear,
  personId,
  labels,
}: {
  years: number[];
  selectedYear: number;
  personId?: string | null;
  labels?: Record<number, string>;
}) {
  const router = useRouter();

  return (
    <label className="inline-flex flex-wrap items-center gap-2 text-sm">
      <span className="font-medium text-muted-foreground">Commission year</span>
      <select
        className="min-w-[12rem] rounded-md border px-3 py-2"
        value={String(selectedYear)}
        onChange={(event) => {
          const params = new URLSearchParams();
          if (personId) params.set("person", personId);
          params.set("year", event.target.value);
          router.push(`/goals?${params.toString()}`);
        }}
      >
        {years.map((year) => (
          <option key={year} value={String(year)}>
            {labels?.[year] ?? `${year} commission year`}
          </option>
        ))}
      </select>
    </label>
  );
}
