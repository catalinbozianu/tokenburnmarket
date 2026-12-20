import Link from "next/link";

const STEPS = [
  { title: "Earn credits", body: "Connect a coding agent. Eligible usage earns play credits each day. There are no cash deposits or withdrawals." },
  { title: "Back an outcome", body: "Set your budget and check the average price. Buying 10 shares at 20¢ each costs 2 credits. A win pays 10 credits. A loss costs your 2." },
  { title: "Follow the result", body: "Sell before close or hold through settlement. The market rules show what counts, when results are due and when open positions get refunded." },
] as const;

export function HowToPlay({ open }: { open: boolean }) {
  return (
    <details open={open} className="group rounded-(--radius-panel) border border-border bg-surface">
      <summary className="type-label flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 sm:px-6 [&::-webkit-details-marker]:hidden">
        <span>How to play</span>
        <span aria-hidden className="text-subtle transition-transform duration-150 group-open:rotate-45">
          +
        </span>
      </summary>
      <ol className="grid gap-6 border-t border-border-faint px-5 py-5 sm:grid-cols-3 sm:px-6">
        {STEPS.map((step, index) => (
          <li key={step.title} className="min-w-0">
            <p className="type-data text-[0.78rem] text-primary-text tabular-nums">
              {String(index + 1).padStart(2, "0")}
            </p>
            <h3 className="mt-1.5 text-[0.98rem]">{step.title}</h3>
            <p className="mt-1.5 text-[0.88rem] text-muted">{step.body}</p>
          </li>
        ))}
      </ol>
      <p className="border-t border-border-faint px-5 py-3 text-[0.82rem] text-subtle sm:px-6">
        The percentages reflect current prices. Trades move those prices.{" "}
        <Link href="/docs/markets" className="underline decoration-border-strong hover:text-foreground">
          The full rules
        </Link>
      </p>
    </details>
  );
}
