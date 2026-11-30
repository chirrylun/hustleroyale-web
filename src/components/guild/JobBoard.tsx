"use client";

import { Npc } from "@/components/npc/Npc";
import { useCallback, useEffect, useState } from "react";
import { PixelButton } from "@/components/pixel/PixelButton";
import { track } from "@/lib/analytics";
import { createClient } from "@/lib/supabase/client";

interface Quest { slug: string; title: string; blurb: string; kind: "kill" | "fetch" | "reach" | "boss"; floor: number; unlocks_floor: number | null; reward_coins: number; reward_xp: number; sort: number; special?: boolean }
interface Objective { quest_slug: string; idx: number; kind: "kill" | "fetch" | "reach"; target_kind: string | null; target_boss: boolean; item_slug: string | null; qty: number }
interface Board {
  quests: Quest[]; objectives: Objective[];
  taken: Record<string, "active" | "done">;
  progress: Record<string, number>; // `${slug}:${idx}`
  items: Record<string, number>; names: Record<string, string>;
  reached: number; unlocked: number;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const FLOOR_NAME: Record<number, string> = { 1: "Grassland", 2: "Caves", 3: "Ice" };
/** What each monster is called in a job, plural. */
const MOBS: Record<string, string> = { slime: "slimes", mushroom: "mushrooms", boar: "boars", bat: "bats", goblin: "goblins", weaver: "spiders", wisp: "frost wisps", direwolf: "dire wolves", golem: "golems" };
const BOSSES: Record<string, string> = { goblin: "Goblin Chief", golem: "Colossus", direwolf: "Frost Alpha" };
const ERRORS: Record<string, string> = {
  do_hunts_first: "Finish this floor's hunt and supplies jobs first.",
  floor_locked: "That floor isn't open yet.",
  already_taken: "You already took this job.",
  quest_not_done: "Not finished yet.",
};

/** The job board: jobs open to you, what you've taken, and what each still needs. */
export function JobBoard({ onChanged }: { onChanged: () => void }) {
  const [b, setB] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const sb = createClient();
    const [q, o, pq, pp, it, inv, prof] = await Promise.all([
      sb.from("quests").select("slug, title, blurb, kind, floor, unlocks_floor, reward_coins, reward_xp, sort, special").order("sort"),
      sb.from("quest_objectives").select("quest_slug, idx, kind, target_kind, target_boss, item_slug, qty"),
      sb.from("player_quests").select("quest_slug, status"),
      sb.from("player_quest_progress").select("quest_slug, idx, progress"),
      sb.from("item_templates").select("slug, name"),
      sb.from("player_items").select("item_slug, qty"),
      sb.from("profiles").select("floor_reached, floor_unlocked").single(),
    ]);
    if (q.error || o.error || !prof.data) return setError("Couldn't load the board. Try again.");
    setB({
      quests: (q.data ?? []) as Quest[], objectives: (o.data ?? []) as Objective[],
      taken: Object.fromEntries((pq.data ?? []).map((r) => [r.quest_slug, r.status as "active" | "done"])),
      progress: Object.fromEntries((pp.data ?? []).map((r) => [`${r.quest_slug}:${r.idx}`, r.progress as number])),
      names: Object.fromEntries((it.data ?? []).map((r) => [r.slug, r.name as string])),
      items: Object.fromEntries((inv.data ?? []).map((r) => [r.item_slug, r.qty as number])),
      reached: prof.data.floor_reached as number, unlocked: prof.data.floor_unlocked as number,
    });
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (fn: "accept_quest" | "claim_quest", slug: string) => {
    setBusy(slug); setError(null); setNote(null);
    const { data, error: e } = await createClient().rpc(fn, { p_slug: slug });
    track(e ? "job_error" : fn === "claim_quest" ? "job_claimed" : "job_taken", { quest: slug, err: e ? e.message.slice(0, 60) : undefined });
    if (e) setError(ERRORS[Object.keys(ERRORS).find((k) => e.message.includes(k)) ?? ""] ?? "That didn't work. Try again.");
    else if (fn === "claim_quest") {
      const r = data as { coins: number; xp: number; unlocked: number | null; gear?: { name: string; rank: number; level: number } | null };
      setNote(`+${r.coins} coins, +${r.xp} XP${r.gear ? ` · ${r.gear.name} (rank ${r.gear.rank}, lv ${r.gear.level})` : ""}${r.unlocked ? ` · Floor ${r.unlocked} is open!` : ""}`);
      onChanged();
    }
    await load();
    setBusy(null);
  };

  if (!b) return <>{error ? <p role="alert" className="text-xl text-ember">{error}</p> : <div className="h-32 animate-pulse bg-panel" aria-busy="true" />}</>;

  const objs = (slug: string) => b.objectives.filter((o) => o.quest_slug === slug).sort((x, y) => x.idx - y.idx);
  const have = (q: Quest, o: Objective) => {
    const status = b.taken[q.slug];
    if (o.kind === "kill") return status === "done" ? o.qty : (b.progress[`${q.slug}:${o.idx}`] ?? 0);
    if (o.kind === "reach") return Math.min(o.qty, b.reached);
    return status === "done" ? o.qty : Math.min(o.qty, b.items[o.item_slug ?? ""] ?? 0);
  };
  const MINI: Record<string, string> = { slimeking: "Slime King", broodmother: "Broodmother", rimewarden: "Rimewarden" };
  const label = (o: Objective) =>
    o.kind === "kill" ? `Defeat ${MINI[o.target_kind ?? ""] ? `the ${MINI[o.target_kind ?? ""]}` : o.target_boss ? `the ${BOSSES[o.target_kind ?? ""] ?? cap(o.target_kind ?? "")}` : MOBS[o.target_kind ?? ""] ?? `${cap(o.target_kind ?? "")}s`}` : o.kind === "reach" ? `Reach Floor ${o.qty}` : `Bring ${b.names[o.item_slug ?? ""] ?? o.item_slug}`;
  /** A boss job opens once this floor's hunt and supplies jobs are handed in (the database checks the same). */
  const huntsDone = (q: Quest) => b.quests.filter((k) => k.floor === q.floor && (k.kind === "kill" || k.kind === "fetch") && !k.special && b.taken[k.slug] === "done").length >= 2;

  // Jobs are grouped by floor. A taken job stays where it is, so several can run side by side. Special hunts come back after every claim.
  const open = b.quests.filter((q) => q.floor <= b.unlocked && b.taken[q.slug] !== "done");
  const floors = [...new Set(open.map((q) => q.floor))].sort((x, y) => x - y);
  const doneCount = b.quests.filter((q) => b.taken[q.slug] === "done").length;

  return (
    <div>
      <div className="mb-2 flex items-end gap-3">
        <Npc name="secretary" className="w-14 shrink-0 short:w-10" />
        <div className="min-w-0">
          <h2 className="text-2xl uppercase text-gold short:text-xl">Job board</h2>
          <p className="text-base text-steel">Take as many jobs as you like. Kills and supplies count while you hunt.</p>
        </div>
      </div>
      <div className="max-h-[52dvh] space-y-2 overflow-y-auto pr-1 short:max-h-[55dvh]">
        {floors.length === 0 && <p className="text-xl text-paper">No jobs open right now. Check back after you open new floors.</p>}
        {floors.map((fl) => (
          <section key={fl} aria-label={`Floor ${fl} jobs`} className="space-y-2">
            <h3 className="sticky top-0 z-10 bg-night py-0.5 text-base uppercase text-steel">Floor {fl} · {FLOOR_NAME[fl] ?? ""}</h3>
            {open.filter((q) => q.floor === fl).sort((x, y) => x.sort - y.sort).map((q) => {
              const status = b.taken[q.slug];
              const os = objs(q.slug);
              const complete = os.length > 0 && os.every((o) => have(q, o) >= o.qty);
              const blocked = q.kind === "boss" && !status && !huntsDone(q);
              return (
                <div key={q.slug} className={`pixel-box bg-panel p-3 text-lg text-paper ${q.special ? "outline outline-2 outline-offset-2 outline-gold shadow-[0_0_10px_rgba(255,200,60,0.45)]" : ""}`}>
                  <div className="flex flex-wrap items-start justify-between gap-x-2">
                    <p className={`min-w-0 uppercase ${q.special ? "text-gold" : q.kind === "boss" ? "text-ember" : "text-leaf"}`}>{q.special ? "☠ " : ""}{q.title}</p>
                    {q.special && <p className="shrink-0 text-sm text-gold">Repeatable</p>}
                    {q.kind === "boss" && <p className="shrink-0 text-sm text-ember">Boss room</p>}
                  </div>
                  <p className="text-base text-steel">{q.blurb}</p>
                  <ul className="my-1.5 space-y-0.5 text-base">
                    {os.map((o) => {
                      const n = status || o.kind === "reach" ? have(q, o) : null;
                      return (
                        <li key={o.idx} className={n !== null && n >= o.qty ? "text-leaf" : undefined}>
                          {n !== null && n >= o.qty ? "✓ " : "• "}{label(o)}{n !== null ? ` ${n}/${o.qty}` : ` ×${o.qty}`}
                        </li>
                      );
                    })}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-base text-gold">🪙 {q.reward_coins} · {q.reward_xp} XP{q.special ? ` · Gear rank ${q.floor} (lv 7)` : ""}{q.unlocks_floor ? ` · Opens Floor ${q.unlocks_floor}` : ""}</p>
                    {status === "active" ? (
                      <PixelButton className="text-base" disabled={!complete || busy === q.slug} onClick={() => act("claim_quest", q.slug)}>{complete ? "Claim" : "In progress"}</PixelButton>
                    ) : blocked ? (
                      <span className="text-base text-steel">Hunt and supplies first</span>
                    ) : (
                      <PixelButton className="text-base" disabled={busy === q.slug} onClick={() => act("accept_quest", q.slug)}>Take job</PixelButton>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        ))}
      </div>
      {doneCount > 0 && <p className="mt-2 text-base text-steel">{doneCount} job{doneCount === 1 ? "" : "s"} completed.</p>}
      {note && <p role="status" className="mt-2 text-xl text-gold">{note}</p>}
      {error && <p role="alert" className="mt-2 text-xl text-ember">{error}</p>}
    </div>
  );
}
