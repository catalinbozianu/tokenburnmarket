"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";

export default function PageError({ retry }: { retry: () => void }) {
  return (
    <div className="shell page">
      <div role="alert" className="panel flex min-h-80 flex-col items-center justify-center px-6 py-12 text-center">
        <Glyph name="chart" size={40} className="text-primary" />
        <h1 className="type-heading mt-5">We couldn’t load this page</h1>
        <p className="mt-2 text-sm text-muted">Refresh the page to get the latest data.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button onClick={retry}>Try again</Button>
          <Button as={Link} href="/" variant="secondary">Go home</Button>
        </div>
      </div>
    </div>
  );
}
