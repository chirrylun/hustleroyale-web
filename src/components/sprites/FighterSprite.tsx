"use client";

import clsx from "clsx";
import { useState } from "react";
import motion from "@/lib/spriteMotion.json";
import { ANIMS, COLS, heroScale, sheetUrl, type Role } from "@/lib/sprites/designs";
import { overlaysOf } from "@/lib/look";

export type Action = "attack" | "cast" | "hurt";
export type Rest = "idle" | "walk" | "windup" | "stun";
const BASE_MS: Record<string, number> = { idle: 900, walk: 620, attack: 360, cast: 460, hurt: 280, windup: 260 };

/**
 * Animated fighter. Each class/rarity has one sprite sheet (rows = animations) played with a stepped
 * CSS background animation, so motion costs no JS per frame. `action` plays once then falls back to
 * the looping `rest` pose; change `actionKey` to replay it.
 */
export function FighterSprite({
  spriteKey, role, flip = false, className, rest = "idle", action = null, actionKey = 0, tempo = 1, still = false,
}: {
  spriteKey: string; role: Role; flip?: boolean; className?: string; rest?: Rest; action?: Action | null; actionKey?: number; tempo?: number; still?: boolean;
}) {
  const [done, setDone] = useState(-1);
  const once = action && done !== actionKey ? action : null;
  const name = once ?? (rest === "stun" ? "hurt" : rest);
  // Row 2 of every sheet is the walk. Sheets whose walk row is a repeated still pose get a procedural step on top.
  const sheet = sheetUrl(spriteKey, role).replace("/sprites/", "").replace(".png", "");
  const sprite = name;
  const row = ANIMS.findIndex((a) => a.name === sprite);
  const n = ANIMS[row].n;
  const step = name === "walk" && !still && (motion.stiffWalk as string[]).includes(sheet);
  const ms = BASE_MS[name] * (name === "walk" ? 1 / tempo : 1) * (rest === "stun" && !once ? 2 : 1);

  // The body and what the fighter holds are separate sheets with the same frames, stacked and played in step.
  const layers = [spriteKey.split("+")[0], ...overlaysOf(spriteKey)];
  return (
    <div
      key={`${name}-${once ? actionKey : "r"}`}
      className={clsx("aspect-square w-full", className)}
      aria-hidden="true"
    >
      <div className="relative aspect-square w-full">
      {layers.map((layer, i) => (
        <div
          key={layer}
          className="absolute inset-0"
          onAnimationEnd={i === 0 ? () => once && setDone(actionKey) : undefined}
          style={{
            backgroundImage: `url(${sheetUrl(layer, role)})`,
            backgroundSize: `${COLS * 100}% ${ANIMS.length * 100}%`,
            backgroundPosition: `0% ${(row / (ANIMS.length - 1)) * 100}%`,
            backgroundRepeat: "no-repeat",
            transform: `${flip ? "scaleX(-1) " : ""}scale(${heroScale(layer, role)})`,
            transformOrigin: "50% 90%",
            animation: still ? undefined : `spr ${ms}ms steps(${n}, jump-none) ${once ? "1 forwards" : "infinite"}${step ? `, spr-step ${ms}ms linear infinite` : ""}`,
            ["--to" as string]: `${((n - 1) / (COLS - 1)) * 100}%`,
          }}
        />
      ))}
      </div>
    </div>
  );
}
