const paths = {
  arrow: "M4 12h16m-6-6 6 6-6 6",
  upRight: "M6 18 18 6M6 6h12v12",
  back: "M20 12H4m6-6-6 6 6 6",
  chevron: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  terminal: "m4 5 7 7-7 7m9-1h7",
  copy: "M8 8h13v13H8zM15 5V3H3v12h2",
  check: "m4 12 5 5L20 6",
  verified: "M12 2 3.5 5.5V12c0 4 3.5 7.5 8.5 10 5-2.5 8.5-6 8.5-10V5.5ZM8.5 12l2.5 2.5 5-5",
  plus: "M4 12h16M12 4v16",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "M5 5l14 14M19 5 5 19",
  clock: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM12 6.5V12l4 2.5",
  globe: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM2.5 12h19M12 2.5c-5.8 5-5.8 14 0 19 5.8-5 5.8-14 0-19Z",
  chart: "M3 3v18h18M7 16v-5m6 5V5m6 11V8",
  trend: "m3 17 7-7 4 4 7-8m-7 0h7v7",
  market: "M4 6v3m0 8v3M2 9h4v8H2zM12 2v3m0 9v4M10 5h4v9h-4zM20 5v6m0 7v4m-2-11h4v7h-4z",
  flag: "M5 22V4c6-5 9 4 16 0v11c-7 4-10-5-16 0",
  users: "M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7A4 4 0 1 1 4.5 7a4 4 0 1 1 8 0ZM16 3.5a4 4 0 0 1 0 7.5m2 3.5a5 5 0 0 1 4 5V21",
  credits: "M4 7a8 3.5 0 1 0 16 0A8 3.5 0 1 0 4 7ZM4 7v10c0 4.5 16 4.5 16 0V7M4 12c0 4.5 16 4.5 16 0",
  flame: "M12 22c-4.9 0-8-3.1-8-7.5C4 11 6 9 8 7c-.2 2 .3 3 1 3.5 2.7-2 4.2-5 3-9C18 5 20 10 20 14.5c0 4.4-3.1 7.5-8 7.5ZM9 19c0-2 2-3.1 3.2-5.4 2.1 2.1 3 3.7 3 5.4",
  trophy: "M7 3h10v6a5 5 0 0 1-10 0ZM7 5H2v1c0 4 2 6 6 6m9-7h5v1c0 4-2 6-6 6m-4 2v4m-3 0h6m-8 3h10",
  versus: "M3 3l4 1 12 12-3 3L4 7ZM14 18l4-4m0 4 3 3M14.5 8.5 19 4l3-1-1 4-4 4M3 21l6-6m-4-1 5 5",
  swap: "M3 8h18l-5-5m5 13H3l5 5",
  link: "M10 13a5 5 0 0 0 7 .1l3-3a5 5 0 0 0-7.1-7.1l-1.6 1.6M14 11a5 5 0 0 0-7-.1l-3 3A5 5 0 1 0 11.1 21l1.6-1.6",
  target: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 11.5v1",
  chip: "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3",
  search: "M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Zm-2.5 5.5 6 6",
  info: "M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM12 11v5m0-9v.5",
  book: "M12 6c-3-3-7-3-10-2v15c3-1 7-1 10 2 3-3 7-3 10-2V4c-3-1-7-1-10 2Zm0 0v15",
  computer: "M3 4h18v13H3zM7 21h10m-5-4v4",
} as const;

export type GlyphName = keyof typeof paths;

export function Glyph({ name, size = 18, className }: { name: GlyphName; size?: number; className?: string }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d={paths[name]} />
    </svg>
  );
}
