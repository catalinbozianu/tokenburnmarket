import Link from "next/link";
import { auth } from "@/auth";
import { Logo } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { GitHubIcon } from "@/components/ui/icons";
import { isAdmin } from "@/lib/admin";
import { Disclosure, NavLinks } from "./nav-links";
import { ThemeToggle } from "./theme-toggle";

export async function SiteHeader() {
  const session = await auth();
  const handle = session?.user?.handle;
  const account = handle ? (
    <>
      <Link href={`/@${handle}`}>My profile</Link>
      <Link href="/markets?tab=mine">My positions</Link>
      <Link href="/settings">Settings</Link>
      {isAdmin(handle) && <Link href="/admin">Admin</Link>}
    </>
  ) : null;
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="shell flex h-16 items-center justify-between gap-1 sm:gap-4 lg:h-[4.5rem]">
        <Link href="/" className="flex items-center rounded-sm max-[380px]:[&_svg]:hidden max-[420px]:[&_span]:text-base" aria-label="tokenburnmarket home">
          <Logo />
        </Link>
        <nav className="hidden h-full gap-5 lg:flex xl:gap-7" aria-label="Primary">
          <NavLinks />
        </nav>
        <div className="flex items-center gap-0.5 sm:gap-2">
          <div className="hidden min-[440px]:block"><ThemeToggle /></div>
          {handle ? (
            <Disclosure
              id="account"
              label={`Account for @${handle}`}
              className="hidden lg:block"
              trigger={<><Avatar handle={handle} url={session?.user?.image} size={30} />
                <span className="max-w-[9ch] truncate text-sm font-medium">{handle}</span>
                <Glyph name="down" size={14} className="text-muted" /></>}>
              {account}
            </Disclosure>
          ) : (
            <Button as={Link} href="/signin" variant="secondary" className="max-sm:px-2.5">
              <GitHubIcon /><span>Sign in<span className="hidden xl:inline"> with GitHub</span></span>
            </Button>
          )}
          <Disclosure id="navigation" label="Navigation" className="lg:hidden">
            <NavLinks />
            {account && <><hr className="my-1 border-border" />{account}</>}
            <div className="flex items-center justify-between border-t border-border pl-3 text-sm text-muted min-[440px]:hidden">Theme <ThemeToggle /></div>
          </Disclosure>
        </div>
      </div>
    </header>
  );
}
