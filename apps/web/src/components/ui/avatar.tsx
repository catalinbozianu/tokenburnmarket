import Image from "next/image";

/** Stable pixel emblems distinguish teams and builders without a GitHub image. */
export function Emblem({ seed, size = 36 }: { seed: string; size?: number }) {
  let bits = 2166136261;
  for (const char of seed) bits = Math.imul(bits ^ char.charCodeAt(0), 16777619) >>> 0;
  let cells = "";
  for (let y = 0; y < 7; y++) {
    for (let x = 0; x < 7; x++) {
      const col = Math.min(x, 6 - x);
      if (bits & (1 << (y * 4 + col))) cells += `M${x + 2} ${y + 2}h1v1h-1z`;
    }
  }
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 11 11"
      className="shrink-0 rounded-[22%]" style={{ color: `var(--series-${bits % 6})` }}>
      <rect width="11" height="11" fill="currentColor" fillOpacity=".13" />
      <path d={cells} fill="currentColor" shapeRendering="crispEdges" />
    </svg>
  );
}

export function Avatar({ handle, url, size = 32 }: { handle: string; url?: string | null; size?: number }) {
  return url ? (
    <Image src={url} alt="" width={size} height={size} unoptimized className="shrink-0 rounded-full border border-border" />
  ) : (
    <Emblem seed={handle} size={size} />
  );
}
