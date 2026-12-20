import { renderCard } from "@/app/og-card";
import { leaguePeriod } from "@/lib/league";
import { publicPair } from "@/lib/league-queries";
import { compareCard } from "@/lib/share-cards";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const period = leaguePeriod(params.get("period"));
  const pair = await publicPair(period, params.get("left"), params.get("right"));
  if (!pair) return new Response(null, { status: 404 });

  const image = await renderCard(compareCard(pair[0], pair[1], period));
  // A league score can change after a sync or a review.
  image.headers.set("Cache-Control", "public, max-age=60, s-maxage=60");
  return image;
}
