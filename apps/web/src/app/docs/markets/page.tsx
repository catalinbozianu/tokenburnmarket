import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { SIGNUP_GRANT_CREDITS } from "@tokenburnmarket/core";

export const metadata: Metadata = {
  title: "Markets",
  description: "How a market opens, how to read a trade quote and what decides the winner or a refund.",
  alternates: { canonical: "/docs/markets" },
};

const rules = [
  {
    name: "Head-to-Head",
    text: "Two named builders compete on usage cost. Each can only back their own side. Both need positive verified cost. A tie or a missing score voids the market.",
  },
  {
    name: "Top Burner",
    text: "The roster locks when trading opens. Racers can only buy their own outcome, including “Someone else” if it covers them. The highest verified cost wins, with tokens breaking a tie. A tie on both, or fewer than two builders with positive cost, voids the market. Up to eight builders get their own outcome. For larger teams the first seven are named and “Someone else” covers the rest of the original roster.",
  },
  {
    name: "Threshold",
    text: "A named builder must reach the target during the next UTC week. Trading stops before that week begins. The builder being measured cannot buy either side. Positive verified cost below the target settles as a miss. Zero or missing cost voids the market.",
  },
  {
    name: "Model Race",
    text: "The single model with the most verified tokens wins. “Another model” covers an unnamed winner. Ties favor the model listed first at opening, with unnamed models last. At least two models must record positive usage. Country races use the builders in that country when trading opened.",
  },
] as const;

export default function DocsMarketsPage() {
  return (
    <article>
      <p className="eyebrow"><Glyph name="market" size={16} />Markets</p>
      <h1 className="type-title mt-3">From quote to payout</h1>
      <p className="page-intro mt-4">
        Pick the outcome you expect. Each winning share pays one play credit. Losing shares pay zero.
        Your {SIGNUP_GRANT_CREDITS} starting credits have no cash value.
      </p>
      <section className="panel mt-8 p-5 sm:p-6">
        <h2 className="mb-4 text-lg font-semibold">Example trade</h2>
        <dl className="grid gap-3 text-sm text-muted sm:grid-cols-3">
          {[
            ["Buy 25 shares", "10 cr"], ["Average price", "40¢"], ["If you win", "25 cr"],
          ].map(([label, amount]) => (
            <div key={label} className="flex items-baseline justify-between sm:block">
              <dt>{label}</dt><dd className="type-data mt-1 text-xl text-foreground">{amount}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 border-t border-border pt-4 text-sm">
          Hold until settlement to earn <strong className="text-won">15 credits of profit</strong> if you win,
          or lose the 10 credits you paid if you’re wrong.
        </p>
      </section>

      <h2 className="type-heading mt-10">Read the quote before you trade</h2>
      <p className="mt-3 text-muted">
        A displayed 40% means the next fraction of a share costs about 0.40 credits.
        The market maker adjusts prices with each trade. Buying raises the price and selling lowers it.
        Larger orders move the price more, so the average price in your quote can differ from the displayed odds.
      </p>
      <p className="mt-3 text-muted">
        Choose a credit budget or enter a number of shares. The website caps a buy at the budget or the displayed cost.
        It checks the current price again when your order reaches the server.
        If the average price moves more than 1% against you, review a new quote before resubmitting.
        You can sell shares you hold before trading closes.
      </p>
      <p className="mt-3 text-muted">
        Credits and shares use four decimal places. Buy costs round up, sale proceeds round down,
        and a sale that would return zero credits is rejected.
      </p>
      <h2 className="type-heading mt-10">What decides a market?</h2>
      <p className="mt-3 text-muted">
        Check the rules on each market for the exact dates. New markets use positive, verified usage with qualifying
        evidence. Duplicate receipts and final exclusions do not count. Team point caps apply only to the community league.
        Earlier markets retain the rules shown when they opened.
      </p>
      <dl className="mt-5 divide-y divide-border border-y border-border">
        {rules.map(({ name, text }) => (
          <div className="py-5" key={name}>
            <dt className="font-semibold">{name}</dt>
            <dd className="mt-2 text-muted">{text}</dd>
          </div>
        ))}
      </dl>

      <h2 className="type-heading mt-10">Opening a question</h2>
      <p className="mt-3 text-muted">
        Community members can buy in their team’s markets. Owners choose whether members can open questions too.
        A community needs at least two members. Only admins can open worldwide or country races.
        The scheduled job also opens a daily global Model Race and eligible weekly Top Burner markets.
      </p>
      <p className="mt-3 text-muted">
        Each week allows one Head-to-Head per pair, one Threshold per builder and one Top Burner per community.
        Reversing a pair, changing the target or using another community with the same roster cannot create a second copy.
      </p>

      <h2 className="type-heading mt-10">Settlement and refunds</h2>
      <p className="mt-3 text-muted">
        Weeks run Monday through Sunday UTC. Trading normally closes at the end of the measured period.
        Threshold trading closes at its start. The nightly job reads usage after an extra day for late syncs.
        If a relevant record still needs review, the market waits another day. An unresolved review then voids it.
      </p>
      <p className="mt-3 text-muted">
        A void refunds the remaining cost of shares still held. Completed sales stand, so you can still have a gain or loss.
        That net result counts toward credits won. Voids stay out of your win rate.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-5">
        <Button as={Link} href="/markets">Browse markets <Glyph name="arrow" size={16} /></Button>
        <Link className="text-sm text-primary-text hover:underline" href="/docs/credits">How to earn credits</Link>
      </div>
    </article>
  );
}
