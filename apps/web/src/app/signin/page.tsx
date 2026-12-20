import type { Metadata } from "next";
import { Burn } from "@/components/brand/burn";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth, devSignInHandle, signIn } from "@/auth";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { GitHubIcon } from "@/components/ui/icons";
import { safeInternalPath } from "@/lib/profile";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in with GitHub to claim your handle, connect a machine and turn eligible usage into credits.",
};

export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const { next } = await searchParams;
  const redirectTo = safeInternalPath(typeof next === "string" ? next : null, "/settings");
  const session = await auth();
  if (session?.user?.handle) redirect(`/@${session.user.handle}`);

  return (
    <div className="shell page">
      <div className="mx-auto grid max-w-5xl items-center gap-6 md:grid-cols-2 md:gap-12 md:py-12">
        <div aria-hidden className="relative isolate mx-auto w-[54%] max-w-lg md:w-full">
          <div className="dot-field absolute -inset-x-5 inset-y-0 -z-10 opacity-70 [mask-image:radial-gradient(ellipse,black,transparent_75%)]" />
          <Burn />
        </div>
        <section className="rise min-w-0">
          <p className="eyebrow mb-4"><Glyph name="flame" />Builder sign in</p>
          <h1 className="type-title">Claim your handle</h1>
          <p className="page-intro">Your GitHub name and avatar become your public profile. Join a team, track agent usage and trade with play credits.</p>
          {devSignInHandle ? (
            <form action={async () => {
              "use server";
              await signIn("dev", { redirectTo });
            }} className="mt-7">
              <p className="mb-3 text-sm text-muted">Local development sign-in. GitHub OAuth is disabled here.</p>
              <Button type="submit" className="min-h-12 w-full wrap-anywhere whitespace-normal">Sign in as {devSignInHandle}</Button>
            </form>
          ) : (
            <form action={async () => {
              "use server";
              await signIn("github", { redirectTo });
            }} className="mt-7">
              <Button type="submit" className="min-h-12 w-full"><GitHubIcon />Sign in with GitHub</Button>
            </form>
          )}
          <p className="mt-5 border-t border-border pt-5 text-sm text-muted">
            Connecting a computer takes a separate approval.{" "}
            <Link href="/docs/setup" className="font-medium text-primary-text hover:underline">See setup steps</Link>
          </p>
        </section>
      </div>
    </div>
  );
}
