"use client";

import { useState, type ReactNode } from "react";
import { loadTimeline, logout } from "./actions";

export interface Overview {
  generated: string;
  totals: { players: number; new_players: number; visitors: number; active_users: number; returning: number; active_now: number; events: number; errors: number; avg_session_min: number; finished_training: number; coins_in_game: number };
  daily: { day: string; visitors: number; users: number; signups: number; fights: number }[];
  funnel: { step: string; n: number }[];
  stages: { stage: number; n: number }[];
  activity: { key: string; n: number; people: number; ever: number }[];
  retention: { day: string; cohort: number; d1: number; d3: number; d7: number }[];
  pages: { path: string; views: number; people: number; avg_sec: number }[];
  exits: { path: string; n: number }[];
  events: { name: string; n: number; people: number }[];
  devices: { device: string; n: number }[];
  sources: { source: string; n: number }[];
  errors: { msg: string; path: string; n: number; last: string }[];
  users: { id: string; username: string; level: number; created_at: string; coins: number; wins: number; losses: number; floor_cleared: number; stage: number; last_seen: string | null; sessions: number; minutes: number | null }[];
}
type Timeline = { t: string; session: string; name: string; path: string | null; props: Record<string, unknown> }[];

/** Where a player stands, in the order the game teaches things. The number is what the database stores. */
const STAGE = [
  "Created an account, never chose a name", "Chose a name, hasn't won the starter fights", "In the starter fights", "Won the starter fights, hasn't killed a monster in training",
  "Training: fighting the first monsters", "Training: killed a monster, fighters below level 5", "Training: level 5, no potion in a shortcut slot", "Training: potion set, not finished",
  "Finished training, Floor 1 not cleared", "Cleared Floor 1", "Cleared Floor 2", "Cleared Floor 3",
];
const stageName = (s: number) => STAGE[s] ?? `Stage ${s}`;

const PAGE: [RegExp, string][] = [[/^\/$/, "Landing / sign-in"], [/^\/login/, "Sign-in"], [/^\/home/, "Guild"], [/^\/training-ground/, "Training ground"], [/^\/floor\/(\d+)/, "Floor"], [/^\/market/, "Market"], [/^\/arena/, "Arena"], [/^\/team/, "Fighters"], [/^\/training/, "Training houses"], [/^\/leaderboard/, "Leaderboard"], [/^\/profile/, "Profile"], [/^\/lobby/, "Lobby"], [/^\/how-to-play/, "How to play"]];
const pageName = (p: string) => { for (const [re, n] of PAGE) { const m = p.match(re); if (m) return n === "Floor" ? (Number(m[1]) > 100 ? `Floor ${Number(m[1]) - 100} boss room` : `Floor ${m[1]}`) : n; } return p; };
const EVENT: Record<string, string> = { floor_enter: "Entered a floor", floor_wipe: "Whole party wiped out", job_taken: "Took a job", job_claimed: "Handed in a job", job_error: "Job board refused something", tutorial_step: "Moved on in the tutorial" };

/** Everything players can do in the game, with the plain name shown on the page. Anything new the database reports still shows, under its own key. */
const ACTIVITY: Record<string, string> = {
  "earn:kill": "Killed monsters on the floors", "earn:quest": "Collected quest rewards", quest_accepted: "Accepted a quest", "earn:first_job": "Finished the first job",
  arena: "Played arena fights", miniboss_killed: "Defeated a special monster", boss_rush: "Set a boss-rush record",
  fighter_new: "Got a new fighter", levelup_chosen: "Picked a level-up bonus", training_started: "Sent a fighter to a training house",
  gear_new: "Got new gear", trinket_new: "Got a trinket", decor_placed: "Decorated the guild",
  "earn:alchemy": "Mixed potions at the Alchemist", "earn:alchemy_sale": "Sold potions",
  listing_created: "Put something on the market", listing_sold: "Bought from the market", offer_made: "Made a market offer",
};
const activityName = (k: string) => ACTIVITY[k] ?? k.replace(/^earn:/, "").replace(/_/g, " ");

const num = (n: number) => n.toLocaleString("en");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "0%");
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
const status = (iso: string | null) => {
  if (!iso) return { t: "No activity tracked", c: "bg-neutral-700 text-neutral-300" };
  const m = (Date.now() - new Date(iso).getTime()) / 60000;
  return m < 5 ? { t: "Online", c: "bg-emerald-500/20 text-emerald-300" } : m < 1440 ? { t: "Today", c: "bg-sky-500/20 text-sky-300" } : m < 4320 ? { t: "Last 3 days", c: "bg-amber-500/20 text-amber-300" } : { t: "Gone quiet", c: "bg-red-500/15 text-red-300" };
};

function Section({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mb-3 text-sm text-neutral-400">{sub}</p>
      {children}
    </section>
  );
}
const Box = ({ children, className = "" }: { children: ReactNode; className?: string }) => <div className={`rounded-xl border border-white/10 bg-white/[0.04] p-4 ${className}`}>{children}</div>;
const Big = ({ label, value, note, tone }: { label: string; value: string; note: string; tone?: string }) => (
  <Box><p className="text-sm text-neutral-400">{label}</p><p className={`text-3xl font-semibold ${tone ?? ""}`}>{value}</p><p className="text-xs text-neutral-500">{note}</p></Box>
);

function Funnel({ steps }: { steps: Overview["funnel"] }) {
  const top = Math.max(1, steps[0]?.n ?? 1);
  let worst = -1, worstLoss = 0;
  steps.forEach((s, i) => { const loss = i ? steps[i - 1].n - s.n : 0; if (loss > worstLoss) { worstLoss = loss; worst = i; } });
  return (
    <Box>
      <ol className="space-y-2">
        {steps.map((s, i) => {
          const lost = i ? Math.max(0, steps[i - 1].n - s.n) : 0;
          return (
            <li key={s.step}>
              <div className="flex items-baseline justify-between gap-2 text-sm"><span>{i + 1}. {s.step}</span><span className="tabular-nums"><b>{num(s.n)}</b> <span className="text-neutral-500">· {pct(s.n, top)}</span></span></div>
              <div className="mt-1 h-3 rounded bg-white/5"><div className={`h-3 rounded ${i === worst ? "bg-red-400" : "bg-amber-400/80"}`} style={{ width: `${Math.max(1.5, (s.n / top) * 100)}%` }} /></div>
              {lost > 0 && <p className={`mt-0.5 text-xs ${i === worst ? "text-red-300" : "text-neutral-500"}`}>↳ {num(lost)} stopped before this step{i === worst ? " (the biggest drop)" : ""}</p>}
            </li>
          );
        })}
      </ol>
    </Box>
  );
}

function Daily({ d }: { d: Overview["daily"] }) {
  const max = Math.max(1, ...d.map((x) => Math.max(x.visitors, x.signups, x.users)));
  return (
    <Box>
      <div className="flex h-32 items-end gap-1">
        {d.map((x) => (
          <div key={x.day} className="flex h-full min-w-0 flex-1 items-end justify-center gap-px" title={`${x.day}: ${x.visitors} visits, ${x.users} players, ${x.signups} new accounts`}>
            <div className="w-1/3 rounded-t bg-sky-400/80" style={{ height: `${(x.visitors / max) * 100}%` }} />
            <div className="w-1/3 rounded-t bg-amber-400/80" style={{ height: `${(x.users / max) * 100}%` }} />
            <div className="w-1/3 rounded-t bg-emerald-400/80" style={{ height: `${(x.signups / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-neutral-500"><span>{d[0]?.day}</span><span>{d[d.length - 1]?.day}</span></div>
      <p className="mt-2 text-xs text-neutral-400"><span className="text-sky-400">■</span> visits <span className="ml-3 text-amber-400">■</span> players who were signed in <span className="ml-3 text-emerald-400">■</span> new accounts</p>
    </Box>
  );
}

function UserPanel({ u, onClose }: { u: Overview["users"][number]; onClose: () => void }) {
  const [tl, setTl] = useState<Timeline | null | undefined>(undefined);
  const [started, setStarted] = useState(false);
  if (!started) { setStarted(true); void loadTimeline(u.id).then(setTl); }
  const sessions = new Map<string, Timeline>();
  for (const e of tl ?? []) sessions.set(e.session, [...(sessions.get(e.session) ?? []), e]);
  const line = (e: Timeline[number]) => e.name === "page_view" ? `Opened ${pageName(e.path ?? "")}` : e.name === "page_leave" ? `Left ${pageName(e.path ?? "")} after ${String(e.props?.sec ?? "?")}s` : e.name === "session_start" ? `Started a visit on ${String(e.props?.device ?? "?")}` : e.name === "error" ? `Error: ${String(e.props?.msg ?? "")}` : `${EVENT[e.name] ?? e.name}${e.props && Object.keys(e.props).length ? ` (${Object.entries(e.props).map(([k, v]) => `${k} ${String(v)}`).join(", ")})` : ""}`;
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <aside className="h-full w-full max-w-md overflow-y-auto border-l border-white/10 bg-neutral-900 p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2"><div><h3 className="text-xl font-semibold">{u.username}</h3><p className="text-sm text-neutral-300">{stageName(u.stage)}</p></div><button onClick={onClose} className="rounded border border-white/15 px-3 py-1 text-sm">Close</button></div>
        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
          {[["Level", u.level], ["Joined", new Date(u.created_at).toLocaleDateString()], ["Last seen", ago(u.last_seen)], ["Visits", u.sessions], ["Time played", `${u.minutes ?? 0} min`], ["Arena", `${u.wins} won, ${u.losses} lost`]].map(([k, v]) => <div key={String(k)} className="rounded bg-white/5 p-2"><dt className="text-xs text-neutral-400">{k}</dt><dd>{v}</dd></div>)}
        </dl>
        <h4 className="mt-5 text-sm font-semibold uppercase text-amber-300">What they did</h4>
        {tl === undefined && <p className="mt-2 text-sm text-neutral-400">Loading…</p>}
        {tl === null && <p className="mt-2 text-sm text-red-400">Couldn&apos;t load. Sign in again.</p>}
        {tl && tl.length === 0 && <p className="mt-2 text-sm text-neutral-400">Nothing tracked for this player yet. Tracking began when the analytics update went live.</p>}
        {[...sessions.entries()].map(([sid, evs]) => (
          <div key={sid} className="mt-4"><p className="text-xs font-semibold text-neutral-400">Visit on {new Date(evs[evs.length - 1].t).toLocaleString()}</p>
            <ol className="mt-1 space-y-1 border-l border-white/10 pl-3 text-sm">{[...evs].reverse().map((e, i) => <li key={i}><span className="mr-1 text-xs text-neutral-500">{new Date(e.t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>{line(e)}</li>)}</ol></div>
        ))}
      </aside>
    </div>
  );
}

const EMPTY: Overview = { generated: "", totals: { players: 0, new_players: 0, visitors: 0, active_users: 0, returning: 0, active_now: 0, events: 0, errors: 0, avg_session_min: 0, finished_training: 0, coins_in_game: 0 }, daily: [], funnel: [], stages: [], activity: [], retention: [], pages: [], exits: [], events: [], devices: [], sources: [], errors: [], users: [] };

export function Dashboard({ data: raw, days }: { data: Overview; days: number }) {
  // Missing pieces (a database that is a version behind the page) show as empty, never as a crash.
  const d: Overview = { ...EMPTY, ...raw, totals: { ...EMPTY.totals, ...raw.totals } };
  const [open, setOpen] = useState<Overview["users"][number] | null>(null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "online" | "stuck" | "quiet">("all");
  const t = d.totals;
  const range = days === 1 ? "today" : `the last ${days} days`;
  const f = d.funnel;
  let worst = 0, worstLoss = 0;
  f.forEach((s, i) => { const loss = i ? f[i - 1].n - s.n : 0; if (loss > worstLoss) { worstLoss = loss; worst = i; } });
  const tips: string[] = [];
  if (f.length > 1 && worstLoss > 0) tips.push(`Most new players are lost before "${f[worst].step}": ${worstLoss} of ${f[worst - 1].n} stopped there.`);
  if (t.new_players > 0) tips.push(`${pct(t.finished_training, t.players)} of all players have finished training.`);
  if (t.active_users > 0) tips.push(`${t.returning} of ${t.active_users} active players came back on more than one day.`);
  if (t.errors > 0) tips.push(`${t.errors} browser errors were recorded. See "Things that broke" below.`);
  const lead = [...d.activity].sort((a, b) => b.ever - a.ever)[0];
  if (lead && t.players) tips.push(`The most common thing players do is "${activityName(lead.key).toLowerCase()}" (${pct(lead.ever, t.players)} of players).`);
  const topExit = d.exits[0];
  if (topExit) tips.push(`Most visits ended on ${pageName(topExit.path)} (${topExit.n}).`);
  const maxStage = Math.max(1, ...d.stages.map((s) => s.n));
  const stageCount = (s: number) => d.stages.find((x) => x.stage === s)?.n ?? 0;
  const users = d.users.filter((u) => u.username.toLowerCase().includes(q.toLowerCase()) && (filter === "all" || (filter === "online" ? status(u.last_seen).t === "Online" : filter === "stuck" ? u.stage < 8 : status(u.last_seen).t === "Gone quiet")));
  const exitMap = new Map(d.exits.map((e) => [e.path, e.n]));
  const maxEv = Math.max(1, ...d.events.map((e) => e.n));
  const unused = Object.keys(ACTIVITY).filter((k) => !d.activity.some((a) => a.key === k)).map(activityName);
  const doneThings = d.activity.reduce((n, a) => n + a.n, 0);
  return (
    <div className="mx-auto max-w-5xl">
      <header className="sticky top-0 z-10 -mx-4 mb-2 flex flex-wrap items-center gap-2 border-b border-white/10 bg-neutral-950/95 px-4 py-3 backdrop-blur">
        <h1 className="mr-2 text-lg font-semibold">Pocket RPG · Players</h1>
        <nav className="flex gap-1" aria-label="Time range">{[[1, "Today"], [7, "7 days"], [14, "14 days"], [30, "30 days"], [90, "90 days"]].map(([n, l]) => <a key={n} href={`/admin?days=${n}`} className={`rounded px-2.5 py-1 text-sm ${n === days ? "bg-amber-400 font-medium text-black" : "border border-white/15"}`}>{l}</a>)}</nav>
        <span className="ml-auto flex items-center gap-2"><span className="hidden text-xs text-neutral-500 sm:inline">Updated {new Date(d.generated).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span><a href={`/admin?days=${days}`} className="rounded border border-white/15 px-2.5 py-1 text-sm">Refresh</a><form action={logout}><button className="rounded border border-white/15 px-2.5 py-1 text-sm">Sign out</button></form></span>
      </header>

      <Section title="At a glance" sub={`Numbers for ${range}.`}>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Big label="Online now" value={num(t.active_now)} note="active in the last 5 minutes" tone="text-emerald-300" />
          <Big label="New players" value={num(t.new_players)} note={`${num(t.players)} accounts in total`} />
          <Big label="Visits" value={num(t.visitors)} note={`${num(t.active_users)} signed-in players`} />
          <Big label="Came back" value={t.active_users ? pct(t.returning, t.active_users) : "–"} note="of active players, on another day" />
        </div>
        {tips.length > 0 && <Box className="mt-3 border-amber-400/30 bg-amber-400/5"><p className="mb-1 text-sm font-semibold text-amber-300">What stands out</p><ul className="list-disc space-y-1 pl-5 text-sm">{tips.map((x) => <li key={x}>{x}</li>)}</ul></Box>}
        {t.events === 0 && <p className="mt-3 rounded border border-white/10 p-3 text-sm text-neutral-400">No visits have been tracked in this period yet. The drop-off and player numbers already work from the game&apos;s own data; visit and screen numbers fill in as people play.</p>}
      </Section>

      <Section title="What players do in the game" sub={`Every kind of activity the game records, not only the tutorial. The bar shows how many of all ${num(t.players)} players have ever done it; the numbers are for ${range}.`}>
        <Box>
          {d.activity.length === 0 ? <p className="text-sm text-neutral-400">No activity recorded yet.</p> : (
            <ul className="space-y-2">
              {[...d.activity].sort((a, b) => b.ever - a.ever || b.n - a.n).map((a) => (
                <li key={a.key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-sm sm:grid-cols-[17rem_1fr_auto]">
                  <span className="col-span-2 sm:col-span-1">{activityName(a.key)}</span>
                  <div className="h-3 rounded bg-white/5"><div className="h-3 rounded bg-violet-400/80" style={{ width: `${t.players ? Math.max(2, (a.ever / t.players) * 100) : 0}%` }} /></div>
                  <span className="text-right tabular-nums"><b>{pct(a.ever, t.players)}</b> <span className="text-xs text-neutral-500">ever · {num(a.n)}× by {a.people} {a.people === 1 ? "player" : "players"} in {range}</span></span>
                </li>
              ))}
            </ul>
          )}
          {unused.length > 0 && d.activity.length > 0 && <p className="mt-3 rounded bg-white/5 p-2 text-xs text-neutral-400">Nobody has done these yet: {unused.join(", ")}.</p>}
          {d.activity.length > 0 && doneThings === 0 && <p className="mt-2 text-xs text-neutral-500">Nothing new happened in {range}; the percentages are all-time.</p>}
        </Box>
      </Section>

      <Section title="Where new players drop off" sub={`Everyone who made an account in ${range}, step by step in the order the game teaches things. The red bar is the biggest loss.`}>
        <Funnel steps={f} />
      </Section>

      <Section title="Where every player is right now" sub="All accounts, by the furthest point they reached. Big bars at early steps mean people stopped there.">
        <Box>
          <ul className="space-y-1.5">
            {STAGE.map((name, i) => (
              <li key={name} className="grid grid-cols-[1fr_auto] items-center gap-x-3 text-sm sm:grid-cols-[18rem_1fr_auto]">
                <span className="col-span-2 sm:col-span-1">{name}</span>
                <div className="h-3 rounded bg-white/5"><div className={`h-3 rounded ${i < 8 ? "bg-sky-400/80" : "bg-emerald-400/80"}`} style={{ width: `${stageCount(i) ? Math.max(2, (stageCount(i) / maxStage) * 100) : 0}%` }} /></div>
                <span className="w-8 text-right tabular-nums">{stageCount(i)}</span>
              </li>
            ))}
          </ul>
        </Box>
      </Section>

      <Section title="Players" sub="Tap a name to see that player's visits and what they did, in order.">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" className="w-40 rounded border border-white/15 bg-black/30 px-2 py-1 text-sm outline-none focus:border-amber-400" />
          {([["all", "Everyone"], ["online", "Online now"], ["stuck", "Still in training"], ["quiet", "Gone quiet"]] as const).map(([k, l]) => <button key={k} onClick={() => setFilter(k)} className={`rounded px-2.5 py-1 text-sm ${filter === k ? "bg-amber-400 font-medium text-black" : "border border-white/15"}`}>{l}</button>)}
        </div>
        <Box className="p-0">
          <ul className="divide-y divide-white/5">
            {users.length === 0 && <li className="p-4 text-sm text-neutral-400">No players match.</li>}
            {users.slice(0, 100).map((u) => { const s = status(u.last_seen); return (
              <li key={u.id}><button onClick={() => setOpen(u)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left hover:bg-white/5">
                <span className="min-w-28 font-medium text-amber-300">{u.username}</span>
                <span className={`rounded px-2 py-0.5 text-xs ${s.c}`}>{s.t}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-neutral-300">{stageName(u.stage)}</span>
                <span className="text-xs text-neutral-500">Lv {u.level} · {u.sessions} visits · {u.minutes ?? 0} min · {ago(u.last_seen)}</span>
              </button></li>); })}
          </ul>
        </Box>
        {users.length > 100 && <p className="mt-1 text-xs text-neutral-500">Showing 100 of {users.length}. Search to narrow.</p>}
      </Section>

      <Section title="Visits per day" sub="How many people showed up each day.">
        <Daily d={d.daily} />
      </Section>

      <Section title="Do players come back?" sub="Of the people who joined on each day, how many opened the game again 1, 3 and 7 days later.">
        <Box className="overflow-x-auto">
          {d.retention.length === 0 ? <p className="text-sm text-neutral-400">No signups in this period.</p> : (
            <table className="w-full text-sm"><thead className="text-left text-xs text-neutral-400"><tr><th className="py-1 font-medium">Joined</th><th className="font-medium">Players</th><th className="font-medium">Next day</th><th className="font-medium">After 3 days</th><th className="font-medium">After 7 days</th></tr></thead>
              <tbody>{d.retention.map((r) => <tr key={r.day} className="border-t border-white/5"><td className="py-1">{r.day}</td><td>{r.cohort}</td>{[r.d1, r.d3, r.d7].map((n, i) => <td key={i}><span className="rounded px-1.5 py-0.5" style={{ background: `rgba(52,211,153,${Math.min(0.6, (r.cohort ? n / r.cohort : 0) * 0.8)})` }}>{pct(n, r.cohort)}</span> <span className="text-xs text-neutral-500">({n})</span></td>)}</tr>)}</tbody></table>
          )}
        </Box>
      </Section>

      <Section title="Screens" sub="Which parts of the game people open, how long they stay, and where visits end. A high number under “ended here” on a screen that should lead somewhere is a problem.">
        <Box className="overflow-x-auto">
          {d.pages.length === 0 ? <p className="text-sm text-neutral-400">Nothing tracked yet.</p> : (
            <table className="w-full text-sm"><thead className="text-left text-xs text-neutral-400"><tr><th className="py-1 font-medium">Screen</th><th className="font-medium">Opened</th><th className="font-medium">People</th><th className="font-medium">Avg time</th><th className="font-medium">Ended here</th></tr></thead>
              <tbody>{d.pages.map((p) => <tr key={p.path} className="border-t border-white/5"><td className="py-1">{pageName(p.path)}</td><td>{p.views}</td><td>{p.people}</td><td>{p.avg_sec}s</td><td>{exitMap.get(p.path) ?? 0}</td></tr>)}</tbody></table>
          )}
        </Box>
      </Section>

      <Section title="What players do" sub="Actions inside the game, and how many different people did each.">
        <Box>
          {d.events.length === 0 ? <p className="text-sm text-neutral-400">Nothing tracked yet.</p> : d.events.slice(0, 15).map((e) => (
            <div key={e.name} className="mb-1.5 grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-2 text-sm"><span className="truncate">{EVENT[e.name] ?? e.name}</span><div className="h-3 rounded bg-white/5"><div className="h-3 rounded bg-amber-400/80" style={{ width: `${Math.max(2, (e.n / maxEv) * 100)}%` }} /></div><span className="tabular-nums">{e.n} <span className="text-xs text-neutral-500">· {e.people} ppl</span></span></div>
          ))}
        </Box>
      </Section>

      <Section title="Who is playing, and on what" sub="Devices and where visitors came from.">
        <div className="grid gap-3 sm:grid-cols-2">
          <Box><p className="mb-1 text-sm font-semibold">Device</p>{d.devices.length ? d.devices.map((x) => <p key={x.device} className="flex justify-between text-sm"><span className="capitalize">{x.device}</span><span>{x.n}</span></p>) : <p className="text-sm text-neutral-400">–</p>}</Box>
          <Box><p className="mb-1 text-sm font-semibold">Came from</p>{d.sources.length ? d.sources.map((x) => <p key={x.source} className="flex justify-between text-sm"><span>{x.source}</span><span>{x.n}</span></p>) : <p className="text-sm text-neutral-400">–</p>}</Box>
        </div>
      </Section>

      <Section title="Things that broke" sub="Errors that happened in players' browsers, most frequent first.">
        <Box>{d.errors.length === 0 ? <p className="text-sm text-emerald-300">No errors recorded. 🎉</p> : <ul className="space-y-2 text-sm">{d.errors.map((e, i) => <li key={i}><p>{e.msg}</p><p className="text-xs text-neutral-500">{e.n}× · {pageName(e.path ?? "")} · last {ago(e.last)}</p></li>)}</ul>}</Box>
      </Section>
      {open && <UserPanel u={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
