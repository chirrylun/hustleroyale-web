/* eslint-disable @next/next/no-img-element */
"use client";

import { useCallback, useEffect, useState } from "react";
import { BAG_MAX } from "@/components/floor/BagMenu";
import { UiIcon } from "@/components/ui/UiIcon";
import { itemImage, itemName } from "@/lib/items";
import { createClient } from "@/lib/supabase/client";

interface Recipe { slug: string; output: string; qty: number; coins: number; inputs: { item: string; qty: number }[] }
type Mode = "mix" | "sell";
const MESSAGES: Record<string, string> = {
  not_enough_coins: "You can't afford the fee.", bag_full: `Your bag is full (${BAG_MAX} items).`, not_enough_items: "You're missing some parts.",
  not_for_sale: "She has no use for that.", unauthorized: "Please sign in again.",
};

/** The alchemist: turns monster parts into potions (the recipes and sums are the server's) and buys parts for coins. */
export function AlchemistPanel() {
  const [recipes, setRecipes] = useState<Recipe[] | null>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [owned, setOwned] = useState<Record<string, number>>({});
  const [coins, setCoins] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>("mix");
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);

  const load = useCallback(async () => {
    const sb = createClient();
    const [r, i, p, inv, prof] = await Promise.all([
      sb.from("alchemy_recipes").select("slug, output_slug, out_qty, coins").order("sort"),
      sb.from("alchemy_inputs").select("recipe, item_slug, qty"),
      sb.from("alchemy_prices").select("item_slug, sell_price"),
      sb.from("player_items").select("item_slug, qty"),
      sb.from("profiles").select("coins").single(),
    ]);
    if (r.error || i.error || p.error || inv.error || prof.error) { setNote({ text: "Couldn't open the workshop. Try again.", bad: true }); return; }
    setRecipes((r.data ?? []).map((x) => ({ slug: x.slug as string, output: x.output_slug as string, qty: x.out_qty as number, coins: x.coins as number,
      inputs: (i.data ?? []).filter((n) => n.recipe === x.slug).map((n) => ({ item: n.item_slug as string, qty: n.qty as number })) })));
    setPrices(Object.fromEntries((p.data ?? []).map((x) => [x.item_slug as string, x.sell_price as number])));
    setOwned(Object.fromEntries((inv.data ?? []).map((x) => [x.item_slug as string, x.qty as number])));
    setCoins(prof.data?.coins as number);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: string, args: Record<string, unknown>, ok: string) => {
    if (busy) return;
    setBusy(true); setNote(null);
    const { error } = await createClient().rpc(fn, args);
    setNote(error ? { text: MESSAGES[Object.keys(MESSAGES).find((k) => error.message.includes(k)) ?? ""] ?? "That didn't work. Try again.", bad: true } : { text: ok, bad: false });
    await load();
    setBusy(false);
  };

  const carried = Object.values(owned).reduce((s, n) => s + n, 0);
  const sellable = Object.keys(prices).filter((s) => (owned[s] ?? 0) > 0);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 items-center justify-between gap-2 text-xl text-paper">
        <span className="pixel-box flex min-h-11 items-center gap-1 bg-panel px-3 text-gold"><UiIcon name="coins" size={24} /> {coins ?? "…"}</span>
        <span className="pixel-box flex min-h-11 items-center bg-panel px-3 text-base text-steel">Bag {carried}/{BAG_MAX}</span>
      </div>
      <div className="flex shrink-0 gap-1.5" role="tablist">
        {(["mix", "sell"] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={`pixel-box min-h-11 flex-1 px-2 text-xl uppercase ${mode === m ? "bg-gold text-ink" : "bg-panel text-paper"}`}>{m === "mix" ? "Mix potions" : "Sell parts"}</button>
        ))}
      </div>
      {note && <p role="alert" className={`shrink-0 text-lg ${note.bad ? "text-ember" : "text-leaf"}`}>{note.text}</p>}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {recipes === null ? <div className="h-32 animate-pulse bg-panel" aria-busy="true" />
          : mode === "mix" ? recipes.map((r) => {
            const times = Math.min(...r.inputs.map((n) => Math.floor((owned[n.item] ?? 0) / n.qty)), r.coins > 0 ? Math.floor((coins ?? 0) / r.coins) : 99, 20);
            const n = Math.max(1, Math.min(qty[r.slug] ?? 1, Math.max(1, times)));
            const can = !busy && times >= 1;
            return (
              <div key={r.slug} className="pixel-box bg-panel p-2 text-paper">
                <div className="flex items-center gap-2">
                  <div className="relative shrink-0 bg-night p-1">
                    <img src={itemImage(r.output)} alt="" width={48} height={48} className="h-12 w-12 [image-rendering:pixelated]" draggable={false} />
                    {(owned[r.output] ?? 0) > 0 && <span className="absolute -bottom-1 -right-1 bg-gold px-1 text-sm leading-tight text-ink">{owned[r.output]}</span>}
                  </div>
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-xl uppercase">{itemName(r.output)}{r.qty > 1 ? ` ×${r.qty}` : ""}</p>
                    <p className="text-sm text-steel">Makes {r.qty * n} · you have {owned[r.output] ?? 0}</p>
                  </div>
                </div>
                <p className="mt-1.5 text-sm uppercase text-steel">Needs (for {n})</p>
                <ul className="mt-0.5 grid grid-cols-2 gap-1">
                  {r.inputs.map((x) => {
                    const have = owned[x.item] ?? 0, need = x.qty * n, ok = have >= need;
                    return (
                      <li key={x.item} className={`flex items-center gap-1 bg-night px-1.5 py-1 text-base leading-tight ${ok ? "text-leaf" : "text-ember"}`}>
                        <img src={itemImage(x.item)} alt="" width={24} height={24} className="h-6 w-6 shrink-0 [image-rendering:pixelated]" draggable={false} />
                        <span className="min-w-0 flex-1 truncate">{itemName(x.item)}</span>
                        <span className="shrink-0">{have}/{need}</span>
                      </li>
                    );
                  })}
                  {r.coins > 0 && (
                    <li className={`flex items-center gap-1 bg-night px-1.5 py-1 text-base leading-tight ${(coins ?? 0) >= r.coins * n ? "text-gold" : "text-ember"}`}>
                      <UiIcon name="coins" size={20} /><span className="min-w-0 flex-1 truncate">Fee</span><span className="shrink-0">{r.coins * n}</span>
                    </li>
                  )}
                </ul>
                <div className="mt-2 flex items-center justify-center gap-1">
                  <button type="button" aria-label="Fewer" disabled={n <= 1} onClick={() => setQty({ ...qty, [r.slug]: n - 1 })} className="h-8 w-8 bg-night text-xl text-paper disabled:opacity-40">−</button>
                  <span className="flex h-8 w-12 items-center justify-center bg-night text-xl text-paper" aria-live="polite">{n}</span>
                  <button type="button" aria-label="More" disabled={n >= times} onClick={() => setQty({ ...qty, [r.slug]: n + 1 })} className="h-8 w-8 bg-night text-xl text-paper disabled:opacity-40">+</button>
                  <button type="button" disabled={n >= times} onClick={() => setQty({ ...qty, [r.slug]: times })} className="h-8 bg-night px-2 text-base uppercase text-gold disabled:opacity-40">Max</button>
                  <button type="button" disabled={!can} onClick={() => run("alchemist_mix", { p_recipe: r.slug, p_times: n }, `Mixed ${r.qty * n} ${itemName(r.output)}.`).then(() => setQty({ ...qty, [r.slug]: 1 }))} className="ml-auto h-8 bg-leaf px-3 text-xl uppercase text-ink disabled:opacity-40">{can ? `Mix${n > 1 ? ` ×${n}` : ""}` : "Missing parts"}</button>
                </div>
              </div>
            );
          })
          : sellable.length === 0 ? <p className="text-xl text-paper">You have no monster parts to sell.</p>
          : sellable.map((s) => {
            const n = Math.max(1, Math.min(qty[`sell:${s}`] ?? 1, owned[s]));
            return (
              <div key={s} className="pixel-box bg-panel p-2 text-paper">
                <div className="flex items-center gap-2">
                  <div className="relative shrink-0 bg-night p-1">
                    <img src={itemImage(s)} alt="" width={40} height={40} className="h-10 w-10 [image-rendering:pixelated]" draggable={false} />
                    <span className="absolute -bottom-1 -right-1 bg-gold px-1 text-sm leading-tight text-ink">{owned[s]}</span>
                  </div>
                  <p className="min-w-0 flex-1 truncate text-xl uppercase">{itemName(s)}</p>
                  <p className="flex shrink-0 items-center gap-1 text-lg text-gold">{prices[s]}<UiIcon name="coins" size={18} /> each</p>
                </div>
                <div className="mt-2 flex items-center justify-center gap-1">
                  <button type="button" aria-label="Fewer" disabled={n <= 1} onClick={() => setQty({ ...qty, [`sell:${s}`]: n - 1 })} className="h-8 w-8 bg-night text-xl text-paper disabled:opacity-40">−</button>
                  <span className="flex h-8 w-12 items-center justify-center bg-night text-xl text-paper">{n}</span>
                  <button type="button" aria-label="More" disabled={n >= owned[s]} onClick={() => setQty({ ...qty, [`sell:${s}`]: n + 1 })} className="h-8 w-8 bg-night text-xl text-paper disabled:opacity-40">+</button>
                  <button type="button" disabled={n >= owned[s]} onClick={() => setQty({ ...qty, [`sell:${s}`]: owned[s] })} className="h-8 bg-night px-2 text-base uppercase text-gold disabled:opacity-40">All</button>
                  <button type="button" disabled={busy} onClick={() => run("alchemist_sell", { p_slug: s, p_qty: n }, `Sold ${n} ${itemName(s)}.`).then(() => setQty({ ...qty, [`sell:${s}`]: 1 }))} className="ml-auto flex h-8 items-center gap-1 bg-gold px-3 text-xl uppercase text-ink disabled:opacity-40">Sell {n > 1 ? `×${n}` : ""} <span>{prices[s] * n}</span><UiIcon name="coins" size={18} /></button>
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}
