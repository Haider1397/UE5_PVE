import * as THREE from 'three';
import type { BarkStyle, LeafShape } from '../types/pve';

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

const barkCache = new Map<string, ProceduralTextureSet>();
const leafCache = new Map<LeafShape, ProceduralTextureSet>();

function mulberry(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    let t = (s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getBarkTextures(
  style: BarkStyle,
  primaryHex: string,
  secondaryHex: string,
  maxAnisotropy = 4
): ProceduralTextureSet {
  const key = `${style}_${primaryHex}_${secondaryHex}`;
  const cached = barkCache.get(key);
  if (cached) return cached;

  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const rand = mulberry(
    style.split('').reduce((acc, c) => acc * 31 + c.charCodeAt(0), 17)
  );

  aCtx.fillStyle = primaryHex;
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle =
    style === 'beech' || style === 'birch' || style === 'bamboo'
      ? '#b5b5b5'
      : '#dedede';
  rCtx.fillRect(0, 0, size, size);

  if (style === 'beech' || style === 'aspen' || style === 'birch' || style === 'cherry') {
    // Horizontal lenticels / peeling strips
    const count = style === 'birch' ? 220 : 180;
    for (let i = 0; i < count; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = style === 'cherry' ? 14 + rand() * 44 : 8 + rand() * 36;
      const h = style === 'birch' ? 2 + rand() * 5 : 1.5 + rand() * 3.5;
      aCtx.fillStyle = secondaryHex;
      aCtx.globalAlpha = style === 'birch' ? 0.45 + rand() * 0.45 : 0.25 + rand() * 0.45;
      aCtx.fillRect(x, y, w, h);
      if (x + w > size) aCtx.fillRect(x - size, y, w, h);

      bCtx.fillStyle = '#404040';
      bCtx.globalAlpha = 0.55;
      bCtx.fillRect(x, y, w, h);
      if (x + w > size) bCtx.fillRect(x - size, y, w, h);
    }
    if (style === 'aspen') {
      for (let i = 0; i < 24; i++) {
        const x = rand() * size;
        const y = rand() * size;
        const rx = 5 + rand() * 8;
        const ry = 3 + rand() * 4;
        aCtx.globalAlpha = 0.72;
        aCtx.fillStyle = '#33312b';
        aCtx.beginPath();
        aCtx.moveTo(x - rx, y);
        aCtx.lineTo(x, y - ry);
        aCtx.lineTo(x + rx, y);
        aCtx.lineTo(x, y + ry);
        aCtx.closePath();
        aCtx.fill();
      }
    }
  } else if (style === 'pine' || style === 'spruce' || style === 'cedar') {
    const cols = style === 'spruce' ? 9 : 7;
    const rows = style === 'cedar' ? 14 : 10;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw + (r % 2) * (cw * 0.4) + (rand() - 0.5) * 6;
        const y = r * ch + (rand() - 0.5) * 6;
        const pw = cw * (0.72 + rand() * 0.2);
        const ph = ch * (0.75 + rand() * 0.2);

        aCtx.globalAlpha = 0.6 + rand() * 0.35;
        aCtx.fillStyle = rand() > 0.35 ? primaryHex : secondaryHex;
        aCtx.beginPath();
        aCtx.roundRect(x, y, pw, ph, style === 'cedar' ? 2 : 4);
        aCtx.fill();

        aCtx.strokeStyle = secondaryHex;
        aCtx.lineWidth = 2.0;
        aCtx.globalAlpha = 0.85;
        aCtx.stroke();

        bCtx.globalAlpha = 0.85;
        bCtx.fillStyle = `rgb(${155 + Math.floor(rand() * 75)},${155 + Math.floor(rand() * 75)},${155 + Math.floor(rand() * 75)})`;
        bCtx.beginPath();
        bCtx.roundRect(x, y, pw, ph, 4);
        bCtx.fill();
      }
    }
  } else if (style === 'bamboo') {
    // Smooth glossy internodes with crisp horizontal culm node rings
    for (let y = 32; y < size; y += 64) {
      aCtx.globalAlpha = 0.85;
      aCtx.fillStyle = secondaryHex;
      aCtx.fillRect(0, y - 3, size, 6);
      bCtx.fillStyle = '#d8d8d8';
      bCtx.fillRect(0, y - 3, size, 6);
    }
    for (let i = 0; i < 40; i++) {
      aCtx.globalAlpha = 0.14;
      aCtx.fillStyle = secondaryHex;
      aCtx.fillRect(rand() * size, 0, 1.5, size);
    }
  } else if (style === 'palm') {
    // Diamond leaf-scar rings
    for (let r = 0; r < 12; r++) {
      const y = (r / 12) * size;
      aCtx.strokeStyle = secondaryHex;
      aCtx.lineWidth = 3;
      aCtx.globalAlpha = 0.72;
      aCtx.beginPath();
      for (let x = 0; x <= size; x += 16) {
        const dy = (x / 16) % 2 === 0 ? -6 : 6;
        if (x === 0) aCtx.moveTo(x, y + dy);
        else aCtx.lineTo(x, y + dy);
      }
      aCtx.stroke();
    }
  } else if (style === 'herb') {
    // Soft fibrous green stem striations
    for (let i = 0; i < 36; i++) {
      aCtx.globalAlpha = 0.22;
      aCtx.fillStyle = secondaryHex;
      aCtx.fillRect(rand() * size, 0, 2 + rand() * 3, size);
    }
  } else {
    // Furrowed maple / alder / hazel / oak / willow / deadwood vertical ridges
    const furrowCount =
      style === 'oak' || style === 'deadwood'
        ? 72
        : style === 'hazel'
          ? 36
          : 56;
    for (let i = 0; i < furrowCount; i++) {
      let x = rand() * size;
      const w = style === 'hazel' ? 2 + rand() * 3 : 3 + rand() * 6;
      aCtx.strokeStyle = secondaryHex;
      aCtx.lineWidth = w;
      aCtx.globalAlpha = 0.45 + rand() * 0.45;
      bCtx.strokeStyle = '#262626';
      bCtx.lineWidth = w;
      bCtx.globalAlpha = 0.75;

      aCtx.beginPath();
      bCtx.beginPath();
      aCtx.moveTo(x, 0);
      bCtx.moveTo(x, 0);
      const steps = 8;
      for (let s = 1; s <= steps; s++) {
        x += (rand() - 0.5) * 14;
        const y = (s / steps) * size;
        aCtx.lineTo(x, y);
        bCtx.lineTo(x, y);
      }
      aCtx.stroke();
      bCtx.stroke();
    }
    if (style !== 'deadwood') {
      for (let i = 0; i < 40; i++) {
        aCtx.globalAlpha = 0.14;
        aCtx.fillStyle = '#5f7348';
        aCtx.beginPath();
        aCtx.arc(rand() * size, rand() * size, 3 + rand() * 9, 0, Math.PI * 2);
        aCtx.fill();
      }
    }
  }

  aCtx.globalAlpha = 1;
  bCtx.globalAlpha = 1;
  rCtx.globalAlpha = 1;

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  const set = { map, bumpMap, roughnessMap };
  barkCache.set(key, set);
  return set;
}

function drawOvateLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  wid: number,
  angle: number,
  color: string,
  serrated: boolean
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (serrated) {
    const steps = 7;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const w = Math.sin(t * Math.PI) * wid * (1.08 + (i % 2) * 0.14);
      ctx.lineTo(w, -t * len);
    }
    ctx.lineTo(0, -len * 1.06);
    for (let i = steps; i >= 1; i--) {
      const t = i / steps;
      const w = Math.sin(t * Math.PI) * wid * (1.08 + (i % 2) * 0.14);
      ctx.lineTo(-w, -t * len);
    }
  } else {
    ctx.bezierCurveTo(wid * 1.15, -len * 0.28, wid * 0.9, -len * 0.78, 0, -len);
    ctx.bezierCurveTo(-wid * 0.9, -len * 0.78, -wid * 1.15, -len * 0.28, 0, 0);
  }
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(220, 245, 190, 0.35)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -len * 0.88);
  ctx.stroke();
  ctx.restore();
}

function drawMapleLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  angle: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  const lobes = [
    [-0.45, -0.18], [-0.85, -0.35], [-0.36, -0.45], [-0.62, -0.82],
    [-0.18, -0.68], [0, -1.05], [0.18, -0.68], [0.62, -0.82],
    [0.36, -0.45], [0.85, -0.35], [0.45, -0.18],
  ];
  for (const [lx, ly] of lobes) {
    ctx.lineTo(lx * size, ly * size);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function getLeafTextures(
  shape: LeafShape,
  maxAnisotropy = 4
): ProceduralTextureSet {
  const cached = leafCache.get(shape);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#756651';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.96);
  ctx.quadraticCurveTo(size * 0.48, size * 0.58, size * 0.5, size * 0.2);
  ctx.stroke();

  if (shape === 'pine' || shape === 'spruce' || shape === 'cedar') {
    const spread = shape === 'spruce' ? 0.85 : shape === 'cedar' ? 1.25 : 1.1;
    const count = shape === 'cedar' ? 24 : 18;
    const clusters = [
      { x: 0.5, y: 0.78, len: 0.34 },
      { x: 0.49, y: 0.55, len: 0.38 },
      { x: 0.5, y: 0.34, len: 0.34 },
    ];
    for (const cl of clusters) {
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1) - 0.5;
        const ang = t * Math.PI * spread;
        const shade = 205 + ((i * 19) % 45);
        ctx.strokeStyle = `rgb(${shade - 15}, ${shade + 10}, ${shade - 10})`;
        ctx.lineWidth = shape === 'cedar' ? 4.2 : 3.2;
        ctx.beginPath();
        ctx.moveTo(size * cl.x, size * cl.y);
        ctx.lineTo(
          size * cl.x + Math.sin(ang) * size * cl.len,
          size * cl.y - Math.cos(ang) * size * cl.len
        );
        ctx.stroke();
      }
    }
  } else if (shape === 'maple') {
    const placements = [
      { x: 0.5, y: 0.3, s: 76, a: 0, l: 235 },
      { x: 0.49, y: 0.56, s: 72, a: -0.78, l: 222 },
      { x: 0.51, y: 0.56, s: 72, a: 0.78, l: 226 },
      { x: 0.48, y: 0.78, s: 64, a: -1.12, l: 210 },
      { x: 0.52, y: 0.78, s: 64, a: 1.12, l: 215 },
    ];
    for (const p of placements) {
      drawMapleLeaf(ctx, size * p.x, size * p.y, p.s, p.a, `rgb(${p.l - 12}, ${p.l}, ${p.l - 18})`);
    }
  } else if (shape === 'ginkgo') {
    // Fan-shaped bilobed ginkgo leaves
    const spots = [
      { x: 0.5, y: 0.35, r: 54, a: 0 },
      { x: 0.36, y: 0.62, r: 48, a: -0.55 },
      { x: 0.64, y: 0.62, r: 48, a: 0.55 },
    ];
    for (const s of spots) {
      ctx.save();
      ctx.translate(size * s.x, size * s.y);
      ctx.rotate(s.a);
      ctx.fillStyle = 'rgb(235, 240, 210)';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, s.r, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  } else if (shape === 'flower') {
    // 5-petal blossom cluster
    const centers = [
      { x: 0.5, y: 0.36, r: 28 },
      { x: 0.36, y: 0.58, r: 24 },
      { x: 0.64, y: 0.6, r: 24 },
    ];
    for (const c of centers) {
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2;
        ctx.fillStyle = 'rgb(248, 244, 248)';
        ctx.beginPath();
        ctx.ellipse(
          size * c.x + Math.cos(ang) * c.r * 0.85,
          size * c.y + Math.sin(ang) * c.r * 0.85,
          c.r * 0.58,
          c.r * 0.42,
          ang,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.fillStyle = 'rgb(240, 210, 120)';
      ctx.beginPath();
      ctx.arc(size * c.x, size * c.y, c.r * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (shape === 'fern' || shape === 'palm') {
    // Pinnate frond pinnae
    const pairs = shape === 'palm' ? 12 : 10;
    for (let i = 1; i <= pairs; i++) {
      const t = i / (pairs + 1);
      const y = size * (0.9 - t * 0.72);
      const len = size * (0.42 * Math.sin(t * Math.PI));
      drawOvateLeaf(ctx, size * 0.5, y, len, len * 0.24, -1.25, 'rgb(225,238,215)', false);
      drawOvateLeaf(ctx, size * 0.5, y, len, len * 0.24, 1.25, 'rgb(230,242,220)', false);
    }
  } else if (shape === 'willow' || shape === 'bamboo' || shape === 'reed') {
    // Lanceolate narrow blades
    const blades = [-0.65, -0.35, 0, 0.35, 0.65];
    for (let i = 0; i < blades.length; i++) {
      drawOvateLeaf(
        ctx,
        size * 0.5,
        size * 0.88,
        130 - Math.abs(i - 2) * 14,
        18,
        blades[i],
        `rgb(${220 + i * 5}, ${236 + i * 3}, ${212 + i * 5})`,
        false
      );
    }
  } else if (shape === 'heather') {
    // Tiny dense micro-florets along stem
    for (let i = 0; i < 24; i++) {
      const t = i / 24;
      const side = i % 2 === 0 ? -1 : 1;
      ctx.fillStyle = i % 3 === 0 ? 'rgb(245,230,245)' : 'rgb(225,235,215)';
      ctx.beginPath();
      ctx.arc(
        size * (0.5 + side * (0.06 + (i % 3) * 0.03)),
        size * (0.86 - t * 0.66),
        8 + (i % 3) * 3,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }
  } else {
    // Broadleaf sprig (beech, alder, hazel, aspen, oak, birch, cherry, deadwood)
    const serrated =
      shape === 'alder' || shape === 'hazel' || shape === 'oak' || shape === 'birch' || shape === 'cherry';
    const widMul = shape === 'hazel' || shape === 'aspen' ? 0.56 : 0.44;
    const leaves = [
      { x: 0.5, y: 0.25, len: 68, a: 0, l: 245 },
      { x: 0.49, y: 0.4, len: 68, a: -0.72, l: 230 },
      { x: 0.51, y: 0.42, len: 66, a: 0.74, l: 235 },
      { x: 0.49, y: 0.58, len: 72, a: -0.95, l: 222 },
      { x: 0.51, y: 0.6, len: 70, a: 0.95, l: 226 },
      { x: 0.49, y: 0.78, len: 62, a: -1.12, l: 210 },
      { x: 0.51, y: 0.8, len: 62, a: 1.12, l: 214 },
    ];
    for (const lf of leaves) {
      drawOvateLeaf(
        ctx,
        size * lf.x,
        size * lf.y,
        lf.len,
        lf.len * widMul,
        lf.a,
        `rgb(${lf.l - 10}, ${lf.l}, ${lf.l - 15})`,
        serrated
      );
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;

  const set = { map, bumpMap };
  leafCache.set(shape, set);
  return set;
}
