"use client";

import { useState, type KeyboardEvent, type PointerEvent } from "react";

/** One keyboard stop for a series. A tap persists on touch, a mouse hover snaps back to the latest point. */
export function useChartCursor(length: number, layout: "line" | "bars" = "line") {
  const [selected, select] = useState<number | null>(null);
  const last = Math.max(0, length - 1);
  const clamp = (value: number) => Math.max(0, Math.min(last, value));
  const index = clamp(selected ?? last);

  function inspect(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (!width) return;
    const fraction = (event.clientX - left) / width;
    select(clamp(layout === "bars" ? Math.floor(fraction * length) : Math.round(fraction * last)));
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const next = {
      ArrowRight: index + 1, ArrowUp: index + 1, ArrowLeft: index - 1, ArrowDown: index - 1, Home: 0, End: last,
    }[event.key];
    if (typeof next !== "number") return;
    event.preventDefault();
    select(clamp(next));
  }

  return {
    index,
    controls: {
      tabIndex: 0,
      onKeyDown: navigate,
      onPointerMove: inspect,
      onPointerDown: inspect,
      onPointerLeave(event: PointerEvent<HTMLDivElement>) {
        if (event.pointerType === "mouse") select(null);
      },
      onBlur() { select(null); },
    },
  };
}
