import { Glyph } from "@/components/ui/glyph";
import { DocsNav } from "./nav";

export default function DocsLayout({ children }: LayoutProps<"/docs">) {
  return (
    <div className="shell page grid min-w-0 items-start gap-8 lg:grid-cols-[15rem_minmax(0,47rem)] lg:gap-16 xl:gap-24">
      <aside className="min-w-0 lg:sticky lg:top-24">
        <p className="type-label mb-4 hidden lg:block">Documentation</p>
        <DocsNav />
        <a className="mt-6 hidden items-center gap-2 border-t border-border pt-5 text-sm text-muted hover:text-primary-text lg:flex"
          href="https://github.com/formidable-oss/tokenburnmarket/issues">
          Report an issue <Glyph name="arrow" size={16} />
        </a>
      </aside>
      <div className="guide min-w-0 max-w-[47rem] wrap-anywhere">{children}</div>
    </div>
  );
}
