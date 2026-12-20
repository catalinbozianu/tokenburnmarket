import Link from "next/link";
import { Glyph, type GlyphName } from "./glyph";

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 text-sm font-medium text-muted transition-colors hover:text-primary-text">
      {children}<Glyph name="arrow" size={16} />
    </Link>
  );
}

export function SectionHead({ title, icon, href, action }: { title: string; icon: GlyphName; href?: string; action?: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3">
      <h2 className="type-heading flex min-h-10 items-center gap-2.5">
        <Glyph name={icon} size={22} className="text-primary" />{title}
      </h2>
      {href && action ? <TextLink href={href}>{action}</TextLink> : null}
    </div>
  );
}

export function EmptyState({ title, icon, children }: { title: string; icon: GlyphName; children: React.ReactNode }) {
  return (
    <div className="panel flex min-h-52 flex-col items-center justify-center px-6 py-10 text-center">
      <Glyph name={icon} size={28} className="mb-4 text-primary" />
      <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
      <div className="mt-1.5 max-w-[46ch] text-sm text-muted">{children}</div>
    </div>
  );
}
