/** Shared navigation and overview, in the order a new builder needs them. */
export const DOCS_PAGES = [
  { href: "/docs", label: "Overview", icon: "book", blurb: "Find your way around." },
  { href: "/docs/setup", label: "Setup", icon: "computer", blurb: "Install the collector, connect a machine and check your first sync." },
  { href: "/docs/verification", label: "Verification", icon: "verified", blurb: "See which tokens count, how they’re priced and why a local estimate can differ." },
  { href: "/docs/competition", label: "Communities", icon: "trophy", blurb: "Pick your team and see how a day’s usage turns into league points." },
  { href: "/docs/markets", label: "Markets", icon: "market", blurb: "Read a quote, check the question and understand what happens at settlement." },
  { href: "/docs/credits", label: "Credits", icon: "credits", blurb: "Follow the daily calculation from measured usage to your balance." },
] as const;
