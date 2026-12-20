import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { DOCS_PAGES } from "./pages";

export const metadata: Metadata = {
  title: "Docs",
  description: "Connect a machine, check which usage counts, compete with your community and trade play credits.",
  alternates: { canonical: "/docs" },
};

export default function DocsIndexPage() {
  return (
    <article>
      <p className="eyebrow"><Glyph name="book" size={16} />Getting started</p>
      <h1 className="type-title mt-3">How it works</h1>
      <p className="page-intro mt-4">
        Connect your coding agent to turn measured usage into a place on the leaderboard.
        Join a community to compete as a team, or use your play credits to predict what happens next.
      </p>
      <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button as={Link} href="/docs/setup">Open the setup prompt <Glyph name="arrow" size={16} /></Button>
        <Link className="text-sm font-medium text-primary-text hover:underline" href="/docs/setup#update">Update an existing device</Link>
      </div>
      <ul className="mt-10 divide-y divide-border border-y border-border">
        {DOCS_PAGES.slice(1).map((page) => (
          <li key={page.href}>
            <Link href={page.href} className="group grid grid-cols-[auto_1fr_auto] items-start gap-4 py-5 sm:gap-5">
              <Glyph name={page.icon} size={22} className="mt-1 text-primary" />
              <span>
                <span className="text-lg font-semibold tracking-tight group-hover:text-primary-text">{page.label}</span>
                <span className="mt-1 block text-[.95rem] text-muted">{page.blurb}</span>
              </span>
              <Glyph name="arrow" className="mt-1.5 text-subtle transition-transform group-hover:translate-x-1 group-hover:text-primary-text" />
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-8 text-sm text-muted">
        Prompts, paths and raw session IDs stay on your machine. Only provider reports independently confirm usage.
        Credits have no cash value.
      </p>
    </article>
  );
}
