import * as THREE from "three";
import sandColor from "@/assets/textures/coast_sand_02-albedo.jpg.asset.json";
import sandNormal from "@/assets/textures/coast_sand_02-normal.jpg.asset.json";
import sandRough from "@/assets/textures/coast_sand_02-roughness.jpg.asset.json";
import concreteColor from "@/assets/textures/concrete_wall_004-albedo.jpg.asset.json";
import concreteNormal from "@/assets/textures/concrete_wall_004-normal.jpg.asset.json";
import concreteRough from "@/assets/textures/concrete_wall_004-roughness.jpg.asset.json";
import metalColor from "@/assets/textures/metal_plate-albedo.jpg.asset.json";
import metalNormal from "@/assets/textures/metal_plate-normal.jpg.asset.json";
import metalRough from "@/assets/textures/metal_plate-roughness.jpg.asset.json";
import woodColor from "@/assets/textures/wood_planks-albedo.jpg.asset.json";
import woodNormal from "@/assets/textures/wood_planks-normal.jpg.asset.json";
import woodRough from "@/assets/textures/wood_planks-roughness.jpg.asset.json";

const SOURCES = {
  sand: [sandColor, sandNormal, sandRough], concrete: [concreteColor, concreteNormal, concreteRough],
  metal: [metalColor, metalNormal, metalRough], wood: [woodColor, woodNormal, woodRough],
} as const;
export class SurfaceLibrary {
  readonly ready: Promise<unknown>;
  private textures: THREE.Texture[] = [];
  readonly materials: Record<keyof typeof SOURCES, THREE.MeshStandardMaterial>;
  constructor() {
    const loader = new THREE.TextureLoader();
    const pending: Promise<void>[] = [];
    const make = (kind: keyof typeof SOURCES) => {
      const maps = SOURCES[kind].map((asset, index) => {
        let resolve: () => void = () => {};
        let reject: (error: unknown) => void = () => {};
        pending.push(new Promise<void>((ok, fail) => { resolve = ok; reject = fail; }));
        const map = loader.load(asset.url, () => resolve(), undefined, reject);
        map.wrapS = map.wrapT = THREE.RepeatWrapping;
        map.anisotropy = 4;
        if (index === 0) map.colorSpace = THREE.SRGBColorSpace;
        this.textures.push(map);
        return map;
      });
      return new THREE.MeshStandardMaterial({
        map: maps[0], normalMap: maps[1], roughnessMap: maps[2],
        roughness: kind === "metal" ? 0.62 : 0.95, metalness: kind === "metal" ? 0.75 : 0,
        normalScale: new THREE.Vector2(0.65, 0.65),
      });
    };
    this.materials = { sand: make("sand"), concrete: make("concrete"), metal: make("metal"), wood: make("wood") };
    this.ready = Promise.all(pending);
  }
  dispose() { this.textures.forEach((t) => t.dispose()); Object.values(this.materials).forEach((m) => m.dispose()); }
}
/** World-space UVs keep the grain consistent on stairs, walls and terrain. */
export function worldUV(geometry: THREE.BufferGeometry, meters = 2) {
  const pos = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const uv = geometry.getAttribute("uv");
  if (!uv) return;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i));
    uv.setXY(i, (nx > ny && nx > nz ? pos.getZ(i) : pos.getX(i)) / meters,
      (ny > nx && ny > nz ? pos.getZ(i) : pos.getY(i)) / meters);
  }
  uv.needsUpdate = true;
}
