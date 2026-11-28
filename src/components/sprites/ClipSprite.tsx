import type { CSSProperties } from "react";
import { clipFrames } from "@/lib/skill-art";

/** A frame-strip animation (/fx/<key>.png), played over frames [from, from + count) once or looped. */
export function ClipSprite({ k, from, count, ms, loop = false, delay = 0, className, style }: { k: string; from: number; count: number; ms: number; loop?: boolean; delay?: number; className?: string; style?: CSSProperties }) {
  const fr = clipFrames(k);
  if (!fr) return null;
  const pos = (i: number) => (fr.frames > 1 ? (i / (fr.frames - 1)) * 100 : 0);
  const animated = count > 1;
  return (
    <div
      className={className}
      aria-hidden="true"
      style={{
        aspectRatio: `${fr.w} / ${fr.h}`,
        backgroundImage: `url(/fx/${k}.png)`,
        backgroundSize: `${fr.frames * 100}% 100%`,
        backgroundRepeat: "no-repeat",
        backgroundPositionX: `${pos(from)}%`,
        animation: animated ? `clip ${ms}ms steps(${count}, jump-none) ${delay}ms ${loop ? "infinite" : "1 both"}${delay ? ", fx-appear 1ms step-end " + delay + "ms both" : ""}` : delay ? `fx-appear 1ms step-end ${delay}ms both` : undefined,
        ["--from" as string]: `${pos(from)}%`,
        ["--to" as string]: `${pos(from + count - 1)}%`,
        ...style,
      }}
    />
  );
}
