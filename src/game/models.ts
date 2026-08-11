import * as THREE from "three";
import { WEAPONS } from "@/shared/weapons";
import type { WeaponId } from "@/shared/types";

/**
 * Original low-poly weapon models built from primitives. Compact silhouettes so
 * that the viewmodel never covers the centre of the screen.
 */
export function buildWeaponModel(id: WeaponId, thirdPerson = false): THREE.Group {
  const cfg = WEAPONS[id];
  const g = new THREE.Group();
  const body = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.55, metalness: 0.35 });
  const accent = new THREE.MeshStandardMaterial({ color: cfg.accent, roughness: 0.4, metalness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x3c444c, roughness: 0.7, metalness: 0.2 });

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

  const L = cfg.bodyLength;

  // receiver
  add(new THREE.BoxGeometry(0.075, 0.09, L * 0.62), body, [0, 0, -L * 0.1]);
  // barrel
  add(new THREE.CylinderGeometry(0.017, 0.017, L * 0.6, 8), dark, [0, 0.012, -L * 0.62], [Math.PI / 2, 0, 0]);
  // grip
  add(new THREE.BoxGeometry(0.055, 0.13, 0.07), dark, [0, -0.1, L * 0.1], [0.28, 0, 0]);
  // magazine
  if (id !== "sniper") {
    add(new THREE.BoxGeometry(0.05, 0.15, 0.06), accent, [0, -0.11, -L * 0.12], [-0.08, 0, 0]);
  }
  // stock
  if (id !== "pistol") {
    add(new THREE.BoxGeometry(0.05, 0.075, L * 0.3), body, [0, -0.01, L * 0.28]);
  }
  // handguard accent stripe
  add(new THREE.BoxGeometry(0.082, 0.014, L * 0.28), accent, [0, 0.055, -L * 0.34]);
  // low-profile sight (kept small so it does not block the target)
  add(new THREE.BoxGeometry(0.014, 0.03, 0.014), dark, [0, 0.072, -L * 0.42]);
  add(new THREE.BoxGeometry(0.014, 0.03, 0.014), dark, [0, 0.072, -L * 0.08]);

  if (id === "sniper") {
    // slim scope tube, intentionally thin + offset so ADS uses the overlay
    add(new THREE.CylinderGeometry(0.022, 0.022, 0.28, 10), dark, [0, 0.085, -L * 0.18], [Math.PI / 2, 0, 0]);
    add(new THREE.BoxGeometry(0.05, 0.16, 0.05), accent, [0, -0.1, -L * 0.1], [-0.08, 0, 0]);
  }
  if (id === "shotgun") {
    add(new THREE.CylinderGeometry(0.026, 0.026, L * 0.5, 8), dark, [0, -0.03, -L * 0.55], [Math.PI / 2, 0, 0]);
  }

  return g;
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
