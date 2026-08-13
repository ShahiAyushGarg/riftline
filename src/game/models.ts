import * as THREE from "three";
import { WEAPONS } from "@/shared/weapons";
import type { WeaponId } from "@/shared/types";

/**
 * Original low-poly weapon models built from primitives. Each weapon now has a
 * hand-built silhouette (receiver, handguard, stock, magazine, muzzle device)
 * instead of one shared blank, so the four loadouts read differently in the
 * viewmodel and in third person. Compact by design so the viewmodel never
 * covers the centre of the screen.
 */
export function buildWeaponModel(id: WeaponId, thirdPerson = false): THREE.Group {
  const cfg = WEAPONS[id];
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.5, metalness: 0.45 });
  const accent = new THREE.MeshStandardMaterial({ color: cfg.accent, roughness: 0.4, metalness: 0.25 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x30363c, roughness: 0.62, metalness: 0.35 });
  const steel = new THREE.MeshStandardMaterial({ color: 0x22262a, roughness: 0.35, metalness: 0.85 });
  const grip = new THREE.MeshStandardMaterial({ color: 0x24292e, roughness: 0.9, metalness: 0.05 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4526, roughness: 0.75, metalness: 0.05 });

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    m.castShadow = thirdPerson;
    g.add(m);
    return m;
  };
  const boxOf = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);
  const tube = (r: number, len: number, seg = 10) => new THREE.CylinderGeometry(r, r, len, seg);
  const alongZ: [number, number, number] = [Math.PI / 2, 0, 0];

  /** shared pistol grip + trigger guard */
  const addGrip = (z: number, tilt = 0.3) => {
    add(boxOf(0.05, 0.135, 0.07), grip, [0, -0.105, z], [tilt, 0, 0]);
    add(boxOf(0.048, 0.02, 0.075), dark, [0, -0.035, z - 0.055]);
  };
  /** rail with visible slots on top of the receiver */
  const addRail = (z: number, len: number, y: number) => {
    add(boxOf(0.03, 0.012, len), steel, [0, y, z]);
    const slots = Math.max(3, Math.round(len / 0.05));
    for (let i = 0; i < slots; i++) {
      add(boxOf(0.036, 0.008, 0.012), dark, [0, y + 0.008, z - len / 2 + 0.02 + i * (len / slots)]);
    }
  };

  const L = cfg.bodyLength;

  if (id === "rifle") {
    // upper + lower receiver
    add(boxOf(0.072, 0.085, L * 0.42), body, [0, 0.008, -L * 0.02]);
    add(boxOf(0.066, 0.06, L * 0.3), dark, [0, -0.055, L * 0.02]);
    // ejection port + charging handle
    add(boxOf(0.078, 0.03, 0.07), steel, [0.006, 0.03, -L * 0.1]);
    // vented handguard
    add(boxOf(0.062, 0.062, L * 0.38), dark, [0, 0.006, -L * 0.42]);
    for (let i = 0; i < 4; i++) {
      add(boxOf(0.068, 0.012, 0.014), steel, [0, 0.006, -L * 0.3 - i * 0.055]);
    }
    addRail(-L * 0.22, L * 0.44, 0.05);
    // barrel + muzzle brake
    add(tube(0.014, L * 0.28, 8), steel, [0, 0.006, -L * 0.72], alongZ);
    add(tube(0.024, 0.055, 8), dark, [0, 0.006, -L * 0.85], alongZ);
    add(boxOf(0.05, 0.05, 0.02), steel, [0, 0.006, -L * 0.9]);
    // angled magazine
    add(boxOf(0.048, 0.17, 0.062), accent, [0, -0.115, -L * 0.02], [-0.16, 0, 0]);
    add(boxOf(0.05, 0.02, 0.064), dark, [0, -0.2, -L * 0.005], [-0.16, 0, 0]);
    addGrip(L * 0.16, 0.32);
    // collapsible stock with cheek riser
    add(boxOf(0.036, 0.036, L * 0.16), steel, [0, -0.01, L * 0.24]);
    add(boxOf(0.05, 0.09, L * 0.16), body, [0, -0.02, L * 0.38]);
    add(boxOf(0.048, 0.03, L * 0.12), dark, [0, 0.032, L * 0.36]);
    add(boxOf(0.056, 0.11, 0.026), grip, [0, -0.03, L * 0.46]);
  } else if (id === "smg") {
    // compact boxy receiver
    add(boxOf(0.07, 0.085, L * 0.52), body, [0, 0.005, -L * 0.06]);
    add(boxOf(0.076, 0.026, 0.06), steel, [0.005, 0.036, -L * 0.16]);
    addRail(-L * 0.16, L * 0.4, 0.05);
    // shrouded barrel
    add(tube(0.018, L * 0.26, 8), dark, [0, 0.0, -L * 0.5], alongZ);
    for (let i = 0; i < 3; i++) add(boxOf(0.044, 0.01, 0.012), steel, [0, 0.018, -L * 0.44 - i * 0.05]);
    add(tube(0.022, 0.05, 8), steel, [0, 0, -L * 0.66], alongZ);
    // long curved magazine in the grip
    add(boxOf(0.045, 0.19, 0.055), accent, [0, -0.125, -L * 0.02], [-0.06, 0, 0]);
    add(boxOf(0.047, 0.02, 0.057), dark, [0, -0.222, -L * 0.014]);
    addGrip(L * 0.2, 0.26);
    // side-folding wire stock
    add(boxOf(0.012, 0.012, L * 0.28), steel, [0.03, 0.02, L * 0.3]);
    add(boxOf(0.012, 0.012, L * 0.28), steel, [-0.03, 0.02, L * 0.3]);
    add(boxOf(0.075, 0.075, 0.022), grip, [0, 0.02, L * 0.45]);
    // foregrip
    add(boxOf(0.036, 0.09, 0.04), grip, [0, -0.075, -L * 0.34], [0.12, 0, 0]);
  } else if (id === "shotgun") {
    // wide receiver
    add(boxOf(0.082, 0.1, L * 0.34), body, [0, 0.005, -L * 0.04]);
    add(boxOf(0.086, 0.03, 0.09), steel, [0.004, 0.04, -L * 0.08]);
    // barrel + tube magazine underneath
    add(tube(0.026, L * 0.62, 10), steel, [0, 0.028, -L * 0.5], alongZ);
    add(tube(0.021, L * 0.5, 8), dark, [0, -0.026, -L * 0.44], alongZ);
    // pump handle
    add(boxOf(0.07, 0.07, 0.14), wood, [0, -0.024, -L * 0.4]);
    for (let i = 0; i < 4; i++) add(boxOf(0.074, 0.012, 0.012), dark, [0, -0.024, -L * 0.44 + i * 0.032]);
    // bead sight
    add(boxOf(0.012, 0.02, 0.012), accent, [0, 0.062, -L * 0.78]);
    add(boxOf(0.03, 0.014, 0.05), steel, [0, 0.055, -L * 0.16]);
    addGrip(L * 0.14, 0.3);
    // wooden stock
    add(boxOf(0.06, 0.11, L * 0.34), wood, [0, -0.03, L * 0.32]);
    add(boxOf(0.062, 0.13, 0.028), grip, [0, -0.045, L * 0.49]);
    // shell loops on the side
    for (let i = 0; i < 4; i++) add(tube(0.013, 0.05, 6), accent, [0.05, -0.02, L * 0.2 + i * 0.055], [0, 0, Math.PI / 2]);
  } else {
    // sniper: long heavy chassis
    add(boxOf(0.078, 0.1, L * 0.4), body, [0, 0.005, -L * 0.04]);
    add(boxOf(0.06, 0.05, L * 0.28), dark, [0, -0.06, -L * 0.02]);
    // bolt handle
    add(tube(0.011, 0.075, 6), steel, [0.05, 0.03, L * 0.06], [0, 0, Math.PI / 2.2]);
    add(new THREE.SphereGeometry(0.016, 8, 6), steel, [0.086, 0.022, L * 0.06]);
    // fluted heavy barrel + brake
    add(tube(0.02, L * 0.62, 10), steel, [0, 0.01, -L * 0.5], alongZ);
    add(tube(0.03, 0.09, 10), dark, [0, 0.01, -L * 0.84], alongZ);
    for (let i = 0; i < 3; i++) add(boxOf(0.062, 0.012, 0.014), steel, [0, 0.01, -L * 0.8 + i * 0.03]);
    // scope: rings, tube, bells
    add(boxOf(0.03, 0.03, 0.03), steel, [0, 0.075, -L * 0.28]);
    add(boxOf(0.03, 0.03, 0.03), steel, [0, 0.075, -L * 0.08]);
    add(tube(0.026, L * 0.34, 12), dark, [0, 0.104, -L * 0.18], alongZ);
    add(tube(0.034, 0.05, 12), steel, [0, 0.104, -L * 0.34], alongZ);
    add(tube(0.032, 0.045, 12), steel, [0, 0.104, -L * 0.02], alongZ);
    add(tube(0.012, 0.03, 8), accent, [0.03, 0.104, -L * 0.18], [0, 0, Math.PI / 2]);
    // box magazine
    add(boxOf(0.052, 0.11, 0.075), accent, [0, -0.105, -L * 0.06]);
    addGrip(L * 0.16, 0.24);
    // thumbhole stock with cheek rest + monopod
    add(boxOf(0.055, 0.12, L * 0.34), body, [0, -0.02, L * 0.36]);
    add(boxOf(0.052, 0.036, L * 0.16), dark, [0, 0.05, L * 0.34]);
    add(boxOf(0.058, 0.12, 0.03), grip, [0, -0.03, L * 0.52]);
    // folded bipod under the handguard
    add(boxOf(0.014, 0.075, 0.014), steel, [0.022, -0.06, -L * 0.56], [0, 0, 0.25]);
    add(boxOf(0.014, 0.075, 0.014), steel, [-0.022, -0.06, -L * 0.56], [0, 0, -0.25]);
  }

  // rail-mounted holographic optic (viewmodel only; sniper keeps its scope)
  if (!thirdPerson && id !== "sniper") {
    const optic = buildHolographicOptic();
    optic.group.name = "optic";
    optic.group.position.set(0, 0.102, -L * 0.2);
    g.add(optic.group);
  }

  return g;
}

/* ---------------------------------------------------------------------- *
 * Weapon-mounted holographic / reflex optic (real 3D geometry).
 * Hierarchy: optic -> { mount, housing frames, glass, reticle }
 * The optic's aim axis is its local origin looking down -Z.
 * ---------------------------------------------------------------------- */

export interface OpticParts {
  group: THREE.Group;
  reticle: THREE.Group;
  /** local sight-line centre inside the optic group (already at origin) */
  center: THREE.Vector3;
}

const OPTIC_MATS = {
  housing: new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.55, metalness: 0.55 }),
  housingDark: new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.7, metalness: 0.35 }),
  screw: new THREE.MeshStandardMaterial({ color: 0x6b7378, roughness: 0.35, metalness: 0.85 }),
  glass: new THREE.MeshPhysicalMaterial({
    color: 0x9fd8d2,
    transparent: true,
    opacity: 0.1,
    roughness: 0.02,
    metalness: 0.1,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    thickness: 0.004,
    depthWrite: false,
    side: THREE.DoubleSide,
  }),
  glassInner: new THREE.MeshBasicMaterial({
    color: 0x7fd6cc,
    transparent: true,
    opacity: 0.012,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  }),
  holo: new THREE.MeshBasicMaterial({
    color: 0x14e2b4,
    transparent: true,
    opacity: 0.96,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  }),
  holoSoft: new THREE.MeshBasicMaterial({
    color: 0x2ad6b4,
    transparent: true,
    opacity: 0.4,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
  }),
};

/** Build a compact tactical holographic sight. Window is ~4.4cm tall. */
export function buildHolographicOptic(): OpticParts {
  const group = new THREE.Group();
  const W = 0.052; // window half-width * 2 reference
  const H = 0.05;
  const frame = 0.007;

  const put = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    pos: [number, number, number],
    rot: [number, number, number] = [0, 0, 0],
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(...pos);
    m.rotation.set(...rot);
    group.add(m);
    return m;
  };

  // mounting base + supports (below the sight line, clamps onto the rail)
  put(new THREE.BoxGeometry(W * 0.95, 0.012, 0.075), OPTIC_MATS.housingDark, [0, -H / 2 - 0.026, 0.004]);
  put(new THREE.BoxGeometry(0.012, 0.03, 0.03), OPTIC_MATS.housing, [-W * 0.36, -H / 2 - 0.01, 0.02]);
  put(new THREE.BoxGeometry(0.012, 0.03, 0.03), OPTIC_MATS.housing, [W * 0.36, -H / 2 - 0.01, 0.02]);
  // fasteners
  const screw = new THREE.CylinderGeometry(0.0035, 0.0035, 0.006, 8);
  put(screw, OPTIC_MATS.screw, [-W * 0.36, -H / 2 - 0.032, 0.02], [0, 0, Math.PI / 2]);
  put(screw, OPTIC_MATS.screw, [W * 0.36, -H / 2 - 0.032, 0.02], [0, 0, Math.PI / 2]);

  // hood: upper / lower / left / right frames, bevelled via rounded cylinders
  const bevel = (len: number, axis: "x" | "y") =>
    new THREE.CylinderGeometry(frame * 0.62, frame * 0.62, len, 10, 1, false, 0, Math.PI * 2).rotateX(
      axis === "x" ? Math.PI / 2 : 0,
    );
  // upper protective frame
  put(new THREE.BoxGeometry(W + frame * 2, frame, 0.062), OPTIC_MATS.housing, [0, H / 2 + frame / 2, 0]);
  put(bevel(W + frame * 2, "y"), OPTIC_MATS.housingDark, [0, H / 2 + frame, -0.031], [0, 0, Math.PI / 2]);
  // lower frame
  put(new THREE.BoxGeometry(W + frame * 2, frame, 0.062), OPTIC_MATS.housing, [0, -H / 2 - frame / 2, 0]);
  // left / right frames
  put(new THREE.BoxGeometry(frame, H, 0.062), OPTIC_MATS.housing, [-W / 2 - frame / 2, 0, 0]);
  put(new THREE.BoxGeometry(frame, H, 0.062), OPTIC_MATS.housing, [W / 2 + frame / 2, 0, 0]);
  // corner bevels
  put(bevel(H, "y"), OPTIC_MATS.housingDark, [-W / 2 - frame, 0, -0.031]);
  put(bevel(H, "y"), OPTIC_MATS.housingDark, [W / 2 + frame, 0, -0.031]);

  // rear emitter housing + side control buttons
  put(new THREE.BoxGeometry(W * 0.5, 0.016, 0.024), OPTIC_MATS.housingDark, [0, -H / 2 + 0.004, 0.038]);
  const btn = new THREE.CylinderGeometry(0.004, 0.004, 0.004, 8);
  put(btn, OPTIC_MATS.screw, [-W / 2 - frame, -0.006, 0.03], [0, 0, Math.PI / 2]);
  put(btn, OPTIC_MATS.screw, [W / 2 + frame, -0.006, 0.03], [0, 0, Math.PI / 2]);

  // glass: single-layer front pane (thickness suggested by the bevelled edge ring)
  const pane = new THREE.PlaneGeometry(W * 0.98, H * 0.98);
  const glass = put(pane, OPTIC_MATS.glass, [0, 0, -0.012]);
  glass.renderOrder = 2;
  // faint inner-surface sheen (keeps depth separation from the front pane)
  const inner = put(new THREE.PlaneGeometry(W * 0.9, H * 0.9), OPTIC_MATS.glassInner, [0, 0, 0.012]);
  inner.renderOrder = 3;
  // thin bevelled edge around the pane so the glass reads as having thickness
  const edge = put(
    new THREE.TorusGeometry(0.0005, 0.0005, 4, 4),
    OPTIC_MATS.screw,
    [0, H / 2 - 0.001, -0.012],
  );
  edge.scale.set(W * 30, 1, 1);

  // holographic reticle: projected just inside the glass
  const reticle = new THREE.Group();
  reticle.position.set(0, 0, -0.008);
  reticle.renderOrder = 5;
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0011, 14), OPTIC_MATS.holo);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.0026, 16), OPTIC_MATS.holoSoft);
  glow.position.z = -0.0005;
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.0135, 0.0143, 48), OPTIC_MATS.holoSoft);
  // four thin tick marks around the ring
  const tick = new THREE.PlaneGeometry(0.0009, 0.0045);
  const ticks: THREE.Mesh[] = [];
  const r = 0.0185;
  const place: [number, number, number][] = [
    [0, r, 0],
    [0, -r, 0],
    [-r, 0, Math.PI / 2],
    [r, 0, Math.PI / 2],
  ];
  for (const [x, y, rz] of place) {
    const t = new THREE.Mesh(tick, OPTIC_MATS.holo);
    t.position.set(x, y, 0);
    t.rotation.z = rz;
    ticks.push(t);
  }
  reticle.add(dot, glow, ring, ...ticks);
  for (const c of reticle.children) c.renderOrder = 5;
  group.add(reticle);

  return { group, reticle, center: new THREE.Vector3(0, 0, 0) };
}

/** Muzzle offset in weapon-model space. */
export function muzzleOffset(id: WeaponId): THREE.Vector3 {
  const L = WEAPONS[id].bodyLength;
  return new THREE.Vector3(0, 0.02, -L * 0.92);
}

/** Simple original team-coloured operator model. */
export function buildPlayerModel(teamColor: number): {
  group: THREE.Group;
  head: THREE.Mesh;
  torso: THREE.Mesh;
  legL: THREE.Mesh;
  legR: THREE.Mesh;
  armR: THREE.Mesh;
  weaponMount: THREE.Group;
} {
  const group = new THREE.Group();
  const suit = new THREE.MeshStandardMaterial({ color: 0xdfe4e8, roughness: 0.6, metalness: 0.05 });
  const team = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.45, metalness: 0.15 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x4a545e, roughness: 0.7 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.72, 0.32), team);
  torso.position.y = 1.18;
  torso.castShadow = true;
  group.add(torso);

  // subtle dark rim so saturated team colors pop against the bright arena
  const rimMat = new THREE.MeshBasicMaterial({ color: 0x10161a, side: THREE.BackSide, transparent: true, opacity: 0.35 });
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.61, 0.78, 0.38), rimMat);
  rim.position.copy(torso.position);
  group.add(rim);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.24, 0.35), suit);
  chest.position.y = 1.32;
  group.add(chest);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), suit);
  head.position.y = 1.68;
  head.castShadow = true;
  group.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.02), new THREE.MeshStandardMaterial({ color: 0x22333d, roughness: 0.25, metalness: 0.6 }));
  visor.position.set(0, 1.7, -0.16);
  group.add(visor);

  const legGeo = new THREE.BoxGeometry(0.2, 0.82, 0.22);
  const legL = new THREE.Mesh(legGeo, dark);
  legL.position.set(-0.15, 0.41, 0);
  legL.castShadow = true;
  const legR = new THREE.Mesh(legGeo, dark);
  legR.position.set(0.15, 0.41, 0);
  legR.castShadow = true;
  group.add(legL, legR);

  const armGeo = new THREE.BoxGeometry(0.14, 0.5, 0.16);
  const armL = new THREE.Mesh(armGeo, suit);
  armL.position.set(-0.35, 1.2, -0.08);
  group.add(armL);
  const armR = new THREE.Mesh(armGeo, suit);
  armR.position.set(0.35, 1.2, -0.08);
  armR.castShadow = true;
  group.add(armR);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.3, 1.28, -0.3);
  group.add(weaponMount);

  return { group, head, torso, legL, legR, armR, weaponMount };
}
