import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="shell page">
      <div className="panel dot-field flex min-h-96 flex-col items-center justify-center px-6 py-14 text-center">
        <p className="font-display text-8xl leading-none text-primary">404</p>
        <h1 className="type-heading mt-6">Page not found</h1>
        <p className="mt-2 text-sm text-muted">Check the link or pick up the latest standings.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button as={Link} href="/leaderboard">Leaderboard</Button>
          <Button as={Link} href="/" variant="secondary">Go home</Button>
        </div>
      </div>
    </div>
  );
}
