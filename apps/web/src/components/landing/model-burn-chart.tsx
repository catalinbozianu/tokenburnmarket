"use client";

/** Running token totals by UTC day. Arrow keys and pointer tracking share the same active day. */
import { Glyph } from "@/components/ui/glyph";
import Link from "next/link";
import { useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import type { ModelBurnChartData } from "@/lib/landing";

/* The plot is h-64. The label layout below works in the same pixels. */
const PLOT_PX = 256;
const LABEL_PX = 34;
const LABEL_GAP_PX = 38;
const LABEL_OVERHANG_PX = 10;

/* The plot and the day axis below it share these columns: the plot, then the labels. */
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_7.25rem] min-[480px]:grid-cols-[minmax(0,1fr)_8.75rem]";

const WIPE_STEP_MS = 45;
const WIPE_MAX_MS = 900;
const WIPE_DELAY_MS = 260;

const shortDay = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
const formatDay = (day: string) => shortDay.format(new Date(`${day}T00:00:00Z`));

/** Label tops in pixels: each label centered on its line end, then pushed apart. */
function labelTops(ends: readonly number[]): number[] {
  const tops = ends.map((y) => y - LABEL_PX / 2);
  for (let i = 0; i < tops.length; i++) {
    const floor = i === 0 ? -LABEL_OVERHANG_PX : tops[i - 1]! + LABEL_GAP_PX;
    tops[i] = Math.max(tops[i]!, floor);
  }
  for (let i = tops.length - 1; i >= 0; i--) {
    const ceiling =
      i === tops.length - 1 ? PLOT_PX - LABEL_PX + LABEL_OVERHANG_PX : tops[i + 1]! - LABEL_GAP_PX;
    tops[i] = Math.min(tops[i]!, ceiling);
  }
  return tops;
}

export function ModelBurnChart({ data }: { data: ModelBurnChartData }) {
  // The picked UTC date, not its index, so new data that starts on another day keeps the same date.
  const [picked, setPicked] = useState<string | null>(null);

  const count = data.days.length;
  const pickedIndex = picked === null ? -1 : data.days.indexOf(picked);
  const selected = pickedIndex === -1 ? null : pickedIndex;
  const active = selected ?? count - 1;
  const leader = data.lines[0];
  const y = (value: number) => (data.top > 0 ? (1 - value / data.top) * 100 : 100);
  const pick = (index: number) => setPicked(data.days[index] ?? null);

  function selectFromPointer(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const relativeX = Math.min(Math.max(event.clientX - bounds.left, 0), bounds.width - 1);
    pick(Math.floor((relativeX / bounds.width) * count));
  }

  function selectFromKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    let next = active;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.max(0, active - 1);
    else if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.min(count - 1, active + 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    else return;

    event.preventDefault();
    pick(next);
  }

  // Lines can cross, so the labels for an earlier day are laid out in that day's order.
  const ends = data.lines.map((line) => (y(line.cumulative[active] ?? 0) / 100) * PLOT_PX);
  const order = ends.map((_, place) => place).sort((a, b) => ends[a]! - ends[b]! || a - b);
  const sortedTops = labelTops(order.map((place) => ends[place]!));
  const tops: number[] = [];
  order.forEach((place, rank) => (tops[place] = sortedTops[rank]!));
  const readDay = (index: number) =>
    `Through ${formatDay(data.days[index]!)}: ${data.lines
      .map((line) => `${line.label} ${line.values[index]}`)
      .join(", ")}.`;
  const wipeMs = Math.min(WIPE_MAX_MS, count * WIPE_STEP_MS);
  const wipe = {
    animationDuration: `${wipeMs}ms`,
    animationDelay: `${WIPE_DELAY_MS}ms`,
    animationTimingFunction: `steps(${Math.max(1, count)})`,
  };
  /* The markers and labels arrive when the wipe reaches the right edge. */
  const afterWipe = { "--i": Math.ceil((WIPE_DELAY_MS + wipeMs) / 70) } as React.CSSProperties;

  return (
    <section aria-labelledby="model-burn-chart">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="model-burn-chart" className="type-heading flex items-center gap-2.5">
          <Glyph name="chip" size={22} className="text-primary" /> Model usage {data.season}
        </h2>
        <p className="type-data flex items-center gap-2 text-[0.8rem] text-muted">
          {data.days.length > 0 && <span>Through {formatDay(data.days[data.days.length - 1])}</span>}
          <span className="text-foreground">{data.total}</span>
        </p>
      </div>

      <div className="panel relative mt-5 p-4 py-8 sm:px-7 sm:py-10">

        {leader ? (
          <>
            <div className={COLUMNS}>
              <div
                className="relative h-64 cursor-crosshair touch-pan-y border-b border-border outline-offset-4"
                // A slider, not an image: screen readers pass the arrow keys to a slider.
                role="slider"
                tabIndex={0}
                aria-label={`Running total of tokens per model, ${data.season}. ${leader.label} leads with ${leader.values[count - 1]}.`}
                aria-orientation="horizontal"
                aria-valuemin={1}
                aria-valuemax={count}
                aria-valuenow={active + 1}
                aria-valuetext={readDay(active)}
                onFocus={() => pick(active)}
                onBlur={() => setPicked(null)}
                onKeyDown={selectFromKeyboard}
                onPointerDown={selectFromPointer}
                onPointerMove={selectFromPointer}
                onPointerLeave={(event) => {
                  // While the chart has focus, the keyboard owns the selection.
                  if (event.pointerType === "mouse" && document.activeElement !== event.currentTarget) {
                    setPicked(null);
                  }
                }}
              >
                {data.ticks.map((tick) => (
                  <div
                    key={tick.value}
                    aria-hidden
                    className="absolute inset-x-0 border-t border-border-faint"
                    style={{ top: `${y(tick.value)}%` }}
                  >
                    <span className="type-data absolute left-0 top-1 text-[0.7rem] text-subtle">
                      {tick.label}
                    </span>
                  </div>
                ))}

                {selected !== null ? (
                  <div
                    aria-hidden
                    className="absolute inset-y-0 border-x border-border-faint bg-primary-subtle"
                    style={{ left: `${(selected / count) * 100}%`, width: `${100 / count}%` }}
                  />
                ) : null}

                <div aria-hidden className="tape-wipe absolute inset-0" style={wipe}>
                  <svg
                    viewBox={`0 0 ${count} 100`}
                    preserveAspectRatio="none"
                    shapeRendering="crispEdges"
                    className="block size-full overflow-visible"
                    style={wipe}
                  >
                    {/* Last place first, so the leader is drawn on top. */}
                    {data.lines
                      .map((line, place) => {
                        const steps = line.cumulative
                          .map((value, day) => `${day === 0 ? "M0" : "V"} ${y(value).toFixed(3)} H${day + 1}`)
                          .join(" ");
                        return (
                          <path
                            key={line.model}
                            d={steps}
                            fill="none"
                            vectorEffect="non-scaling-stroke"
                            strokeWidth={place === 0 ? 2 : 1.5}
                            style={{ stroke: `var(--series-${place})` }}
                            strokeOpacity={place === 0 ? 1 : .85}
                          />
                        );
                      })
                      .reverse()}
                  </svg>
                </div>

                {data.lines.map((line, place) => (
                  <span
                    key={line.model}
                    aria-hidden
                    className="rise absolute z-10 size-0"
                    style={{
                      ...afterWipe,
                      left: `${((active + 1) / count) * 100}%`,
                      top: `${y(line.cumulative[active]!)}%`,
                    }}
                  >
                    <span
                      className="absolute -left-1 -top-1 block size-2"
                      style={{ background: `var(--series-${place})` }}
                    />
                  </span>
                ))}
              </div>

              <ol className="relative h-64">
                {data.lines.map((line, place) => (
                  <li
                    key={line.model}
                    className="rise absolute inset-x-0 pl-3 min-[480px]:pl-3.5"
                    style={{ ...afterWipe, top: tops[place], color: `var(--series-${place})` }}
                  >
                    <span className="type-data block text-[0.88rem] leading-tight">{line.values[active]}</span>
                    <span className="block truncate text-[0.72rem] leading-tight text-muted" title={line.label}>
                      {line.label}
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <div className={`type-data mt-2 text-[0.7rem] text-subtle ${COLUMNS}`}>
              <div className="flex justify-between gap-3">
                <span>{formatDay(data.days[0]!)}</span>
                <span className={selected === null ? "" : "text-foreground"}>
                  {selected === null ? "today" : `through ${formatDay(data.days[selected]!)}`}
                </span>
              </div>
            </div>

          </>
        ) : (
          <p className="flex h-64 items-center text-[0.95rem] text-muted">Nothing synced {data.season} yet.</p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <p className="text-[0.8rem] text-subtle">Running totals by day. Quarantined days are left out.</p>
        <Link href="/markets" className="text-sm text-primary-text hover:underline">
          Model markets
        </Link>
      </div>
    </section>
  );
}
