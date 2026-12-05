"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type TrophyPerson } from "@/lib/trophy/wall";

export function TrophyPeopleSwitcher({
  people,
  selectedId,
}: {
  people: TrophyPerson[];
  selectedId: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <label className="inline-flex flex-wrap items-center gap-2 text-sm">
      <span className="font-bold text-white/70">Trophy room</span>
      <select
        className="min-w-[14rem] rounded-xl border-0 bg-white/15 px-3 py-2 text-sm font-semibold text-white outline-none ring-1 ring-white/20"
        value={selectedId}
        onChange={(event) => {
          const params = new URLSearchParams(searchParams.toString());
          const id = event.target.value;
          if (id) params.set("person", id);
          else params.delete("person");
          const qs = params.toString();
          router.push(qs ? `${pathname}?${qs}` : pathname);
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
