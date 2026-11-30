"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { flush, track } from "@/lib/analytics";

const device = () => (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? (Math.min(innerWidth, innerHeight) >= 600 ? "tablet" : "phone") : "desktop");

/** Page views, time on each page, a heartbeat while the tab is open, and uncaught errors. Renders nothing. */
export function Analytics() {
  const path = usePathname();
  const since = useRef({ path: "", at: 0 });

  useEffect(() => {
    try {
      if (!sessionStorage.getItem("prpg-started")) {
        sessionStorage.setItem("prpg-started", "1");
        let ref = "";
        try { ref = document.referrer ? new URL(document.referrer).hostname : ""; } catch { /* ignore */ }
        const q = new URLSearchParams(location.search);
        track("session_start", { device: device(), ref: ref === location.hostname ? "" : ref, utm: q.get("utm_source") ?? undefined, w: innerWidth, h: innerHeight, lang: navigator.language, tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
      }
    } catch { /* ignore */ }
    const onErr = (e: ErrorEvent) => track("error", { msg: String(e.message).slice(0, 300), src: String(e.filename ?? "").split("/").pop() });
    const onRej = (e: PromiseRejectionEvent) => track("error", { msg: `unhandled: ${String(e.reason?.message ?? e.reason).slice(0, 280)}` });
    const leave = () => {
      const s = since.current;
      if (s.path && s.at) track("page_leave", { sec: Math.round((Date.now() - s.at) / 1000) });
      flush();
    };
    const vis = () => { if (document.visibilityState === "hidden") leave(); else since.current.at = Date.now(); };
    const beat = setInterval(() => { if (document.visibilityState === "visible") track("heartbeat"); }, 30_000);
    addEventListener("error", onErr); addEventListener("unhandledrejection", onRej);
    document.addEventListener("visibilitychange", vis); addEventListener("pagehide", leave);
    return () => { clearInterval(beat); removeEventListener("error", onErr); removeEventListener("unhandledrejection", onRej); document.removeEventListener("visibilitychange", vis); removeEventListener("pagehide", leave); };
  }, []);

  useEffect(() => {
    if (path.startsWith("/admin")) return;
    const s = since.current;
    if (s.path && s.path !== path) track("page_leave", { sec: Math.round((Date.now() - s.at) / 1000) });
    since.current = { path, at: Date.now() };
    track("page_view");
  }, [path]);

  return null;
}
