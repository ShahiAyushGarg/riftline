import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { MAP_BOXES, type BoxKind } from "@/shared/map";
import { cloneModel, loadModel, normalizeModel, PALETTE } from "./assets";
import { SurfaceLibrary, worldUV } from "./surfaces";
import type { Quality } from "./settings";

function random(seed: number) { const n = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); }
export class EnvironmentArt {
  readonly group = new THREE.Group();
  readonly surfaces = new SurfaceLibrary();
  readonly ready: Promise<unknown>;
  private disposed = false;
  private wind: { value: number } = { value: 0 };
  constructor(private quality: Quality) {
    this.group.name = "Dune Basin • art layer";
    this.buildArchitecture();
    this.buildGrass();
    this.ready = Promise.all([this.surfaces.ready, this.buildProps()]);
  }
  tick(time: number) { this.wind.value = time; }
  private buildArchitecture() {
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const mat = (kind: BoxKind) => {
      if (kind === "floor" || kind === "sand" || kind === "grass") return this.surfaces.materials.sand;
      if (kind === "crate" || kind === "wood") return this.surfaces.materials.wood;
      if (kind === "barrier" || kind === "pillar") return this.surfaces.materials.metal;
      return this.surfaces.materials.concrete;
    };
    const append = (geo: THREE.BufferGeometry, material: THREE.Material, position: THREE.Vector3) => {
      geo.translate(position.x, position.y, position.z);
      worldUV(geo);
      const list = buckets.get(material) ?? []; list.push(geo); buckets.set(material, list);
    };
    for (const b of MAP_BOXES) {
      if (b.hidden || b.decal || b.kind === "crate" || b.kind === "wood") continue;
      // Keep exact shared collision envelope, including retaining walls under rocks.
      const dimensions = new THREE.Vector3(...b.h).multiplyScalar(2);
      const geo = b.kind === "floor" ? new THREE.BoxGeometry(...dimensions.toArray() as [number, number, number])
        : new RoundedBoxGeometry(dimensions.x, dimensions.y, dimensions.z, 2, Math.min(0.075, dimensions.y / 8, dimensions.x / 8, dimensions.z / 8));
      append(geo, mat(b.kind), new THREE.Vector3(...b.c));
      if (b.kind === "wall") {
        // Coping and steel corner trim: construction detail, not new obstacles.
        const top = new THREE.BoxGeometry(dimensions.x, 0.08, dimensions.z);
        append(top, this.surfaces.materials.metal, new THREE.Vector3(b.c[0], b.c[1] + b.h[1] - 0.04, b.c[2]));
      }
      if (b.kind === "platform") {
        const trim = new THREE.BoxGeometry(dimensions.x, 0.12, dimensions.z);
        append(trim, this.surfaces.materials.metal, new THREE.Vector3(b.c[0], b.c[1] - b.h[1] + 0.06, b.c[2]));
      }
    }
    for (const [material, geometries] of buckets) {
      const combined = mergeGeometries(geometries);
      if (!combined) continue;
      const mesh = new THREE.Mesh(combined, material);
      mesh.castShadow = this.quality !== "low"; mesh.receiveShadow = true;
      this.group.add(mesh); geometries.forEach((g) => g.dispose());
    }
    // Face-mounted utilities make the bunker read as a maintained outpost.
    const pipeGeo = new THREE.CylinderGeometry(0.055, 0.055, 3.1, 8);
    const fixtures = new THREE.InstancedMesh(pipeGeo, this.surfaces.materials.metal, 8);
    const dummy = new THREE.Object3D();
    let index = 0;
    for (const side of [-1, 1]) for (const offset of [-3, -1, 1, 3]) {
      dummy.position.set(side * 20 + offset, 1.55, side * 6 + 4.1); dummy.updateMatrix(); fixtures.setMatrixAt(index++, dummy.matrix);
    }
    fixtures.castShadow = this.quality !== "low"; fixtures.receiveShadow = true; this.group.add(fixtures);
  }
  private buildGrass() {
    const geometry = new THREE.BufferGeometry();
    const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
    // Three tapered, curved blades per tuft, not opaque green polygons.
    for (let blade = 0; blade < 3; blade++) {
      const angle = blade * Math.PI / 3; const dx = Math.cos(angle), dz = Math.sin(angle);
      const verts = [[-0.04, 0, 0], [0.04, 0, 0], [-0.024, 0.25, 0.025], [0.04, 0, 0], [0.024, 0.25, 0.025], [-0.024, 0.25, 0.025], [-0.024, 0.25, 0.025], [0.024, 0.25, 0.025], [0.055, 0.52, 0.06]];
      for (const [x = 0, y = 0, z = 0] of verts) { positions.push(x * dx - z * dz, y, x * dz + z * dx); normals.push(-dz, 0.25, dx); uvs.push(x + 0.5, y / 0.52); }
    }
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    const material = new THREE.MeshStandardMaterial({ color: PALETTE.foliage, side: THREE.DoubleSide, roughness: 1 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms['windTime'] = this.wind;
      shader.vertexShader = 'uniform float windTime;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.x += sin(windTime * 1.3 + instanceMatrix[3].x * 0.7 + instanceMatrix[3].z) * 0.055 * pow(position.y / 0.52, 2.0);');
    };
    const count = this.quality === "low" ? 1600 : 6200;
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const patches = MAP_BOXES.filter((b) => b.kind === "grass");
    const solids = MAP_BOXES.filter((b) => !b.decal && b.kind !== "floor");
    const dummy = new THREE.Object3D();
    let written = 0;
    for (let i = 0; i < count * 5 && written < count; i++) {
      const patch = patches[i % patches.length]; if (!patch) continue;
      const a = random(i + 4) * Math.PI * 2, r = Math.sqrt(random(i + 13));
      const x = patch.c[0] + Math.cos(a) * patch.h[0] * r, z = patch.c[2] + Math.sin(a) * patch.h[2] * r;
      const y = patch.c[1] + patch.h[1];
      if (solids.some((b) => Math.abs(x - b.c[0]) < b.h[0] + 0.1 && Math.abs(z - b.c[2]) < b.h[2] + 0.1 && b.c[1] + b.h[1] > y + 0.1)) continue;
      // Sparse sandy seams and clear approaches, rather than rectangular lawns.
      if (random(i + 2) < 0.22 || (Math.abs(x) < 2.8 && Math.abs(z) > 8)) continue;
      dummy.position.set(x, y, z); dummy.rotation.y = a; dummy.scale.setScalar(0.45 + random(i + 8) * 0.55); dummy.updateMatrix();
      mesh.setMatrixAt(written, dummy.matrix); mesh.setColorAt(written++, new THREE.Color().setHSL(0.19 + random(i + 17) * 0.035, 0.24, 0.22 + random(i + 20) * 0.2));
    }
    mesh.count = written; mesh.receiveShadow = true; mesh.castShadow = false; mesh.name = "Instanced wind grass"; this.group.add(mesh);
  }
  private async buildProps() {
    const [rock, crate, tree] = await Promise.all([loadModel("rock"), loadModel("crate"), loadModel("tree")]);
    if (this.disposed) return;
    // Reuse mesh geometry through instancing, each authored prop fitted once.
    for (const b of MAP_BOXES) {
      if (!["crate", "wood"].includes(b.kind)) continue;
      const cargo = cloneModel(crate);
      const bounds = new THREE.Box3().setFromObject(cargo); const size = bounds.getSize(new THREE.Vector3()); const center = bounds.getCenter(new THREE.Vector3());
      cargo.scale.set(b.h[0] * 2 / size.x, b.h[1] * 2 / size.y, b.h[2] * 2 / size.z);
      cargo.position.set(b.c[0] - center.x * cargo.scale.x, b.c[1] - center.y * cargo.scale.y, b.c[2] - center.z * cargo.scale.z);
      this.group.add(cargo);
    }
    const rocks = MAP_BOXES.filter((b) => b.kind === "rock" && b.h[0] < 10 && b.h[2] < 10);
    const rockSource = cloneModel(rock); normalizeModel(rockSource, 1); rockSource.updateMatrixWorld(true);
    rockSource.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const geo = part.geometry.clone().applyMatrix4(part.matrixWorld); const bounds = new THREE.Box3().setFromBufferAttribute(geo.getAttribute("position") as THREE.BufferAttribute); const size = bounds.getSize(new THREE.Vector3());
      geo.translate(-(bounds.min.x + bounds.max.x) / 2, -bounds.min.y, -(bounds.min.z + bounds.max.z) / 2);
      const instances = new THREE.InstancedMesh(geo, part.material, rocks.length + 16); const dummy = new THREE.Object3D();
      rocks.forEach((b, i) => { dummy.position.set(b.c[0], b.c[1] - b.h[1], b.c[2]); dummy.scale.set(2 * b.h[0] / size.x, 2 * b.h[1] / size.y, 2 * b.h[2] / size.z); dummy.updateMatrix(); instances.setMatrixAt(i, dummy.matrix); });
      for (let i = 0; i < 16; i++) { const angle = i * Math.PI / 8; dummy.position.set(Math.cos(angle) * 72, -1, Math.sin(angle) * 72); dummy.scale.set(14 / size.x, (12 + random(i) * 14) / size.y, 13 / size.z); dummy.updateMatrix(); instances.setMatrixAt(rocks.length + i, dummy.matrix); }
      instances.castShadow = this.quality !== "low"; instances.receiveShadow = true; this.group.add(instances);
    });
    const treeSource = cloneModel(tree); normalizeModel(treeSource, 8); treeSource.updateMatrixWorld(true);
    treeSource.traverse((part) => {
      if (!(part instanceof THREE.Mesh)) return;
      const geometry = part.geometry.clone().applyMatrix4(part.matrixWorld);
      const count = this.quality === "low" ? 12 : 24; const batch = new THREE.InstancedMesh(geometry, part.material, count); const dummy = new THREE.Object3D();
      for (let i = 0; i < count; i++) { const angle = (i / count) * Math.PI * 2; const radius = 37 + random(i + 20) * 12; dummy.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius); dummy.rotation.y = angle; dummy.scale.setScalar(0.75 + random(i) * 0.4); dummy.updateMatrix(); batch.setMatrixAt(i, dummy.matrix); }
      batch.castShadow = false; batch.receiveShadow = true; batch.name = "Scanned desert trees"; this.group.add(batch);
    });
    // Release temporary clones; batches own their transformed geometry.
    for (const source of [rockSource, treeSource]) source.traverse((p) => { if (p instanceof THREE.Mesh) p.geometry.dispose(); });
  }
  dispose() { this.disposed = true; this.surfaces.dispose(); }
}
