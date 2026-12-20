"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import Link from "next/link";
import { Emblem } from "@/components/ui/avatar";
import { Glyph } from "@/components/ui/glyph";
import { compareHref, type LeaguePeriod } from "@/lib/league";

type Choice = { slug: string; name: string };

export function TeamPicker({ choices, left, right, period }: {
  choices: Choice[]; left: string; right: string; period: LeaguePeriod;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  function choice(side: "left" | "right") {
    const slug = side === "left" ? left : right;
    return (
      <label className="relative flex min-w-0 items-center gap-3 rounded-control border border-border-strong bg-surface px-3 transition-colors hover:border-subtle focus-within:border-primary focus-within:ring-2 focus-within:ring-primary-border">
        <span className="hidden min-[440px]:block"><Emblem seed={slug} size={26} /></span>
        <select aria-label={side === "left" ? "First community" : "Second community"}
          value={slug}
          onChange={(event) => {
            if (pending) return;
            const next = event.target.value;
            startTransition(() => router.push(side === "left" ? compareHref(next, right, period) : compareHref(left, next, period), { scroll: false }));
          }}
          className="h-12 w-full min-w-0 appearance-none truncate pr-6 font-medium focus-visible:outline-none">
          {choices.map((team) => (
            <option key={team.slug} value={team.slug} disabled={team.slug === (side === "left" ? right : left)} className="bg-surface text-foreground">
              {team.name}
            </option>
          ))}
        </select>
        <Glyph name="down" size={16} className="pointer-events-none absolute right-3 text-muted" />
      </label>
    );
  }
  return (
    <div aria-busy={pending} className="grid grid-cols-[1fr_auto_1fr] items-center gap-1 aria-busy:opacity-70 sm:gap-4">
      {choice("left")}
      <Link href={compareHref(right, left, period)} scroll={false} aria-label="Swap communities"
        className="flex size-10 items-center justify-center rounded-control text-muted hover:bg-surface-raised hover:text-foreground">
        <Glyph name="swap" size={20} />
      </Link>
      {choice("right")}
    </div>
  );
}
