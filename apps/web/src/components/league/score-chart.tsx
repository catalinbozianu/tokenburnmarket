"use client";

import { useState } from "react";
import { useChartCursor } from "@/components/ui/use-chart-cursor";
import { formatTokens } from "@/lib/league";

function cumulative(values: number[]) {
  let total = 0;
  return values.map((value) => (total += value));
}

const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
type Series = { name: string; daily: number[] };

export function ScoreChart({ days, teams }: { days: string[]; teams: [Series, Series] }) {
  const [mode, setMode] = useState<"Total" | "Daily">("Total");
  const { index: current, controls } = useChartCursor(days.length);
  const series = teams.map((team) => mode === "Total" ? cumulative(team.daily) : team.daily);
  const max = Math.max(...series.flat(), 1);
  const scale = 10 ** Math.floor(Math.log10(max / 4));
  const tick = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((n) => n * scale * 4 >= max) ?? 10;
  const top = 4 * Math.max(1, tick * scale);
  const x = (index: number) => days.length === 1 ? 50 : index * 100 / (days.length - 1);
  const y = (value: number) => (1 - value / top) * 100;
  const label = (index: number) => date.format(new Date(days[index]));
  const description = teams.map((team, i) => `${team.name} ${series[i][current].toLocaleString("en-US")}`).join(", ");
  return (
    <section className="panel min-w-0 px-4 py-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="type-heading">Score history</h2>
        <div className="segmented" role="group" aria-label="Score view">
          {(["Total", "Daily"] as const).map((view) => (
            <button type="button" key={view} aria-pressed={mode === view} onClick={() => setMode(view)}>{view}</button>
          ))}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[.83rem]">
        <span className="type-data text-subtle">{label(current)}</span>
        {teams.map((team, index) => (
          <span key={index} className="flex min-w-0 items-center gap-2">
            <span aria-hidden className={`w-5 shrink-0 border-t-[2.5px] ${index ? "border-dashed" : ""}`} style={{ borderColor: `var(--series-${index})` }} />
            <span className="truncate text-muted">{team.name}</span>
            <b className="type-data font-medium">{formatTokens(series[index][current])}</b>
          </span>
        ))}
      </div>
      <div role="slider" aria-label={`${mode} scores by day`} aria-valuetext={`${label(current)}, ${description}`}
        aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={current + 1}
        className="relative mt-8 mr-2 mb-7 ml-12 h-52 cursor-crosshair touch-pan-y outline-offset-8"
        {...controls}>
        {[0, 1, 2, 3, 4].map((step) => (
          <div key={step} className="absolute inset-x-0 border-t border-dashed border-border" style={{ top: `${step * 25}%` }} aria-hidden>
            <span className="type-data absolute right-full -translate-y-1/2 pr-2 text-[.68rem] text-subtle">{formatTokens(top * (1 - step / 4))}</span>
          </div>
        ))}
        <svg aria-hidden className="absolute inset-0 size-full overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none">
          {series.map((values, i) => (
            <polyline key={i} points={values.map((v, j) => `${x(j)},${y(v)}`).join(" ")}
              stroke={`var(--series-${i})`} strokeDasharray={i ? "7 5" : undefined} strokeWidth={2.5} strokeLinejoin="round" fill="none" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
        <div aria-hidden className="absolute inset-y-0 border-l border-subtle/50" style={{ left: `${x(current)}%` }} />
        {series.map((values, i) => (
          <div aria-hidden key={i} className="absolute size-3 -translate-1/2 rounded-[3px] border-2 border-surface"
            style={{ left: `${x(current)}%`, top: `${y(values[current])}%`, background: `var(--series-${i})` }} />
        ))}
        <div className="type-data absolute inset-x-0 top-full mt-2.5 flex justify-between text-[.69rem] text-subtle" aria-hidden>
          <span>{label(0)}</span>
          {days.length >= 5 && <span>{label(Math.floor((days.length - 1) / 2))}</span>}
          {days.length > 1 && <span>{label(days.length - 1)}</span>}
        </div>
      </div>
    </section>
  );
}
