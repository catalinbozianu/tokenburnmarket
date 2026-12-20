"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Glyph } from "@/components/ui/glyph";
import { DOCS_PAGES } from "./pages";

export function DocsNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Docs" className="flex flex-wrap gap-1 border-b border-border pb-4 lg:flex-col lg:border-0 lg:pb-0">
      {DOCS_PAGES.map((page) => (
        <Link key={page.href} href={page.href} aria-current={page.href === pathname ? "page" : undefined}
          className="flex min-h-10 items-center gap-3 rounded-control px-2.5 text-sm font-medium text-muted transition-colors hover:bg-surface-raised hover:text-foreground aria-[current=page]:bg-primary-subtle aria-[current=page]:text-primary-text lg:min-h-11 lg:px-3">
          <Glyph name={page.icon} className="hidden lg:block" />
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
