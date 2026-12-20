# ADR 0010 — A public community league and explicit market terms

Proposed for the redesign, 2026-12-20

## Context

A board of individual builders rewards raw usage. A team contest also needs a rule for overlapping memberships, very large groups and late joins. A market needs a stable answer to who can win, what counts and when trading stops. Existing trades carry the terms in effect when the market opened.

## Decision

### Community league

- Compare public communities over the current UTC week (Monday start) or month. The standings, team page, comparison and shared score image use the same totals. An unlisted community cannot be selected by guessing its slug.
- A builder contributes to the public community they joined earliest among current memberships. A stable community ID breaks a timestamp tie. Only whole UTC days of membership count. A join at exactly midnight qualifies that day. A join after midnight starts the next day.
- Sum eligible tokens per builder and UTC day. Take the three largest totals, capped at 100 million points each. A community can score 300 million points per day. Equal totals share a rank and zero scores stay unranked. The comparison also shows uncapped eligible tokens and the number of active builders.
- Standings are recalculated from current memberships. Leaving or changing visibility can remove points and shift eligible days to another existing membership. An eligible late upload can change a past day. There are no historical prizes or credits for league points.

### Eligible evidence

The league and version 2 markets count positive, verified, nonduplicate usage on active days. Receipt-backed rows need a fingerprint and a positive receipt count. A server-fetched provider report is eligible without local receipts. Identical sets are deduplicated before filtering to a team or market. Reported usage, quarantine and final invalidations are excluded.

Measurement and trust are separate. New scores require runtime or provider evidence under the measurement policy in ADR 0009. Earlier accepted rows keep their source. A signed local record can be edited by its owner. These controls limit duplicate credit and implausible results. They cannot establish that every local event represents genuine work.

### Markets

- Store version 2 in the existing template parameters. Earlier markets use their original rules, timing, liquidity and positions.
- Top Burner freezes the opening roster. Up to eight members are named. With a larger field, seven are named and the rest share one outcome. Positive cost from at least two eligible members is required. Cost leads, tokens break a tie, and a tie on both voids the market.
- Head-to-Head requires positive cost from both builders. Equal cost voids the market.
- Head-to-Head and Top Burner participants can buy only their own outcome, including a pooled outcome that covers them. They can still sell. This removes a direct incentive to lose, though participants can still time their uploads.
- Threshold trading ends before the measured week starts. The subject cannot buy either outcome. Missing or zero cost voids the market. A positive cost below the target settles as a miss.
- Model Race requires two models with positive tokens. A country race freezes the eligible builders at opening. The largest single model total wins, with ties going to the first model listed at opening ahead of unnamed models.
- The server reconstructs and checks the preview at submission. Manual and scheduled openings share uniqueness checks. Reversing a pair, changing a threshold or reopening the same Top Burner field in another community cannot create a duplicate weekly market. A conflict outside the requested scope does not disclose a market ID.
- Resolve after a full day for late uploads. Pending reviews can hold settlement for one more day. Final exclusions never hold up a result. A void refunds the cost of open shares. Completed sales stand.

### Trading

Recheck market status, membership for purchases, balances and quotes inside the transaction. Competing debits serialize on the builder, then read the current ledger balance in a fresh statement. Credits and shares use four decimal places. Round payments up and proceeds down. Reject trades below the usable precision and purchases above the submitted budget. The browser and the agent API use the same trading rules.

## Consequences

The cap and three scoring slots make a small team competitive. A larger roster still offers more chances to fill all three slots. One account may participate in several community boards and markets, but can contribute to one league team at a time. Market payouts, credits won, raw usage rankings and league points remain separate measures.
