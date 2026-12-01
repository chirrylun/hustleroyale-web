"use client";

import { useState, type ReactNode } from "react";
import { loadTimeline, logout } from "./actions";

export interface Overview {
  generated: string;
  totals: { players: number; new_players: number; visitors: number; active_users: number; active_now: number; events: number; errors: number; avg_session_min: number; coins_in_game: number };
  daily: { day: string; visitors: number; users: number; signups: number; fights: number }[];
  funnel: { step: string; n: number }[];
  tutorial: { step: number; n: number }[];
  floors: { floor: number; cleared: number; n: number }[];
  levels: { level: number; n: number }[];
  retention: { day: string; cohort: number; d1: number; d3: number; d7: number }[];
  pages: { path: string; views: number; people: number; avg_sec: number }[];
  exits: { path: string; n: number }[];
  events: { name: string; n: number; people: number }[];
  devices: { device: string; n: number }[];
  sources: { source: string; n: number }[];
  errors: { msg: string; path: string; n: number; last: string }[];
  users: { id: string; username: string; level: number; created_at: string; tutorial_step: number; floor_unlocked: number; floor_cleared: number; coins: number; wins: number; losses: number; last_seen: string | null; sessions: number; events: number; minutes: number | null }[];
}
type Timeline = { t: string; session: string; name: string; path: string | null; props: Record<string, unknown> }[];

const num = (n: number) => n.toLocaleString("en");
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "–");

function Card({ title, hint, children, wide }: { title: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`rounded-lg border border-white/10 bg-white/[0.04] p-4 ${wide ? "lg:col-span-2" : ""}`}>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-amber-300">{title}</h2>
      {hint && <p className="mb-2 text-xs text-neutral-400">{hint}</p>}
      <div className="mt-2">{children}</div>
    </section>
  );
}
const Stat = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
  <div className="rounded-lg border border-white/10 bg-white/[0.04] p-3"><p className="text-xs uppercase text-neutral-400">{label}</p><p className="text-2xl font-semibold">{value}</p>{sub && <p className="text-xs text-neutral-500">{sub}</p>}</div>
);
const Bar = ({ label, n, max, extra }: { label: string; n: number; max: number; extra?: string }) => (
  <div className="mb-1 grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-2 text-sm">
    <span className="truncate text-neutral-300" title={label}>{label}</span>
    <div className="h-4 rounded bg-white/5"><div className="h-4 rounded bg-amber-400/80" style={{ width: `${max ? Math.max(2, (n / max) * 100) : 0}%` }} /></div>
    <span className="tabular-nums text-neutral-200">{num(n)}{extra && <span className="ml-1 text-xs text-neutral-500">{extra}</span>}</span>
  </div>
);
const Table = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-left text-sm"><thead className="text-xs uppercase text-neutral-400"><tr>{head.map((h) => <th key={h} className="whitespace-nowrap py-1 pr-3 font-medium">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-white/5">{r.map((c, j) => <td key={j} className="whitespace-nowrap py-1 pr-3 tabular-nums">{c}</td>)}</tr>)}</tbody></table>
  </div>
);

function Daily({ d }: { d: Overview["daily"] }) {
  const max = Math.max(1, ...d.map((x) => Math.max(x.visitors, x.signups, x.users)));
  return (
    <div>
      <div className="flex h-36 items-end gap-1">
        {d.map((x) => (
          <div key={x.day} className="flex h-full min-w-0 flex-1 items-end justify-center gap-px" title={`${x.day}: ${x.visitors} visitors, ${x.users} signed-in, ${x.signups} signups, ${x.fights} arena fights`}>
            <div className="w-1/3 rounded-t bg-sky-400/80" style={{ height: `${(x.visitors / max) * 100}%` }} />
            <div className="w-1/3 rounded-t bg-amber-400/80" style={{ height: `${(x.users / max) * 100}%` }} />
            <div className="w-1/3 rounded-t bg-emerald-400/80" style={{ height: `${(x.signups / max) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-neutral-500"><span>{d[0]?.day}</span><span>{d[d.length - 1]?.day}</span></div>
      <p className="mt-1 text-xs text-neutral-400"><span className="text-sky-400">■</span> visitors <span className="ml-2 text-amber-400">■</span> signed-in players <span className="ml-2 text-emerald-400">■</span> new accounts</p>
    </div>
  );
}

function UserPanel({ u, onClose }: { u: Overview["users"][number]; onClose: () => void }) {
  const [tl, setTl] = useState<Timeline | null | undefined>(undefined);
  const [started, setStarted] = useState(false);
  if (!started) { setStarted(true); void loadTimeline(u.id).then(setTl); }
  const sessions = new Map<string, Timeline>();
  for (const e of tl ?? []) sessions.set(e.session, [...(sessions.get(e.session) ?? []), e]);
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <aside className="h-full w-full max-w-md overflow-y-auto border-l border-white/10 bg-neutral-900 p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between"><div><h3 className="text-lg font-semibold">{u.username}</h3><p className="text-xs text-neutral-400">Lv {u.level} · tutorial step {u.tutorial_step} · floor {u.floor_unlocked} open, {u.floor_cleared} cleared · {u.wins}W/{u.losses}L · {num(u.coins)} coins</p></div><button onClick={onClose} className="rounded border border-white/15 px-2 py-1 text-sm">Close</button></div>
        <p className="mt-2 text-xs text-neutral-400">Joined {new Date(u.created_at).toLocaleString()} · last seen {ago(u.last_seen)} · {u.sessions} sessions · about {u.minutes ?? 0} min played</p>
        {tl === undefined && <p className="mt-4 text-sm text-neutral-400">Loading…</p>}
        {tl === null && <p className="mt-4 text-sm text-red-400">Couldn&apos;t load. Sign in again.</p>}
        {tl && tl.length === 0 && <p className="mt-4 text-sm text-neutral-400">No tracked activity yet (tracking starts from when this update went live).</p>}
        {[...sessions.entries()].map(([sid, evs]) => (
          <div key={sid} className="mt-4"><p className="text-xs font-semibold uppercase text-amber-300">Session {new Date(evs[evs.length - 1].t).toLocaleString()}</p>
            <ol className="mt-1 space-y-0.5 border-l border-white/10 pl-3 text-sm">
              {[...evs].reverse().map((e, i) => (
                <li key={i}><span className="text-xs text-neutral-500">{new Date(e.t).toLocaleTimeString()} </span><span>{e.name}</span> <span className="text-neutral-400">{e.path}{Object.keys(e.props ?? {}).length ? ` ${JSON.stringify(e.props)}` : ""}</span></li>
              ))}
            </ol></div>
        ))}
      </aside>
    </div>
  );
}

export function Dashboard({ data: d, days }: { data: Overview; days: number }) {
  const [open, setOpen] = useState<Overview["users"][number] | null>(null);
  const [q, setQ] = useState("");
  const t = d.totals;
  const f0 = d.funnel[0]?.n || 1;
  const users = d.users.filter((u) => u.username.toLowerCase().includes(q.toLowerCase()));
  const maxPage = Math.max(1, ...d.pages.map((p) => p.views));
  const maxEv = Math.max(1, ...d.events.map((e) => e.n));
  const maxExit = Math.max(1, ...d.exits.map((e) => e.n));
  const maxTut = Math.max(1, ...d.tutorial.map((x) => x.n));
  const maxLv = Math.max(1, ...d.levels.map((x) => x.n));
  const noTracking = t.events === 0;
  return (
    <div className="mx-auto max-w-7xl">
      <header className="sticky top-0 z-10 -mx-4 mb-4 flex flex-wrap items-center gap-3 border-b border-white/10 bg-neutral-950/95 px-4 py-3 backdrop-blur">
        <h1 className="text-lg font-semibold">Pocket RPG · Admin</h1>
        <nav className="flex gap-1">{[1, 7, 14, 30, 90].map((n) => <a key={n} href={`/admin?days=${n}`} className={`rounded px-2 py-1 text-sm ${n === days ? "bg-amber-400 text-black" : "border border-white/15"}`}>{n === 1 ? "Today" : `${n}d`}</a>)}</nav>
        <span className="ml-auto text-xs text-neutral-500">Updated {new Date(d.generated).toLocaleTimeString()}</span>
        <a href={`/admin?days=${days}`} className="rounded border border-white/15 px-2 py-1 text-sm">Refresh</a>
        <form action={async () => { await logout(); location.replace("/admin"); }}><button className="rounded border border-white/15 px-2 py-1 text-sm">Sign out</button></form>
      </header>

      {noTracking && <p className="mb-4 rounded border border-amber-400/40 bg-amber-400/10 p-3 text-sm">No tracked events in this period yet. Page views, sessions and in-game events start collecting once this update is live; account, progress and funnel numbers below already come from existing game data.</p>}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
        <Stat label="Online now" value={num(t.active_now)} sub="last 5 min" />
        <Stat label="Visitors" value={num(t.visitors)} sub="sessions" />
        <Stat label="Active players" value={num(t.active_users)} />
        <Stat label="New accounts" value={num(t.new_players)} sub={`${num(t.players)} total`} />
        <Stat label="Avg session" value={`${t.avg_session_min} min`} />
        <Stat label="Events" value={num(t.events)} />
        <Stat label="Errors" value={num(t.errors)} sub={pct(t.errors, t.events) + " of events"} />
        <Stat label="Coins in game" value={num(t.coins_in_game)} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Traffic by day" wide><Daily d={d.daily} /></Card>

        <Card title="New-player funnel" hint="Accounts created in this period. Each row shows how many got that far and the step-to-step drop.">
          {d.funnel.map((s, i) => <Bar key={s.step} label={s.step} n={s.n} max={f0} extra={`${pct(s.n, f0)}${i > 0 ? ` · −${Math.max(0, d.funnel[i - 1].n - s.n)}` : ""}`} />)}
        </Card>

        <Card title="Where players are stuck in the tutorial" hint="All accounts, by saved tutorial step (the biggest bars below the final step are drop-off points).">
          {d.tutorial.map((x) => <Bar key={x.step} label={`Step ${x.step}`} n={x.n} max={maxTut} />)}
        </Card>

        <Card title="Retention" hint="Share of each signup day that came back 1, 3 and 7 days later (needs tracked events).">
          <Table head={["Signed up", "Players", "Day 1", "Day 3", "Day 7"]} rows={d.retention.map((r) => [r.day, r.cohort, `${pct(r.d1, r.cohort)} (${r.d1})`, `${pct(r.d3, r.cohort)} (${r.d3})`, `${pct(r.d7, r.cohort)} (${r.d7})`])} />
        </Card>

        <Card title="Floor progress" hint="Furthest open floor and floors cleared, per player.">
          <Table head={["Floor open", "Cleared", "Players"]} rows={d.floors.map((x) => [x.floor, x.cleared, x.n])} />
        </Card>

        <Card title="Pages" hint="Views, distinct visitors and average seconds before leaving.">
          {d.pages.slice(0, 12).map((p) => <Bar key={p.path} label={p.path} n={p.views} max={maxPage} extra={`${p.people} ppl · ${p.avg_sec}s`} />)}
        </Card>

        <Card title="Last page before leaving" hint="Where sessions ended: a high bar on a page that should lead on is a problem screen.">
          {d.exits.map((p) => <Bar key={p.path} label={p.path} n={p.n} max={maxExit} />)}
        </Card>

        <Card title="What players do" hint="Tracked actions: count and distinct people.">
          {d.events.slice(0, 20).map((e) => <Bar key={e.name} label={e.name} n={e.n} max={maxEv} extra={`${e.people} ppl`} />)}
        </Card>

        <Card title="Player levels"><div className="flex h-28 items-end gap-1">{d.levels.map((x) => <div key={x.level} title={`Level ${x.level}: ${x.n}`} className="flex-1 rounded-t bg-amber-400/80" style={{ height: `${(x.n / maxLv) * 100}%` }} />)}</div><p className="mt-1 text-xs text-neutral-500">Levels {d.levels[0]?.level} to {d.levels[d.levels.length - 1]?.level}</p></Card>

        <Card title="Devices and sources">
          <Table head={["Device", "Sessions"]} rows={d.devices.map((x) => [x.device, x.n])} />
          <div className="h-3" />
          <Table head={["Came from", "Sessions"]} rows={d.sources.map((x) => [x.source, x.n])} />
        </Card>

        <Card title="Errors" hint="Uncaught errors in players' browsers, most frequent first." wide>
          {d.errors.length === 0 ? <p className="text-sm text-neutral-400">None.</p> : <Table head={["Message", "Page", "Count", "Last"]} rows={d.errors.map((e) => [<span key="m" className="whitespace-normal">{e.msg}</span>, e.path, e.n, ago(e.last)])} />}
        </Card>

        <Card title="Players" hint="Tap a row for that player's full timeline, session by session." wide>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a name" className="mb-2 w-full max-w-xs rounded border border-white/15 bg-black/30 px-2 py-1 text-sm outline-none focus:border-amber-400" />
          <Table
            head={["Name", "Lv", "Joined", "Last seen", "Tutorial", "Floor", "Sessions", "Min", "W/L"]}
            rows={users.map((u) => [
              <button key="n" onClick={() => setOpen(u)} className="text-amber-300 underline-offset-2 hover:underline">{u.username}</button>,
              u.level, ago(u.created_at), ago(u.last_seen), u.tutorial_step, `${u.floor_unlocked}/${u.floor_cleared}`, u.sessions, u.minutes ?? 0, `${u.wins}/${u.losses}`,
            ])}
          />
        </Card>
      </div>
      {open && <UserPanel u={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
