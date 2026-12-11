import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { StudioLightingMood } from '../types/pve';

export interface StudioEnvironmentRig {
  group: THREE.Group;
  keyLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  applyMood: (mood: StudioLightingMood, scene: THREE.Scene) => void;
  updateShadowBounds: (treeHeightMeters: number) => void;
  dispose: () => void;
}

const MOOD_PRESETS: Record<
  StudioLightingMood,
  {
    bgHex: number;
    keyColor: number;
    keyIntensity: number;
    keyPos: [number, number, number];
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    rimColor: number;
    rimIntensity: number;
    plinthColor: number;
  }
> = {
  studio: {
    bgHex: 0x161a1d,
    keyColor: 0xfff3de,
    keyIntensity: 2.35,
    keyPos: [5.5, 8.5, 4.5],
    hemiSky: 0x9ec5e8,
    hemiGround: 0x3b352c,
    hemiIntensity: 1.15,
    rimColor: 0x89c4ff,
    rimIntensity: 0.85,
    plinthColor: 0x262b26,
  },
  overcast: {
    bgHex: 0x252d33,
    keyColor: 0xe6f0fa,
    keyIntensity: 1.65,
    keyPos: [3.5, 9.0, 4.0],
    hemiSky: 0xc2d4e3,
    hemiGround: 0x3b4036,
    hemiIntensity: 1.55,
    rimColor: 0xaac4de,
    rimIntensity: 0.6,
    plinthColor: 0x2e362c,
  },
  golden: {
    bgHex: 0x1c1816,
    keyColor: 0xffb86b,
    keyIntensity: 2.85,
    keyPos: [7.5, 3.8, 3.2],
    hemiSky: 0x8ea8c7,
    hemiGround: 0x453022,
    hemiIntensity: 1.0,
    rimColor: 0xffcf99,
    rimIntensity: 1.05,
    plinthColor: 0x2c2822,
  },
  autumn: {
    bgHex: 0x1a1715,
    keyColor: 0xffd7a8,
    keyIntensity: 2.2,
    keyPos: [5.0, 6.2, 5.0],
    hemiSky: 0xaab4c2,
    hemiGround: 0x4d3526,
    hemiIntensity: 1.2,
    rimColor: 0xf7a86b,
    rimIntensity: 0.85,
    plinthColor: 0x332922,
  },
};

function createSoilPlinthTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#333a2f';
  ctx.fillRect(0, 0, size, size);

  let s = 42;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 5.5;
    ctx.fillStyle = rand() > 0.45 ? '#3d4736' : '#282d24';
    ctx.globalAlpha = 0.35 + rand() * 0.4;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(60, 60);
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    2,
    size / 2,
    size / 2,
    size / 2
  );
  grad.addColorStop(0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  isSoftwareGl: boolean
): StudioEnvironmentRig {
  const group = new THREE.Group();
  group.name = 'PVEStudioEnvironment';
  const disposables: { dispose: () => void }[] = [];

  // Studio IBL via RoomEnvironment
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();
  disposables.push(envRT);

  // 3-point lighting rig
  const hemiLight = new THREE.HemisphereLight(0x9ec5e8, 0x3b352c, 1.15);
  group.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff3de, 2.35);
  keyLight.position.set(5.5, 8.5, 4.5);
  keyLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 24;
    const d = 4.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  group.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x89c4ff, 0.85);
  rimLight.position.set(-5.0, 4.5, -5.5);
  group.add(rimLight);

  // Grounded studio terrain floor (fog-free for full visibility of 0.1m to 100m+ flora)
  const soilTex = createSoilPlinthTexture();
  soilTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  disposables.push(soilTex);

  const groundGeo = new THREE.CircleGeometry(400, 64);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: soilTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = -0.005;
  ground.receiveShadow = !isSoftwareGl;
  ground.xb = { pointerEvents: 'none' };
  group.add(ground);
  disposables.push(groundGeo, groundMat);

  // Subtle organic root-bed soil mound
  const plinthGeo = new THREE.CylinderGeometry(1.75, 2.55, 0.045, 48);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x242923,
    map: soilTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const plinth = new THREE.Mesh(plinthGeo, plinthMat);
  plinth.position.y = -0.015;
  plinth.receiveShadow = !isSoftwareGl;
  plinth.xb = { pointerEvents: 'none' };
  group.add(plinth);
  disposables.push(plinthGeo, plinthMat);

  // Soft radial contact shadow under trunk
  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(3.2, 3.2);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.004;
  contactShadow.xb = { pointerEvents: 'none' };
  group.add(contactShadow);
  disposables.push(shadowTex, shadowGeo, shadowMat);

  let currentMood: StudioLightingMood = 'studio';
  let currentHeightScale = 1;

  const updateShadowBounds = (treeHeightMeters: number) => {
    const h = Math.max(1.5, treeHeightMeters);
    currentHeightScale = Math.max(1, h / 6);
    const basePos = MOOD_PRESETS[currentMood].keyPos;
    keyLight.position.set(
      basePos[0] * currentHeightScale,
      basePos[1] * currentHeightScale,
      basePos[2] * currentHeightScale
    );
    if (!isSoftwareGl) {
      const halfSpan = Math.max(5.5, h * 0.85);
      keyLight.shadow.camera.near = 0.5;
      keyLight.shadow.camera.far = Math.max(30, h * 4.5);
      keyLight.shadow.camera.left = -halfSpan;
      keyLight.shadow.camera.right = halfSpan;
      keyLight.shadow.camera.top = halfSpan;
      keyLight.shadow.camera.bottom = -halfSpan;
      keyLight.shadow.camera.updateProjectionMatrix();
    }
  };

  const applyMood = (mood: StudioLightingMood, targetScene: THREE.Scene) => {
    currentMood = mood;
    const p = MOOD_PRESETS[mood];
    targetScene.background = new THREE.Color(p.bgHex);
    targetScene.fog = null;
    keyLight.color.setHex(p.keyColor);
    keyLight.intensity = p.keyIntensity;
    keyLight.position.set(
      p.keyPos[0] * currentHeightScale,
      p.keyPos[1] * currentHeightScale,
      p.keyPos[2] * currentHeightScale
    );
    hemiLight.color.setHex(p.hemiSky);
    hemiLight.groundColor.setHex(p.hemiGround);
    hemiLight.intensity = p.hemiIntensity;
    rimLight.color.setHex(p.rimColor);
    rimLight.intensity = p.rimIntensity;
    plinthMat.color.setHex(p.plinthColor);
  };

  applyMood('studio', scene);

  return {
    group,
    keyLight,
    hemiLight,
    rimLight,
    applyMood,
    updateShadowBounds,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
