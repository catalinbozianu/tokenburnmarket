"use client";

import { useRouter } from "next/navigation";
import { countries } from "@/lib/countries";
import { regionSlugForCountry } from "@/lib/regions";
import { boardHref, type BoardQuery } from "./board-controls";

export function CountryPicker({ active, query }: { active: string; query: BoardQuery }) {
  const router = useRouter();
  return (
    <select aria-label="Country leaderboard" className="h-10 max-w-full rounded-control border border-border-strong bg-surface px-3 text-sm hover:border-subtle sm:max-w-52"
      value={countries.some((country) => regionSlugForCountry(country.code) === active) ? active : ""}
      onChange={(event) => router.push(boardHref(event.target.value ? `/leaderboard/${event.target.value}` : "/leaderboard", query))}>
      <option value="">All countries</option>
      {countries.map((country) => <option value={regionSlugForCountry(country.code)} key={country.code}>{country.name}</option>)}
    </select>
  );
}
