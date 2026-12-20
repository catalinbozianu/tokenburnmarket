"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { countries } from "@/lib/countries";
import { saveSettings, type SettingsState } from "./actions";

const initialState: SettingsState = { status: "idle" };
const field =
  "mt-2 h-11 min-w-0 w-full rounded-control border border-border-strong bg-surface-sunken px-3 text-sm text-foreground placeholder:text-subtle";

export function SettingsForm({ country, xHandle }: { country: string | null; xHandle: string | null }) {
  const [state, action, pending] = useActionState(saveSettings, initialState);
  const errors = state.fieldErrors;

  return (
    <form action={action} className="mt-5 min-w-0">
      <label className="block text-sm font-medium" htmlFor="country">Country</label>
      <select id="country" name="country" defaultValue={country ?? ""} className={field}
        aria-invalid={Boolean(errors?.country)} aria-describedby="country-help">
        <option value="">Not set</option>
        {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select>
      <p id="country-help" className={`mt-2 text-[.82rem] ${errors?.country ? "text-destructive" : "text-subtle"}`}>
        {errors?.country ?? "Your public region determines your local leaderboards and markets."}
      </p>

      <label className="mt-5 block text-sm font-medium" htmlFor="xHandle">X handle <span className="font-normal text-subtle">(optional)</span></label>
      <input id="xHandle" name="xHandle" defaultValue={xHandle ?? ""} pattern="@?[A-Za-z0-9_]{1,15}"
        title="Letters, digits and underscore, up to 15 characters." placeholder="@yourhandle" autoComplete="off"
        spellCheck={false} aria-invalid={Boolean(errors?.xHandle)} aria-describedby="handle-help" className={field} />
      <p id="handle-help" className={`mt-2 text-[.82rem] ${errors?.xHandle ? "text-destructive" : "text-subtle"}`}>
        {errors?.xHandle ?? "Adds a public link to your profile. We never post for you."}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save changes"}</Button>
        <span role="status" className={`text-sm ${state.status === "saved" ? "text-won" : "text-destructive"}`}>
          {pending ? "" : state.message}
        </span>
      </div>
    </form>
  );
}
