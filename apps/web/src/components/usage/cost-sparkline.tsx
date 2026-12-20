"use client";

import { useState } from "react";
import { useChartCursor } from "@/components/ui/use-chart-cursor";
import type { UsageDayPoint } from "@/lib/usage";

const money = (usd: number) => usd.toLocaleString("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: usd > 0 && usd < 0.01 ? 4 : 2,
});
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const label = (point: UsageDayPoint) =>
  `${day.format(new Date(point.day))}, ${money(point.costUsd)}, ${point.tokens.toLocaleString("en-US")} tokens`;

/** Keep all 90 days reachable from one tab stop. The readout stays inside the panel on small screens. */
export function CostSparkline({ points }: { points: readonly UsageDayPoint[] }) {
  const [metric, setMetric] = useState<"costUsd" | "tokens">(() =>
    points.some((point) => point.costUsd > 0) ? "costUsd" : "tokens",
  );
  const { index, controls } = useChartCursor(points.length, "bars");
  if (!points.length) return null;

  const peak = Math.max(...points.map((point) => point[metric]));
  const last = points.length - 1;
  const current = points[index];
  const byCost = metric === "costUsd";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p aria-hidden className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[.8rem] text-muted tabular-nums">
          <span className="font-medium text-foreground">{day.format(new Date(current.day))}</span>
          <span className="type-data">{money(current.costUsd)}</span>
          <span className="type-data">{current.tokens.toLocaleString("en-US")} tokens</span>
        </p>
        <div className="segmented" role="group" aria-label="Daily chart">
          <button type="button" onClick={() => setMetric("costUsd")} aria-pressed={byCost}>Cost</button>
          <button type="button" onClick={() => setMetric("tokens")} aria-pressed={!byCost}>Tokens</button>
        </div>
      </div>
      <div role="slider" aria-label={`Daily ${byCost ? "cost" : "tokens"} over ${points.length} days`}
        aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={index + 1} aria-valuetext={label(current)}
        {...controls}
        className="relative mt-5 flex h-36 cursor-crosshair touch-pan-y border-b border-border-strong outline-offset-4 sm:h-44"
        style={{ gap: points.length > 30 ? "1px" : "clamp(2px, .34vw, 5px)" }}>
        {[0, 25, 50, 75].map((step) => (
          <span aria-hidden key={step} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-border" style={{ top: `${step}%` }} />
        ))}
        {points.map((point, i) => {
          const value = point[metric];
          return (
            <span aria-hidden key={point.day} className={`relative min-w-0 flex-1 ${i === index ? "bg-primary-subtle" : ""}`}>
              {peak > 0 && value > 0 && (
                <span className={`absolute inset-x-0 bottom-0 min-h-0.5 rounded-t-[2px] transition-opacity ${byCost ? "bg-primary" : "bg-cyber"} ${i === index ? "opacity-100" : "opacity-70"}`}
                  style={{ height: `${value / peak * 100}%` }} />
              )}
            </span>
          );
        })}
      </div>
      <div aria-hidden className="type-data mt-2 flex justify-between text-xs text-subtle">
        {[0, Math.floor(last / 2), last].map((i) => <span key={i}>{day.format(new Date(points[i].day))}</span>)}
      </div>
      <p className="mt-4 text-xs text-subtle">UTC days, including today. Hover, tap or use the arrow keys to inspect a day.</p>
    </div>
  );
}
