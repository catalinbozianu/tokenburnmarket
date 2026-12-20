import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = {
  title: "Verification",
  description: "How T3 Code runtime measurements, provider reports and standard prices determine a score.",
  alternates: { canonical: "/docs/verification" },
};

export default function DocsVerificationPage() {
  return (
    <article>
      <p className="type-label">docs / verification</p>
      <h1 className="type-title mt-3">What counts toward your score</h1>
      <p className="mt-4 text-[1.05rem] text-muted">
        New scores need either completed T3 Code usage that matches local history or a
        matching report fetched directly from a provider. Upgrade to collector 0.6.0 or
        later. Your earlier scores stay on your profile.
      </p>

      <div className="signal-rail my-10" aria-hidden />

      <h2 className="type-heading">Where the numbers come from</h2>
      <dl className="mt-6 grid gap-4">
        <div className="border-t border-border-faint pt-3">
          <dt className="type-data text-[0.92rem] text-foreground">T3 Code runtime</dt>
          <dd className="mt-1 text-[0.95rem] text-muted">
            T3 Code records counters as Codex, Claude and Antigravity run. The collector reads
            completed turns and checks them against local history by UTC day and model.
            If history includes extra work, only the matching portion can score. A turn
            that spans midnight or lacks a reliable model or token breakdown is skipped.
            Both records live on your machine and can be edited.
          </dd>
        </div>
        <div className="border-t border-border-faint pt-3">
          <dt className="type-data text-[0.92rem] text-foreground">Provider report</dt>
          <dd className="mt-1 text-[0.95rem] text-muted">
            For a dedicated organization API key linked by the operator, the server can check
            a closed UTC day against OpenAI or Anthropic. The key, model and token counts
            must agree. Only this source provides independent confirmation. A personal
            subscription or a device signature cannot supply that confirmation.
          </dd>
        </div>
        <div className="border-t border-border-faint pt-3">
          <dt className="type-data text-[0.92rem] text-foreground">Earlier history</dt>
          <dd className="mt-1 text-[0.95rem] text-muted">
            Previously accepted totals retain their old checks and prices. A new measurement
            cannot use those totals as evidence.
          </dd>
        </div>
      </dl>

      <h2 className="type-heading mt-10">Why your estimate can differ</h2>
      <p className="mt-3 text-[0.95rem] text-muted">
        The server prices fresh input, cache reads, cache writes, output and reasoning once
        at standard rates for each model. Your device estimate, subscription fee, discounts,
        speed tier and long-context premiums do not set the score. A model without a known
        price earns no score. Leaderboards, credits and markets use the same counted rows.
      </p>

      <div className="signal-rail my-10" aria-hidden />

      <h2 className="type-heading">Trust levels</h2>
      <ul className="mt-6 grid gap-px overflow-hidden rounded-(--radius-panel) border border-border bg-border">
        <li className="bg-surface px-5 py-4">
          <Badge tone="verified">verified</Badge>
          <p className="mt-2 text-[0.95rem] text-muted">
            The signed upload passed the applicable checks. Historical rows could qualify
            with plausible message receipts alone. See the source breakdown on your profile
            for the amount confirmed by a provider.
          </p>
        </li>
        <li className="bg-surface px-5 py-4">
          <Badge tone="reported">reported</Badge>
          <p className="mt-2 text-[0.95rem] text-muted">
            Counted rows with weaker receipt coverage mint at a discount. New submissions
            still need runtime or provider evidence, even for this level.
          </p>
        </li>
        <li className="bg-surface px-5 py-4">
          <Badge tone="quarantined">quarantined</Badge>
          <p className="mt-2 text-[0.95rem] text-muted">
            Held or invalidated usage stays out of scores. A missing measurement alone
            never establishes cheating. Refused uploads leave existing usage untouched.
          </p>
        </li>
      </ul>

      <div className="signal-rail my-10" aria-hidden />

      <h2 className="type-heading">Privacy and retries</h2>
      <p className="mt-3 text-[0.95rem] text-muted">
        Your device signs daily totals, model names, token counters, estimates and hashed
        identifiers. Prompts, file paths and raw session IDs stay local. The server checks
        message receipts for overlap and remembers which device first claimed a runtime
        record. A repeat sync cannot count the same record twice.
      </p>
      <p className="mt-3 text-[0.95rem] text-muted">
        New submissions cover today and the previous six UTC days. Individual receipts
        and replay records expire as that window moves. A fingerprint of the receipt set
        remains with each scored row. To retry all eligible days after an upgrade,
        run <code className="type-data">tokenburnmarket sync --all</code>.
      </p>
      <p className="mt-3 text-[0.95rem] text-muted">
        If the same machine appears more than once, group the devices in{" "}
        <Link href="/settings" className="text-primary-text hover:underline">settings</Link>.
        See the <Link href="/docs/setup" className="text-primary-text hover:underline">setup guide</Link>
        {" "}and <Link href="/docs/credits" className="text-primary-text hover:underline">credit rules</Link>.
      </p>
    </article>
  );
}
