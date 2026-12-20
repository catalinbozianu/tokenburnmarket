import Link from "next/link";
import { LogoMark } from "@/components/brand/logo";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border">
      <div className="shell flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-8 text-[0.835rem] text-subtle">
        <span className="flex items-center gap-3"><LogoMark size={20} />Who burns the most tokens?</span>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2 [&>a]:py-2 [&>a]:hover:text-foreground">
          <Link href="/docs">Docs</Link>
          <Link href="/docs/verification">Fair play</Link>
          <a href="https://github.com/formidable-oss/tokenburnmarket">GitHub</a>
          <a href="https://formidable.builders">Formidable Builders</a>
          <span className="type-data text-xs">MITNC-1.0</span>
        </nav>
      </div>
    </footer>
  );
}
