"use client";

import { useTrophyWall } from "@/components/trophy/trophy-wall-context";
import { cn } from "@/lib/utils";

export function TrophyPeopleSwitcher({
  people,
  selectedId,
  tone = "dark",
}: {
  people: Array<{ id: string; name: string; roles: string[] }>;
  selectedId: string;
  tone?: "dark" | "light";
}) {
  const { setPersonId } = useTrophyWall();

  return (
    <label className="inline-flex flex-wrap items-center gap-2 text-sm">
      <span className={cn("font-bold", tone === "dark" ? "text-white/70" : "text-navy-800/60")}>
        Person
      </span>
      <select
        className={cn(
          "min-w-[12rem] rounded-xl px-3 py-2 text-sm font-semibold outline-none",
          tone === "dark"
            ? "border-0 bg-white/15 text-white ring-1 ring-white/20"
            : "border border-[#d5dcf3] bg-white text-navy-950",
        )}
        value={selectedId}
        onChange={(event) => {
          const id = event.target.value;
          if (id) setPersonId(id);
        }}
      >
        {people.map((person) => (
          <option key={person.id} value={person.id} className="text-navy-950">
            {person.name}
            {person.roles.length ? ` · ${person.roles.join(", ")}` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}
