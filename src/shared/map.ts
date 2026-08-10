import type { TeamId } from "./types";

export interface Box {
  /** centre */
  c: [number, number, number];
  /** half extents */
  h: [number, number, number];
  kind: "floor" | "wall" | "crate" | "platform" | "step" | "pillar" | "barrier";
  /** collision only, not rendered (used under visual ramps) */
  hidden?: boolean;
}

export interface SpawnPoint {
  pos: [number, number, number];
  yaw: number;
  team: TeamId;
}

export const MAP_NAME = "Foundry Yard";
export const MAP_HALF = 28;
export const MAP_FLOOR_Y = 0;
export const MAP_KILL_Y = -12;

function box(
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  kind: Box["kind"],
  hidden = false,
): Box {
  return { c: [cx, cy, cz], h: [sx / 2, sy / 2, sz / 2], kind, hidden };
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
): Box[] {
  const out: Box[] = [];
  const stepH = toHeight / steps;
  const stepD = depth / steps;
  for (let i = 0; i < steps; i++) {
    const h = stepH * (i + 1);
    const off = stepD * (i + 0.5) - depth / 2;
    if (dir === "north" || dir === "south") {
      const zz = dir === "north" ? z - off : z + off;
      out.push(box(x, h / 2, zz, width, h, stepD, "step"));
    } else {
      const xx = dir === "east" ? x + off : x - off;
      out.push(box(xx, h / 2, z, stepD, h, width, "step"));
    }
  }
  return out;
}

const W = MAP_HALF;

export const MAP_BOXES: Box[] = [
  // ground + outer walls
  box(0, -0.5, 0, W * 2, 1, W * 2, "floor"),
  box(0, 4, -W, W * 2, 8, 1, "wall"),
  box(0, 4, W, W * 2, 8, 1, "wall"),
  box(-W, 4, 0, 1, 8, W * 2, "wall"),
  box(W, 4, 0, 1, 8, W * 2, "wall"),

  // central raised platform with stairs on two sides
  box(0, 1.5, 0, 14, 3, 14, "platform"),
  ...stairs(0, -9.5, 3, 6, 6, 6, "north"),
  ...stairs(0, 9.5, 3, 6, 6, 6, "south"),
  // cover on top of the central platform
  box(-4, 3.6, -4, 2.4, 1.2, 2.4, "crate"),
  box(4, 3.6, 4, 2.4, 1.2, 2.4, "crate"),
  box(0, 4.5, 0, 3, 3, 3, "pillar"),

  // west long route
  box(-20, 2, 0, 8, 4, 18, "platform"),
  ...stairs(-20, -10.5, 4, 7, 7, 7, "north"),
  box(-20, 4.9, -4, 6, 1.8, 1, "barrier"),
  box(-20, 4.9, 6, 6, 1.8, 1, "barrier"),

  // east long route
  box(20, 2, 0, 8, 4, 18, "platform"),
  ...stairs(20, 10.5, 4, 7, 7, 7, "south"),
  box(20, 4.9, 4, 6, 1.8, 1, "barrier"),
  box(20, 4.9, -6, 6, 1.8, 1, "barrier"),

  // spawn-side structures / cover
  box(-10, 1.25, -20, 5, 2.5, 5, "crate"),
  box(10, 1.25, 20, 5, 2.5, 5, "crate"),
  box(9, 1, -18, 3, 2, 3, "crate"),
  box(-9, 1, 18, 3, 2, 3, "crate"),
  // chest-high spawn barriers: cover without blocking the spawn sightline
  box(0, 0.8, -19, 10, 1.6, 1.2, "barrier"),
  box(0, 0.8, 19, 10, 1.6, 1.2, "barrier"),


  // scattered crates in mid lanes
  box(-14, 0.9, -8, 1.8, 1.8, 1.8, "crate"),
  box(14, 0.9, 8, 1.8, 1.8, 1.8, "crate"),
  box(-13, 0.9, 12, 1.8, 1.8, 1.8, "crate"),
  box(13, 0.9, -12, 1.8, 1.8, 1.8, "crate"),
  box(-6, 1.4, -14, 2.8, 2.8, 2.8, "crate"),
  box(6, 1.4, 14, 2.8, 2.8, 2.8, "crate"),
  box(-24, 1.4, -22, 3, 2.8, 3, "crate"),
  box(24, 1.4, 22, 3, 2.8, 3, "crate"),

  // corner pillars
  box(-16, 3, -16, 2, 6, 2, "pillar"),
  box(16, 3, 16, 2, 6, 2, "pillar"),
  box(16, 3, -16, 2, 6, 2, "pillar"),
  box(-16, 3, 16, 2, 6, 2, "pillar"),
];

// yaw follows the Three.js convention: 0 looks toward -Z, PI toward +Z.
// Team A holds the -Z end and must face +Z; team B is the mirror.
export const SPAWN_POINTS: SpawnPoint[] = [
  { pos: [-6, 0, -24], yaw: Math.PI, team: "A" },
  { pos: [-2, 0, -25], yaw: Math.PI, team: "A" },
  { pos: [2, 0, -25], yaw: Math.PI, team: "A" },
  { pos: [6, 0, -24], yaw: Math.PI, team: "A" },
  { pos: [-14, 0, -24], yaw: Math.PI - 0.3, team: "A" },
  { pos: [14, 0, -24], yaw: Math.PI + 0.3, team: "A" },
  { pos: [-6, 0, 24], yaw: 0, team: "B" },
  { pos: [-2, 0, 25], yaw: 0, team: "B" },
  { pos: [2, 0, 25], yaw: 0, team: "B" },
  { pos: [6, 0, 24], yaw: 0, team: "B" },
  { pos: [-14, 0, 24], yaw: 0.3, team: "B" },
  { pos: [14, 0, 24], yaw: -0.3, team: "B" },
  { pos: [-24, 4, -6], yaw: -1.9, team: null },
  { pos: [24, 4, 6], yaw: 1.3, team: null },
  { pos: [-24, 0, 10], yaw: -1.9, team: null },
  { pos: [24, 0, -10], yaw: 1.9, team: null },
  { pos: [0, 3.2, 6], yaw: 0, team: null },
  { pos: [0, 3.2, -6], yaw: Math.PI, team: null },
];

