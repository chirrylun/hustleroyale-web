import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { FloorScreen } from "@/components/floor/FloorScreen";
import { loadFighters } from "@/lib/guild";
import { createClient } from "@/lib/supabase/server";
import { BOSS_BASE, MAX_FLOOR, newSeed, zoneOf } from "@/lib/world/floor";

export default function FloorPage({ params, searchParams }: { params: Promise<{ n: string }>; searchParams: Promise<{ from?: string; room?: string; seed?: string }> }) {
  return (
    <Suspense fallback={<div className="h-dvh animate-pulse bg-night" aria-busy="true" />}>
      <Content params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Content({ params, searchParams }: { params: Promise<{ n: string }>; searchParams: Promise<{ from?: string; room?: string; seed?: string }> }) {
  await connection();
  const n = Number((await params).n);
  const sp = await searchParams;
  if (!Number.isInteger(n) || n < 1 || n > BOSS_BASE + MAX_FLOOR || (n > MAX_FLOOR && n <= BOSS_BASE)) notFound();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");
  const { data: profile } = await supabase.from("profiles").select("floor_unlocked, tutorial_step").eq("id", user.id).single();
  // Floors unlock one at a time.
  if (zoneOf(n) > (profile?.floor_unlocked ?? 1)) redirect("/home");
  const fighters = await loadFighters(supabase, user.id);
  if (!fighters.some((f) => f.team_slot > 0)) redirect(`/home?enter=${zoneOf(n)}`);
  return <FloorScreen floorNo={n} seed={/^\d{1,10}$/.test(sp.seed ?? "") ? Math.min(2_147_483_647, Number(sp.seed)) : newSeed()} fighters={fighters} tutorialStep={profile?.tutorial_step ?? 0} floorUnlocked={profile?.floor_unlocked ?? 1} arriveFromAbove={sp.from === "above"} roomCode={/^[A-Z2-9]{4,8}$/i.test(sp.room ?? "") ? sp.room!.toUpperCase() : undefined} />;
}
