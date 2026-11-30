"use client";

import { Music } from "@/components/Music";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { BOSSES, fmtTime } from "@/lib/arena";
import { PixelButton } from "@/components/pixel/PixelButton";
import { PixelPanel } from "@/components/pixel/PixelPanel";
import { useSoloBattle, type BattleEndPayload, type BattleView, type StartRequest, type Stance } from "@/lib/battle";
import { isMuted, setMuted } from "@/lib/sfx";
import type { StarterFighter } from "@/lib/starter-pack";
import { STANCES as FLOOR_STANCES } from "@/lib/world/stance";
import { Arena } from "./Arena";

export type TeamFighter = StarterFighter;

interface Props {
  team: TeamFighter[];
  /** What the arena map asked for: a mode, a level range and, for Boss Rush, a boss. The fight starts on arrival. */
  request: ArenaRequest;
}

/** An arena fight: against the AI (challenge, boss, raid) or against another player (pvp). */
export type ArenaRequest = StartRequest | { mode: "pvp"; range: StartRequest["range"] };

export function ArenaScreen({ team, request }: Props) {
  const { phase, view, error, startMode, queuePvp, cancelPvp, nextFloor, focus, move, auto, setStance, reset } = useSoloBattle();
  const [muted, setMutedState] = useState(() => isMuted());
  const router = useRouter();
  const held = useRef(new Set<string>());

  const go = useCallback((r: ArenaRequest) => (r.mode === "pvp" ? queuePvp(r.range) : startMode(r)), [queuePvp, startMode]);

  // The fight starts as soon as the player arrives from the arena map.
  const begun = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    go(request);
  }, [request, go]);

  const controlledUnit = view?.controlledUnitId ?? null;
  // Keyboard: WASD or the arrow keys walk, Space hands the fighter back to its AI.
  const liveRef = useRef(view);
  useEffect(() => {
    liveRef.current = view;
  });
  useEffect(() => {
    if (phase !== "fighting" || !controlledUnit) return;
    const keys = held.current;
    keys.clear();
    const DIRS: Record<string, [number, number]> = { w: [0, -1], a: [-1, 0], s: [0, 1], d: [1, 0], arrowup: [0, -1], arrowleft: [-1, 0], arrowdown: [0, 1], arrowright: [1, 0] };
    const onDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k in DIRS) {
        keys.add(k);
        e.preventDefault();
        return;
      }
      if (k === " ") {
        e.preventDefault();
        auto();
        return;
      }
    };
    const onUp = (e: KeyboardEvent) => void keys.delete(e.key.toLowerCase());
    const walk = setInterval(() => {
      const v = liveRef.current;
      const me = v?.units[controlledUnit];
      if (!v || !me?.alive || keys.size === 0) return;
      let dx = 0;
      let dy = 0;
      for (const k of keys) {
        dx += DIRS[k][0];
        dy += DIRS[k][1];
      }
      if (dx === 0 && dy === 0) return;
      const len = Math.hypot(dx, dy);
      // Aim a few steps ahead of the fighter, so holding a key keeps it walking that way.
      move(Math.min(v.arena.w, Math.max(0, me.x + (dx / len) * 4)), Math.min(v.arena.h, Math.max(0, me.y + (dy / len) * 4)));
    }, 80);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    return () => {
      clearInterval(walk);
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      keys.clear();
    };
  }, [phase, controlledUnit, move, auto]);

  if (team.length === 0) {
    return (
      <PixelPanel title="No team yet">
        <p className="text-xl text-paper">You need fighters on your team before you can fight.</p>
        <Link href="/home" className="pixel-btn mt-4 inline-block bg-leaf px-4 py-2 text-lg uppercase text-ink">
          Back to home
        </Link>
      </PixelPanel>
    );
  }

  const showArena = (phase === "fighting" || phase === "ended") && view;

  return (
    <div className="flex flex-col gap-4">
      <Music track="arena" />
      {showArena ? (
        // The fight fills the screen, like the floor: the map, the stance buttons on the left, and nothing else in the way.
        <div className="fixed inset-0 z-[9000] flex items-center justify-center bg-ink" data-fight>
          <Arena full view={view} phase={phase} canFocus={!!controlledUnit && phase === "fighting"} canMove={!!controlledUnit && phase === "fighting" && !view.end} onFocus={focus} onMove={move} />
          {view.info && <FightHeader info={view.info} />}
          {phase === "fighting" && <StanceRail current={view.stances[view.yourSide]} onPick={setStance} />}
          {phase === "fighting" && controlledUnit && <SkillBar view={view} onAuto={auto} />}
          <button
            type="button"
            aria-pressed={muted}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
            onClick={() => { setMuted(!muted); setMutedState(!muted); }}
            className="pixel-box !absolute bottom-2 left-2 z-[9600] bg-night/90 px-2 py-1 text-base uppercase text-paper"
          >
            Sound {muted ? "off" : "on"}
          </button>
          {phase === "ended" && view.end && (
            <div className="absolute inset-0 z-[9700] flex items-center justify-center bg-ink/70 p-3">
              <div className="w-full max-w-md"><ResultPanel end={view.end} onAgain={() => { reset(); go(request); }} onNext={nextFloor} /></div>
            </div>
          )}
        </div>
      ) : phase === "starting" && view?.info?.mode === "raid" ? (
        <PixelPanel title="Next floor"><p className="text-xl text-paper" aria-live="polite">Getting the next floor ready...</p></PixelPanel>
      ) : phase === "queued" ? (
        <PixelPanel title="Finding a player">
          <p className="text-xl text-paper" aria-live="polite">Looking for a player at your level...</p>
          <div className="mt-3"><PixelButton onClick={() => { cancelPvp(); router.push("/arena"); }}>Cancel</PixelButton></div>
        </PixelPanel>
      ) : phase === "nobody" ? (
        <PixelPanel title="No one available">
          <p role="alert" className="text-xl text-paper">No player at your level is available in this range right now.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <PixelButton onClick={() => go(request)}>Search again</PixelButton>
            <Link href="/arena" className="pixel-btn bg-panel px-4 py-2 text-lg uppercase text-paper">Back to the arena</Link>
          </div>
        </PixelPanel>
      ) : (
        <PixelPanel title="The Arena">
          {error ? (
            <>
              <p role="alert" className="text-xl text-ember">{error}</p>
              <div className="mt-3 flex flex-wrap gap-3"><PixelButton onClick={() => go(request)}>Try again</PixelButton><Link href="/arena" className="pixel-btn bg-panel px-4 py-2 text-lg uppercase text-paper">Back to the arena</Link></div>
            </>
          ) : <p className="text-xl text-paper" aria-live="polite">Getting the arena ready...</p>}
        </PixelPanel>
      )}
    </div>
  );
}

/** The mode, boss or floor being fought, above the arena. */
function FightHeader({ info }: { info: NonNullable<BattleView["info"]> }) {
  const raid = info.mode === "raid" && info.stage && info.stages;
  return (
    <div className="pointer-events-none absolute left-2 top-[3.6rem] z-[9600] flex max-w-[calc(100vw-1rem)] flex-col gap-1 bg-night/85 px-2 py-1 short:py-0.5">
      <p className="truncate text-lg uppercase leading-tight text-gold short:text-base">{info.title}</p>
      {info.subtitle && !(info.mode === "raid" && /^Mobs around/.test(info.subtitle)) && <p className="truncate text-sm leading-tight text-steel">{info.subtitle}</p>}
      {raid && (
        <ol className="flex gap-1" aria-label={`Floor ${info.stage} of ${info.stages}`}>
          {Array.from({ length: info.stages! }, (_, i) => i + 1).map((s) => <li key={s} className={clsx("h-2.5 w-2.5", s < info.stage! ? "bg-leaf" : s === info.stage ? "bg-gold" : "bg-panel")} />)}
        </ol>
      )}
    </div>
  );
}

function Choice({ selected, onClick, title, hint, icon }: { selected: boolean; onClick: () => void; title: string; hint: string; icon?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={clsx("pixel-btn flex cursor-pointer items-center gap-3 px-3 py-2 text-left", selected ? "bg-gold text-ink" : "bg-panel text-paper")}
    >
      {icon && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={icon} alt="" className="h-10 w-10 shrink-0 [image-rendering:pixelated]" draggable={false} />
      )}
      <span className="flex min-w-0 flex-col items-start">
        <span className="text-xl uppercase leading-tight">{title}</span>
        <span className={clsx("text-base leading-tight", selected ? "text-ink" : "text-steel")}>{hint}</span>
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ in the fight */

function SkillBar({ view, onAuto }: { view: BattleView; onAuto: () => void }) {
  const meta = view.metas.find((m) => m.id === view.controlledUnitId);
  const live = meta ? view.units[meta.id] : undefined;
  if (!meta || !live) return null;

  return (
    <div className="pixel-box !absolute bottom-2 left-1/2 z-[9600] flex w-[min(92vw,26rem)] -translate-x-1/2 items-center gap-2 bg-night/90 px-2 py-1 text-paper">
      <span className="shrink-0 truncate text-sm uppercase text-steel">{meta.name}</span>
      <div className="pixel-bar h-2.5 flex-1 bg-ink" aria-label="Energy">
        <div className="h-full bg-sky transition-[width] duration-300" style={{ width: `${(live.energy / live.maxEnergy) * 100}%` }} />
      </div>
      <button type="button" onClick={onAuto} className="pixel-btn shrink-0 bg-panel px-2 py-0.5 text-sm uppercase text-paper">Auto</button>
    </div>
  );
}

/** The Attack / Balanced / Defend buttons down the left edge, the same as on the floor. */
function StanceRail({ current, onPick }: { current: Stance; onPick: (s: Stance) => void }) {
  return (
    <div role="group" aria-label="Team behaviour" className="absolute left-2 top-1/2 z-[9600] flex -translate-y-1/2 flex-col gap-2 short:gap-1">
      {FLOOR_STANCES.map((o) => (
        <button
          key={o.id} type="button" aria-pressed={current === o.id} aria-label={o.label} onClick={() => onPick(o.id)}
          className={`group relative flex h-12 w-12 short:h-10 short:w-10 items-center justify-center pixel-box ${current === o.id ? "bg-gold" : "bg-night/90"}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/ui/stance-${{ offensive: "attack", neutral: "balanced", defensive: "defend" }[o.id]}.png`} alt="" className="h-8 w-8 [image-rendering:pixelated]" draggable={false} />
          <span className="pointer-events-none absolute left-full top-1/2 ml-2 hidden -translate-y-1/2 whitespace-nowrap bg-night px-2 py-1 text-base uppercase text-paper group-hover:block group-focus-visible:block">
            {o.label}
            <span className="block text-sm normal-case opacity-80">{o.hint}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

const STANCES: { id: Stance; label: string; hint: string }[] = [
  { id: "offensive", label: "Attack", hint: "Chase and hit hard" },
  { id: "neutral", label: "Balanced", hint: "A bit of both" },
  { id: "defensive", label: "Defend", hint: "Hold back and heal early" },
];

export function StanceBar({ current, onPick }: { current: Stance; onPick: (s: Stance) => void }) {
  return (
    <PixelPanel title="Tell your team what to do">
      <div className="grid gap-2 sm:grid-cols-3">
        {STANCES.map((s) => (
          <Choice
            key={s.id} selected={current === s.id} onClick={() => onPick(s.id)} title={s.label} hint={s.hint}
            icon={`/ui/stance-${{ offensive: "attack", neutral: "balanced", defensive: "defend" }[s.id]}.png`}
          />
        ))}
      </div>
    </PixelPanel>
  );
}

/* ------------------------------------------------------------------ result */

function ResultPanel({ end, onAgain, onNext }: { end: BattleEndPayload; onAgain: () => void; onNext: () => void }) {
  const { arena } = end;
  const won = end.result === "win";
  const leave = <Link href="/arena" className="pixel-btn bg-panel px-4 py-2 text-lg uppercase text-paper">Back to the arena</Link>;

  if (arena?.mode === "boss") {
    const br = arena.bossRush;
    return (
      <PixelPanel title={won ? `${BOSSES[arena.boss!].name} defeated!` : "The boss won"} aria-live="polite">
        {won && br && (
          <>
            <p className="text-3xl text-gold">{fmtTime(br.timeMs)}</p>
            <p className="mt-1 text-lg text-paper">{br.newBest ? `New best! Number ${br.rank} on the board.` : `Your best is ${fmtTime(br.bestMs)} (number ${br.rank}).`}</p>
          </>
        )}
        <div className="mt-4 flex flex-wrap gap-3"><PixelButton onClick={onAgain}>Fight again</PixelButton>{leave}</div>
      </PixelPanel>
    );
  }

  if (arena?.mode === "raid") {
    const { stage = 1, stages = 10, more } = arena;
    return (
      <PixelPanel title={!won ? "Your team fell" : more ? `Floor ${stage} cleared!` : "Raid cleared!"} aria-live="polite">
        <p className="text-3xl text-gold">Floor {won ? stage : stage - 1} of {stages}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          {more ? <PixelButton onClick={onNext}>Next floor</PixelButton> : <PixelButton onClick={onAgain}>Raid again</PixelButton>}
          {leave}
        </div>
      </PixelPanel>
    );
  }

  return (
    <PixelPanel title={won ? "You won!" : end.result === "loss" ? "You lost this one" : "It was a draw"} aria-live="polite">
      <div className="flex flex-wrap gap-3"><PixelButton onClick={onAgain}>Fight again</PixelButton>{leave}</div>
    </PixelPanel>
  );
}
