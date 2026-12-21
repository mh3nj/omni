import * as THREE from 'three';

export interface AnatomyTextureSet {
  skinBump: THREE.CanvasTexture;
  muscleMap: THREE.CanvasTexture;
  muscleBump: THREE.CanvasTexture;
  boneMap: THREE.CanvasTexture;
  boneBump: THREE.CanvasTexture;
  brainMap: THREE.CanvasTexture;
  brainBump: THREE.CanvasTexture;
  heartMap: THREE.CanvasTexture;
  heartBump: THREE.CanvasTexture;
  lungMap: THREE.CanvasTexture;
  liverMap: THREE.CanvasTexture;
  gutMap: THREE.CanvasTexture;
  irisMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  maxAniso = 4
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAniso));
  tex.needsUpdate = true;
  return tex;
}

function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/** Smooth 2D value noise helper for organic marbling / sulci / skin pores. */
function noise2D(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi + yi * 57.0);
  const b = hash(xi + 1 + yi * 57.0);
  const c = hash(xi + (yi + 1) * 57.0);
  const d = hash(xi + 1 + (yi + 1) * 57.0);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, octaves = 3): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * noise2D(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

/**
 * Generates high-realism, medical-atlas procedural PBR maps with desaturated
 * organic palettes, micro-grain, directional striated muscle fascicles, porous
 * bone trabeculae, winding cortical gyri, coronary vessels, alveolar marbling,
 * and radial human iris. Zero external files / zero 404s.
 */
export function createAnatomyTextures(maxAnisotropy = 4): AnatomyTextureSet {
  const created: THREE.CanvasTexture[] = [];
  const reg = (t: THREE.CanvasTexture) => {
    created.push(t);
    return t;
  };

  // ── 1. Fine Skin Micro-Grain Bump (replaces flat plastic ceramic look) ──
  const [skBmp, skbCtx] = makeCanvas(256);
  const skImg = skbCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const fine = hash(x * 13.7 + y * 97.3);
      const wave = fbm(x * 0.08, y * 0.08, 3);
      const pore = Math.pow(fine, 4) * 32;
      const v = Math.max(0, Math.min(255, Math.round(122 + (wave - 0.5) * 42 - pore)));
      const idx = (y * 256 + x) * 4;
      skImg.data[idx] = v;
      skImg.data[idx + 1] = v;
      skImg.data[idx + 2] = v;
      skImg.data[idx + 3] = 255;
    }
  }
  skbCtx.putImageData(skImg, 0, 0);
  const skinBump = reg(finalizeTex(skBmp, false, 4, 5, maxAnisotropy));

  // ── 2. Natural Striated Muscle Fascicles (muted oxblood-crimson + fine epimysium) ──
  const [mCol, mCtx] = makeCanvas(512);
  const [mBmp, mbCtx] = makeCanvas(512);
  mCtx.fillStyle = '#8b3a36';
  mCtx.fillRect(0, 0, 512, 512);
  mbCtx.fillStyle = '#808080';
  mbCtx.fillRect(0, 0, 512, 512);

  // Subtle organic longitudinal fiber bundles (no harsh candy stripes)
  for (let i = 0; i < 96; i++) {
    const x = (i / 96) * 512;
    const tone = hash(i * 2.13);
    const r = Math.round(122 + tone * 44);
    const g = Math.round(44 + tone * 28);
    const b = Math.round(40 + tone * 22);
    mCtx.strokeStyle = `rgba(${r},${g},${b},0.48)`;
    mCtx.lineWidth = 2.5 + hash(i + 7) * 4.5;
    mCtx.beginPath();
    mCtx.moveTo(x, 0);
    for (let y = 0; y <= 512; y += 32) {
      const wave = Math.sin((y / 512) * Math.PI * 2 + i * 0.17) * 5;
      mCtx.lineTo(x + wave, y);
    }
    mCtx.stroke();

    const bv = Math.round(92 + tone * 88);
    mbCtx.strokeStyle = `rgba(${bv},${bv},${bv},0.55)`;
    mbCtx.lineWidth = 3.0;
    mbCtx.beginPath();
    mbCtx.moveTo(x, 0);
    for (let y = 0; y <= 512; y += 32) {
      const wave = Math.sin((y / 512) * Math.PI * 2 + i * 0.17) * 5;
      mbCtx.lineTo(x + wave, y);
    }
    mbCtx.stroke();
  }
  // Delicate silvery-cream fascia wisps & deep inter-fiber shadows
  for (let i = 0; i < 360; i++) {
    const x = hash(i * 4.7) * 512;
    const light = i % 7 === 0;
    mCtx.strokeStyle = light ? 'rgba(218,196,184,0.18)' : 'rgba(62,18,18,0.22)';
    mCtx.lineWidth = light ? 1.1 : 0.85;
    mCtx.beginPath();
    mCtx.moveTo(x, 0);
    mCtx.bezierCurveTo(x + 6, 170, x - 6, 340, x, 512);
    mCtx.stroke();

    mbCtx.strokeStyle = light ? 'rgba(188,188,188,0.28)' : 'rgba(54,54,54,0.32)';
    mbCtx.lineWidth = 1;
    mbCtx.beginPath();
    mbCtx.moveTo(x, 0);
    mbCtx.bezierCurveTo(x + 6, 170, x - 6, 340, x, 512);
    mbCtx.stroke();
  }
  // Note: vertexColors multiply on top of this white-balanced base map so tendon shading reads crisp!
  const muscleMap = reg(finalizeTex(mCol, true, 2, 2, maxAnisotropy));
  const muscleBump = reg(finalizeTex(mBmp, false, 2, 2, maxAnisotropy));

  // ── 3. Aged Medical Ivory Bone (warm cortical porosity) ──
  const [bCol, bCtx] = makeCanvas(256);
  const [bBmp, bbCtx] = makeCanvas(256);
  const bImg = bCtx.createImageData(256, 256);
  const bbImg = bbCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const n = fbm(x * 0.055, y * 0.035, 3);
      const grain = hash(x * 3.1 + y * 57.7) * 0.08;
      const t = Math.max(0, Math.min(1, n * 0.88 + grain));
      const idx = (y * 256 + x) * 4;
      bImg.data[idx] = Math.round(202 + t * 38);
      bImg.data[idx + 1] = Math.round(186 + t * 36);
      bImg.data[idx + 2] = Math.round(156 + t * 34);
      bImg.data[idx + 3] = 255;

      const bv = Math.round(92 + t * 90);
      bbImg.data[idx] = bv;
      bbImg.data[idx + 1] = bv;
      bbImg.data[idx + 2] = bv;
      bbImg.data[idx + 3] = 255;
    }
  }
  bCtx.putImageData(bImg, 0, 0);
  bbCtx.putImageData(bbImg, 0, 0);
  const boneMap = reg(finalizeTex(bCol, true, 1, 1, maxAnisotropy));
  const boneBump = reg(finalizeTex(bBmp, false, 1, 1, maxAnisotropy));

  // ── 4. Realistic Cerebral Cortex Gyri & Sulci (Brain) ──
  const [brCol, brCtx] = makeCanvas(512);
  const [brBmp, brbCtx] = makeCanvas(512);
  const brImg = brCtx.createImageData(512, 512);
  const brbImg = brbCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      // Domain-warped ridged noise creates ultra-convincing organic brain convolutions
      const wx = x * 0.032 + fbm(x * 0.018, y * 0.018, 2) * 3.8;
      const wy = y * 0.032 + fbm(x * 0.018 + 11, y * 0.018 + 7, 2) * 3.8;
      const ridge = 1 - Math.abs(fbm(wx, wy, 3) * 2 - 1);
      const gyrus = Math.pow(ridge, 1.6);
      const sulcus = Math.pow(1 - ridge, 2.2);
      const idx = (y * 512 + x) * 4;
      const r = Math.round(145 + gyrus * 78 - sulcus * 60);
      const g = Math.round(92 + gyrus * 72 - sulcus * 48);
      const b = Math.round(88 + gyrus * 66 - sulcus * 44);
      brImg.data[idx] = Math.max(0, Math.min(255, r));
      brImg.data[idx + 1] = Math.max(0, Math.min(255, g));
      brImg.data[idx + 2] = Math.max(0, Math.min(255, b));
      brImg.data[idx + 3] = 255;

      const bv = Math.round(Math.max(0, Math.min(255, 24 + gyrus * 225)));
      brbImg.data[idx] = bv;
      brbImg.data[idx + 1] = bv;
      brbImg.data[idx + 2] = bv;
      brbImg.data[idx + 3] = 255;
    }
  }
  brCtx.putImageData(brImg, 0, 0);
  brbCtx.putImageData(brbImg, 0, 0);
  // Subtle pial capillaries tucked along sulci
  for (let i = 0; i < 42; i++) {
    let x = hash(i * 9.3) * 512;
    let y = hash(i * 15.1) * 512;
    brCtx.strokeStyle = 'rgba(116,42,48,0.34)';
    brCtx.lineWidth = 1.2 + hash(i) * 1.1;
    brCtx.beginPath();
    brCtx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (hash(i * 23 + s) - 0.5) * 44;
      y += (hash(i * 31 + s) - 0.5) * 44;
      brCtx.lineTo(x, y);
    }
    brCtx.stroke();
  }
  const brainMap = reg(finalizeTex(brCol, true, 1, 1, maxAnisotropy));
  const brainBump = reg(finalizeTex(brBmp, false, 1, 1, maxAnisotropy));

  // ── 5. Myocardium & Epicardial Coronary Tree (Heart) ──
  const [hCol, hCtx] = makeCanvas(512);
  const [hBmp, hbCtx] = makeCanvas(512);
  const hGrad = hCtx.createLinearGradient(0, 0, 512, 512);
  hGrad.addColorStop(0, '#9a3634');
  hGrad.addColorStop(0.55, '#7e2628');
  hGrad.addColorStop(1, '#58191e');
  hCtx.fillStyle = hGrad;
  hCtx.fillRect(0, 0, 512, 512);
  hbCtx.fillStyle = '#808080';
  hbCtx.fillRect(0, 0, 512, 512);

  // Subtle epicardial fat deposits around coronary grooves
  for (let i = 0; i < 18; i++) {
    const x = hash(i * 12.1) * 512;
    const y = 70 + hash(i * 5.7) * 300;
    const rg = hCtx.createRadialGradient(x, y, 2, x, y, 26 + hash(i) * 28);
    rg.addColorStop(0, 'rgba(218,186,126,0.22)');
    rg.addColorStop(1, 'rgba(218,186,126,0)');
    hCtx.fillStyle = rg;
    hCtx.fillRect(x - 60, y - 60, 120, 120);
  }
  // Branching coronary arteries (dark crimson) & cardiac veins (muted slate-blue)
  for (let i = 0; i < 24; i++) {
    let x = hash(i * 6.3) * 512;
    let y = 20 + hash(i * 2.9) * 140;
    const isVein = i % 3 === 0;
    hCtx.strokeStyle = isVein ? 'rgba(56,74,118,0.58)' : 'rgba(68,12,20,0.68)';
    hCtx.lineWidth = 3.2 - (i % 3) * 0.6;
    hbCtx.strokeStyle = 'rgba(182,182,182,0.75)';
    hbCtx.lineWidth = 3.4;
    hCtx.beginPath();
    hbCtx.beginPath();
    hCtx.moveTo(x, y);
    hbCtx.moveTo(x, y);
    for (let s = 0; s < 6; s++) {
      x += (hash(i * 17 + s * 3.1) - 0.45) * 42;
      y += 45 + hash(i * 11 + s) * 28;
      hCtx.lineTo(x, y);
      hbCtx.lineTo(x, y);
    }
    hCtx.stroke();
    hbCtx.stroke();
  }
  const heartMap = reg(finalizeTex(hCol, true, 1, 1, maxAnisotropy));
  const heartBump = reg(finalizeTex(hBmp, false, 1, 1, maxAnisotropy));

  // ── 6. Pulmonary Alveolar Lobules (Muted dusty rose-mauve marbling) ──
  const [lCol, lCtx] = makeCanvas(512);
  const lImg = lCtx.createImageData(512, 512);
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const n = fbm(x * 0.045, y * 0.045, 3);
      const cell = Math.abs(Math.sin(x * 0.14 + n * 4) * Math.cos(y * 0.14 + n * 4));
      const idx = (y * 512 + x) * 4;
      lImg.data[idx] = Math.round(166 + n * 38 - cell * 24);
      lImg.data[idx + 1] = Math.round(112 + n * 34 - cell * 26);
      lImg.data[idx + 2] = Math.round(114 + n * 32 - cell * 22);
      lImg.data[idx + 3] = 255;
    }
  }
  lCtx.putImageData(lImg, 0, 0);
  const lungMap = reg(finalizeTex(lCol, true, 2, 2, maxAnisotropy));

  // ── 7. Hepatic Lobules (Deep mahogany-chestnut liver parenchyma) ──
  const [lvCol, lvCtx] = makeCanvas(256);
  const lvImg = lvCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const n = fbm(x * 0.08, y * 0.08, 3);
      const idx = (y * 256 + x) * 4;
      lvImg.data[idx] = Math.round(88 + n * 44);
      lvImg.data[idx + 1] = Math.round(34 + n * 24);
      lvImg.data[idx + 2] = Math.round(30 + n * 20);
      lvImg.data[idx + 3] = 255;
    }
  }
  lvCtx.putImageData(lvImg, 0, 0);
  const liverMap = reg(finalizeTex(lvCol, true, 1, 1, maxAnisotropy));

  // ── 8. Serosal Vascularized Gut Tissue (natural desaturated terracotta-rose) ──
  const [gCol, gCtx] = makeCanvas(256);
  const gImg = gCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const n = fbm(x * 0.06, y * 0.06, 3);
      const crease = Math.sin(y * 0.16 + n * 2.5) * 0.5 + 0.5;
      const idx = (y * 256 + x) * 4;
      gImg.data[idx] = Math.round(160 + n * 38 + crease * 16);
      gImg.data[idx + 1] = Math.round(104 + n * 30 + crease * 12);
      gImg.data[idx + 2] = Math.round(98 + n * 26 + crease * 10);
      gImg.data[idx + 3] = 255;
    }
  }
  gCtx.putImageData(gImg, 0, 0);
  for (let i = 0; i < 36; i++) {
    gCtx.strokeStyle = 'rgba(116,44,44,0.28)';
    gCtx.lineWidth = 1.0;
    const x = hash(i * 4.4) * 256;
    gCtx.beginPath();
    gCtx.moveTo(x, 0);
    gCtx.bezierCurveTo(x + 14, 90, x - 14, 170, x + 6, 256);
    gCtx.stroke();
  }
  const gutMap = reg(finalizeTex(gCol, true, 3, 2, maxAnisotropy));

  // ── 9. Realistic Human Iris (radial stromal fibers + limbal ring + dark pupil) ──
  const [irCol, irCtx] = makeCanvas(256);
  irCtx.fillStyle = '#0e1316';
  irCtx.fillRect(0, 0, 256, 256);
  const irGrad = irCtx.createRadialGradient(128, 128, 22, 128, 128, 126);
  irGrad.addColorStop(0, '#07080a');
  irGrad.addColorStop(0.28, '#07080a');
  irGrad.addColorStop(0.32, '#7d6844');
  irGrad.addColorStop(0.55, '#466a73');
  irGrad.addColorStop(0.86, '#2b4752');
  irGrad.addColorStop(0.95, '#142026');
  irGrad.addColorStop(1, '#101416');
  irCtx.fillStyle = irGrad;
  irCtx.beginPath();
  irCtx.arc(128, 128, 126, 0, Math.PI * 2);
  irCtx.fill();
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    irCtx.strokeStyle = i % 2 === 0 ? 'rgba(182,214,220,0.22)' : 'rgba(20,34,42,0.34)';
    irCtx.lineWidth = 1.6;
    irCtx.beginPath();
    irCtx.moveTo(128 + Math.cos(a) * 40, 128 + Math.sin(a) * 40);
    irCtx.lineTo(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114);
    irCtx.stroke();
  }
  const irisMap = reg(finalizeTex(irCol, true, 1, 1, maxAnisotropy));

  return {
    skinBump,
    muscleMap,
    muscleBump,
    boneMap,
    boneBump,
    brainMap,
    brainBump,
    heartMap,
    heartBump,
    lungMap,
    liverMap,
    gutMap,
    irisMap,
    dispose: () => created.forEach((t) => t.dispose()),
  };
}
