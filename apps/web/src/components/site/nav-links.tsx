"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Glyph } from "@/components/ui/glyph";

const nav = [
  { href: "/", label: "Overview" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/markets", label: "Markets", aliases: ["/m/"] },
  { href: "/communities", label: "Communities", aliases: ["/c/", "/join/"] },
  { href: "/compare", label: "Compare" },
  { href: "/docs", label: "Docs" },
];

export function NavLinks() {
  const path = usePathname();
  return nav.map(({ href, label, aliases }) => {
    const active = path.startsWith(href + "/") || aliases?.some((prefix) => path.startsWith(prefix));
    return (
      <Link key={href} href={href} className="nav-link" aria-current={path === href ? "page" : active ? "true" : undefined}>
        {label}
      </Link>
    );
  });
}

export function Disclosure({ id, label, className, trigger, children }: {
  id: string; label: string; className: string; trigger?: React.ReactNode; children: React.ReactNode;
}) {
  const path = usePathname();
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === path;
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div className={`relative ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpenedOn(null);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpenedOn(null);
          button.current?.focus();
        }
      }}>
      <button ref={button} type="button" aria-label={label} aria-controls={id} aria-expanded={open}
        onClick={() => setOpenedOn(open ? null : path)}
        className="flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-control hover:bg-surface-raised lg:px-2">
        {trigger ?? <Glyph name={open ? "close" : "menu"} size={22} />}
      </button>
      <nav id={id} aria-label={label} hidden={!open}
        onClick={(event) => { if ((event.target as Element).closest("a")) setOpenedOn(null); }}
        className="panel absolute right-0 top-[calc(100%+0.65rem)] max-h-[calc(100dvh-5rem)] w-56 overflow-y-auto p-2 shadow-xl [&>a]:flex [&>a]:min-h-11 [&>a]:items-center [&>a]:rounded-control [&>a]:px-3 [&>a]:text-sm [&>a]:font-medium [&>a]:text-foreground [&>a]:after:hidden [&>a]:hover:bg-surface-raised [&>a[aria-current]]:bg-primary-subtle [&>a[aria-current]]:text-primary-text">
        {children}
      </nav>
    </div>
  );
}
