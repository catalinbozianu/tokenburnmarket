export function Rank({ rank }: { rank: number | null }) {
  const color = rank === 1 ? "text-primary-text" : rank === 2 ? "text-foreground" : rank === 3 ? "text-muted" : "text-subtle";
  return <span className={`type-data text-center text-sm font-medium ${color}`} aria-label={rank ? `Rank ${rank}` : "Unranked"}>{rank ?? "–"}</span>;
}
