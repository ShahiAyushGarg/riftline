import type { TeamId } from "./types";

export type BoxKind =
  | "floor"
  | "sand"
  | "grass"
  | "wall"
  | "rock"
  | "crate"
  | "wood"
  | "platform"
  | "step"
  | "pillar"
  | "barrier";

export interface Box {
  /** centre */
  c: [number, number, number];
  /** half extents */
  h: [number, number, number];
  kind: BoxKind;
  /** collision only, not rendered (used under visual ramps) */
  hidden?: boolean;
  /** rendered only, no collision (ground decals such as grass patches) */
  decal?: boolean;
}

export interface SpawnPoint {
  pos: [number, number, number];
  yaw: number;
  team: TeamId;
}

export const MAP_NAME = "Dune Basin";
export const MAP_HALF = 32;
export const MAP_FLOOR_Y = 0;
export const MAP_KILL_Y = -12;

function box(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  kind: BoxKind,
  opts: { hidden?: boolean; decal?: boolean } = {},
): Box {
  return {
    c: [cx, cy, cz],
    h: [sx / 2, sy / 2, sz / 2],
    kind,
    hidden: opts.hidden ?? false,
    decal: opts.decal ?? false,
  };
}

/** A visual + collidable staircase used instead of true slopes. */
function stairs(
  x: number,
  z: number,
  toHeight: number,
  steps: number,
  width: number,
  depth: number,
  dir: "north" | "south" | "east" | "west",
  kind: BoxKind = "step",
): Box[] {
  const out: Box[] = [];
  const stepH = toHeight / steps;
  const stepD = depth / steps;
  for (let i = 0; i < steps; i++) {
    const h = stepH * (i + 1);
    const off = stepD * (i + 0.5) - depth / 2;
    if (dir === "north" || dir === "south") {
      const zz = dir === "north" ? z - off : z + off;
      out.push(box(x, h / 2, zz, width, h, stepD, kind));
    } else {
      const xx = dir === "east" ? x + off : x - off;
      out.push(box(xx, h / 2, z, stepD, h, width, kind));
    }
  }
  return out;
}

/**
 * A small sandstone shell: four walls with a doorway on two opposite sides and
 * a walkable roof reached by an outside staircase.
 */
function bunker(
  cx: number,
  cz: number,
  w: number,
  d: number,
  h: number,
  gapAxis: "x" | "z",
  stairDir: "north" | "south" | "east" | "west",
): Box[] {
  const t = 0.7;
  const out: Box[] = [];
  const gap = 3.2;
  const solid = (
    x: number,
    z: number,
    sx: number,
    sz: number,
  ) => out.push(box(x, h / 2, z, sx, h, sz, "wall"));

  if (gapAxis === "x") {
    // doorways on the -X / +X faces
    solid(cx, cz - d / 2, w, t);
    solid(cx, cz + d / 2, w, t);
    const side = (d - gap) / 2;
    for (const sx of [-1, 1]) {
      solid(cx + (sx * w) / 2, cz - (gap / 2 + side / 2), t, side);
      solid(cx + (sx * w) / 2, cz + (gap / 2 + side / 2), t, side);
    }
  } else {
    solid(cx - w / 2, cz, t, d);
    solid(cx + w / 2, cz, t, d);
    const side = (w - gap) / 2;
    for (const sz of [-1, 1]) {
      solid(cx - (gap / 2 + side / 2), cz + (sz * d) / 2, side, t);
      solid(cx + (gap / 2 + side / 2), cz + (sz * d) / 2, side, t);
    }
  }
  // roof
  out.push(box(cx, h + 0.25, cz, w + 0.6, 0.5, d + 0.6, "platform"));
  // low parapet so the roof plays as real cover
  out.push(box(cx, h + 1.05, cz - d / 2, w + 0.6, 1.1, 0.5, "barrier"));
  out.push(box(cx, h + 1.05, cz + d / 2, w + 0.6, 1.1, 0.5, "barrier"));
  // access stairs hugging one face
  const sh = h + 0.5;
  if (stairDir === "north") out.push(...stairs(cx, cz - d / 2 - 3.2, sh, 7, 4, 5.4, "north", "step"));
  else if (stairDir === "south") out.push(...stairs(cx, cz + d / 2 + 3.2, sh, 7, 4, 5.4, "south", "step"));
  else if (stairDir === "east") out.push(...stairs(cx + w / 2 + 3.2, cz, sh, 7, 4, 5.4, "east", "step"));
  else out.push(...stairs(cx - w / 2 - 3.2, cz, sh, 7, 4, 5.4, "west", "step"));
  return out;
}

/** Irregular rock cluster: several stacked blocks, cheap but readable. */
function rocks(cx: number, cz: number, scale = 1): Box[] {
  const s = scale;
  return [
    box(cx, 0.9 * s, cz, 3.2 * s, 1.8 * s, 2.8 * s, "rock"),
    box(cx + 1.3 * s, 0.6 * s, cz - 1.1 * s, 2 * s, 1.2 * s, 1.8 * s, "rock"),
    box(cx - 1.1 * s, 1.35 * s, cz + 0.9 * s, 1.8 * s, 2.7 * s, 1.6 * s, "rock"),
  ];
}

/** Grass ground decal (no collision). */
function grassPatch(cx: number, cz: number, w: number, d: number): Box {
  return box(cx, 0.03, cz, w, 0.06, d, "grass", { decal: true });
}

const W = MAP_HALF;

export const MAP_BOXES: Box[] = [
  // ---------- ground + perimeter ----------
  box(0, -0.5, 0, W * 2, 1, W * 2, "floor"),
  box(0, 4.5, -W, W * 2, 9, 1.4, "rock"),
  box(0, 4.5, W, W * 2, 9, 1.4, "rock"),
  box(-W, 4.5, 0, 1.4, 9, W * 2, "rock"),
  box(W, 4.5, 0, 1.4, 9, W * 2, "rock"),

  // ---------- grass bedding (visual only) ----------
  grassPatch(0, 0, 22, 22),
  grassPatch(-19, -13, 14, 10),
  grassPatch(19, 13, 14, 10),
  grassPatch(-13, 17, 12, 9),
  grassPatch(14, -18, 12, 9),
  grassPatch(-26, 6, 8, 16),
  grassPatch(26, -6, 8, 16),

  // ---------- central grass mesa ----------
  box(0, 1.4, 0, 16, 2.8, 16, "platform"),
  box(0, 2.86, 0, 16, 0.12, 16, "grass", { decal: true }),
  ...stairs(0, -10.6, 2.8, 6, 6.5, 6, "north"),
  ...stairs(0, 10.6, 2.8, 6, 6.5, 6, "south"),
  ...stairs(-10.6, 0, 2.8, 6, 6.5, 6, "west"),
  ...stairs(10.6, 0, 2.8, 6, 6.5, 6, "east"),
  // ruined pillars + cover on the mesa
  box(0, 5, 0, 3.4, 4.4, 3.4, "pillar"),
  box(-5, 3.9, -5, 2.6, 2.2, 2.6, "crate"),
  box(5, 3.9, 5, 2.6, 2.2, 2.6, "crate"),
  box(5.4, 3.75, -5.4, 2.2, 1.9, 2.2, "wood"),
  box(-5.4, 3.75, 5.4, 2.2, 1.9, 2.2, "wood"),
  box(0, 3.75, -7, 6, 1.9, 0.8, "barrier"),
  box(0, 3.75, 7, 6, 1.9, 0.8, "barrier"),

  // ---------- flanking bunkers ----------
  ...bunker(-20, -6, 10, 9, 3.4, "z", "west"),
  ...bunker(20, 6, 10, 9, 3.4, "z", "east"),

  // ---------- spawn-side compounds ----------
  box(-12, 1.5, -22, 7, 3, 6, "crate"),
  box(12, 1.5, 22, 7, 3, 6, "crate"),
  box(-4, 1.1, -20, 3.4, 2.2, 3.4, "wood"),
  box(4, 1.1, 20, 3.4, 2.2, 3.4, "wood"),
  box(9, 1.35, -24, 4, 2.7, 4, "crate"),
  box(-9, 1.35, 24, 4, 2.7, 4, "crate"),
  // chest-high sandbag lines: cover without blocking the spawn sightline
  box(-2.5, 0.75, -17, 9, 1.5, 1.1, "barrier"),
  box(2.5, 0.75, 17, 9, 1.5, 1.1, "barrier"),
  box(15, 0.75, -14, 1.1, 1.5, 8, "barrier"),
  box(-15, 0.75, 14, 1.1, 1.5, 8, "barrier"),

  // ---------- mid-lane clutter ----------
  box(-15, 1, -2, 2.2, 2, 5.5, "wood"),
  box(15, 1, 2, 2.2, 2, 5.5, "wood"),
  box(-8, 0.95, 12, 2, 1.9, 2, "crate"),
  box(8, 0.95, -12, 2, 1.9, 2, "crate"),
  box(-11, 1.55, 6, 2.6, 3.1, 2.6, "crate"),
  box(11, 1.55, -6, 2.6, 3.1, 2.6, "crate"),
  box(-2, 0.7, 13.5, 5.5, 1.4, 1, "barrier"),
  box(2, 0.7, -13.5, 5.5, 1.4, 1, "barrier"),
  box(22, 1.1, -20, 3.2, 2.2, 3.2, "wood"),
  box(-22, 1.1, 20, 3.2, 2.2, 3.2, "wood"),

  // ---------- rock formations ----------
  ...rocks(-25, -24, 1.3),
  ...rocks(25, 24, 1.3),
  ...rocks(26, -20, 1),
  ...rocks(-26, 20, 1),
  ...rocks(-18, 22, 1.1),
  ...rocks(18, -22, 1.1),
  ...rocks(-27, -2, 1.2),
  ...rocks(27, 2, 1.2),
  ...rocks(-6, -27, 0.9),
  ...rocks(6, 27, 0.9),

  // ---------- corner watch pillars ----------
  box(-18, 3.5, -18, 2.2, 7, 2.2, "pillar"),
  box(18, 3.5, 18, 2.2, 7, 2.2, "pillar"),
  box(18, 3.5, -18, 2.2, 7, 2.2, "pillar"),
  box(-18, 3.5, 18, 2.2, 7, 2.2, "pillar"),
];

// yaw follows the Three.js convention: 0 looks toward -Z, PI toward +Z.
// Team A holds the -Z end and must face +Z; team B is the mirror.
export const SPAWN_POINTS: SpawnPoint[] = [
  { pos: [-7, 0, -27], yaw: Math.PI, team: "A" },
  { pos: [-2.5, 0, -28], yaw: Math.PI, team: "A" },
  { pos: [2.5, 0, -28], yaw: Math.PI, team: "A" },
  { pos: [7, 0, -27], yaw: Math.PI, team: "A" },
  { pos: [-17, 0, -26], yaw: Math.PI - 0.3, team: "A" },
  { pos: [17, 0, -26], yaw: Math.PI + 0.3, team: "A" },
  { pos: [-7, 0, 27], yaw: 0, team: "B" },
  { pos: [-2.5, 0, 28], yaw: 0, team: "B" },
  { pos: [2.5, 0, 28], yaw: 0, team: "B" },
  { pos: [7, 0, 27], yaw: 0, team: "B" },
  { pos: [-17, 0, 26], yaw: 0.3, team: "B" },
  { pos: [17, 0, 26], yaw: -0.3, team: "B" },
  { pos: [-27, 0, -14], yaw: -1.9, team: null },
  { pos: [27, 0, 14], yaw: 1.3, team: null },
  { pos: [-27, 0, 12], yaw: -1.4, team: null },
  { pos: [27, 0, -12], yaw: 1.9, team: null },
  { pos: [0, 3, 6], yaw: 0, team: null },
  { pos: [0, 3, -6], yaw: Math.PI, team: null },
  { pos: [-20, 3.9, -6], yaw: 1.5, team: null },
  { pos: [20, 3.9, 6], yaw: -1.5, team: null },
];
