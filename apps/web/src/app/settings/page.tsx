import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentBuilder } from "@/auth";
import { CreditsPanel } from "@/components/credits/credits-panel";
import { AgentSetup } from "@/components/setup/agent-setup";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Glyph } from "@/components/ui/glyph";
import { recentCreditEntries } from "@/lib/credit-queries";
import { OWN_MACHINE, devicesWithUsage, machinePeer, type DeviceSummary } from "@/lib/device-queries";
import { agentSetupPrompt } from "@/lib/setup-prompt";
import { revokeDevice, setDeviceMachine, setDeviceTrading, signOutAction } from "./actions";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = {
  title: "Settings",
  description: "Manage your profile, connected computers, trading access and credits.",
  robots: { index: false, follow: false },
};

const syncedAt = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "medium", timeStyle: "short" });
const connectedOn = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", dateStyle: "medium" });
const money = (usd: number) => usd.toLocaleString("en-US", { style: "currency", currency: "USD" });

function deviceLabel(device: DeviceSummary) {
  return `${device.name}, connected ${connectedOn.format(device.createdAt)}`;
}

function DeviceRow({ device, devices }: { device: DeviceSummary; devices: DeviceSummary[] }) {
  const others = devices.filter((entry) => entry.id !== device.id);
  const peer = machinePeer(device, devices);
  return (
    <li className="min-w-0 px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="min-w-0 font-semibold tracking-tight wrap-anywhere">{device.name}</h3>
        {device.revokedAt ? <Badge>revoked</Badge> : <Badge tone={device.canTrade ? "verified" : "neutral"}>
          {device.canTrade ? "Bets allowed" : "Sync only"}
        </Badge>}
        {!device.lastSyncAt && <Badge>Never synced</Badge>}
      </div>
      <p className="mt-1 text-[.82rem] text-muted">
        Connected {connectedOn.format(device.createdAt)}
        {device.lastSyncAt && <> · Last sync {syncedAt.format(device.lastSyncAt)} UTC</>}
      </p>
      {device.firstDay && device.lastDay && (
        <p className="mt-1 text-[.82rem] text-muted">
          {device.firstDay} to {device.lastDay} · <span className="font-medium text-foreground">{money(device.countedCostUsd)} counted</span>
        </p>
      )}
      {others.length > 0 && (
        <form action={setDeviceMachine} className="mt-4 flex min-w-0 items-center gap-2">
          <input type="hidden" name="deviceId" value={device.id} />
          <label className="sr-only" htmlFor={`machine-${device.id}`}>Machine for {deviceLabel(device)}</label>
          <select
            id={`machine-${device.id}`}
            name="machine"
            defaultValue={peer?.id ?? OWN_MACHINE}
            className="h-11 min-w-0 flex-1 truncate rounded-control border border-border-strong bg-surface-sunken px-3 text-sm text-foreground"
          >
            <option value={OWN_MACHINE}>Its own machine</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>Same machine as {deviceLabel(other)}</option>
            ))}
          </select>
          <Button type="submit" variant="secondary" aria-label={`Save machine for ${device.name}`}>Save</Button>
        </form>
      )}
      {!device.revokedAt && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <form action={setDeviceTrading}>
            <input type="hidden" name="deviceId" value={device.id} />
            <input type="hidden" name="canTrade" value={device.canTrade ? "off" : "on"} />
            <Button type="submit" variant="secondary">{device.canTrade ? "Stop bets" : "Allow bets"}</Button>
          </form>
          <form action={revokeDevice}>
            <input type="hidden" name="deviceId" value={device.id} />
            <Button type="submit" variant="ghost" className="text-destructive hover:text-destructive">Revoke</Button>
          </form>
        </div>
      )}
    </li>
  );
}

export default async function SettingsPage() {
  const builder = await currentBuilder();
  if (!builder) redirect("/signin?next=/settings");
  const [devices, creditEntries] = await Promise.all([
    devicesWithUsage(builder.id),
    recentCreditEntries(builder.id),
  ]);
  const active = devices.filter((device) => !device.revokedAt);

  return (
    <div className="shell page">
      <header className="flex flex-wrap items-center justify-between gap-5">
        <div className="flex min-w-0 items-center gap-4">
          <Avatar handle={builder.handle} url={builder.avatarUrl} size={64} />
          <div className="min-w-0">
            <p className="eyebrow mb-2">Account settings</p>
            <h1 className="type-title">@{builder.handle}</h1>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button as={Link} href={`/@${builder.handle}`} variant="secondary">Public profile<Glyph name="arrow" size={16} /></Button>
          <form action={signOutAction}><Button type="submit" variant="ghost">Sign out</Button></form>
        </div>
      </header>

      {!active.length && (
        <div className="mt-8 min-w-0">
          <AgentSetup prompt={agentSetupPrompt(builder.handle)} />
        </div>
      )}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section id="devices" className="panel min-w-0">
          <div className="p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="type-heading flex items-center gap-2.5 capitalize"><Glyph name="computer" size={22} className="text-primary" />devices</h2>
              <Button as={Link} href="/docs/setup" variant="secondary" className="max-[380px]:px-2.5">
                <Glyph name="plus" size={16} />{active.length ? "Connect another computer" : "Connect a computer"}
              </Button>
            </div>
            {devices.length ? (
              <>
                <p className="mt-4 text-sm text-muted">
                  Allow bets only on computers you trust to spend your play credits. Revoking a device stops future requests and keeps its history.
                </p>
                {devices.length > 1 && <p className="mt-3 text-sm text-muted">
                  Connected the same computer twice? Group its devices so only the most complete copy of each day counts.
                </p>}
              </>
            ) : <p className="mt-4 text-sm text-muted">No device yet. Start with the prompt above.</p>}
          </div>
          {devices.length > 0 && (
            <ul className="divide-y divide-border border-t border-border">
              {devices.map((device) => <DeviceRow key={device.id} device={device} devices={devices} />)}
            </ul>
          )}
          <p className="border-t border-border px-4 py-4 text-[.82rem] text-muted sm:px-6">
            Missing usage? Check that your collector is on 0.6.0 or later. New scores need matching runtime or provider records.{" "}
            <Link href="/docs/setup#update" className="font-medium text-primary-text hover:underline">Update and sync</Link>
          </p>
        </section>

        <section id="profile" className="panel min-w-0 p-4 sm:p-6">
          <h2 className="type-heading flex min-h-10 items-center gap-2.5"><Glyph name="globe" size={22} className="text-primary" />Profile details</h2>
          <SettingsForm country={builder.country} xHandle={builder.xHandle} />
        </section>
      </div>
      <div className="mt-6">
        <CreditsPanel balance={builder.creditBalance} entries={creditEntries} />
      </div>
    </div>
  );
}
