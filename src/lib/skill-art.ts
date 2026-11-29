import type { FxSheet } from "@/lib/sprites/designs";
import manifest from "@/lib/fx-manifest.json";

/*
 * The look of every skill: the icon in menus and the animations in a fight.
 *   shot  - a projectile flying from the caster to the target (ranged skills)
 *   cast  - plays on the caster as the skill starts
 *   hit   - plays on whoever the skill lands on
 * Animations are rows of the effect sheets in /sprites/fx_<sheet>.png. Icons are /skills/<icon>.png.
 */

export interface FxArt {
  sheet: FxSheet;
  row: number;
  /** How big it is drawn, as a multiple of the standard effect size (a fighter is about 1x). */
  size?: number;
  /** Plays at the target's feet (slams, domes, rising skeletons) instead of on their body. */
  ground?: boolean;
}

export interface SkillArt {
  icon: string;
  shot?: FxArt | null; // null: no projectile at all (heals and buffs appear on the target)
  cast?: FxArt;
  hit?: FxArt;
}

const fx = (sheet: FxSheet, row: number, size = 1, ground = false): FxArt => ({ sheet, row, size, ground });

export const SKILL_ART: Record<string, SkillArt> = {
  // Weapon attacks
  "Basic Strike": { icon: "crossed-swords" },
  Stab: { icon: "stab", hit: fx("slash", 2, 0.9) },
  "Quick Stab": { icon: "quick-stab", hit: fx("slash", 2, 0.9) },
  Slash: { icon: "slash", hit: fx("slash", 1, 0.85) },
  Backstab: { icon: "backstab", hit: fx("slash", 3, 1) },
  "Holy Strike": { icon: "holy-strike", hit: fx("impact", 2, 1.1) },
  "Power Slam": { icon: "power-slam", hit: fx("impact", 0, 1.3, true) },
  "Shield Bash": { icon: "shield-bash", hit: fx("impact", 1, 1.1) },
  "Danfo Hook": { icon: "danfo-hook", hit: fx("move", 0, 1.1) },
  "Shadow Step": { icon: "shadow-step", cast: fx("move", 2, 1), hit: fx("slash", 3, 1) },
  // Arrows
  "Aimed Shot": { icon: "aimed-shot", shot: fx("arrow", 0), hit: fx("extra", 0, 0.8) },
  "Pin Shot": { icon: "pin-shot", shot: fx("arrow", 1), hit: fx("extra", 0, 0.9) },
  Volley: { icon: "volley", shot: fx("arrow", 0), hit: fx("arrow", 3, 1.4) },
  "Poison Arrow": { icon: "poison-arrow", shot: fx("arrow", 2), hit: fx("extra", 3, 1) },
  // Magic
  "Basic Bolt": { icon: "basic-bolt", shot: fx("bolt", 0, 1.1), hit: fx("extra", 0, 0.9) },
  "Dark Bolt": { icon: "dark-bolt", shot: fx("bolt", 1, 1.2), hit: fx("extra", 0, 0.9) },
  "Arc Lightning": { icon: "arc-lightning", shot: fx("bolt", 2, 1.3), hit: fx("bolt", 3, 1.1) },
  "Generator Blast": { icon: "generator-blast", shot: fx("bolt", 0, 1.2), hit: fx("bolt", 3, 1.4) },
  Hush: { icon: "hush", shot: null, hit: fx("dark", 3, 1.2) },
  "Soul Drain": { icon: "soul-drain", shot: fx("dark", 0, 1.4), hit: fx("extra", 0, 0.9) },
  Curse: { icon: "curse", shot: null, hit: fx("dark", 1, 0.95) },
  "Raise Skeleton": { icon: "raise-skeleton" }, // its animation plays on the skeleton as it rises
  "Sonic Note": { icon: "sonic-note", shot: fx("music", 0, 1), hit: fx("music", 0, 0.9) },
  // Healing
  "First Aid": { icon: "first-aid", shot: null, hit: fx("heal", 0, 0.9) },
  "Basic Heal": { icon: "basic-heal", shot: null, hit: fx("heal", 0, 0.9) },
  "Heal Pulse": { icon: "heal-pulse", shot: null, hit: fx("heal", 1, 1) },
  Renewal: { icon: "renewal", shot: null, hit: fx("heal", 3, 1.1) },
  Purify: { icon: "purify", shot: null, hit: fx("heal", 2, 1.1) },
  "Lay on Hands": { icon: "lay-on-hands", shot: null, hit: fx("heal", 1, 1.1) },
  "Group Blessing": { icon: "group-blessing", shot: null, hit: fx("heal", 2, 1.1) },
  "Divine Light": { icon: "divine-light", shot: null, hit: fx("impact", 2, 1.3) },
  // Guarding and shouting
  "Shield Wall": { icon: "shield-wall", hit: fx("guard", 1, 0.8) },
  Aegis: { icon: "aegis", hit: fx("guard", 0, 0.8) },
  Fortress: { icon: "fortress", hit: fx("guard", 2, 1.2, true) },
  Taunt: { icon: "taunt", cast: fx("guard", 3, 1.1) },
  Weaken: { icon: "weaken", shot: null, hit: fx("move", 3, 1) },
  "Rally Cry": { icon: "rally-cry", cast: fx("extra", 1, 0.9), hit: fx("extra", 1, 0.8) },
  // Music
  Dirge: { icon: "dirge", hit: fx("music", 1, 0.85) },
  "War Song": { icon: "war-song", hit: fx("music", 2, 0.85) },
  "Quickstep Tune": { icon: "quickstep-tune", hit: fx("music", 3, 0.9) },
  // Slipping away
  Vanish: { icon: "vanish", cast: fx("move", 1, 1.2) },
  Dodge: { icon: "dash", cast: fx("move", 1, 1) },
};

/** Fallback icons for a skill that has no art of its own yet, by what it does. */
const KIND_ICON: Record<string, string> = { damage: "slash", heal: "heal-pulse", shield: "shield-wall", buff: "boost", debuff: "weaken" };

export const artOf = (name: string): SkillArt | undefined => SKILL_ART[name];

/** Skill-tree stat nodes (Haste I-III cut cooldowns, Might I-III add power) have no skill, so they get their own icons. */
const NODE_ICON: [RegExp, string][] = [[/^Haste\b/, "haste"], [/^Might\b/, "boost"]];

/** The menu icon for a skill: its own, or one by kind. */
export const iconOf = (name: string, kind?: string | null): string =>
  SKILL_ART[name]?.icon ?? NODE_ICON.find(([re]) => re.test(name))?.[1] ?? (kind ? KIND_ICON[kind] : undefined) ?? "boost";

/*
 * Frame-strip clips (/fx/<key>.png): variable-length animations that play smoothly instead of flashing.
 *   caster      plays on the caster (auras, buffs, dashes)
 *   target      plays on each target when the skill lands
 *   projectile  the first `travel` frames loop while it flies, the rest play on the target
 *   beam        stretched from the caster to the target (hooks, chains)
 * `h` is the drawn height in arena units (a fighter is about 5.5). `ground` anchors at the feet.
 * `move`: the caster charges at the target, dashes through them, or hops back.
 */
export interface ClipDef {
  key: string;
  where: "caster" | "target" | "projectile" | "beam";
  h: number;
  ground?: boolean;
  travel?: number;
  move?: "charge" | "through" | "back";
  /** Extra delay before the clip appears on the target (a charge needs to arrive first). */
  lag?: number;
  /** Milliseconds per frame (default 80): quick strikes are snappy, auras and heals take their time. */
  fm?: number;
}
export const clipFrames = (key: string) => (manifest as Record<string, { frames: number; w: number; h: number; lead?: number }>)[key];

export const CLIPS: Record<string, ClipDef> = {
  Stab: { key: "quick_stab", where: "target", h: 5, fm: 55 },
  "Quick Stab": { key: "quick_stab", where: "target", h: 5, fm: 55 },
  Slash: { key: "backstab", where: "target", h: 4.5, fm: 55 },
  Backstab: { key: "backstab", where: "target", h: 4.5, fm: 55 },
  "Holy Strike": { key: "divine_light", where: "target", h: 7, ground: true, fm: 85 },
  "Power Slam": { key: "power_slam", where: "target", h: 4.5, ground: true, move: "charge", lag: 220, fm: 70 },
  "Shield Bash": { key: "shield_bash", where: "target", h: 5, move: "charge", lag: 220, fm: 60 },
  "Danfo Hook": { key: "danfo_hook", where: "beam", h: 4, fm: 75 },
  "Shadow Step": { key: "shadow_step", where: "caster", h: 6, move: "through", fm: 55 },
  "Pin Shot": { key: "pin_shot", where: "target", h: 8, ground: true, fm: 65 },
  Volley: { key: "volley", where: "target", h: 8, ground: true, fm: 65 },
  "Poison Arrow": { key: "poison_arrow", where: "projectile", h: 5, travel: 6, fm: 60 },
  "Basic Bolt": { key: "basic_bolt", where: "projectile", h: 5, travel: 6, fm: 60 },
  "Dark Bolt": { key: "dark_bolt", where: "projectile", h: 5.5, travel: 6, fm: 60 },
  "Arc Lightning": { key: "arc_lightning", where: "target", h: 9, ground: true, fm: 60 },
  "Generator Blast": { key: "generator_blast", where: "projectile", h: 3.5, travel: 3, fm: 70 },
  "Sonic Note": { key: "sonic_note", where: "projectile", h: 5, travel: 6, fm: 65 },
  "Soul Drain": { key: "soul_drain", where: "target", h: 6, fm: 80 },
  Hush: { key: "weaken", where: "target", h: 7, fm: 85 },
  Curse: { key: "weaken", where: "target", h: 7, fm: 85 },
  Weaken: { key: "weaken", where: "target", h: 7, fm: 85 },
  "First Aid": { key: "basic_heal", where: "target", h: 5.5, fm: 80 },
  "Basic Heal": { key: "basic_heal", where: "target", h: 5.5, fm: 80 },
  "Heal Pulse": { key: "heal_pulse", where: "target", h: 7, fm: 85 },
  Renewal: { key: "renewal", where: "target", h: 7, fm: 85 },
  Purify: { key: "purify", where: "target", h: 3, ground: true, fm: 65 },
  "Lay on Hands": { key: "lay_on_hands", where: "target", h: 6.5, fm: 85 },
  "Group Blessing": { key: "group_blessing", where: "target", h: 6, ground: true, fm: 85 },
  "Divine Light": { key: "divine_light", where: "target", h: 8, ground: true, fm: 85 },
  "Shield Wall": { key: "shield_wall", where: "caster", h: 6.5, fm: 90 },
  Aegis: { key: "shield_wall", where: "caster", h: 6.5, fm: 90 },
  Fortress: { key: "fortress", where: "caster", h: 5, ground: true, fm: 90 },
  Taunt: { key: "taunt", where: "caster", h: 4, ground: true, fm: 85 },
  "Rally Cry": { key: "war_song", where: "caster", h: 7, fm: 80 },
  Dirge: { key: "dirge", where: "caster", h: 7, ground: true, fm: 90 },
  "War Song": { key: "war_song", where: "caster", h: 7, fm: 80 },
  "Quickstep Tune": { key: "quickstep_tune", where: "caster", h: 6, ground: true, fm: 70 },
  Vanish: { key: "vanish", where: "caster", h: 6.5, fm: 85 },
  Dodge: { key: "shadow_step", where: "caster", h: 5, move: "back", fm: 55 },
};
/** Frames of the flight (looped while a projectile travels) once leading blank frames were trimmed from the strip. */
export const travelOf = (c: ClipDef, frames: number, lead = 0) => Math.max(1, (c.travel ?? Math.ceil(frames / 3)) - lead);
export const clipOf = (name: string): ClipDef | undefined => CLIPS[name];

/** How long a run of `count` frames plays for. */
export const clipMs = (c: ClipDef, count: number) => Math.min(1500, Math.max(450, count * (c.fm ?? 80)));
