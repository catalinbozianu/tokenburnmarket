# tokenburnmarket — Ubiquitous Language

Glossary only. No implementation details.

## Terms

- **Builder** — a signed-in person (GitHub account; handle is the GitHub login). Owns one or more Devices, belongs to Communities, holds Credits.
- **Device** — one connection of a Builder's Machine running the Collector. Bound to the Builder by approving a short code in the browser; identified by a keypair generated on first connect and kept when the Machine reconnects, unless the Builder revoked the Device; the source of all Usage. It may place bets only after its Builder allows it.
- **Machine** — the computer a Device reads Usage from. Every Device starts as a Machine of its own. Devices the Builder marks as the same Machine count each day once, from the most complete copy. Different Machines always add up.
- **Collector** — the local program (`npx tokenburnmarket`) that reads agent history and runtime counters, signs the upload and exposes an MCP server.
- **Usage** — token counts and estimated cost per (Builder, Device, day, provider, model). The only faucet for Credits and the oracle for Markets.
- **Verified** — the signed row passed the checks for its measurement source. Only a Provider report is independent.
- **Credit** — the play currency. Minted from Usage once per closed day on a curve that flattens above a daily kink (whales earn more, not proportionally more), and topped up while its Usage grows, until a week after it could first be minted; a small grant on signup; spent and won on Markets; never bought or cashed out.
- **Credits Won** — over a period: for each Market settled in it, what the Market paid out or refunded plus what selling its shares returned, less what buying them cost. A Market counts once, in the period it settles, so a stake still riding counts for nothing yet and a Voided Market is not a loss. The signup grant and the daily mint are not winnings. One of the three Leaderboard metrics, next to cost and tokens.
- **Community** — a group of Builders with its own leaderboards and Markets. Joined by invite. *Public* Communities appear in the directory; *Unlisted* ones are reachable only by URL and are not indexed. One Builder owns it; the rest are members.
- **Invite Code** — the secret in a Community's join link. Rotating it replaces the code, so every link handed out before stops working; nobody already in is removed.
- **Leaderboard** — a ranking of Builders by a metric over a period, scoped to a Community, a region, or global.
- **Market** — a question about future Usage with a fixed resolution time and 2+ outcomes, priced by a house-backed automated market maker (always liquid; a winning share pays 1 Credit), paid in Credits, resolved automatically from Usage.
- **Position** — a Builder's holding of outcome shares in a Market.
- **Sync** — one signed upload of daily totals, receipts and available runtime evidence. New scoring covers today and the prior six UTC days.
- **Measurement** — a row’s source of evidence. Runtime uses completed T3 Code counters reconciled with history. Provider uses a server-fetched report for a dedicated key. Legacy covers scores accepted before this policy.
- **Receipt Stream** — the ordered hashes of per-message identifiers behind a day's Usage (no content). Lets the server dedupe two Devices reading the same transcripts and judge whether a day's Usage is coherent. Individual receipts expire after seven days; a retained fingerprint identifies exact copies of older streams.
- **Sync Slot** — one of the four shared windows a day (00:00, 06:00, 12:00, 18:00 UTC, fifteen minutes each) in which automatic Syncs land. A Sync a person asks for is never held to one.
- **Trust Level** — *Verified* passes the applicable checks, *Reported* carries weaker receipt evidence and mints at a discount, and *Quarantined* is held out of scoring. A new row needs a Runtime or Provider measurement to qualify at all.
- **Outcome** — one answer to a Market's question. Exactly one Outcome wins at resolution (or the Market is Voided).
- **Voided** — a Market cancelled before or at resolution (e.g. oracle data unusable); all Positions refunded at cost.
- **Hold** — a Market whose resolution waits because Usage it points at is Quarantined. It settles as soon as the review clears; if that has not happened a day later, the Market is Voided.
- **Season** — a Leaderboard period: this week (Mon–Sun UTC), this month, or all-time.
- **Region** — a Builder's self-declared country, and the continent it belongs to; either scopes a Leaderboard and its Markets. The world is the widest Region.
- **Model Race** — a global/regional Market on which model (or provider) burns the most tokens over a period.
- **Top Burner**, **Threshold**, **Head-to-Head** — the Community Market templates: who spends most, will X reach an amount, does A out-burn B.
- **Admin** — a Builder on the deployment's handle list. The only ones who may open a global or Region Market; a Community Market needs membership instead, and the owner can reserve it to themselves. Also the only ones who may review Quarantined Usage.
- **Review** — an Admin's decision about one Quarantined Usage row: approve it as Verified or Reported, which puts the day back into Leaderboards, Credits and Market resolution, or keep it out with a note. Approving only ever adds Credits; a day already minted is never clawed back.
