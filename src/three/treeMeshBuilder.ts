import * as THREE from 'three';
import type {
  CarveNodeParams,
  PVEGeneratedTree,
  ViewportRenderMode,
} from '../types/pve';
import { getBarkTextures, getLeafTextures } from './proceduralTextures';

export interface WindUniforms {
  uWindTime: { value: number };
  uWindStrength: { value: number };
  uWindDir: { value: THREE.Vector2 };
}

export interface BuiltTreeSceneObjects {
  rootGroup: THREE.Group;
  windUniforms: WindUniforms;
  dispose: () => void;
}

/**
 * Builds a crossed/curved multi-card botanical cluster geometry for InstancedMesh foliage.
 */
function createLeafClusterGeometry(cardsPerCluster: number): THREE.BufferGeometry {
  const count = Math.max(1, Math.min(4, Math.round(cardsPerCluster)));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let c = 0; c < count; c++) {
    const yaw = (c / count) * Math.PI + (c % 2 === 0 ? 0.12 : -0.12);
    const tilt = 0.28 + (c % 2) * 0.22;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);

    // 3x2 grid per card for gentle organic camber
    const baseVert = positions.length / 3;
    for (let iy = 0; iy <= 2; iy++) {
      const v = iy / 2;
      for (let ix = 0; ix <= 1; ix++) {
        const u = ix;
        const lx = (u - 0.5) * 1.0;
        const ly = v * 1.05;
        // Organic arch camber along Z
        const lz = -Math.sin(v * Math.PI) * 0.14 - (c - 0.5) * 0.04;

        // Tilt forward
        const ty = ly * cosT - lz * sinT;
        const tz = ly * sinT + lz * cosT;

        // Yaw around Y
        const wx = lx * cosY + tz * sinY;
        const wz = -lx * sinY + tz * cosY;

        positions.push(wx, ty, wz);
        normals.push(sinY * 0.4, 0.85, cosY * 0.4);
        uvs.push(u, v);
      }
    }

    // 2 quads = 4 tris per card
    for (let iy = 0; iy < 2; iy++) {
      const r0 = baseVert + iy * 2;
      const r1 = baseVert + (iy + 1) * 2;
      indices.push(r0, r0 + 1, r1 + 1);
      indices.push(r0, r1 + 1, r1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function attachBranchWindShader(
  material: THREE.MeshStandardMaterial,
  windUniforms: WindUniforms
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindDir = windUniforms.uWindDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         uniform float uWindStrength;
         uniform vec2 uWindDir;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         #ifdef USE_COLOR_ALPHA
           float flex = vColor.r;
           float phase = vColor.g * 6.2831;
         #elif defined(USE_COLOR)
           float flex = vColor.r;
           float phase = vColor.g * 6.2831;
         #else
           float flex = 0.0;
           float phase = 0.0;
         #endif
         float heightFactor = clamp(position.y * 0.28, 0.0, 1.5);
         float gust = sin(uWindTime * 1.45 + phase + position.x * 0.7 + position.z * 0.7);
         float sway = (gust * 0.65 + sin(uWindTime * 3.1 + phase * 1.7) * 0.25) * uWindStrength * (0.04 + flex * 0.14) * heightFactor;
         transformed.x += uWindDir.x * sway;
         transformed.z += uWindDir.y * sway;`
      );
  };
  material.customProgramCacheKey = () => 'pve_branch_wind_v1';
}

function attachFoliageWindShader(
  material: THREE.MeshStandardMaterial,
  windUniforms: WindUniforms
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindStrength = windUniforms.uWindStrength;
    shader.uniforms.uWindDir = windUniforms.uWindDir;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         uniform float uWindStrength;
         uniform vec2 uWindDir;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 worldInst = vec4(0.0, 0.0, 0.0, 1.0);
         #ifdef USE_INSTANCING
           worldInst = instanceMatrix * worldInst;
         #endif
         float phase = worldInst.x * 1.9 + worldInst.z * 2.3 + worldInst.y * 1.1;
         float flutter = sin(uWindTime * 4.4 + phase + position.y * 3.0) * 0.055 * uWindStrength * clamp(position.y, 0.0, 1.0);
         float mainSway = sin(uWindTime * 1.45 + worldInst.x * 0.6 + worldInst.z * 0.6) * 0.12 * uWindStrength * clamp(worldInst.y * 0.28, 0.0, 1.5);
         transformed.x += flutter + uWindDir.x * mainSway * 0.5;
         transformed.z += cos(uWindTime * 3.8 + phase) * 0.04 * uWindStrength + uWindDir.y * mainSway * 0.5;
         transformed.y += sin(uWindTime * 5.2 + phase) * 0.025 * uWindStrength;`
      );
  };
  material.customProgramCacheKey = () => 'pve_foliage_wind_v1';
}

function buildSkeletonOverlay(tree: PVEGeneratedTree): {
  group: THREE.Group;
  disposables: { dispose: () => void }[];
} {
  const group = new THREE.Group();
  group.name = 'PVESkeletonOverlay';
  const disposables: { dispose: () => void }[] = [];

  const activeBones = tree.bones.filter((b) => !b.prunedByCarve);
  const posArr = new Float32Array(activeBones.length * 6);
  const colArr = new Float32Array(activeBones.length * 6);

  const genColors = [
    new THREE.Color(0xffb347), // Gen 0 Trunk
    new THREE.Color(0x47d1ff), // Gen 1 Primary
    new THREE.Color(0x70e070), // Gen 2 Secondary
    new THREE.Color(0xe67eff), // Gen 3 Tertiary
  ];

  for (let i = 0; i < activeBones.length; i++) {
    const b = activeBones[i];
    const base = i * 6;
    posArr[base] = b.start.x;
    posArr[base + 1] = b.start.y;
    posArr[base + 2] = b.start.z;
    posArr[base + 3] = b.end.x;
    posArr[base + 4] = b.end.y;
    posArr[base + 5] = b.end.z;

    const c = b.grafted
      ? new THREE.Color(0xff6b8b)
      : genColors[Math.min(3, b.generation)];
    colArr[base] = c.r;
    colArr[base + 1] = c.g;
    colArr[base + 2] = c.b;
    colArr[base + 3] = c.r;
    colArr[base + 4] = c.g;
    colArr[base + 5] = c.b;
  }

  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.95,
  });
  const lines = new THREE.LineSegments(lineGeo, lineMat);
  lines.xb = { pointerEvents: 'none' };
  group.add(lines);
  disposables.push(lineGeo, lineMat);

  // Joint spheres for Gen 0 & Gen 1 + Tip nodes
  const jointBones = activeBones.filter(
    (b) => b.generation <= 1 || b.isTip
  );
  if (jointBones.length > 0) {
    const jointR = Math.max(0.004, Math.min(0.055, tree.stats.treeHeightMeters * 0.0045));
    const sphereGeo = new THREE.SphereGeometry(jointR, 8, 6);
    const sphereMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const inst = new THREE.InstancedMesh(
      sphereGeo,
      sphereMat,
      jointBones.length
    );
    inst.xb = { pointerEvents: 'none' };
    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    for (let i = 0; i < jointBones.length; i++) {
      const b = jointBones[i];
      dummy.position.set(b.end.x, b.end.y, b.end.z);
      dummy.scale.setScalar(b.generation === 0 ? 1.5 : b.isTip ? 0.75 : 1.0);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(
        b.isTip ? 0x6ee7b7 : b.grafted ? 0xff6b8b : 0xfbbf24
      );
      inst.setColorAt(i, tmpColor);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    disposables.push(sphereGeo, sphereMat);
  }

  return { group, disposables };
}

function buildCarveGizmo(carve: CarveNodeParams | null): {
  mesh: THREE.Object3D | null;
  disposables: { dispose: () => void }[];
} {
  if (!carve || !carve.showGizmo) return { mesh: null, disposables: [] };
  const disposables: { dispose: () => void }[] = [];
  const group = new THREE.Group();
  group.name = 'PVECarveGizmo';

  if (carve.mode === 'dome' || carve.mode === 'asymmetric') {
    const sphereGeo = new THREE.SphereGeometry(carve.crownRadius, 24, 14);
    sphereGeo.scale(1, 0.85, 1);
    const wireGeo = new THREE.WireframeGeometry(sphereGeo);
    const wireMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
    });
    const wire = new THREE.LineSegments(wireGeo, wireMat);
    wire.position.set(
      carve.mode === 'asymmetric' ? carve.crownRadius * 0.25 : 0,
      carve.crownHeightOffset,
      0
    );
    wire.xb = { pointerEvents: 'none' };
    group.add(wire);
    disposables.push(sphereGeo, wireGeo, wireMat);
  } else {
    const ringGeo = new THREE.RingGeometry(
      carve.crownRadius * 0.96,
      carve.crownRadius,
      48
    );
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = carve.clearanceHeight;
    ring.xb = { pointerEvents: 'none' };
    group.add(ring);
    disposables.push(ringGeo, ringMat);
  }

  return { mesh: group, disposables };
}

export function buildThreeTree(
  tree: PVEGeneratedTree,
  options: {
    renderMode: ViewportRenderMode;
    maxAnisotropy: number;
    castShadows: boolean;
    windUniforms: WindUniforms;
  }
): BuiltTreeSceneObjects {
  const rootGroup = new THREE.Group();
  rootGroup.name = `PVETree_${tree.presetMeta.presetId}`;
  const disposables: { dispose: () => void }[] = [];

  // 1. Trunk & Branch Mesh (guarded for disconnected/bypassed MeshBuilder wires)
  if (tree.branchMesh.vertexCount > 0 && tree.branchMesh.indices.length > 0) {
    const branchGeo = new THREE.BufferGeometry();
    branchGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(tree.branchMesh.positions, 3)
    );
    branchGeo.setAttribute(
      'normal',
      new THREE.BufferAttribute(tree.branchMesh.normals, 3)
    );
    branchGeo.setAttribute(
      'uv',
      new THREE.BufferAttribute(tree.branchMesh.uvs, 2)
    );
    branchGeo.setAttribute(
      'color',
      new THREE.BufferAttribute(tree.branchMesh.colors, 4)
    );
    branchGeo.setIndex(new THREE.BufferAttribute(tree.branchMesh.indices, 1));
    branchGeo.computeBoundingBox();
    branchGeo.computeBoundingSphere();
    disposables.push(branchGeo);

    let branchMat: THREE.Material;
    if (options.renderMode === 'windWeights') {
      branchMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
      });
    } else if (options.renderMode === 'skeleton') {
      branchMat = new THREE.MeshStandardMaterial({
        color: 0x5c574f,
        roughness: 0.9,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
    } else {
      const barkTex = getBarkTextures(
        tree.presetMeta.barkStyle,
        tree.meshParams.barkColorHex,
        tree.meshParams.barkSecondaryHex,
        options.maxAnisotropy
      );
      const stdMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: barkTex.map,
        bumpMap: barkTex.bumpMap,
        bumpScale: 0.018,
        roughnessMap: barkTex.roughnessMap,
        roughness: tree.meshParams.barkRoughness,
        metalness: 0.02,
      });
      attachBranchWindShader(stdMat, options.windUniforms);
      branchMat = stdMat;
    }
    disposables.push(branchMat);

    const branchMesh = new THREE.Mesh(branchGeo, branchMat);
    branchMesh.name = 'PVE_TrunkAndBranches';
    branchMesh.castShadow =
      options.castShadows && options.renderMode !== 'skeleton';
    branchMesh.receiveShadow = options.castShadows;
    rootGroup.add(branchMesh);
  }

  // 2. Foliage InstancedMeshes grouped by FoliagePalette slot
  if (options.renderMode !== 'skeleton') {
    const slots = tree.paletteParams.slots;
    for (let slotIdx = 0; slotIdx < slots.length; slotIdx++) {
      const slot = slots[slotIdx];
      const slotInstances = tree.foliageInstances.filter(
        (inst) => inst.slotIndex === slotIdx
      );
      if (slotInstances.length === 0) continue;

      const leafGeo = createLeafClusterGeometry(slot.cardsPerCluster);
      disposables.push(leafGeo);

      let leafMat: THREE.Material;
      if (options.renderMode === 'windWeights') {
        leafMat = new THREE.MeshBasicMaterial({
          color: 0xff5a5a,
          side: THREE.DoubleSide,
          wireframe: true,
        });
      } else if (options.renderMode === 'foliageMask') {
        const maskColors = [0x34d399, 0xfbbf24, 0x60a5fa];
        leafMat = new THREE.MeshStandardMaterial({
          color: maskColors[slotIdx % maskColors.length],
          roughness: 0.5,
          side: THREE.DoubleSide,
        });
      } else {
        const leafTex = getLeafTextures(slot.leafShape, options.maxAnisotropy);
        const stdLeafMat = new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: leafTex.map,
          bumpMap: leafTex.bumpMap,
          bumpScale: 0.006,
          alphaTest: 0.42,
          roughness: slot.roughness,
          metalness: 0.0,
          side: THREE.DoubleSide,
        });
        attachFoliageWindShader(stdLeafMat, options.windUniforms);
        leafMat = stdLeafMat;
      }
      disposables.push(leafMat);

      const instMesh = new THREE.InstancedMesh(
        leafGeo,
        leafMat,
        slotInstances.length
      );
      instMesh.name = `PVE_FoliageSlot_${slotIdx}`;
      instMesh.castShadow = options.castShadows;
      instMesh.receiveShadow = options.castShadows;

      const dummy = new THREE.Object3D();
      const tmpColor = new THREE.Color();

      for (let i = 0; i < slotInstances.length; i++) {
        const inst = slotInstances[i];
        dummy.position.set(inst.position.x, inst.position.y, inst.position.z);
        dummy.quaternion.set(
          inst.quaternion.x,
          inst.quaternion.y,
          inst.quaternion.z,
          inst.quaternion.w
        );
        dummy.scale.setScalar(inst.scale);
        dummy.updateMatrix();
        instMesh.setMatrixAt(i, dummy.matrix);

        if (options.renderMode === 'pbr') {
          tmpColor.set(inst.tintHex);
          instMesh.setColorAt(i, tmpColor);
        }
      }
      instMesh.instanceMatrix.needsUpdate = true;
      if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
      instMesh.computeBoundingSphere();
      rootGroup.add(instMesh);
    }
  }

  // 3. Skeleton Overlay (when in skeleton view)
  if (options.renderMode === 'skeleton') {
    const skel = buildSkeletonOverlay(tree);
    rootGroup.add(skel.group);
    disposables.push(...skel.disposables);
  }

  // 4. Carve Gizmo Overlay
  const carveGizmo = buildCarveGizmo(tree.carveParams);
  if (carveGizmo.mesh) {
    rootGroup.add(carveGizmo.mesh);
    disposables.push(...carveGizmo.disposables);
  }

  return {
    rootGroup,
    windUniforms: options.windUniforms,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Creates a grounded 1.75m human scale figure + meter grid rings for UE5 scale judgment.
 */
export function createScaleReferenceGroup(): {
  group: THREE.Group;
  dispose: () => void;
} {
  const group = new THREE.Group();
  group.name = 'ScaleReference175cm';
  const disposables: { dispose: () => void }[] = [];

  const mat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.7,
    metalness: 0.1,
    transparent: true,
    opacity: 0.55,
  });
  disposables.push(mat);

  // Humanoid silhouette (1.75m tall) placed at x = -1.35m beside the tree
  const person = new THREE.Group();
  person.position.set(-1.35, 0, 0.25);

  const legsGeo = new THREE.CylinderGeometry(0.11, 0.09, 0.86, 12);
  const legs = new THREE.Mesh(legsGeo, mat);
  legs.position.y = 0.43;

  const torsoGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.62, 12);
  const torso = new THREE.Mesh(torsoGeo, mat);
  torso.position.y = 1.17;

  const headGeo = new THREE.SphereGeometry(0.115, 14, 12);
  const head = new THREE.Mesh(headGeo, mat);
  head.position.y = 1.63;

  person.add(legs, torso, head);
  person.traverse((o) => {
    o.xb = { pointerEvents: 'none' };
  });
  group.add(person);
  disposables.push(legsGeo, torsoGeo, headGeo);

  // 1m, 2m, 3m concentric meter rings on floor
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x64748b,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
  });
  disposables.push(ringMat);
  for (const r of [1, 2, 3]) {
    const rGeo = new THREE.RingGeometry(r - 0.012, r, 64);
    rGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(rGeo, ringMat);
    ring.position.y = 0.008;
    ring.xb = { pointerEvents: 'none' };
    group.add(ring);
    disposables.push(rGeo);
  }

  return {
    group,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
