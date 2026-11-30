/* eslint-disable @next/next/no-img-element */
"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { UiIcon } from "@/components/ui/UiIcon";
import { POTION_SLUGS, RARITY, itemImage } from "@/lib/items";

interface Item { slug: string; name: string; rarity: string; qty: number; blurb: string }

export const BAG_MAX = 100;
const USABLE = POTION_SLUGS;
type Ask = { kind: "use" | "discard"; n: number };
interface Obj { idx: number; text: string; have: number; need: number }
interface Job { slug: string; title: string; done: boolean; objs: Obj[]; coins: number; xp: number }

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
type Tab = "items" | "journal";
const PLACES: { dest: string; label: string; path: string }[] = [
  { dest: "guild", label: "Guild hall", path: "/home" }, { dest: "lobby", label: "Main Lobby", path: "/lobby" },
  { dest: "market", label: "Marketplace", path: "/market" }, { dest: "arena", label: "Arena", path: "/arena" },
];
const TELE_MESSAGES: Record<string, string> = { not_yet: "Finish the training field first.", floor_locked: "You haven't unlocked that floor yet.", "none left": "You have no Teleport Stones left." };

function ItemArt({ slug, size }: { slug: string; size: number }) {
  return <img src={itemImage(slug)} alt="" width={size} height={size} draggable={false} />;
}

/** The bag: what you're carrying (monster drops) and your journal of taken jobs with progress. */
export function BagMenu({ onClose, onUse }: { onClose: () => void; /** On a floor: drink/use an item on the party. Resolves true if it worked. */ onUse?: (slug: string) => Promise<boolean> }) {
  const [rev, setRev] = useState(0);
  const [sel, setSel] = useState<Item | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("items");
  const [items, setItems] = useState<Item[] | null>(null);
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [error, setError] = useState(false);
  const [tele, setTele] = useState(false);
  const [unlocked, setUnlocked] = useState(1);
  const here = usePathname();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    let live = true;
    (async () => {
      const sb = createClient();
      const [tpl, inv, q, o, pq, pp, prof] = await Promise.all([
        sb.from("item_templates").select("slug, name, rarity, blurb"),
        sb.from("player_items").select("item_slug, qty"),
        sb.from("quests").select("slug, title, reward_coins, reward_xp, sort").order("sort"),
        sb.from("quest_objectives").select("quest_slug, idx, kind, target_kind, target_boss, item_slug, qty"),
        sb.from("player_quests").select("quest_slug, status"),
        sb.from("player_quest_progress").select("quest_slug, idx, progress"),
        sb.from("profiles").select("floor_reached, floor_unlocked").single(),
      ]);
      if (!live) return;
      if (tpl.error || inv.error || q.error || o.error || pq.error || pp.error || !prof.data) return setError(true);
      const info = new Map((tpl.data ?? []).map((t) => [t.slug as string, t as { slug: string; name: string; rarity: string; blurb?: string }]));
      const qty = new Map((inv.data ?? []).map((r) => [r.item_slug as string, r.qty as number]));
      setItems(
        [...qty].filter(([, n]) => n > 0).map(([slug, n]) => ({ slug, name: info.get(slug)?.name ?? slug, rarity: info.get(slug)?.rarity ?? "common", qty: n, blurb: info.get(slug)?.blurb ?? "" }))
          .sort((a, b) => Object.keys(RARITY).indexOf(b.rarity) - Object.keys(RARITY).indexOf(a.rarity) || a.name.localeCompare(b.name)),
      );
      const status = new Map((pq.data ?? []).map((r) => [r.quest_slug as string, r.status as string]));
      const prog = new Map((pp.data ?? []).map((r) => [`${r.quest_slug}:${r.idx}`, r.progress as number]));
      const reached = prof.data.floor_reached as number;
      setUnlocked((prof.data.floor_unlocked as number) ?? 1);
      setJobs(
        (q.data ?? []).filter((x) => status.has(x.slug)).map((x) => {
          const done = status.get(x.slug) === "done";
          const objs = (o.data ?? []).filter((y) => y.quest_slug === x.slug).sort((a, b) => a.idx - b.idx).map((y) => {
            const need = y.qty as number;
            const have = done ? need : y.kind === "kill" ? prog.get(`${x.slug}:${y.idx}`) ?? 0 : y.kind === "reach" ? reached : qty.get(y.item_slug ?? "") ?? 0;
            const text = y.kind === "kill" ? `Defeat ${y.target_boss ? `the ${cap(y.target_kind ?? "")} boss` : `${cap(y.target_kind ?? "")}s`}`
              : y.kind === "reach" ? `Reach Floor ${need}` : `Bring ${info.get(y.item_slug ?? "")?.name ?? y.item_slug}`;
            return { idx: y.idx as number, text, have: Math.min(need, have), need };
          });
          return { slug: x.slug as string, title: x.title as string, done, objs, coins: x.reward_coins as number, xp: x.reward_xp as number };
        }).sort((a, b) => Number(a.done) - Number(b.done)),
      );
    })().catch(() => live && setError(true));
    return () => { live = false; };
  }, [rev]);

  const total = items?.reduce((s, i) => s + i.qty, 0) ?? 0;
  const closeAsk = () => { setAsk(null); setNote(null); setTele(false); };
  // The Teleport Stone: carries you to a place you pick; the server takes the stone and checks the destination.
  const travel = async (dest: string) => {
    if (busy) return;
    setBusy(true); setNote(null);
    const { data, error: e } = await createClient().rpc("use_teleport_stone", { p_dest: dest });
    if (e || typeof data !== "string") { setNote(TELE_MESSAGES[Object.keys(TELE_MESSAGES).find((k) => e?.message.includes(k)) ?? ""] ?? "The stone fizzles. Try again."); setBusy(false); return; }
    window.location.assign(data); // a full load, so a floor's room is left cleanly
  };
  const confirm = async () => {
    if (!sel || !ask || busy) return;
    setBusy(true); setNote(null);
    try {
      if (ask.kind === "use") {
        const ok = onUse ? await onUse(sel.slug) : false;
        if (!ok) { setNote(`${sel.name} can't be used right now.`); return; }
      } else {
        const { error: e } = await createClient().rpc("discard_item", { p_slug: sel.slug, p_qty: ask.n });
        if (e) { setNote("Couldn't discard that. Try again."); return; }
      }
      setAsk(null); setSel(null); setRev((x) => x + 1);
    } finally { setBusy(false); }
  };

  const tabs: { id: Tab; label: string; icon: "bag" | "quest"; n?: number }[] = [
    { id: "items", label: "Items", icon: "bag", n: items ? total : undefined },
    { id: "journal", label: "Journal", icon: "quest", n: jobs?.filter((j) => !j.done).length },
  ];

  return (
    <div data-ui className="fixed inset-0 z-[9700] flex items-center justify-center bg-ink/70 p-3 short:p-2" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }} onPointerMove={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
      <div role="dialog" aria-modal="true" aria-label="Bag" className="pixel-box flex max-h-full w-full max-w-lg flex-col bg-night sm:max-w-xl short:max-w-3xl">
        <div className="flex items-stretch gap-1 border-b-2 border-steel p-2">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={`flex flex-1 items-center justify-center gap-2 px-2 py-1 text-xl uppercase ${tab === t.id ? "bg-gold text-ink" : "bg-panel text-paper"}`}>
              {t.icon === "bag" ? <img src="/ui/bag.png" alt="" width={26} height={26} draggable={false} /> : <UiIcon name="quest" size={26} />}
              {t.label}
              {!!t.n && <span className={`min-w-6 px-1 text-base ${tab === t.id ? "bg-ink/20" : "bg-night"}`}>{t.n}</span>}
            </button>
          ))}
          <button type="button" aria-label="Close" onClick={onClose} className="w-10 bg-panel text-2xl text-paper">✕</button>
        </div>

        <div className="min-h-48 short:min-h-24 overflow-y-auto overscroll-contain p-3 short:p-2">
          {error ? <p role="alert" className="text-xl text-ember">Couldn&apos;t open your bag. Try again.</p>
            : (tab === "items" ? items : jobs) === null ? <div className="h-40 animate-pulse bg-panel" aria-busy="true" />
            : tab === "items" ? (
              items!.length === 0 ? <Empty icon="bag" text="Nothing yet" /> : (
                <>
                <div className="mb-2 flex items-center gap-2">
                  <img src="/ui/bag.png" alt="" width={22} height={22} draggable={false} />
                  <div className="min-w-0 flex-1">
                    <div className="h-2 border border-steel/60 bg-ink" role="progressbar" aria-label="Bag space" aria-valuemin={0} aria-valuemax={BAG_MAX} aria-valuenow={total}>
                      <div className={`h-full ${total >= BAG_MAX ? "bg-ember" : total >= BAG_MAX * 0.8 ? "bg-gold" : "bg-leaf"}`} style={{ width: `${Math.min(100, (total / BAG_MAX) * 100)}%` }} />
                    </div>
                  </div>
                  <span className={`shrink-0 text-lg tabular-nums ${total >= BAG_MAX ? "text-ember" : "text-paper"}`}>{total}/{BAG_MAX}</span>
                </div>
                <p className={`mb-2 text-sm ${total >= BAG_MAX ? "text-ember" : "text-steel"}`}>{total >= BAG_MAX ? "Bag full: new drops are lost." : "Tap an item to use it, or to see what it does."}</p>
                <ul className="grid grid-cols-4 gap-1.5 border-2 border-steel/50 bg-ink/50 p-1.5 min-[420px]:grid-cols-5 sm:grid-cols-6 short:grid-cols-9">
                  {items!.map((i) => {
                    const r = RARITY[i.rarity] ?? RARITY.common;
                    return (
                      <li key={i.slug} className="min-w-0">
                        <button type="button" title={i.name} aria-label={`${i.name}, ${i.qty}`} onClick={() => { setSel(i); setAsk(null); setNote(null); }}
                          className={`group relative flex aspect-square w-full flex-col items-center justify-center border-2 bg-gradient-to-b from-panel to-night shadow-[inset_0_0_0_1px_rgba(0,0,0,0.5)] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${r.ring}`}>
                          <ItemArt slug={i.slug} size={40} />
                          {i.qty > 1 && <span className="absolute bottom-0 right-0 bg-ink/90 px-1 text-sm leading-4 tabular-nums text-paper">{i.qty}</span>}
                          <span className={`absolute left-0.5 top-0.5 h-1.5 w-1.5 ${i.rarity === "legendary" ? "bg-gold" : i.rarity === "rare" ? "bg-sky" : i.rarity === "uncommon" ? "bg-leaf" : "bg-transparent"}`} aria-hidden />
                        </button>
                        <span className={`mt-0.5 block w-full truncate text-center text-xs leading-3 ${r.text}`}>{i.name}</span>
                      </li>
                    );
                  })}
                  {Array.from({ length: Math.max(0, Math.max(30, Math.ceil(items!.length / 30) * 30) - items!.length) }, (_, k) => (
                    <li key={`e${k}`} aria-hidden className="min-w-0">
                      <div className="aspect-square w-full border-2 border-steel/20 bg-night/60 shadow-[inset_0_0_6px_rgba(0,0,0,0.7)]" />
                      <span className="block h-3" />
                    </li>
                  ))}
                </ul>
                </>
              )
            ) : jobs!.length === 0 ? <Empty icon="quest" text="No jobs taken" /> : (
              <div className="flex flex-col gap-3">
                {([["Ongoing", jobs!.filter((j) => !j.done)], ["Completed", jobs!.filter((j) => j.done)]] as [string, Job[]][]).filter(([, l]) => l.length > 0).map(([label, list]) => (
                  <section key={label}>
                    <h3 className="mb-1 text-base uppercase text-steel">{label} · {list.length}</h3>
                    <ul className="flex flex-col gap-2">
                {list.map((j) => (
                  <li key={j.slug} className={`border-2 bg-panel p-2 ${j.done ? "border-leaf" : "border-steel"}`}>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xl uppercase text-paper short:text-lg">{j.title}</h4>
                      {j.done ? <span className="text-lg text-leaf">✓ Done</span> : <span className="flex items-center gap-1 text-base text-gold"><UiIcon name="coins" size={20} />{j.coins}</span>}
                    </div>
                    <ul className="mt-1 flex flex-col gap-1">
                      {j.objs.map((o) => (
                        <li key={o.idx}>
                          <div className="flex justify-between text-lg text-paper/90"><span>{o.text}</span><span className={o.have >= o.need ? "text-leaf" : ""}>{o.have}/{o.need}</span></div>
                          <div className="h-2 bg-ink" role="progressbar" aria-valuemin={0} aria-valuemax={o.need} aria-valuenow={o.have}>
                            <div className={`h-full ${o.have >= o.need ? "bg-leaf" : "bg-gold"}`} style={{ width: `${(o.have / o.need) * 100}%` }} />
                          </div>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
        </div>
      </div>

      {sel && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-ink/70 p-3" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget && !busy) { setSel(null); closeAsk(); } }}>
          <div role="dialog" aria-modal="true" aria-label={sel.name} className="pixel-box flex w-full max-w-sm flex-col gap-2 bg-night p-3 short:max-w-lg">
            <div className="flex items-center gap-3">
              <div className={`flex h-16 w-16 shrink-0 items-center justify-center border-2 bg-gradient-to-b from-panel to-ink ${RARITY[sel.rarity]?.ring ?? "border-steel"}`}><ItemArt slug={sel.slug} size={52} /></div>
              <div className="min-w-0">
                <p className={`truncate text-2xl uppercase ${RARITY[sel.rarity]?.text ?? "text-paper"}`}>{sel.name}</p>
                <p className="text-base text-steel"><span className={RARITY[sel.rarity]?.text ?? ""}>{RARITY[sel.rarity]?.label ?? "Common"}</span> · You have {sel.qty}</p>
              </div>
            </div>
            {sel.blurb && <p className="text-lg text-paper/90">{sel.blurb}</p>}
            {tele ? (
              <div className="flex flex-col gap-2 border-t-2 border-steel pt-2">
                <p className="text-xl text-paper">Where to?</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {PLACES.map((pl) => (
                    <button key={pl.dest} type="button" disabled={busy || here === pl.path} onClick={() => travel(pl.dest)} className="bg-panel px-2 py-1 text-lg uppercase text-paper disabled:opacity-40">{pl.label}{here === pl.path && <span className="block text-sm normal-case text-steel">You are here</span>}</button>
                  ))}
                </div>
                <p className="text-base uppercase text-steel">Floors</p>
                <div className="grid grid-cols-3 gap-1">
                  {Array.from({ length: Math.min(unlocked, 3) }, (_, k) => k + 1).map((n) => (
                    <button key={n} type="button" disabled={busy || here === `/floor/${n}`} onClick={() => travel(`floor:${n}`)} className="bg-panel py-1 text-lg uppercase text-gold disabled:opacity-40">Floor {n}</button>
                  ))}
                </div>
                {note && <p role="alert" className="text-lg text-ember">{note}</p>}
                <button type="button" disabled={busy} onClick={closeAsk} className="bg-panel px-3 py-1 text-xl uppercase text-paper">Cancel</button>
              </div>
            ) : !ask ? (
              <div className="flex flex-wrap gap-2">
                {sel.slug === "teleport_stone" && <button type="button" onClick={() => setTele(true)} className="flex-1 bg-leaf px-3 py-1 text-xl uppercase text-ink">Teleport</button>}
                {USABLE.includes(sel.slug) && (
                  <button type="button" disabled={!onUse} onClick={() => setAsk({ kind: "use", n: 1 })} className="flex-1 bg-leaf px-3 py-1 text-xl uppercase text-ink disabled:opacity-40">Use</button>
                )}
                <button type="button" onClick={() => setAsk({ kind: "discard", n: 1 })} className="flex-1 bg-panel px-3 py-1 text-xl uppercase text-ember">Discard</button>
                <button type="button" onClick={() => setSel(null)} className="bg-panel px-3 py-1 text-xl uppercase text-paper">Close</button>
                {USABLE.includes(sel.slug) && !onUse && <p className="w-full text-base text-steel">Potions can be used out on the floors.</p>}
              </div>
            ) : (
              <div className="flex flex-col gap-2 border-t-2 border-steel pt-2">
                <p className="text-xl text-paper">{ask.kind === "use" ? `Use ${sel.name}?` : `Discard ${ask.n} × ${sel.name}? This can't be undone.`}</p>
                {ask.kind === "discard" && sel.qty > 1 && (
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label="Fewer" onClick={() => setAsk({ ...ask, n: Math.max(1, ask.n - 1) })} className="h-8 w-8 bg-panel text-xl text-paper">−</button>
                    <span className="min-w-8 text-center text-xl text-paper">{ask.n}</span>
                    <button type="button" aria-label="More" onClick={() => setAsk({ ...ask, n: Math.min(sel.qty, ask.n + 1) })} className="h-8 w-8 bg-panel text-xl text-paper">+</button>
                    <button type="button" onClick={() => setAsk({ ...ask, n: sel.qty })} className="bg-panel px-2 text-base uppercase text-gold">All</button>
                  </div>
                )}
                {note && <p role="alert" className="text-lg text-ember">{note}</p>}
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={confirm} className={`flex-1 px-3 py-1 text-xl uppercase text-ink disabled:opacity-50 ${ask.kind === "use" ? "bg-leaf" : "bg-ember"}`}>{busy ? "…" : ask.kind === "use" ? "Yes, use it" : "Yes, discard"}</button>
                  <button type="button" disabled={busy} onClick={closeAsk} className="flex-1 bg-panel px-3 py-1 text-xl uppercase text-paper">Cancel</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Empty({ icon, text }: { icon: "bag" | "quest"; text: string }) {
  return <div className="flex h-40 flex-col items-center justify-center gap-2 text-xl uppercase text-paper/50">{icon === "bag" ? <img src="/ui/bag.png" alt="" width={56} height={56} className="opacity-40 grayscale" draggable={false} /> : <UiIcon name="quest" size={56} className="opacity-40 grayscale" />}{text}</div>;
}
