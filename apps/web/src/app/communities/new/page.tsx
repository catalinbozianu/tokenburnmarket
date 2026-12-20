import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { Glyph } from "@/components/ui/glyph";
import { NewCommunityForm } from "./new-community-form";

export const metadata: Metadata = {
  title: "New community",
  description: "Create a community with its own leaderboards and markets.",
  robots: { index: false, follow: false },
};

export default async function NewCommunityPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin?next=/communities/new");
  return (
    <div className="shell page grid items-start gap-8 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
      <div>
        <Link href="/communities" className="eyebrow mb-4 hover:underline"><Glyph name="back" size={16} />Community league</Link>
        <h1 className="type-title">Start a community</h1>
        <p className="page-intro">Invite builders to your own leaderboard and prediction markets. You control who can open markets and who stays on the team.</p>
        <div className="mt-8 border-l-2 border-primary pl-5">
          <h2 className="type-heading">Ready to compete?</h2>
          <p className="mt-2 max-w-[42ch] text-sm text-muted">Public teams enter the league. Each builder can score for one team at a time, starting on their first full day.</p>
        </div>
      </div>
      <NewCommunityForm />
    </div>
  );
}
