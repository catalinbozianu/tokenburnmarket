import { Glyph } from "@/components/ui/glyph";
import type { OpeningPreview } from "./preview";
import { formatResolvesAt } from "@/lib/markets";

const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });

export function MarketPreview({ plan }: { plan: OpeningPreview }) {
  // With no shares outstanding the opening price is uniform, at any liquidity.
  const price = 1 / plan.outcomes.length;
  return (
    <>
      <h3 className="text-xl leading-tight font-semibold tracking-[-.03em] wrap-anywhere sm:text-2xl" aria-live="polite">
        {plan.question}
      </h3>
      <div className="mt-5 mb-2 flex items-center justify-between gap-3">
        <p className="type-label">Opening odds</p>
        <span className="text-xs text-subtle">{plan.outcomes.length} outcomes</span>
      </div>
      <ol className="space-y-1.5">
        {plan.outcomes.map((outcome) => (
          <li key={outcome.sort} className="relative flex min-h-10 items-center gap-2.5 overflow-hidden rounded-lg border border-border bg-surface-sunken px-3 py-2 text-sm"
            style={{ color: `var(--series-${outcome.sort})` }}>
            <span aria-hidden className="absolute inset-y-0 left-0 bg-current opacity-[.14]" style={{ width: `${price * 100}%` }} />
            <span aria-hidden className="relative size-2 shrink-0 rounded-[2px] bg-current" />
            <span className="relative min-w-0 grow font-medium wrap-anywhere text-foreground">{outcome.label}</span>
            <span className="type-data relative shrink-0 font-semibold">{percent.format(price)}</span>
          </li>
        ))}
      </ol>
      <dl className="my-5 space-y-2 border-y border-border py-4 text-sm">
        {[
          { label: "Trading closes", time: plan.closesAt },
          { label: "Settlement due", time: plan.resolvesAt },
        ].map(({ label, time }) => (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <dt className="text-muted">{label}</dt>
            <dd className="type-data text-[.8rem]"><time dateTime={time.toISOString()}>{formatResolvesAt(time)}</time></dd>
          </div>
        ))}
      </dl>
      <div className="flex items-start gap-2.5">
        <Glyph name="verified" size={17} className="mt-0.5 shrink-0 text-primary" />
        <p className="text-sm wrap-anywhere text-muted">{plan.rules}</p>
      </div>
    </>
  );
}
