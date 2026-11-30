"use client";

import clsx from "clsx";
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArenaBackdrop } from "@/components/home/ArenaBackdrop";
import { FighterSprite } from "@/components/sprites/FighterSprite";
import { clipFrames } from "@/lib/skill-art";
import { FxSprite } from "@/components/sprites/FxSprite";
import { ClipSprite } from "@/components/sprites/ClipSprite";
import { BLINK_MS } from "@/lib/battle";
import { bossScale } from "@/lib/sprites/designs";
import type { BattleView, Effect, FloatText, LiveUnit, Phase, Side, UnitMeta } from "@/lib/battle";

/** The hall picture (/arena/hall.webp, 2576x1438): fighters stand on the flagstone floor, which covers this part of it. */
const HALL_ASPECT = 2576 / 1438;
const GROUND_LEFT = 12;
const GROUND_WIDTH = 77;
const GROUND_TOP = 38;
const GROUND_HEIGHT = 51;
/** A sprite frame's feet sit this far down its frame (the floors use the same figure). */
const FEET = 0.86;
/** Must match UNIT_RADIUS on the server: a fighter is drawn exactly as wide as it collides. */
const UNIT_RADIUS = 1.2;
const REGULAR_WARNING_MS = 10_000;
/** The hall is drawn at this many arena units wide for one screen; a bigger hall is bigger than the screen and the camera follows the fight. */
const SCREEN_W = 48;

const toLeft = (x: number, w: number) => GROUND_LEFT + (x / w) * GROUND_WIDTH;
/** Arena units to a share of the picture's width. */
const wPct = (units: number, w: number) => (units / w) * GROUND_WIDTH;
const toTop = (y: number, h: number) => GROUND_TOP + (y / h) * GROUND_HEIGHT;
/** A circle of `r` arena units becomes an ellipse on screen because the street is drawn in perspective. */
const ellipse = (r: number, arena: { w: number; h: number }): CSSProperties => ({
  width: `${wPct(2 * r, arena.w)}%`,
  height: `${((2 * r) / arena.h) * GROUND_HEIGHT}%`,
});

const textColor: Record<FloatText["kind"], string> = {
  dmg: "text-paper",
  heal: "text-lime",
  shield: "text-ice",
  ko: "text-ember",
  block: "text-steel",
  mod: "text-gold",
  crit: "text-gold",
  weak: "text-steel",
  stun: "text-ice",
};

const ACTION: Record<string, "attack" | "cast" | "hurt"> = { lunge: "attack", cast: "cast", hurt: "hurt" };

function fxClass(u: LiveUnit, facingLeft: boolean) {
  switch (u.fx.kind) {
    case "lunge":
      return facingLeft ? "fx-lunge-l" : "fx-lunge-r";
    case "charge":
      return "fx-charge";
    case "hurt":
      return "fx-hurt";
    case "heal":
      return "fx-heal";
    case "shield":
      return "fx-shield";
    case "cast":
      return "fx-cast";
    case "dead":
      return "fx-dead";
    default:
      return "";
  }
}

const teamHp = (view: BattleView, side: Side) => {
  const team = view.metas.filter((m) => m.side === side && !m.summon);
  const hp = team.reduce((sum, m) => sum + (view.units[m.id]?.hp ?? 0), 0);
  const max = team.reduce((sum, m) => sum + (view.units[m.id]?.maxHp ?? 0), 0);
  return max > 0 ? Math.round((hp / max) * 100) : 0;
};

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

export function Arena({
  view,
  phase,
  canFocus,
  canMove,
  onFocus,
  onMove,
  full = false,
}: {
  /** Fill the screen (as wide as it can be at 2:1) instead of sitting in a page. */
  full?: boolean;
  view: BattleView;
  phase: Phase;
  /** True when the player steers a fighter, so clicking an enemy sets its focus target. */
  canFocus: boolean;
  /** True when clicking the ground should walk the controlled fighter there. */
  canMove: boolean;
  onFocus: (id: string) => void;
  /** Arena units, already clamped to the arena. */
  onMove: (x: number, y: number) => void;
}) {
  const { arena } = view;
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [stopped, setStopped] = useState(false);
  const [vp, setVp] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!full || !root.current) return;
    const el = root.current;
    const measure = () => setVp({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [full]);
  const [marker, setMarker] = useState<{ x: number; y: number; n: number } | null>(null);
  const ordered = view.metas
    .map((m) => ({ meta: m, live: view.units[m.id] }))
    .filter((e): e is { meta: UnitMeta; live: LiveUnit } => !!e.live && !(e.meta.summon && !e.live.alive && e.live.fx.kind !== "dead"))
    .sort((a, b) => a.live.y - b.live.y);

  // Camera. Full-screen: the hall is drawn at a fixed size, like the floors (fighters are the same size on every
  // screen), with the walls and floor carrying on past its edges so the picture is never stretched. The view follows the fight.
  const px = full && vp.w > 0;
  const ppu = Math.min(24, Math.max(12, vp.w / 30)); // screen pixels per arena unit
  const worldW = (arena.w * ppu) / (GROUND_WIDTH / 100);
  const worldH = worldW / HALL_ASPECT;
  const padX = Math.max(0, (vp.w - worldW) / 2);
  const padY = Math.max(0, (vp.h - worldH) / 2);
  const stageW = worldW + 2 * padX;
  const stageH = worldH + 2 * padY;
  const zoom = Math.max(1, arena.w / SCREEN_W);
  const mine = view.metas.filter((m) => m.side === 1);
  const ownLevel = mine.length ? Math.round(mine.reduce((t, m) => t + m.level, 0) / mine.length) : 1;
  const tone = (gap: number) => (gap >= 5 ? "text-ember" : gap >= 2 ? "text-gold" : "text-paper");
  const alive = ordered.filter((e) => e.live.alive && !e.meta.summon);
  const xs = alive.map((e) => toLeft(e.live.x, arena.w) / 100);
  const ys = alive.map((e) => toTop(e.live.y, arena.h) / 100);
  const mid = (a: number[]) => (a.length ? (Math.min(...a) + Math.max(...a)) / 2 : 0.5);
  const win = 1 / zoom;
  const camX = Math.min(1 - win, Math.max(0, mid(xs) - win / 2));
  const camY = Math.min(1 - win, Math.max(0, mid(ys) - win / 2));
  const camPxX = Math.min(Math.max(0, stageW - vp.w), Math.max(0, padX + mid(xs) * worldW - vp.w / 2));
  const camPxY = Math.min(Math.max(0, stageH - vp.h), Math.max(0, padY + mid(ys) * worldH - vp.h / 2));

  const finale = !!view.end && phase === "fighting";
  const result = phase === "ended" ? view.end?.result : undefined;
  const finalUnit = view.finalBlowId ? view.units[view.finalBlowId] : undefined;

  // Screen shake: big hits and explosions rattle the whole arena.
  useEffect(() => {
    if (!view.shake.n || !root.current || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const px = view.shake.power * 3;
    root.current.animate(
      [
        { transform: "translate(0,0)" },
        { transform: `translate(${-px}px, ${px / 2}px)` },
        { transform: `translate(${px}px, ${-px / 2}px)` },
        { transform: `translate(${-px / 2}px, ${px / 3}px)` },
        { transform: "translate(0,0)" },
      ],
      { duration: 120 + view.shake.power * 70, easing: "steps(5)" },
    );
  }, [view.shake.n, view.shake.power]);

  // A knockout freezes the picture for a moment so it lands.
  useEffect(() => {
    if (!view.hitStop) return;
    const on = setTimeout(() => setStopped(true), 0);
    const off = setTimeout(() => setStopped(false), 130);
    return () => {
      clearTimeout(on);
      clearTimeout(off);
    };
  }, [view.hitStop]);

  useEffect(() => {
    if (!marker) return;
    const t = setTimeout(() => setMarker(null), 650);
    return () => clearTimeout(t);
  }, [marker]);

  const ground = (e: PointerEvent<HTMLDivElement>) => {
    if (!canMove || !stage.current) return;
    const rect = stage.current.getBoundingClientRect();
    const fx = (e.clientX - rect.left) / rect.width;
    const fy = ((e.clientY - rect.top) / rect.height) * 100;
    const x = Math.min(arena.w, Math.max(0, ((fx * 100 - GROUND_LEFT) / GROUND_WIDTH) * arena.w));
    const y = Math.min(arena.h, Math.max(0, ((fy - GROUND_TOP) / GROUND_HEIGHT) * arena.h));
    setMarker({ x, y, n: (marker?.n ?? 0) + 1 });
    onMove(x, y);
  };

  const sinceSudden = view.suddenAt === null ? 0 : view.timeMs - view.suddenAt;
  const ringProgress = Math.min(1, sinceSudden / view.clock.shrinkMs);
  const startRing = Math.hypot(arena.w / 2, arena.h / 2) + 1;
  const ringR = startRing + (view.clock.minRadius - startRing) * ringProgress;
  const remaining = view.clock.regularMs - view.timeMs;
  const sudden = view.phase === "sudden";

  return (
    <div
      ref={root}
      className={clsx("relative touch-manipulation select-none overflow-hidden bg-ink", full ? "h-full w-full" : "pixel-box aspect-[2/1] w-full", stopped && "arena-hitstop", canMove && "cursor-pointer")}
      role="group"
      aria-label="The arena"
      onPointerDown={ground}
    >
      <div
        className="absolute left-0 top-0 transition-transform duration-500 ease-out will-change-transform"
        style={
          px
            ? { width: stageW, height: stageH, transform: `translate(${-camPxX}px, ${-camPxY}px)`, backgroundColor: "#0d0b14" }
            : { width: `${zoom * 100}%`, height: `${zoom * 100}%`, transform: `translate(${-camX * 100}%, ${-camY * 100}%)` }
        }
      >
      <div
        ref={stage}
        className={clsx("[container-type:size] transition-transform ease-out", px ? "absolute" : "absolute inset-0", finale ? "duration-[1400ms]" : "duration-300")}
        style={{
          ...(px ? { left: padX, top: padY, width: worldW, height: worldH, backgroundImage: "url(/arena/hall.webp)", backgroundSize: "100% 100%" } : {}),
          ...(finale && finalUnit ? { transform: "scale(1.45)", transformOrigin: `${toLeft(finalUnit.x, arena.w)}% ${toTop(finalUnit.y, arena.h) - 8}%` } : {}),
        }}
      >
        {!px && <ArenaBackdrop />}

        {view.obstacles.map((o) => (
          <Obstacle key={o.id} o={o} arena={arena} />
        ))}

        {sudden && (
          <div
            className="pointer-events-none absolute left-1/2 z-[5] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-ember transition-[width,height] duration-1000 ease-linear"
            style={{ ...ellipse(ringR, arena), top: `${toTop(arena.h / 2, arena.h)}%`, boxShadow: "0 0 0 100vmax rgba(177,62,83,0.38), inset 0 0 18px rgba(239,125,87,0.6)" }}
            aria-hidden="true"
          />
        )}

        {view.effects.map((f) => (
          <EffectView key={f.id} f={f} arena={arena} />
        ))}

        {marker && (
          <span
            key={marker.n}
            className="move-marker pointer-events-none absolute z-[6] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-2 border-gold"
            style={{ left: `${toLeft(marker.x, arena.w)}%`, top: `${toTop(marker.y, arena.h)}%`, ...ellipse(0.9, arena) }}
            aria-hidden="true"
          />
        )}

        {ordered.map(({ meta, live }) => {
          const clickable = canFocus && meta.side === 2 && live.alive;
          const focused = view.focusId === meta.id && live.alive;
          const stunned = live.alive && view.timeMs < live.stunUntil;
          const charging = live.alive && view.timeMs < live.windupUntil;
          const hidden = live.alive && view.timeMs < live.hiddenUntil;
          const blinking = live.alive && !hidden && live.hiddenUntil > 0 && view.timeMs - live.hiddenUntil < BLINK_MS;
          // Always face whoever you are fighting: the nearest living enemy.
          let foe: LiveUnit | undefined;
          for (const o of ordered) {
            if (o.meta.side === meta.side || !o.live.alive) continue;
            if (!foe || Math.abs(o.live.x - live.x) < Math.abs(foe.x - live.x)) foe = o.live;
          }
          const facingLeft = foe ? foe.x < live.x : meta.side === 2;
          const walking = live.alive && !stunned && !charging && view.timeMs < live.walkUntil;
          const body = (
            <>
              <div className={clsx("mb-1 transition-opacity", !live.alive && "opacity-0")}>
                {meta.controlled && <span className="mb-0.5 block bg-gold px-1 text-center text-[10px] uppercase leading-tight text-ink sm:text-xs">You</span>}
                <span className={clsx("block truncate text-center text-[10px] uppercase leading-tight drop-shadow-[1px_1px_0_#1a1c2c] sm:text-xs", meta.side === 2 ? tone(meta.level - ownLevel) : "text-paper")}>Lv {meta.level} {meta.name}</span>
                <div className="pixel-bar h-1.5 w-full bg-ink sm:h-2">
                  <div
                    className={clsx("h-full transition-[width] duration-200", meta.side === 1 ? "bg-lime" : "bg-ember")}
                    style={{ width: `${(live.hp / live.maxHp) * 100}%` }}
                  />
                </div>
                {live.shield > 0 && <div className="mt-0.5 h-1 bg-ice" style={{ width: `${Math.min(100, (live.shield / live.maxHp) * 300)}%` }} />}
              </div>
              {focused && <span className="absolute -top-3 left-1/2 -translate-x-1/2 text-gold sm:-top-4">▼</span>}
              {stunned && (
                <span className="stun-stars pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 text-sm text-gold sm:-top-7 sm:text-xl" aria-hidden="true">
                  ★ ★
                </span>
              )}
              <div className={clsx("origin-bottom", fxClass(live, facingLeft))} key={live.fx.n} style={live.fx.kind === "charge" ? ({ "--cdx": `${live.fx.dx ?? 0}%` } as CSSProperties) : undefined}>
                <div className={clsx(live.alive && charging && !stunned && "sprite-charge", stunned && "sprite-stunned", hidden && "sprite-hidden", blinking && "sprite-blink")}>
                  <div style={{ width: `${bossScale(meta.spriteKey) * 100}%`, marginLeft: `${(1 - bossScale(meta.spriteKey)) * 50}%` }}>
                  <FighterSprite
                    spriteKey={meta.spriteKey}
                    role={meta.role}
                    flip={facingLeft}
                    rest={stunned ? "stun" : charging ? "windup" : walking ? "walk" : "idle"}
                    action={live.alive ? ACTION[live.fx.kind ?? ""] ?? null : null}
                    actionKey={live.fx.n}
                    tempo={0.8 + Math.min(meta.spd, 100) / 200}
                  />
                  </div>
                </div>
              </div>
            </>
          );
          const common = {
            className: clsx(
              "absolute left-0 top-0 will-change-transform ease-linear",
              finale ? "transition-transform duration-500" : "transition-transform duration-[110ms]",
              clickable && "cursor-crosshair",
            ),
            style: {
              transform: `translate3d(calc(${toLeft(live.x, arena.w)}cqw - 50%), calc(${toTop(live.y, arena.h)}cqh - 100% + ${(1 - FEET) * wPct(2 * UNIT_RADIUS * 2.3, arena.w)}cqw), 0)`,
              width: `${wPct(2 * UNIT_RADIUS * 2.3, arena.w)}%`,
              minWidth: "3.5rem",
              zIndex: 10 + Math.round(live.y),
            },
          };
          return clickable ? (
            <div
              key={meta.id}
              {...common}
              role="button"
              tabIndex={0}
              aria-label={`Focus ${meta.name}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onFocus(meta.id)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onFocus(meta.id)}
            >
              {body}
            </div>
          ) : (
            <div key={meta.id} {...common} aria-label={`${meta.name}, ${live.hp} of ${live.maxHp} health`} role="img">
              {body}
            </div>
          );
        })}

        {view.texts.map((t) => (
          <span
            key={t.id}
            className={clsx(
              "float-text pointer-events-none absolute z-40 -translate-x-1/2 -translate-y-full font-bold uppercase drop-shadow-[2px_2px_0_#1a1c2c]",
              t.kind === "crit" ? "text-xl sm:text-3xl" : "text-base sm:text-2xl",
              textColor[t.kind],
            )}
            style={{ left: `${toLeft(t.x, arena.w)}%`, top: `calc(${toTop(t.y, arena.h)}% - 3.5rem)` }}
            aria-hidden="true"
          >
            {t.text}
          </span>
        ))}
      </div>
      </div>

      {finale && <div className="pointer-events-none absolute inset-0 z-[45] bg-ink/25" aria-hidden="true" />}

      {/* Team health and the match clock */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-2 bg-ink/70 px-2 py-1.5 sm:gap-4 sm:px-4">
        <TeamBar label="Your team" percent={teamHp(view, 1)} color="bg-sky" />
        <div className="flex flex-col items-center leading-none">
          <span className="text-lg uppercase text-gold sm:text-2xl">VS</span>
          <span
            className={clsx("text-xs sm:text-base", sudden ? "sudden-pulse text-ember" : remaining <= REGULAR_WARNING_MS ? "sudden-pulse text-gold" : "text-steel")}
            aria-label={sudden ? "Sudden death" : `${clock(remaining)} until sudden death`}
          >
            {sudden ? "SUDDEN DEATH" : clock(remaining)}
          </span>
        </div>
        <TeamBar label="Rivals" percent={teamHp(view, 2)} color="bg-blood" reverse />
      </div>

      <p className="pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-ink/80 px-3 py-1.5 text-center text-sm text-paper sm:text-lg" aria-hidden="true">
        {view.log}
      </p>

      {result && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-1 bg-ink/60 text-center" aria-hidden="true">
          <span className={clsx("victory text-4xl uppercase sm:text-6xl", result === "win" ? "text-gold" : result === "loss" ? "text-ember" : "text-steel")}>
            {result === "win" ? "Victory!" : result === "loss" ? "Defeat" : "Draw"}
          </span>
        </div>
      )}
    </div>
  );
}

function Obstacle({ o, arena }: { o: BattleView["obstacles"][number]; arena: { w: number; h: number } }) {
  const foot = ellipse(o.r, arena);
  return (
    <div
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
      style={{ left: `${toLeft(o.x, arena.w)}%`, top: `${toTop(o.y, arena.h)}%`, width: foot.width, height: foot.height, zIndex: 10 + Math.round(o.y) }}
      aria-hidden="true"
    >
      {/* The footprint is exactly the area fighters can't walk through. */}
      <div className="absolute inset-0 rounded-[50%] bg-black/45" />
      {o.kind === "pillar" ? (
        <div className="absolute bottom-1/2 left-1/2 flex h-[260%] w-[70%] -translate-x-1/2 translate-y-1/3 flex-col border-2 border-ink bg-steel">
          <div className="h-[16%] bg-paper" />
          <div className="flex-1 bg-[repeating-linear-gradient(90deg,#94b0c2_0_30%,#566c86_30%_40%)]" />
          <div className="h-[12%] bg-mist" />
        </div>
      ) : (
        <div className="absolute bottom-1/2 left-1/2 flex h-[220%] w-[90%] -translate-x-1/2 translate-y-1/3 flex-col border-2 border-ink">
          <div className="h-[36%] bg-[repeating-linear-gradient(90deg,#b13e53_0_25%,#f4f4f4_25%_50%)]" />
          <div className="flex-1 bg-[#6b4423]" />
        </div>
      )}
    </div>
  );
}

function EffectView({ f, arena }: { f: Effect; arena: { w: number; h: number } }) {
  const k = f.k ?? 1; // the size of the unit it lands on, compared to a fighter
  const color = f.tone === "magical" ? "rgba(65,166,246,0.9)" : f.tone === "heal" ? "rgba(167,240,112,0.95)" : "rgba(244,244,244,0.95)";
  if (f.kind === "clip" && f.clip) {
    const fr = clipFrames(f.clip.key);
    const asp = fr ? fr.w / fr.h : 1;
    const hw = (wPct(f.clip.h * asp, arena.w) / 100) * k;
    return (
      <ClipSprite
        k={f.clip.key}
        from={f.clip.from}
        count={f.clip.count}
        ms={f.durationMs}
        delay={f.delayMs}
        className="pointer-events-none absolute z-[41]"
        style={{
          left: `${toLeft(f.x, arena.w)}%`,
          top: `${toTop(f.y, arena.h)}%`,
          width: `${hw * 100}%`,
          transform: `translate(-50%, ${f.clip.ground ? "-78%" : `${-45 - 50 * k}%`}) ${f.flip ? "scaleX(-1)" : ""}`,
        }}
      />
    );
  }
  if (f.kind === "beam" && f.clip) {
    const fr = clipFrames(f.clip.key);
    const dist = Math.hypot(f.x2 - f.x, f.y2 - f.y);
    const midX = (f.x + f.x2) / 2;
    const midY = (f.y + f.y2) / 2;
    return (
      <ClipSprite
        k={f.clip.key}
        from={0}
        count={f.clip.count}
        ms={f.durationMs}
        className="pointer-events-none absolute z-[42]"
        style={{
          left: `${toLeft(midX, arena.w)}%`,
          top: `calc(${toTop(midY, arena.h)}% - 2.2rem)`,
          width: `${wPct(Math.max(dist, 2), arena.w)}%`,
          aspectRatio: fr ? `${fr.w * 2.2} / ${fr.h}` : undefined,
          backgroundSize: `${(fr?.frames ?? 1) * 100}% 100%`,
          transform: `translate(-50%, -50%) ${f.x2 < f.x ? "scaleX(-1)" : ""}`,
        }}
      />
    );
  }
  if (f.kind === "vfx" && f.fx) {
    return (
      <FxSprite
        sheet={f.fx.sheet}
        row={f.fx.row}
        ms={f.durationMs}
        delay={f.delayMs}
        className="pointer-events-none absolute z-[41] -translate-x-1/2 -translate-y-1/2"
        style={{ left: `${toLeft(f.x, arena.w)}%`, top: `${toTop(f.y, arena.h) - ((f.fx.ground ? 0.5 : 0.6 + 1.8 * k) / arena.h) * 100}%`, width: `${wPct(4.2 * (f.fx.size ?? 1) * k, arena.w)}%`, minWidth: `${2.5 * (f.fx.size ?? 1) * Math.min(1, k)}rem`, transform: f.flip ? "scaleX(-1)" : undefined }}
      />
    );
  }
  if (f.kind === "zone") {
    return (
      <div
        className="danger-zone pointer-events-none absolute z-[4] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[50%] border-2 border-ember bg-ember/25"
        style={{ left: `${toLeft(f.x, arena.w)}%`, top: `${toTop(f.y, arena.h)}%`, ...ellipse(f.radius, arena) }}
        aria-hidden="true"
      >
        <div className="danger-zone-fill h-full w-full rounded-[50%] bg-ember/60" style={{ animationDuration: `${f.durationMs}ms` }} />
      </div>
    );
  }
  if (f.kind === "burst") {
    return (
      <div
        className="burst pointer-events-none absolute z-[41] -translate-x-1/2 -translate-y-1/2 rounded-[50%] border-4 border-gold bg-paper/70"
        style={{ left: `${toLeft(f.x, arena.w)}%`, top: `${toTop(f.y, arena.h)}%`, ...ellipse(f.radius, arena) }}
        aria-hidden="true"
      />
    );
  }
  const shotStyle = {
    animationDuration: `${f.durationMs}ms`,
    "--x1": `${toLeft(f.x, arena.w)}%`,
    "--y1": `calc(${toTop(f.y, arena.h)}% - 2.2rem)`,
    "--x2": `${toLeft(f.x2, arena.w)}%`,
    "--y2": `calc(${toTop(f.y2, arena.h)}% - 2.2rem)`,
  } as CSSProperties;
  if (f.clip) {
    const fr = clipFrames(f.clip.key);
    const asp = fr ? fr.w / fr.h : 1;
    return (
      <span className="shot pointer-events-none absolute z-[42] block -translate-x-1/2 -translate-y-1/2" style={{ ...shotStyle, width: `${wPct(f.clip.h * asp, arena.w)}%` }} aria-hidden="true">
        <ClipSprite k={f.clip.key} from={f.clip.from} count={f.clip.count} ms={f.clip.count * (f.clip.fm ?? 80)} loop style={{ width: "100%", transform: f.x2 < f.x ? "scaleX(-1)" : undefined }} />
      </span>
    );
  }
  if (f.fx) {
    return (
      <span className="shot pointer-events-none absolute z-[42] block -translate-x-1/2 -translate-y-1/2" style={{ ...shotStyle, width: `${wPct(2.2 * (f.fx.size ?? 1) * k, arena.w)}%`, minWidth: `${1.75 * (f.fx.size ?? 1) * Math.min(1, k)}rem` }} aria-hidden="true">
        <FxSprite sheet={f.fx.sheet} row={f.fx.row} ms={420} loop style={{ width: "100%", transform: f.x2 < f.x ? "scaleX(-1)" : undefined }} />
      </span>
    );
  }
  return (
    <span
      className="shot pointer-events-none absolute z-[42] block size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink sm:size-4"
      style={{ ...shotStyle, background: color, boxShadow: `0 0 8px ${color}` } as CSSProperties}
      aria-hidden="true"
    />
  );
}

function TeamBar({ label, percent, color, reverse }: { label: string; percent: number; color: string; reverse?: boolean }) {
  return (
    <div className={clsx("flex min-w-0 flex-1 flex-col gap-0.5", reverse && "items-end")}>
      <span className="truncate text-xs uppercase text-paper sm:text-base">{label}</span>
      <div className={clsx("pixel-bar h-2 w-full bg-ink sm:h-3", reverse && "flex justify-end")}>
        <div className={clsx("h-full transition-[width] duration-300", color)} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
