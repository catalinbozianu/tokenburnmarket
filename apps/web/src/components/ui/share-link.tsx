"use client";

import { useState } from "react";
import { Glyph } from "./glyph";
import { Button } from "./button";

export function ShareLink({ path, label = "Share" }: { path?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const [fallback, setFallback] = useState("");
  async function copy() {
    const url = path ? new URL(path, window.location.origin).href : window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setFallback(url);
    }
  }
  return fallback ? (
    <input type="text" readOnly aria-label="Share link" autoFocus onFocus={(event) => event.target.select()}
      className="h-10 min-w-0 max-w-full rounded-(--radius-control) border border-border bg-surface px-3 text-sm"
      value={fallback} onBlur={() => setFallback("")} />
  ) : (
    <Button type="button" onClick={copy} variant="secondary" aria-live="polite">
      <Glyph name={copied ? "check" : "link"} size={16} />{copied ? "Link copied" : label}
    </Button>
  );
}
