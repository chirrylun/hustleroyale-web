"use client";

import { useActionState, useEffect } from "react";
import { login } from "./actions";

export function LoginForm() {
  const [err, act, pending] = useActionState(login, null);
  // A full page load, not a client-side navigation: nothing to fetch, nothing to fail half way.
  useEffect(() => { if (err === "ok") location.replace("/admin"); }, [err]);
  const field = "w-full rounded border border-white/15 bg-black/30 px-3 py-2 text-base text-white outline-none focus:border-amber-400";
  return (
    <form action={act} className="mx-auto mt-[18vh] w-full max-w-xs space-y-3 rounded-lg border border-white/10 bg-white/5 p-6">
      <h1 className="text-xl font-semibold text-white">Admin</h1>
      <input name="username" autoComplete="username" placeholder="Username" required className={field} />
      <input name="password" type="password" autoComplete="current-password" placeholder="Password" required className={field} />
      {err && err !== "ok" && <p role="alert" className="text-sm text-red-400">{err}</p>}
      <button disabled={pending} className="w-full rounded bg-amber-400 py-2 font-medium text-black disabled:opacity-60">{pending ? "Checking…" : "Sign in"}</button>
    </form>
  );
}
