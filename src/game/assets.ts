import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import rifle from "@/assets/models/rifle.glb.asset.json";
import smg from "@/assets/models/smg.glb.asset.json";
import shotgun from "@/assets/models/shotgun.glb.asset.json";
import sniper from "@/assets/models/sniper.glb.asset.json";
import soldier from "@/assets/models/soldier.glb.asset.json";
import rock from "@/assets/models/boulder.glb.asset.json";
import crate from "@/assets/models/military-crate.glb.asset.json";
import tree from "@/assets/models/desert-tree.glb.asset.json";

export const MODEL_ASSETS = { rifle, smg, shotgun, sniper, soldier, rock, crate, tree };
export type ModelKind = keyof typeof MODEL_ASSETS;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<ModelKind, Promise<GLTF>>();
export function loadModel(kind: ModelKind): Promise<GLTF> {
  const cached = cache.get(kind);
  if (cached) return cached;
  const promise = loader.loadAsync(MODEL_ASSETS[kind].url);
  cache.set(kind, promise);
  return promise;
}
/** Instances own disposable geometry/materials; the source and textures stay cached. */
export function cloneModel(gltf: GLTF): THREE.Group {
  const group = clone(gltf.scene);
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry = o.geometry.clone();
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    o.castShadow = true;
    o.receiveShadow = true;
  });
  return group;
}
export function normalizeModel(group: THREE.Group, height: number) {
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const scale = height / Math.max(size.y, 0.001);
  group.scale.setScalar(scale);
  group.position.set(-(box.min.x + box.max.x) * scale / 2, -box.min.y * scale, -(box.min.z + box.max.z) * scale / 2);
}
export const PALETTE = {
  concrete: 0xc3c6c1, sand: 0xdbcfb0, foliage: 0x687c47,
  steel: 0x515958, polymer: 0x242a2b, aluminum: 0x363e40,
  rubber: 0x191e20, edge: 0x7b8584, haze: 0xdcc6b4,
};
