# tokenburnmarket design system

The web app uses a charcoal canvas, dense standings and original pixel art. The hierarchy should make it easy to see who leads, how a score changed and what a trade would cost. Keep competing teams, market odds and play credit balances visually distinct.

## Identity

Five bars with heights 3, 5, 9, 6 and 4 make a flame and a depth chart. The hot pixel sits on the tallest bar. Two open corners tie the mark to the Formidable family. Keep the pixel map in `apps/web/src/components/brand/logo.tsx` consistent with the brand assets and favicon. The wordmark is lowercase Geist with “burn” in the primary text color.

The homepage pairs a large, three-line headline with the transparent chip and flame illustration in `apps/web/public/brand/burn.webp`. Its native aspect ratio is 3∶2. Reserve that space before the image loads. The PNG in `apps/web/src/app/burn-share.png` is the same art encoded for the social image renderer. Keep the art decorative and the words selectable. The homepage and sign-in page use a transparent pixel canvas for wind, heat and sparks. Pointer movement steers the flame. Tapping and scrolling feed it. Keep the chip fixed, let activity decay to rest and show the original artwork alone with reduced motion.

## Color

The source of truth is `apps/web/src/app/globals.css`. Components use semantic tokens. The social image renderer uses fixed dark equivalents because it runs outside the page.

| Role | Token | Dark | Light |
| --- | --- | --- | --- |
| Canvas | `--background` | `#0c0d0e` | `#f8f8f5` |
| Panel | `--surface` | `#141517` | `#ffffff` |
| Raised | `--surface-raised` | `#1e2023` | `#f0f0ec` |
| Sunken | `--surface-sunken` | `#0e0f11` | `#f5f5f1` |
| Text | `--foreground` | `#f7f7f5` | `#141518` |
| Secondary text | `--muted-foreground` | `#b6b7bb` | `#52555c` |
| Tertiary text | `--subtle-foreground` | `#999ba2` | `#64676e` |
| Divider | `--border` | `#2b2d30` | `#dedfd9` |
| Action and first team | `--primary` | `#ffda33` | `#1747b0` |
| Action text | `--primary-text` | `#ffdc47` | `#1747b0` |
| Ember | `--ember` | `#ff7950` | `#ad3b1a` |
| Prices and second team | `--cyber` | `#64d5ff` | `#006780` |
| Gain | `--won` | `#6ae1ac` | `#067249` |
| Error or loss | `--destructive` | `#ff8580` | `#ad2926` |

Dark is the default. The explicit choice is stored as `tbm-theme` and applied before paint. Use one primary action per task. The first team's chart line is solid and the second is dashed. Other charts and generated emblems use `--series-0` through `--series-7`. Pair color with a label, sign, marker or line style.

## Type and layout

- Geist handles body copy, navigation, titles and headings. Use `.type-title` for the page title and `.type-heading` for major sections. Give long questions and names room to wrap.
- Geist Pixel Square highlights “tokens?” and large score figures. Geist Pixel Circle appears on link previews. Use pixel type sparingly.
- Geist Mono carries concise labels and tabular data. Apply `.type-data` to values in lists and tables. Align the precision and unit within each column.
- The `.shell` is at most 1200px wide, with 16px, 32px and 56px gutters. Use a 4px spacing scale. Keep rows compact and leave larger gaps between sections.
- Flat, one-pixel borders separate panels. Dot fields belong behind the illustration and team score. Dashed rails divide longer guides. Avoid decorative shadows, glass effects and flashing price indicators.
- At narrow widths, stack secondary controls and put the primary action within reach. Tables keep the rank, name and current value visible. Long commands scroll inside their own focusable line and copy in full.

## Product surfaces

- **Overview** pairs a setup or team action with site totals, a market and the league. Region previews use the full board total even when the list is shortened.
- **League** uses stable pixel emblems for each public team. Weekly and monthly standings link to the same matchup selectors and daily or cumulative chart. Spell out the difference between league points and all eligible tokens.
- **Markets** show the question, scope, trading status and price before details. Keep the live quote, budget, average price, possible payout and downside together. Disable competing actions while an order is pending. Separate open positions, pending results and settled trades.
- **Profiles** distinguish measured cost, raw token counts, credits and winnings. Explain the evidence source next to the totals. Reserve review details for the owner.
- **Link previews** use one 1200 × 630 composition. A specific matchup must use the requested public pair. A closed market shows last prices. Never invent example results for a shared link.

## Motion and accessibility

The short entrance uses `.rise` with 70ms staggered steps. Model history reveals from left to right with a clipped transform. Keep subsequent motion for focus, selection and feedback. Respect reduced motion. Provide a visible focus ring, skip link, semantic headings, at least 40px control targets and keyboard access to each chart. Test both themes from 320px through desktop.

## Voice

Use short, direct sentences and specific numbers. Label time windows in UTC. State what a trade costs, when it closes and what happens on a void. Use “Checked” for the internal verified tier. A provider report is independent. A local runtime record can be edited. Describe each status accurately and avoid promises of tamper-proof scoring.
