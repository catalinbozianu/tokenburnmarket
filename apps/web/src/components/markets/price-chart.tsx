"use client";

import { useChartCursor } from "@/components/ui/use-chart-cursor";
import { Glyph } from "@/components/ui/glyph";
import { formatPriceCents, formatProbability } from "@/lib/markets";
import type { OutcomePrice } from "@/lib/market-queries";
import type { PriceSample } from "@/lib/price-history";

const time = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

export function PriceChart({ outcomes, samples, selected, hasTrades }: {
  outcomes: OutcomePrice[]; samples: PriceSample[]; selected: number; hasTrades: boolean;
}) {
  const { index: active, controls } = useChartCursor(samples.length);
  const last = samples.length - 1;
  if (last < 1) {
    return (
      <div className="flex items-start gap-3 border-b border-border p-5 text-sm text-muted sm:p-6">
        <Glyph name="chart" className="shrink-0 text-primary" />
        {hasTrades ? "The latest odds are available. Earlier prices could not be reconciled." : "Opening odds. The first trade will start the price chart."}
      </div>
    );
  }
  const price = (i: number) => samples[i].prices[selected];
  const delta = (price(active) - price(0)) * 100;
  const stamp = samples[active].at;
  return (
    <div className="border-b border-border p-4 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <span aria-hidden className="size-2.5 shrink-0 rounded-[2px]" style={{ background: `var(--series-${selected})` }} />
          <span className="truncate">{outcomes[selected].label}</span>
        </h2>
        <span className="type-data text-[.72rem] text-subtle">{stamp ? `${time.format(new Date(stamp))} UTC` : "Before first displayed trade"}</span>
      </div>
      <p className="mt-1 flex items-baseline gap-3">
        <span className="text-[2.4rem] leading-tight font-semibold tracking-[-.05em]">{formatProbability(price(active), 1)}</span>
        <span className={`type-data text-sm ${delta >= 0 ? "text-won" : "text-ember"}`}>{delta > 0 ? "+" : ""}{delta.toFixed(1)} pp</span>
      </p>
      <div className="relative mt-6 mr-10 mb-6 ml-1 h-40 cursor-crosshair touch-pan-y sm:h-52"
        role="slider" aria-label="Odds by trade" aria-valuemin={0} aria-valuemax={last} aria-valuenow={active}
        aria-valuetext={`${outcomes[selected].label}, ${formatPriceCents(price(active))}, trade ${active} of ${last}`}
        {...controls}>
        {[0, 25, 50, 75, 100].map((level) => (
          <div aria-hidden key={level} className="absolute inset-x-0 border-t border-dashed border-border" style={{ top: `${100 - level}%` }}>
            <span className="type-data absolute left-full -translate-y-1/2 pl-2.5 text-[.68rem] text-subtle">{level}%</span>
          </div>
        ))}
        <svg aria-hidden className="absolute inset-0 size-full overflow-visible" viewBox={`0 0 ${last} 100`} preserveAspectRatio="none">
          {outcomes.map((item, index) => (
            <polyline key={item.id} stroke={`var(--series-${index})`} strokeWidth={index === selected ? 2.8 : 1.6}
              strokeOpacity={index === selected ? 1 : .45} fill="none" strokeLinejoin="round" vectorEffect="non-scaling-stroke"
              points={samples.map((sample, i) => `${i},${(100 * (1 - sample.prices[index])).toFixed(3)}`).join(" ")} />
          ))}
        </svg>
        <div aria-hidden className="absolute inset-y-0 border-l border-subtle/60" style={{ left: `${active / last * 100}%` }}>
          <div className="absolute size-3 -translate-1/2 rounded-[3px] border-2 border-surface" style={{ top: `${100 - price(active) * 100}%`, background: `var(--series-${selected})` }} />
        </div>
        <p aria-hidden className="absolute inset-x-0 top-full mt-2.5 flex justify-between text-xs text-subtle">
          <span>Last {last} {last === 1 ? "trade" : "trades"}</span><span>Now</span>
        </p>
      </div>
    </div>
  );
}
