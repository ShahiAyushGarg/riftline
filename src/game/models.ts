import * as THREE from "three";
import { WEAPONS } from "@/shared/weapons";
import type { WeaponId } from "@/shared/types";

import { cloneModel, loadModel, normalizeModel, PALETTE } from "./assets";

/** Authored CC0 mesh, normalized to the existing weapon/optic coordinate system. */
export function buildWeaponModel(id: WeaponId, thirdPerson = false, surface?: THREE.MeshStandardMaterial): THREE.Group {
  const cfg = WEAPONS[id];
  const group = new THREE.Group();
  group.name = `weapon-${id}`;
  if (!thirdPerson && id !== "sniper") {
    const optic = buildHolographicOptic();
    optic.group.name = "optic";
    optic.group.position.set(0, 0.102, -cfg.bodyLength * 0.2);
    group.add(optic.group);
  }
  const ready = loadModel(id).then((gltf) => {
    if (group.userData['disposed']) return;
    const model = cloneModel(gltf);
    // These authored weapons point along +X; gameplay/viewmodel points down -Z.
    model.rotation.y = Math.PI / 2;
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    const scale = cfg.bodyLength * 1.38 / Math.max(size.z, 0.001);
    model.scale.setScalar(scale);
    model.position.set(-(bounds.min.x + bounds.max.x) * scale / 2,
      (id === "sniper" ? 0.14 : 0.065) - bounds.max.y * scale,
      -(bounds.min.z + bounds.max.z) * scale / 2 - cfg.bodyLength * 0.23);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const refine = (base: THREE.Material) => {
        const material = base instanceof THREE.MeshStandardMaterial ? base : new THREE.MeshStandardMaterial();
        const brightness = (material.color.r + material.color.g + material.color.b) / 3;
        material.color.setHex(brightness > 0.18 ? PALETTE.aluminum : PALETTE.polymer);
        material.metalness = brightness > 0.18 ? 0.78 : 0.12;
        material.roughness = brightness > 0.18 ? 0.42 : 0.84;
        if (surface) { material.normalMap = surface.normalMap; material.roughnessMap = surface.roughnessMap; material.normalScale.set(0.15, 0.15); }
        return material;
      };
      o.material = Array.isArray(o.material) ? o.material.map(refine) : refine(o.material);
      o.castShadow = thirdPerson;
      o.receiveShadow = thirdPerson;
    });
    group.add(model);
    group.userData['modelReady'] = true;
  });
  group.userData['ready'] = ready;
  ready.catch((error: unknown) => console.error(`Weapon asset ${id} failed`, error));
  return group;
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

/** Rigged CC0 operator: real bone animation, original collision and team markers. */
export function buildPlayerModel(teamColor: number) {
  const group = new THREE.Group();
  // A small chest/arm identification band remains compatible with team recoloring.
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.095, 10),
    new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.8 }));
  torso.position.set(-0.27, 1.38, 0);
  group.add(torso);
  const head = new THREE.Object3D(), legL = new THREE.Object3D(), legR = new THREE.Object3D(), armR = new THREE.Object3D();
  const weaponMount = new THREE.Group();
  weaponMount.position.set(0.22, 1.24, 0.3);
  weaponMount.rotation.y = Math.PI;
  group.add(weaponMount);
  let mixer: THREE.AnimationMixer | undefined;
  let idle: THREE.AnimationAction | undefined;
  let walk: THREE.AnimationAction | undefined;
  let current: THREE.AnimationAction | undefined;
  let headBone: THREE.Object3D | undefined;
  const ready = loadModel("soldier").then((gltf) => {
    if (group.userData['disposed']) return;
    const model = cloneModel(gltf);
    normalizeModel(model, 1.8);
    group.add(model);
    headBone = model.getObjectByName("Head");
    mixer = new THREE.AnimationMixer(model);
    const idleClip = gltf.animations.find((clip) => clip.name.endsWith("|Idle"));
    const walkClip = gltf.animations.find((clip) => clip.name.endsWith("|Walk_Carry")) ?? gltf.animations.find((clip) => clip.name.endsWith("|Walk"));
    if (idleClip) idle = mixer.clipAction(idleClip);
    if (walkClip) walk = mixer.clipAction(walkClip);
    idle?.play(); current = idle;
    group.userData['modelReady'] = true;
  });
  ready.catch((error: unknown) => console.error("Operator asset failed", error));
  group.userData['ready'] = ready;
  const update = (speed: number, pitch: number, dt: number) => {
    const next = speed > 0.3 ? walk : idle;
    if (next && next !== current) { current?.fadeOut(0.16); next.reset().fadeIn(0.16).play(); current = next; }
    if (walk) walk.timeScale = Math.max(0.65, speed / 2.5);
    mixer?.update(Math.min(dt, 0.05));
    if (headBone) headBone.rotation.x += THREE.MathUtils.clamp(pitch, -0.5, 0.5) * 0.35;
  };
  const dispose = () => { group.userData['disposed'] = true; mixer?.stopAllAction(); if (mixer) mixer.uncacheRoot(mixer.getRoot()); };
  return { group, head, torso, legL, legR, armR, weaponMount, update, dispose };
}
