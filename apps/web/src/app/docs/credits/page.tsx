import type { Metadata } from "next";
import Link from "next/link";
import {
  MINT_KINK_USD,
  REPORTED_MINT_MULTIPLIER,
  SIGNUP_GRANT_CREDITS,
  mintCurve,
} from "@tokenburnmarket/core";
import { Glyph } from "@/components/ui/glyph";
import { MintCurveChart } from "./mint-curve";

export const metadata: Metadata = {
  title: "Credits",
  description:
    "How credits are minted from usage: the curve, the kink, the reported discount, the signup grant, and why there is no way to buy them.",
  alternates: { canonical: "/docs/credits" },
};

/** Sampled from the same function that mints, so the table cannot go stale. */
const examples = [1, 5, 20, 50, 100, 200];

export default function DocsCreditsPage() {
  return (
    <article>
      <p className="eyebrow"><Glyph name="credits" size={16} />Credits</p>
      <h1 className="type-title mt-3">How you earn credits</h1>
      <p className="page-intro mt-4">
        You get {SIGNUP_GRANT_CREDITS} play credits when you join. After that, each day of eligible usage
        adds credits to your balance. You can trade them in markets. They have no cash value.
      </p>

      <div className="signal-rail my-10" aria-hidden />

      <h2 className="type-heading">The curve</h2>
      <p className="mt-3 text-[0.95rem] text-muted">
        The server prices measured tokens at standard model rates, combines your devices for each UTC day
        and uses the total in this formula. Historical usage retains its original price.
      </p>
      <p className="type-data mt-4 rounded-(--radius-panel) border border-border bg-surface-sunken px-4 py-3 text-[0.95rem] text-foreground">
        mint = min(cost, {MINT_KINK_USD}) + 2 * sqrt(max(cost - {MINT_KINK_USD}, 0))
      </p>
      <p className="mt-4 text-[0.95rem] text-muted">
        One credit per dollar up to ${MINT_KINK_USD} a day. Past that, the tail grows with the
        square root of what you spent above the kink.
      </p>

      <div className="mt-6">
        <MintCurveChart />
      </div>

      <table className="mt-8 w-full border-collapse text-left text-[0.92rem]">
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className="type-label py-2 pr-4 font-normal">
              a day that cost
            </th>
            <th scope="col" className="type-label py-2 pr-4 text-right font-normal">
              verified
            </th>
            <th scope="col" className="type-label py-2 text-right font-normal">
              reported
            </th>
          </tr>
        </thead>
        <tbody className="text-muted">
          {examples.map((cost) => (
            <tr key={cost} className="border-b border-border-faint">
              <td className="type-data py-2.5 pr-4 tabular-nums text-foreground">${cost}</td>
              <td className="type-data py-2.5 pr-4 text-right tabular-nums">
                {mintCurve(cost).toFixed(1)}
              </td>
              <td className="type-data py-2.5 text-right tabular-nums">
                {(mintCurve(cost) * REPORTED_MINT_MULTIPLIER).toFixed(1)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[0.85rem] text-subtle">Credits, rounded to one decimal here.</p>

      <div className="signal-rail my-10" aria-hidden />

      <h2 className="type-heading">Trust changes what a day is worth</h2>
      <ul className="mt-4 space-y-3 text-[0.95rem] text-muted">
        <li>
          Verified usage mints the full curve.
        </li>
        <li>
          Reported history earns half. New uploads need qualifying runtime or provider records
          to earn any credits.
        </li>
        <li>
          Quarantined usage earns nothing while held for review. Confirmed synthetic usage remains excluded.
        </li>
      </ul>
      <p className="mt-4 text-[0.95rem] text-muted">
        The daily rate follows the weakest trust level among counted rows.
        See the{" "}
        <Link href="/docs/verification" className="inline-link">
          verification
        </Link>{" "}
        page.
      </p>

      <div className="signal-rail my-10" aria-hidden />

      <h2 className="type-heading">When it lands</h2>
      <ul className="mt-4 space-y-3 text-[0.95rem] text-muted">
        <li>
          {SIGNUP_GRANT_CREDITS} credits when you sign up, so you can trade before your first day
          closes.
        </li>
        <li>
          The daily job runs at 00:20 UTC after a delay for late syncs. A day becomes eligible
          one day after it closes. You can submit today and the previous six UTC days.
          Older scores stay in place.
        </li>
        <li>
          If more eligible usage arrives in time, you receive the difference on a later run.
        </li>
        <li>
          The curve is versioned. Every minted amount records which version produced it, so if the
          parameters ever change, history stays readable.
        </li>
      </ul>

      <div className="signal-rail my-10" aria-hidden />

      <h2 className="type-heading">Credits won</h2>
      <p className="mt-3 text-[0.95rem] text-muted">
        The leaderboard adds your payouts, refunds and sale proceeds, then subtracts the cost of your purchases.
        A market enters the ranking after it settles, in the period of its scheduled settlement.
        Voids refund remaining holdings at cost. Any gains or losses from earlier sales still count.
        Signup and daily credits stay outside this ranking.
      </p>

      <div className="signal-rail my-10" aria-hidden />

      <h2 className="type-heading">Play credits only</h2>
      <p className="mt-3 text-[0.95rem] text-muted">
        You can use credits in prediction markets. You cannot buy, sell, transfer or withdraw them.
      </p>
      <p className="mt-6 text-[0.95rem] text-muted">
        The reasoning behind the parameters is in{" "}
        <a
          className="inline-link"
          href="https://github.com/formidable-oss/tokenburnmarket/blob/main/docs/adr/0004-curved-daily-credit-mint.md"
        >
          ADR 0004
        </a>
        . What you can do with credits is on the{" "}
        <Link href="/docs/markets" className="inline-link">
          markets
        </Link>{" "}
        page.
      </p>
    </article>
  );
}
