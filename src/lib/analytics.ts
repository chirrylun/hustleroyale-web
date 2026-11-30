"use client";

import { createClient } from "@/lib/supabase/client";

/** Tiny event tracker: events queue up in memory and go to the database in one batch every few seconds (and when the tab hides). */
interface Ev { name: string; path: string; t: number; props?: Record<string, unknown> }

let queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let sid: string | null = null;

function session(): string {
  if (sid) return sid;
  try {
    sid = sessionStorage.getItem("prpg-sid");
    if (!sid) { sid = crypto.randomUUID().replace(/-/g, ""); sessionStorage.setItem("prpg-sid", sid); }
  } catch { sid = Math.random().toString(36).slice(2) + Date.now().toString(36); }
  return sid;
}

export function flush() {
  if (timer) { clearTimeout(timer); timer = null; }
  if (!queue.length) return;
  const batch = queue.slice(0, 40);
  queue = queue.slice(40);
  void createClient().rpc("track_events", { p_session: session(), p_events: batch }).then(({ error }) => {
    if (error) queue = [...batch, ...queue].slice(0, 120); // retry later, but never grow without limit
  }, () => { queue = [...batch, ...queue].slice(0, 120); });
  if (queue.length) timer = setTimeout(flush, 1500);
}

/** Record something that happened. Cheap and safe to call anywhere on the client; never throws. */
export function track(name: string, props?: Record<string, unknown>) {
  try {
    if (typeof window === "undefined") return;
    queue.push({ name, path: location.pathname, t: Date.now(), props });
    if (queue.length >= 20) flush();
    else if (!timer) timer = setTimeout(flush, 5000);
  } catch { /* analytics must never break the game */ }
}
