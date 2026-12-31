import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type AnatomySex = 'male' | 'female';

// Module-level binary cache so switching Male ↔ Female never re-fetches GLBs from disk/network
const glbBufferCache = new Map<string, Promise<ArrayBuffer>>();

function fetchGlbBuffer(url: string, onProgress?: (fraction: number) => void): Promise<ArrayBuffer> {
  const cached = glbBufferCache.get(url);
  if (cached) {
    onProgress?.(1);
    return cached;
  }
  const p = fetch(url)
    .then(async (res) => {
      if (!res.ok) throw new Error(`Failed loading ${url} (${res.status})`);
      const total = Number(res.headers.get('content-length') || 0);
      if (!total || !res.body) {
        const buf = await res.arrayBuffer();
        onProgress?.(1);
        return buf;
      }
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          onProgress?.(Math.min(1, loaded / total));
        }
      }
      const merged = new Uint8Array(loaded);
      let offset = 0;
      for (const ch of chunks) {
        merged.set(ch, offset);
        offset += ch.byteLength;
      }
      return merged.buffer;
    })
    .catch((err) => {
      glbBufferCache.delete(url);
      throw err;
    });
  glbBufferCache.set(url, p);
  return p;
}

export interface AnatomyOrganRecord {
  id: string;
  group: THREE.Group;
  materials: THREE.MeshStandardMaterial[];
  anchorPos: THREE.Vector3;
}

export interface RealAnatomyRig {
  sex: AnatomySex;
  skinGroup: THREE.Group;
  skeletonGroup: THREE.Group;
  vesselsGroup: THREE.Group;
  organsGroup: THREE.Group;
  earsGroup: THREE.Group;
  mammaryGroup: THREE.Group | null;
  heartPivot: THREE.Group;
  lungsPivot: THREE.Group;
  eyesGroup: THREE.Group;
  skinMaterials: THREE.MeshStandardMaterial[];
  skinShellMaterial: THREE.MeshStandardMaterial;
  skinMeshes: THREE.Mesh[];
  boneMaterials: THREE.MeshStandardMaterial[];
  cartilageMaterials: THREE.MeshStandardMaterial[];
  vesselMaterials: THREE.MeshStandardMaterial[];
  earMaterials: THREE.MeshStandardMaterial[];
  organRecords: AnatomyOrganRecord[];
  anchorMap: Map<string, THREE.Vector3>;
  interactiveMeshes: THREE.Object3D[];
  heartCenter: THREE.Vector3;
  lungsCenter: THREE.Vector3;
  floorY: number;
  boneCount: number;
  dispose: () => void;
}

// Single-registration contract matching BodyParts3D measured skin bounds
const RAW_SKIN_MIN = new THREE.Vector3(-1.33905, -3.534865, -0.187946);
const RAW_SKIN_MAX = new THREE.Vector3(1.33396, 3.18329, 0.971386);
const RAW_HEIGHT = RAW_SKIN_MAX.y - RAW_SKIN_MIN.y; // 6.718155
const TARGET_HEIGHT = 3.18;
const WORLD_SCALE = TARGET_HEIGHT / RAW_HEIGHT; // ~0.47334
const RAW_CENTER_X = (RAW_SKIN_MIN.x + RAW_SKIN_MAX.x) * 0.5;
const RAW_CENTER_Y = (RAW_SKIN_MIN.y + RAW_SKIN_MAX.y) * 0.5;
const RAW_CENTER_Z = (RAW_SKIN_MIN.z + RAW_SKIN_MAX.z) * 0.5;
const RIGHT_SUFFIX = /\.r\.?$/i;

function bpToWorld(x: number, y: number, z: number): THREE.Vector3 {
  return new THREE.Vector3(
    (x - RAW_CENTER_X) * WORLD_SCALE,
    (y - RAW_CENTER_Y) * WORLD_SCALE,
    (z - RAW_CENTER_Z) * WORLD_SCALE
  );
}

function getGlbNodeName(gltf: { parser: any }, mesh: THREE.Object3D): string {
  const assoc = gltf.parser?.associations?.get?.(mesh);
  const idx = assoc?.nodes;
  if (idx != null && gltf.parser?.json?.nodes?.[idx]?.name) {
    return String(gltf.parser.json.nodes[idx].name);
  }
  return mesh.name || '';
}

function isRightSideBone(name: string): boolean {
  return RIGHT_SUFFIX.test(name.trim());
}

function mirroredBoneName(name: string): string {
  return isRightSideBone(name) ? name.trim().replace(RIGHT_SUFFIX, '.l') : name;
}

function makeTube(
  points: THREE.Vector3[],
  radiusStart: number,
  radiusEnd: number,
  mat: THREE.Material,
  tubularSegments = 20,
  radialSegments = 10,
  organId?: string
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(points);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();
  const ringVerts = radialSegments + 1;
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const r = THREE.MathUtils.lerp(radiusStart, radiusEnd, t);
    curve.getPointAt(t, center);
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(r).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  if (organId) mesh.userData.organId = organId;
  return mesh;
}

function boxCenter(obj: THREE.Object3D): THREE.Vector3 {
  const b = new THREE.Box3().setFromObject(obj);
  return b.isEmpty() ? new THREE.Vector3() : b.getCenter(new THREE.Vector3());
}

function makeGyralTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c89b94';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(110, 52, 54, 0.55)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 42; i++) {
    const sx = (i * 67) % 256;
    const sy = (i * 43) % 256;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(
      sx + Math.sin(i * 1.7) * 32,
      sy + Math.cos(i * 1.3) * 28,
      sx + Math.sin(i * 2.3) * 44,
      sy + Math.cos(i * 0.9) * 38
    );
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(235, 198, 190, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const sx = (i * 73 + 12) % 256;
    const sy = (i * 53 + 9) % 256;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(
      sx + Math.cos(i * 1.9) * 24,
      sy + Math.sin(i * 1.2) * 22,
      sx + Math.cos(i * 2.1) * 36,
      sy + Math.sin(i * 1.6) * 30
    );
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Paired outer + middle + inner Ear models: a solid sculpted skin-toned
 * auricle (pinna shell, helix rim, antihelix, concha, tragus, antitragus, lobe)
 * with short inner-ear canals, drum, cochlea and semicircular canals that stay
 * tucked inside the skull next to the temporal bones.
 */
function buildDetailedEar(
  sideSign: 1 | -1,
  earMatOuter: THREE.MeshStandardMaterial,
  earMatInner: THREE.MeshStandardMaterial,
  earMatCanal: THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();
  g.name = sideSign > 0 ? 'ear_left' : 'ear_right';

  const EAR_H = 0.062;
  const EAR_W = 0.034;
  const rimNarrow = (yn: number) => 1 - 0.38 * Math.pow(Math.abs(yn), 1.5);
  // Posterior edge (z below centre) stands further off the skull
  const flare = (z: number) => (-0.003 - z) * 0.28;

  // Solid sculpted pinna shell
  const pinnaGeo = new THREE.SphereGeometry(1, 26, 20);
  {
    const pos = pinnaGeo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const vy = v.y;
      const z = -0.003 + v.z * EAR_W * 0.5 * rimNarrow(vy);
      const x = sideSign * (0.0035 + v.x * 0.0023 + flare(z));
      pos.setXYZ(i, x, vy * EAR_H * 0.5 - 0.002, z);
    }
    pinnaGeo.computeVertexNormals();
  }
  const pinna = new THREE.Mesh(pinnaGeo, earMatOuter);
  pinna.userData.organId = 'ears';
  g.add(pinna);

  // Helix rim (front-top around the back to the lower lobe)
  const helixPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const a = THREE.MathUtils.lerp(-0.7, 2.95, t);
    const yn = Math.cos(a);
    const zn = -Math.sin(a);
    const z = -0.003 + zn * EAR_W * 0.5 * rimNarrow(yn);
    helixPts.push(new THREE.Vector3(sideSign * (0.0052 + flare(z)), yn * EAR_H * 0.5 - 0.002, z));
  }
  g.add(makeTube(helixPts, 0.0028, 0.0022, earMatOuter, 22, 8, 'ears'));

  // Antihelix ridge (inner parallel fold)
  const antiPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const a = THREE.MathUtils.lerp(-0.35, 2.35, t);
    const yn = Math.cos(a) * 0.66 - 0.02;
    const zn = -Math.sin(a) * 0.62;
    const z = 0.001 + zn * EAR_W * 0.5 * rimNarrow(yn);
    antiPts.push(new THREE.Vector3(sideSign * (0.0058 + flare(z)), yn * EAR_H * 0.5 - 0.002, z));
  }
  g.add(makeTube(antiPts, 0.002, 0.0016, earMatOuter, 16, 7, 'ears'));

  // Concha bowl (darker recessed oval)
  const concha = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), earMatInner);
  concha.scale.set(0.0016, 0.0125, 0.0072);
  concha.position.set(sideSign * 0.0056, -0.006, 0.0045);
  concha.userData.organId = 'ears';
  g.add(concha);

  // Tragus + antitragus + lobe
  const tragus = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), earMatOuter);
  tragus.scale.set(0.0022, 0.0052, 0.0032);
  tragus.position.set(sideSign * 0.0066, -0.005, 0.0152);
  tragus.userData.organId = 'ears';
  g.add(tragus);

  const antitragus = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), earMatOuter);
  antitragus.scale.set(0.002, 0.0034, 0.0028);
  antitragus.position.set(sideSign * 0.0064, -0.0165, 0.0105);
  antitragus.userData.organId = 'ears';
  g.add(antitragus);

  const lobe = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 12), earMatOuter);
  lobe.scale.set(0.0032, 0.0074, 0.0072);
  lobe.position.set(sideSign * 0.0052, -0.0305, -0.0005);
  lobe.userData.organId = 'ears';
  g.add(lobe);

  // Short ear canal into the temporal bone, drum, cochlea and canals
  const canalPts = [
    new THREE.Vector3(sideSign * 0.004, -0.005, 0.003),
    new THREE.Vector3(-sideSign * 0.006, -0.005, 0.002),
    new THREE.Vector3(-sideSign * 0.019, -0.004, 0.001),
  ];
  g.add(makeTube(canalPts, 0.0042, 0.0036, earMatCanal, 10, 8, 'ears'));

  const eardrum = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.0014, 12), earMatInner);
  eardrum.rotation.z = Math.PI * 0.46 * sideSign;
  eardrum.position.set(-sideSign * 0.0205, -0.004, 0.001);
  eardrum.userData.organId = 'ears';
  g.add(eardrum);

  const cochleaPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const ang = t * Math.PI * 4;
    const rad = THREE.MathUtils.lerp(0.0055, 0.0012, t);
    cochleaPts.push(
      new THREE.Vector3(
        -sideSign * (0.027 + t * 0.0045),
        -0.005 + Math.sin(ang) * rad,
        0.004 + Math.cos(ang) * rad
      )
    );
  }
  g.add(makeTube(cochleaPts, 0.0016, 0.0008, earMatInner, 24, 7, 'ears'));

  const semiOffsets: [number, number, number][] = [
    [0.9, 0.5, 0],
    [0, 0.4, Math.PI * 0.5],
    [Math.PI * 0.5, 0, 0.3],
  ];
  semiOffsets.forEach(([rx, ry, rz]) => {
    const torus = new THREE.Mesh(new THREE.TorusGeometry(0.0038, 0.0008, 6, 14, Math.PI * 1.4), earMatInner);
    torus.position.set(-sideSign * 0.0325, -0.002, 0.004);
    torus.rotation.set(rx, ry, rz);
    torus.userData.organId = 'ears';
    g.add(torus);
  });

  g.add(
    makeTube(
      [
        new THREE.Vector3(-sideSign * 0.033, -0.002, 0.003),
        new THREE.Vector3(-sideSign * 0.043, -0.003, 0.002),
      ],
      0.0012,
      0.001,
      earMatInner,
      8,
      6,
      'ears'
    )
  );

  return g;
}

/**
 * Tightly sculpted left & right cerebral hemispheres fitting snugly inside
 * the scanned skull cranial vault right above the real BodyParts3D brainstem & cerebellum.
 */
function buildCerebrum(
  cortexMat: THREE.MeshStandardMaterial,
  skullBounds: THREE.Box3
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'cerebrum_hemispheres';

  const skullCenter = skullBounds.getCenter(new THREE.Vector3());
  const skullSize = skullBounds.getSize(new THREE.Vector3());
  const rx = Math.max(0.068, skullSize.x * 0.44);
  const ry = Math.max(0.062, skullSize.y * 0.28);
  const rz = Math.max(0.098, skullSize.z * 0.42);

  ([-1, 1] as const).forEach((side) => {
    const geo = new THREE.SphereGeometry(1, 28, 20);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (v.x * side < 0) v.x *= 0.16;
      const crownFlatten = v.y > 0.35 ? 1 - (v.y - 0.35) * 0.18 : 1;
      const temporalBump = Math.exp(-Math.pow(v.y + 0.22, 2) * 4.5) * Math.exp(-Math.pow(v.z - 0.05, 2) * 2.8);
      v.x += side * temporalBump * 0.1;
      const fold =
        Math.sin(v.x * 13.5 + v.z * 7.2) *
        Math.cos(v.y * 11.5 - v.z * 6.5) *
        0.044 +
        Math.sin(v.y * 18.0 + v.x * 10.5) * 0.018;
      v.multiplyScalar(1 + fold);
      v.set(v.x * rx * 0.78, v.y * ry * crownFlatten, v.z * rz);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const hemi = new THREE.Mesh(geo, cortexMat);
    hemi.position.set(
      skullCenter.x + side * rx * 0.24,
      skullCenter.y + ry * 0.34,
      skullCenter.z + rz * 0.02
    );
    hemi.userData.organId = 'brain';
    g.add(hemi);
  });

  return g;
}

export async function loadRealAnatomyRig(
  sex: AnatomySex = 'male',
  onProgress?: (fraction: number) => void
): Promise<RealAnatomyRig> {
  const isFemale = sex === 'female';
  const draco = new DRACOLoader().setDecoderPath('/draco/');
  draco.preload();
  const loader = new GLTFLoader().setDRACOLoader(draco);

  const loadWithFallback = async (url: string, progKey?: (f: number) => void) => {
    const buf = await fetchGlbBuffer(url, progKey);
    // Pass a lightweight slice copy so GLTF/Draco workers can transfer without mutating the cached buffer
    const copy = buf.slice(0);
    return new Promise<any>((resolve, reject) => {
      loader.parse(copy, '', resolve, reject);
    });
  };

  const progress = { skin: 0, organs: 0, skel: 0, sexAssets: 0 };
  const report = () => {
    onProgress?.(progress.skin * 0.15 + progress.organs * 0.2 + progress.skel * 0.5 + progress.sexAssets * 0.15);
  };

  let skinGltf: any;
  let organsGltf: any;
  let skelGltf: any;
  let maleProstateGltf: any = null;
  let femaleUterusGltf: any = null;
  let femaleOvaryLGltf: any = null;
  let femaleOvaryRGltf: any = null;
  let femaleTubeLGltf: any = null;
  let femaleTubeRGltf: any = null;
  let femaleBladderGltf: any = null;
  let femaleMammaryLGltf: any = null;

  try {
    const baseTasks: Promise<any>[] = [
      loadWithFallback(isFemale ? '/models/female/skin-female.glb' : '/models/anatomy-skin.glb', (f) => {
        progress.skin = f;
        report();
      }),
      loadWithFallback('/models/anatomy-organs.glb', (f) => {
        progress.organs = f;
        report();
      }),
      loadWithFallback('/models/overview-skeleton.glb', (f) => {
        progress.skel = f;
        report();
      }),
    ];

    if (isFemale) {
      const femaleTasks = Promise.all([
        loadWithFallback('/models/female/uterus.glb'),
        loadWithFallback('/models/female/ovary-l.glb'),
        loadWithFallback('/models/female/ovary-r.glb'),
        loadWithFallback('/models/female/tube-l.glb'),
        loadWithFallback('/models/female/tube-r.glb'),
        loadWithFallback('/models/female/bladder.glb'),
        loadWithFallback('/models/female/mammary-l.glb').catch(() => null),
      ]).then((res) => {
        progress.sexAssets = 1;
        report();
        return res;
      });
      const [s, o, sk, fAssets] = await Promise.all([...baseTasks, femaleTasks]);
      skinGltf = s;
      organsGltf = o;
      skelGltf = sk;
      [femaleUterusGltf, femaleOvaryLGltf, femaleOvaryRGltf, femaleTubeLGltf, femaleTubeRGltf, femaleBladderGltf, femaleMammaryLGltf] = fAssets;
    } else {
      const prostateTask = loadWithFallback('/models/male/prostate.glb')
        .catch(() => null)
        .then((res) => {
          progress.sexAssets = 1;
          report();
          return res;
        });
      const [s, o, sk, pr] = await Promise.all([...baseTasks, prostateTask]);
      skinGltf = s;
      organsGltf = o;
      skelGltf = sk;
      maleProstateGltf = pr;
    }
  } finally {
    draco.dispose();
  }

  onProgress?.(1);

  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(d: T): T => {
    disposables.push(d);
    return d;
  };

  const interactiveMeshes: THREE.Object3D[] = [];
  const organRecords: AnatomyOrganRecord[] = [];
  const anchorMap = new Map<string, THREE.Vector3>();

  // ─── 1. Real Scanned Skin Layer (BodyParts3D Male OR NIH Visible Human Female) ───
  const skinGroup = new THREE.Group();
  skinGroup.name = isFemale ? 'female_skin_layer' : 'male_skin_layer';

  const skinInner = skinGltf.scene as THREE.Group;
  if (isFemale) {
    // Normalize real NIH Visible Human Female skin cleanly to exact Omni height centered at origin
    skinInner.updateMatrixWorld(true);
    const fBox = new THREE.Box3().setFromObject(skinInner);
    const fSize = fBox.getSize(new THREE.Vector3());
    const fCenter = fBox.getCenter(new THREE.Vector3());
    const fScale = (TARGET_HEIGHT * 0.99) / Math.max(0.1, fSize.y);
    skinInner.scale.setScalar(fScale);
    skinInner.position.set(
      -fCenter.x * fScale,
      -fCenter.y * fScale,
      -fCenter.z * fScale
    );
  } else {
    skinInner.scale.setScalar(WORLD_SCALE);
    skinInner.position.set(
      -RAW_CENTER_X * WORLD_SCALE,
      -RAW_CENTER_Y * WORLD_SCALE,
      -RAW_CENTER_Z * WORLD_SCALE
    );
  }

  const skinMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isFemale ? '#ae7d66' : '#a47158'),
      roughness: 0.76,
      metalness: 0,
      envMapIntensity: 0.24,
      side: THREE.DoubleSide,
    })
  );
  const skinShellMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(isFemale ? '#8aa2b8' : '#7f9db3'),
      roughness: 0.45,
      metalness: 0.0,
      envMapIntensity: 0.3,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.FrontSide,
    })
  );

  const skinMeshes: THREE.Mesh[] = [];
  skinInner.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
      track(m.geometry);
      m.material = skinMat;
      m.userData.organId = 'skin';
      skinMeshes.push(m);
      interactiveMeshes.push(m);
    }
  });
  skinGroup.add(skinInner);
  skinGroup.updateMatrixWorld(true);
  const measuredSkinWorldBox = new THREE.Box3().setFromObject(skinGroup);
  const floorY = measuredSkinWorldBox.min.y;
  const activeHeight = measuredSkinWorldBox.max.y - measuredSkinWorldBox.min.y;

  // ─── 2. Real Anatomist-Reviewed Skeleton (Open3Dmodel CC BY-SA 4.0) ───
  // For Female: apply gentle authentic anatomical dimorphism (narrower shoulders/ribcage, slightly wider pelvis)
  const skeletonGroup = new THREE.Group();
  skeletonGroup.name = 'skeleton_layer';

  const skelSource = skelGltf.scene as THREE.Group;
  skelSource.updateMatrixWorld(true);

  const boneMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c8bfa8'),
      roughness: 0.74,
      metalness: 0,
      envMapIntensity: 0.28,
    })
  );
  const boneMirroredMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c8bfa8'),
      roughness: 0.74,
      metalness: 0,
      envMapIntensity: 0.28,
      side: THREE.DoubleSide,
    })
  );
  const cartilageMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8ea2b3'),
      roughness: 0.58,
      metalness: 0,
      envMapIntensity: 0.28,
      transparent: true,
      opacity: 0.82,
    })
  );
  const teethMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e4dfd2'),
      roughness: 0.26,
      metalness: 0,
      envMapIntensity: 0.42,
    })
  );

  const originals: { mesh: THREE.Mesh; name: string }[] = [];
  skelSource.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) {
      const m = node as THREE.Mesh;
      originals.push({ mesh: m, name: getGlbNodeName(skelGltf, m) });
    }
  });

  const mirroredGroup = new THREE.Group();
  mirroredGroup.name = 'skeleton_left_mirrored';
  let boneCount = 0;

  let temporalRightRef: THREE.Mesh | null = null;
  let temporalLeftRef: THREE.Mesh | null = null;
  const cranialBones: THREE.Object3D[] = [];
  const pelvisBones: THREE.Object3D[] = [];

  const classifyBone = (name: string): { organId: string; isCart: boolean; isTeeth: boolean } => {
    const isCart = /costal cart/i.test(name);
    const isTeeth = /(tooth|molar|incisor|canine|premolar)/i.test(name);
    const isEarBone = /temporal bone/i.test(name);
    return {
      organId: isTeeth ? 'teeth' : isEarBone ? 'ears' : 'bones',
      isCart,
      isTeeth,
    };
  };

  originals.forEach(({ mesh, name }) => {
    track(mesh.geometry);
    mesh.name = name;
    const { organId, isCart, isTeeth } = classifyBone(name);
    mesh.material = isTeeth ? teethMat : isCart ? cartilageMat : boneMat;
    mesh.userData.organId = organId;
    interactiveMeshes.push(mesh);
    boneCount++;

    if (/frontal|parietal|occipital|temporal|sphenoid/i.test(name)) cranialBones.push(mesh);
    if (/hip bone|sacrum|coccyx/i.test(name)) pelvisBones.push(mesh);
    if (/temporal bone\.r/i.test(name)) temporalRightRef = mesh;

    if (isRightSideBone(name)) {
      const clone = mesh.clone();
      clone.name = mirroredBoneName(name);
      clone.geometry = mesh.geometry;
      clone.material = isTeeth ? teethMat : isCart ? cartilageMat : boneMirroredMat;
      mesh.updateWorldMatrix(true, false);
      clone.matrix.copy(mesh.matrixWorld);
      clone.matrix.premultiply(new THREE.Matrix4().makeScale(-1, 1, 1));
      clone.matrix.decompose(clone.position, clone.quaternion, clone.scale);
      clone.userData.organId = organId;
      interactiveMeshes.push(clone);
      mirroredGroup.add(clone);
      boneCount++;

      if (/frontal|parietal|occipital|temporal|sphenoid/i.test(clone.name)) cranialBones.push(clone);
      if (/hip bone|sacrum|coccyx/i.test(clone.name)) pelvisBones.push(clone);
      if (/temporal bone\.l/i.test(clone.name)) temporalLeftRef = clone;
    }
  });

  // Gentle female skeletal dimorphism: subtly widen pelvic hip bones and rotate arms outward to match real NIH female A-pose
  const isArmBone = (name: string) =>
    !/of foot|toe|calcaneus|talus|cuboid|navicular|cuneiform|metatarsal|tibia|fibula|femur|patella/i.test(name) &&
    /(humerus|radius|ulna|scaphoid|lunate|triquetrum|pisiform|trapezium|trapezoid|capitate|hamate|metacarpal|phalanx|sesamoid_bones_of_hand)/i.test(name);

  if (isFemale) {
    pelvisBones.forEach((b) => {
      if (/hip bone/i.test(b.name)) {
        b.scale.x *= 1.13;
      }
    });
  }

  const skelInner = new THREE.Group();
  skelInner.add(skelSource, mirroredGroup);
  skelInner.updateMatrixWorld(true);
  const rawSkelBox = new THREE.Box3().setFromObject(skelInner);
  const skelHeight = Math.max(0.1, rawSkelBox.max.y - rawSkelBox.min.y);
  const skelScale = activeHeight / skelHeight;
  const rawSkelCenter = rawSkelBox.getCenter(new THREE.Vector3());

  // Slightly narrower shoulder/thorax framing on female silhouette
  skelInner.scale.set(isFemale ? skelScale * 0.93 : skelScale, skelScale, isFemale ? skelScale * 0.95 : skelScale);
  skelInner.position.set(
    -rawSkelCenter.x * skelScale * (isFemale ? 0.93 : 1),
    floorY - rawSkelBox.min.y * skelScale,
    -rawSkelCenter.z * skelScale * (isFemale ? 0.95 : 1) + (isFemale ? 0.012 : 0.005)
  );
  skeletonGroup.add(skelInner);
  skeletonGroup.updateMatrixWorld(true);

  // Pivot female upper-limb bones outward around each glenohumeral shoulder joint to match real NIH female skin arms!
  if (isFemale) {
    const rightArmMeshes: THREE.Mesh[] = [];
    const leftArmMeshes: THREE.Mesh[] = [];
    const rHumBox = new THREE.Box3();
    const lHumBox = new THREE.Box3();
    skelInner.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && isArmBone(obj.name)) {
        const m = obj as THREE.Mesh;
        if (isRightSideBone(m.name)) {
          rightArmMeshes.push(m);
          if (/humerus/i.test(m.name)) rHumBox.expandByObject(m);
        } else {
          leftArmMeshes.push(m);
          if (/humerus/i.test(m.name)) lHumBox.expandByObject(m);
        }
      }
    });

    const mountArmPivot = (meshes: THREE.Mesh[], humBox: THREE.Box3, sign: 1 | -1) => {
      if (meshes.length === 0 || humBox.isEmpty()) return;
      const shoulder = new THREE.Vector3(
        sign > 0 ? humBox.min.x + 0.032 : humBox.max.x - 0.032,
        humBox.max.y - 0.035,
        humBox.getCenter(new THREE.Vector3()).z
      );
      const pivot = new THREE.Group();
      pivot.position.copy(shoulder);
      skeletonGroup.add(pivot);
      meshes.forEach((m) => {
        m.updateMatrixWorld(true);
        pivot.attach(m);
      });
      pivot.rotation.z = sign * 0.255; // ~14.6° outward abduction matching NIH Visible Human Female skin arms!
    };

    mountArmPivot(rightArmMeshes, rHumBox, -1);
    mountArmPivot(leftArmMeshes, lHumBox, 1);
    skeletonGroup.updateMatrixWorld(true);
  }

  const skullWorldBox = new THREE.Box3();
  cranialBones.forEach((b) => skullWorldBox.expandByObject(b));
  if (skullWorldBox.isEmpty()) {
    skullWorldBox.set(new THREE.Vector3(-0.15, 1.24, -0.14), new THREE.Vector3(0.15, 1.56, 0.14));
  }
  const skullCenter = skullWorldBox.getCenter(new THREE.Vector3());
  const skullSize = skullWorldBox.getSize(new THREE.Vector3());

  const pelvisWorldBox = new THREE.Box3();
  pelvisBones.forEach((b) => pelvisWorldBox.expandByObject(b));
  const pelvisCenter = pelvisWorldBox.isEmpty()
    ? new THREE.Vector3(0, -0.05, 0)
    : pelvisWorldBox.getCenter(new THREE.Vector3());

  const earPosRight = new THREE.Vector3();
  const earPosLeft = new THREE.Vector3();
  if (temporalRightRef) {
    const rb = new THREE.Box3().setFromObject(temporalRightRef);
    earPosRight.set(rb.min.x - 0.004, rb.getCenter(new THREE.Vector3()).y + 0.012, rb.getCenter(new THREE.Vector3()).z - 0.008);
  } else {
    earPosRight.set(skullWorldBox.min.x - 0.004, skullCenter.y - skullSize.y * 0.12, skullCenter.z);
  }
  if (temporalLeftRef) {
    const lb = new THREE.Box3().setFromObject(temporalLeftRef);
    earPosLeft.set(lb.max.x + 0.004, lb.getCenter(new THREE.Vector3()).y + 0.012, lb.getCenter(new THREE.Vector3()).z - 0.008);
  } else {
    earPosLeft.set(skullWorldBox.max.x + 0.004, skullCenter.y - skullSize.y * 0.12, skullCenter.z);
  }

  // Batch all static skeleton bones by (material, organId) into ~6 draw calls (100% of every bone kept intact!)
  {
    skeletonGroup.updateMatrixWorld(true);
    const invSkelWorld = skeletonGroup.matrixWorld.clone().invert();
    const matList = [boneMat, boneMirroredMat, cartilageMat, teethMat];
    const buckets = new Map<string, { mat: THREE.MeshStandardMaterial; organId: string; geos: THREE.BufferGeometry[] }>();
    const rawSkelMeshes: THREE.Mesh[] = [];
    skeletonGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) rawSkelMeshes.push(obj as THREE.Mesh);
    });
    const relMatrix = new THREE.Matrix4();
    for (const m of rawSkelMeshes) {
      const mat = m.material as THREE.MeshStandardMaterial;
      const matIdx = matList.indexOf(mat);
      if (matIdx < 0) continue;
      const organId = String(m.userData.organId || 'bones');
      const key = `${matIdx}:${organId}`;
      let b = buckets.get(key);
      if (!b) {
        b = { mat, organId, geos: [] };
        buckets.set(key, b);
      }
      let g = m.geometry.clone();
      relMatrix.multiplyMatrices(invSkelWorld, m.matrixWorld);
      g.applyMatrix4(relMatrix);
      if (g.index) {
        const nonIdx = g.toNonIndexed();
        g.dispose();
        g = nonIdx;
      }
      if (!g.getAttribute('normal')) g.computeVertexNormals();
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal') g.deleteAttribute(attr);
      }
      b.geos.push(g);
    }

    if (buckets.size > 0) {
      const batchedGroup = new THREE.Group();
      batchedGroup.name = 'skeleton_batched';
      const newInteractive: THREE.Object3D[] = [];
      buckets.forEach((b) => {
        if (b.geos.length === 0) return;
        const merged = mergeGeometries(b.geos, false);
        b.geos.forEach((g) => g.dispose());
        if (!merged) return;
        track(merged);
        const mesh = new THREE.Mesh(merged, b.mat);
        mesh.userData.organId = b.organId;
        batchedGroup.add(mesh);
        newInteractive.push(mesh);
      });
      if (batchedGroup.children.length > 0) {
        // Remove unbatched bone meshes from interactiveMeshes and skeletonGroup
        const oldSet = new Set<THREE.Object3D>(rawSkelMeshes);
        for (let i = interactiveMeshes.length - 1; i >= 0; i--) {
          if (oldSet.has(interactiveMeshes[i])) interactiveMeshes.splice(i, 1);
        }
        skeletonGroup.clear();
        skeletonGroup.add(batchedGroup);
        interactiveMeshes.push(...newInteractive);
      }
    }
  }

  // ─── 3. Real Scanned CT/MRI Organs (BodyParts3D CC BY-SA 2.1 JP) ───
  const organsGroup = new THREE.Group();
  organsGroup.name = 'internal_organs_layer';

  const organScaleXZ = isFemale ? 0.91 : 1.0;
  const organsInner = organsGltf.scene as THREE.Group;
  organsInner.scale.set(WORLD_SCALE * organScaleXZ, WORLD_SCALE * (isFemale ? 0.985 : 1.0), WORLD_SCALE * organScaleXZ);
  organsInner.position.set(
    -RAW_CENTER_X * WORLD_SCALE * organScaleXZ,
    -RAW_CENTER_Y * WORLD_SCALE * (isFemale ? 0.985 : 1.0) + (isFemale ? 0.025 : 0),
    -RAW_CENTER_Z * WORLD_SCALE * organScaleXZ + (isFemale ? 0.028 : 0)
  );
  organsInner.updateMatrixWorld(true);

  const gyralTex = track(makeGyralTexture());
  const makeOrganMat = (hex: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
    track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(hex),
        roughness: opts.roughness ?? 0.5,
        metalness: 0,
        envMapIntensity: opts.envMapIntensity ?? 0.34,
        side: THREE.DoubleSide,
        ...opts,
      })
    );

  const brainMat = makeOrganMat('#b87972', { map: gyralTex, roughness: 0.64 });
  const heartMat = makeOrganMat('#941c25', { roughness: 0.3, envMapIntensity: 0.44 });
  const lungsMat = makeOrganMat('#9a4850', { roughness: 0.56, envMapIntensity: 0.2, transparent: true, opacity: 0.54, depthWrite: false });
  const liverMat = makeOrganMat('#5c231c', { roughness: 0.28, envMapIntensity: 0.44 });
  const stomachMat = makeOrganMat('#a84d42', { roughness: 0.42 });
  const kidneyMat = makeOrganMat('#612224', { roughness: 0.36 });
  const smallIntMat = makeOrganMat('#b96f5b', { roughness: 0.46 });
  const largeIntMat = makeOrganMat('#985044', { roughness: 0.5 });
  const gallbladderMat = makeOrganMat('#3d6b42', { roughness: 0.32 });
  const spleenMat = makeOrganMat('#571d33', { roughness: 0.36 });
  const pancreasMat = makeOrganMat('#b89258', { roughness: 0.56 });
  const bladderMat = makeOrganMat('#c27d70', { roughness: 0.44 });
  const uterusMat = makeOrganMat('#a8324b', { roughness: 0.38 });
  const tubeMat = makeOrganMat('#c85a70', { roughness: 0.44 });
  const ovaryMat = makeOrganMat('#e6d5b8', { roughness: 0.38 });
  const prostateMat = makeOrganMat('#9b686a', { roughness: 0.46 });
  const mammaryFatMat = makeOrganMat('#d9b098', { roughness: 0.65, envMapIntensity: 0.2, transparent: true, opacity: 0.2, depthWrite: false });
  const mammaryGlandMat = makeOrganMat('#b85c70', { roughness: 0.46, envMapIntensity: 0.26, transparent: true, opacity: 0.86 });
  const scleraMat = makeOrganMat('#dfd9d0', { roughness: 0.16, envMapIntensity: 0.52 });
  const irisMat = makeOrganMat('#2e4b60', { roughness: 0.2, envMapIntensity: 0.48 });
  const nerveMat = makeOrganMat('#cbb88c', { roughness: 0.62 });

  const registerRecord = (id: string, group: THREE.Group, mats: THREE.MeshStandardMaterial[], anchor: THREE.Vector3) => {
    organRecords.push({ id, group, materials: mats, anchorPos: anchor.clone() });
    anchorMap.set(id, anchor.clone());
  };

  const scannedBuckets: Record<string, THREE.Mesh[]> = {};
  const rawMeshes: THREE.Mesh[] = [];
  organsInner.traverse((n) => {
    if ((n as THREE.Mesh).isMesh) rawMeshes.push(n as THREE.Mesh);
  });

  rawMeshes.forEach((mesh) => {
    track(mesh.geometry);
    if (!mesh.geometry.getAttribute('normal')) mesh.geometry.computeVertexNormals();
    const rawName = (getGlbNodeName(organsGltf, mesh) || mesh.name).toLowerCase();
    const prefix = rawName.split('__')[0];
    let omniId = prefix;
    if (prefix === 'intestines') {
      omniId = rawName.includes('fma7208') || rawName.includes('fma7206') ? 'large_intestine' : 'small_intestine';
    }
    if (!scannedBuckets[omniId]) scannedBuckets[omniId] = [];
    scannedBuckets[omniId].push(mesh);
  });

  const scannedCenters: Record<string, THREE.Vector3> = {};
  const scannedBoxes: Record<string, THREE.Box3> = {};
  Object.entries(scannedBuckets).forEach(([id, meshes]) => {
    const b = new THREE.Box3();
    meshes.forEach((m) => {
      m.updateMatrixWorld(true);
      b.expandByObject(m);
    });
    scannedBoxes[id] = b;
    scannedCenters[id] = b.getCenter(new THREE.Vector3());
  });

  const attachWorldPreserving = (targetGroup: THREE.Group, mesh: THREE.Mesh, mat: THREE.MeshStandardMaterial, organId: string) => {
    mesh.updateMatrixWorld(true);
    targetGroup.attach(mesh);
    mesh.material = mat;
    mesh.userData.organId = organId;
    interactiveMeshes.push(mesh);
  };

  const heartPivot = new THREE.Group();
  heartPivot.name = 'heart_pivot';
  const heartCenter = scannedCenters.heart?.clone() ?? bpToWorld(0.087, 1.54, 0.49);
  heartPivot.position.copy(heartCenter);
  const heartWrapper = new THREE.Group();
  (scannedBuckets.heart ?? []).forEach((m) => {
    m.updateMatrixWorld(true);
    heartWrapper.attach(m);
    m.material = heartMat;
    m.userData.organId = 'heart';
    interactiveMeshes.push(m);
  });
  heartWrapper.position.copy(heartCenter).negate();
  heartPivot.add(heartWrapper);
  organsGroup.add(heartPivot);
  registerRecord('heart', heartPivot, [heartMat], heartCenter);

  const lungsPivot = new THREE.Group();
  lungsPivot.name = 'lungs_pivot';
  const lungsCenter = scannedCenters.lungs?.clone() ?? bpToWorld(0.0, 1.56, 0.44);
  lungsPivot.position.copy(lungsCenter);
  const lungsWrapper = new THREE.Group();
  (scannedBuckets.lungs ?? []).forEach((m) => {
    m.updateMatrixWorld(true);
    lungsWrapper.attach(m);
    m.material = lungsMat;
    m.userData.organId = 'lungs';
    interactiveMeshes.push(m);
  });
  lungsWrapper.position.copy(lungsCenter).negate();
  lungsPivot.add(lungsWrapper);
  organsGroup.add(lungsPivot);
  registerRecord('lungs', lungsPivot, [lungsMat], lungsCenter);

  const addScannedGroup = (id: string, mat: THREE.MeshStandardMaterial): THREE.Group => {
    const g = new THREE.Group();
    g.name = `organ_${id}`;
    (scannedBuckets[id] ?? []).forEach((m) => attachWorldPreserving(g, m, mat, id));
    organsGroup.add(g);
    registerRecord(id, g, [mat], scannedCenters[id]?.clone() ?? new THREE.Vector3());
    return g;
  };

  const brainGroup = addScannedGroup('brain', brainMat);
  const cerebrum = buildCerebrum(brainMat, skullWorldBox);
  brainGroup.add(cerebrum);
  cerebrum.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      track((c as THREE.Mesh).geometry);
      interactiveMeshes.push(c);
    }
  });
  const brainWorldCenter = boxCenter(brainGroup);
  anchorMap.set('brain', brainWorldCenter);

  addScannedGroup('liver', liverMat);
  addScannedGroup('stomach', stomachMat);
  addScannedGroup('kidneys', kidneyMat);
  addScannedGroup('small_intestine', smallIntMat);
  addScannedGroup('large_intestine', largeIntMat);

  const kidneyBoxes = (scannedBuckets.kidneys ?? []).map((m) => new THREE.Box3().setFromObject(m));
  const rightKidneyBox = kidneyBoxes.find((b) => b.getCenter(new THREE.Vector3()).x < 0) ?? scannedBoxes.kidneys;
  const leftKidneyBox = kidneyBoxes.find((b) => b.getCenter(new THREE.Vector3()).x >= 0) ?? scannedBoxes.kidneys;
  const rKidCenter = rightKidneyBox ? rightKidneyBox.getCenter(new THREE.Vector3()) : bpToWorld(-0.26, 0.78, 0.29);
  const lKidCenter = leftKidneyBox ? leftKidneyBox.getCenter(new THREE.Vector3()) : bpToWorld(0.22, 0.84, 0.30);

  // ─── 4. Supplementary Abdominal Organs Fitted Inside Real Bounds ───
  const liverBox = scannedBoxes.liver ?? new THREE.Box3();
  const stomachBox = scannedBoxes.stomach ?? new THREE.Box3();
  const intBox = scannedBoxes.large_intestine ?? scannedBoxes.small_intestine ?? new THREE.Box3();

  const gallbladderGroup = new THREE.Group();
  const gbMesh = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), gallbladderMat);
  gbMesh.scale.set(0.76, 1.35, 0.78);
  const gbPos = new THREE.Vector3(
    liverBox.min.x + (liverBox.max.x - liverBox.min.x) * 0.28,
    liverBox.min.y + 0.022,
    liverBox.max.z - 0.048
  );
  gbMesh.position.copy(gbPos);
  gbMesh.rotation.z = -0.35;
  gbMesh.userData.organId = 'gallbladder';
  gallbladderGroup.add(gbMesh);
  organsGroup.add(gallbladderGroup);
  track(gbMesh.geometry);
  interactiveMeshes.push(gbMesh);
  registerRecord('gallbladder', gallbladderGroup, [gallbladderMat], gbPos);

  const spleenGroup = new THREE.Group();
  const spleenMesh = new THREE.Mesh(new THREE.SphereGeometry(0.048, 18, 14), spleenMat);
  spleenMesh.scale.set(0.55, 1.12, 0.78);
  const spleenPos = new THREE.Vector3(
    stomachBox.max.x + 0.018,
    stomachBox.getCenter(new THREE.Vector3()).y + 0.028,
    stomachBox.min.z + 0.01
  );
  spleenMesh.position.copy(spleenPos);
  spleenMesh.rotation.set(0.2, 0.35, -0.25);
  spleenMesh.userData.organId = 'spleen';
  spleenGroup.add(spleenMesh);
  organsGroup.add(spleenGroup);
  track(spleenMesh.geometry);
  interactiveMeshes.push(spleenMesh);
  registerRecord('spleen', spleenGroup, [spleenMat], spleenPos);

  const pancreasGroup = new THREE.Group();
  // Compact retroperitoneal pancreas mesh placed under the stomach. A
  // previous tube spanned from gallbladder to spleen and could stretch
  // outside the body into a huge pink arrow artifact.
  const pancCenter = new THREE.Vector3(
    stomachBox.getCenter(new THREE.Vector3()).x,
    stomachBox.min.y + 0.035,
    stomachBox.min.z + 0.045
  );
  const pancGeo = new THREE.SphereGeometry(0.06, 16, 12);
  pancGeo.scale(1.85, 0.5, 0.42);
  const pancMesh = new THREE.Mesh(pancGeo, pancreasMat);
  pancMesh.position.copy(pancCenter);
  pancMesh.rotation.set(0, 0, -0.18);
  pancMesh.userData.organId = 'pancreas';
  pancreasGroup.add(pancMesh);
  organsGroup.add(pancreasGroup);
  track(pancMesh.geometry);
  interactiveMeshes.push(pancMesh);
  registerRecord('pancreas', pancreasGroup, [pancreasMat], pancCenter);

  // ─── 5. Sex-Specific Real NIH Visible Human Pelvic & Reproductive System! ───
  const bladderGroup = new THREE.Group();
  const reproGroup = new THREE.Group();
  let bladderPos = new THREE.Vector3(0, pelvisCenter.y - 0.068, pelvisCenter.z + 0.088);
  let reproPos = new THREE.Vector3(0, bladderPos.y - 0.068, bladderPos.z - 0.012);
  let mammaryGroup: THREE.Group | null = null;

  if (isFemale && femaleUterusGltf && femaleBladderGltf) {
    // All NIH Visible Human Female pelvic organs share ONE exact native meter-scale coordinate frame!
    // Center X at uterus midline (-0.0135), scale to fit Omni's real pelvic bowl (~1.85x real meters)
    const hraScale = activeHeight / 1.6664; // exact match to real NIH female body height
    const hraMidX = -0.0135;
    const hraRefY = 0.028; // uterus center in HRA
    const hraRefZ = -0.048;

    const placeHraScene = (gltf: any, target: THREE.Group, mat: THREE.MeshStandardMaterial, organId: string) => {
      const sc = gltf.scene as THREE.Group;
      sc.scale.setScalar(hraScale);
      sc.position.set(
        -hraMidX * hraScale,
        (pelvisCenter.y - 0.082) - hraRefY * hraScale,
        (pelvisCenter.z + 0.056) - hraRefZ * hraScale
      );
      sc.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          const m = ch as THREE.Mesh;
          if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
          track(m.geometry);
          m.material = mat;
          m.userData.organId = organId;
          interactiveMeshes.push(m);
        }
      });
      target.add(sc);
      sc.updateMatrixWorld(true);
      return sc;
    };

    const bladderScene = placeHraScene(femaleBladderGltf, bladderGroup, bladderMat, 'bladder');
    bladderPos = boxCenter(bladderScene);

    const uterusScene = placeHraScene(femaleUterusGltf, reproGroup, uterusMat, 'reproductive');
    if (femaleTubeLGltf) placeHraScene(femaleTubeLGltf, reproGroup, tubeMat, 'reproductive');
    if (femaleTubeRGltf) placeHraScene(femaleTubeRGltf, reproGroup, tubeMat, 'reproductive');
    if (femaleOvaryLGltf) placeHraScene(femaleOvaryLGltf, reproGroup, ovaryMat, 'reproductive');
    if (femaleOvaryRGltf) placeHraScene(femaleOvaryRGltf, reproGroup, ovaryMat, 'reproductive');

    // Add slim anatomically aligned vaginal canal descending smoothly below cervix os to pelvic outlet
    const uBox = new THREE.Box3().setFromObject(uterusScene);
    const cervixBase = new THREE.Vector3(0, uBox.min.y + 0.012, uBox.getCenter(new THREE.Vector3()).z - 0.008);
    const vagOutlet = new THREE.Vector3(0, cervixBase.y - 0.095, cervixBase.z + 0.022);
    const vagCanal = makeTube([cervixBase, vagOutlet], 0.018, 0.015, uterusMat, 12, 10, 'reproductive');
    track(vagCanal.geometry);
    reproGroup.add(vagCanal);
    interactiveMeshes.push(vagCanal);

    // Subtle paired ovarian ligaments linking uterine cornua cleanly to each ovary
    reproGroup.updateMatrixWorld(true);
    if (femaleOvaryLGltf && femaleOvaryRGltf) {
      const oL = boxCenter(femaleOvaryLGltf.scene);
      const oR = boxCenter(femaleOvaryRGltf.scene);
      const uMid = uBox.getCenter(new THREE.Vector3());
      const ligL = makeTube([new THREE.Vector3(uBox.max.x - 0.015, uMid.y + 0.025, uMid.z), oL], 0.0038, 0.0032, ovaryMat, 8, 6, 'reproductive');
      const ligR = makeTube([new THREE.Vector3(uBox.min.x + 0.015, uMid.y + 0.025, uMid.z), oR], 0.0038, 0.0032, ovaryMat, 8, 6, 'reproductive');
      track(ligL.geometry);
      track(ligR.geometry);
      reproGroup.add(ligL, ligR);
    }

    reproPos = boxCenter(reproGroup);

    // Real NIH Visible Human Female Mammary Glands (lobules + lactiferous ducts + soft translucent adipose envelope)
    if (femaleMammaryLGltf) {
      mammaryGroup = new THREE.Group();
      mammaryGroup.name = 'female_mammary_glands';
      const mgLeftRaw = femaleMammaryLGltf.scene as THREE.Group;
      const mgBox = new THREE.Box3().setFromObject(mgLeftRaw);
      const mgCenter = mgBox.getCenter(new THREE.Vector3());
      const chestCenterY = lungsCenter.y - 0.03;
      const chestFrontZ = measuredSkinWorldBox.max.z * 0.68;

      const buildSide = (side: 1 | -1) => {
        const clone = mgLeftRaw.clone(true);
        const sideGroup = new THREE.Group();
        clone.scale.set(hraScale * 0.92 * side, hraScale * 0.92, hraScale * 0.85);
        clone.position.set(
          -mgCenter.x * hraScale * 0.92 * side + side * 0.145,
          chestCenterY - mgCenter.y * hraScale * 0.92,
          chestFrontZ - mgCenter.z * hraScale * 0.85
        );
        clone.traverse((ch) => {
          if ((ch as THREE.Mesh).isMesh) {
            const m = ch as THREE.Mesh;
            const n = (getGlbNodeName(femaleMammaryLGltf, m) || m.name).toLowerCase();
            // Hide superficial outer skin nipple/areola patch inside cutaway so it reads cleanly clinical
            if (/nipple|areola|tubercle/.test(n)) {
              m.visible = false;
              return;
            }
            const isFat = /fat/.test(n);
            const mat = isFat ? mammaryFatMat : mammaryGlandMat;
            if (side === -1) {
              // DoubleSide on mirrored side so lighting never inverts
              const mirroredCloneMat = isFat
                ? track(mammaryFatMat.clone())
                : track(mammaryGlandMat.clone());
              mirroredCloneMat.side = THREE.DoubleSide;
              m.material = mirroredCloneMat;
            } else {
              m.material = mat;
            }
            m.renderOrder = isFat ? 5 : 3;
            m.userData.organId = 'reproductive';
            interactiveMeshes.push(m);
            if (side === 1) track(m.geometry);
          }
        });
        sideGroup.add(clone);
        return sideGroup;
      };

      mammaryGroup.add(buildSide(1), buildSide(-1));
      organsGroup.add(mammaryGroup);
    }

    organsGroup.add(bladderGroup, reproGroup);
    registerRecord('bladder', bladderGroup, [bladderMat], bladderPos);
    registerRecord('reproductive', reproGroup, [uterusMat, tubeMat, ovaryMat, mammaryGlandMat], reproPos);
  } else {
    // Male Urinary Bladder + Real NIH Visible Human Male Prostate + Seminal Vesicles & Vas Deferens!
    const bladderMesh = new THREE.Mesh(new THREE.SphereGeometry(0.048, 20, 14), bladderMat);
    bladderMesh.scale.set(1.06, 0.86, 0.92);
    bladderMesh.position.copy(bladderPos);
    bladderMesh.userData.organId = 'bladder';
    track(bladderMesh.geometry);
    bladderGroup.add(bladderMesh);
    interactiveMeshes.push(bladderMesh);

    if (maleProstateGltf) {
      const prScene = maleProstateGltf.scene as THREE.Group;
      prScene.updateMatrixWorld(true);
      const prBox = new THREE.Box3().setFromObject(prScene);
      const prSize = prBox.getSize(new THREE.Vector3());
      const prCenter = prBox.getCenter(new THREE.Vector3());
      const prScale = 0.068 / Math.max(0.001, prSize.y);
      prScene.scale.setScalar(prScale);
      reproPos = new THREE.Vector3(0, bladderPos.y - 0.056, bladderPos.z - 0.006);
      prScene.position.set(
        reproPos.x - prCenter.x * prScale,
        reproPos.y - prCenter.y * prScale,
        reproPos.z - prCenter.z * prScale
      );
      prScene.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          const m = ch as THREE.Mesh;
          if (!m.geometry.getAttribute('normal')) m.geometry.computeVertexNormals();
          track(m.geometry);
          m.material = prostateMat;
          m.userData.organId = 'reproductive';
          interactiveMeshes.push(m);
        }
      });
      reproGroup.add(prScene);

      // Paired seminal vesicles & vas deferens arcing symmetrically over the bladder base
      ([-1, 1] as const).forEach((s) => {
        const sv = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), prostateMat);
        sv.scale.set(1.6, 0.72, 0.65);
        sv.position.set(s * 0.022, reproPos.y + 0.018, reproPos.z - 0.022);
        sv.rotation.z = s * -0.45;
        sv.userData.organId = 'reproductive';
        track(sv.geometry);
        reproGroup.add(sv);
        const vas = makeTube(
          [
            new THREE.Vector3(s * 0.028, reproPos.y + 0.018, reproPos.z - 0.018),
            new THREE.Vector3(s * 0.048, bladderPos.y + 0.015, bladderPos.z + 0.025),
            new THREE.Vector3(s * 0.022, reproPos.y - 0.058, bladderPos.z + 0.036),
          ],
          0.0032,
          0.0028,
          nerveMat,
          12,
          6,
          'reproductive'
        );
        track(vas.geometry);
        reproGroup.add(vas);
      });
    } else {
      const reproMesh = new THREE.Mesh(new THREE.SphereGeometry(0.026, 14, 12), prostateMat);
      reproMesh.scale.set(1.15, 0.88, 0.9);
      reproMesh.position.copy(reproPos);
      reproMesh.userData.organId = 'reproductive';
      track(reproMesh.geometry);
      reproGroup.add(reproMesh);
      interactiveMeshes.push(reproMesh);
    }

    organsGroup.add(bladderGroup, reproGroup);
    registerRecord('bladder', bladderGroup, [bladderMat], bladderPos);
    registerRecord('reproductive', reproGroup, [prostateMat], reproPos);
  }

  // Eyes seated precisely inside orbital sockets + optic nerves
  const eyesGroup = new THREE.Group();
  eyesGroup.name = 'eyes_group';
  const eyeY = skullWorldBox.min.y + skullSize.y * 0.44;
  const eyeZ = skullWorldBox.max.z - skullSize.z * 0.22;
  const eyeOffsetX = skullSize.x * 0.21;
  ([-1, 1] as const).forEach((s) => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0205, 16, 12), scleraMat);
    ball.position.set(s * eyeOffsetX, eyeY, eyeZ);
    ball.userData.organId = 'eyes';
    const iris = new THREE.Mesh(new THREE.CircleGeometry(0.0095, 16), irisMat);
    iris.position.set(s * eyeOffsetX, eyeY, eyeZ + 0.0206);
    iris.userData.organId = 'eyes';
    track(ball.geometry);
    track(iris.geometry);
    eyesGroup.add(ball, iris);
    interactiveMeshes.push(ball, iris);
    const optic = makeTube(
      [
        new THREE.Vector3(s * eyeOffsetX, eyeY, eyeZ - 0.016),
        new THREE.Vector3(s * 0.018, brainWorldCenter.y - 0.048, brainWorldCenter.z + 0.025),
      ],
      0.0042,
      0.0038,
      nerveMat,
      10,
      7,
      'eyes'
    );
    track(optic.geometry);
    eyesGroup.add(optic);
  });
  organsGroup.add(eyesGroup);
  registerRecord('eyes', eyesGroup, [scleraMat, irisMat], new THREE.Vector3(0, eyeY, eyeZ));

  // ─── 6. Detailed Outer + Middle + Inner Ears (Always Visible & Clickable!) ───
  const earsGroup = new THREE.Group();
  earsGroup.name = 'detailed_ears_group';
  const earOuterMat = makeOrganMat(isFemale ? '#a2735d' : '#96654f', { roughness: 0.74, envMapIntensity: 0.22 });
  const earInnerMat = makeOrganMat('#7a5545', { roughness: 0.66, envMapIntensity: 0.16 });
  const earCanalMat = makeOrganMat('#6e4a3c', { roughness: 0.7, envMapIntensity: 0.12 });

  const rightEar = buildDetailedEar(-1, earOuterMat, earInnerMat, earCanalMat);
  rightEar.position.copy(earPosRight);
  const leftEar = buildDetailedEar(1, earOuterMat, earInnerMat, earCanalMat);
  leftEar.position.copy(earPosLeft);
  earsGroup.add(rightEar, leftEar);
  earsGroup.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      track((c as THREE.Mesh).geometry);
      interactiveMeshes.push(c);
    }
  });
  registerRecord('ears', earsGroup, [earOuterMat, earInnerMat, earCanalMat], earPosLeft);

  // ─── 7. Continuous Connected Vascular, Respiratory, GI, Renal & Neural Tracts ───
  const vesselsGroup = new THREE.Group();
  vesselsGroup.name = 'vascular_and_tracts';

  const arteryMat = makeOrganMat('#9c1b22', { roughness: 0.36 });
  const veinMat = makeOrganMat('#214e8a', { roughness: 0.4 });
  const tracheaMat = makeOrganMat('#98aebf', { roughness: 0.52 });
  const esophagusMat = makeOrganMat('#985046', { roughness: 0.54 });
  const ureterMat = makeOrganMat('#c8b494', { roughness: 0.58 });
  const portalMat = makeOrganMat('#3d3470', { roughness: 0.42 });
  const bileMat = makeOrganMat('#467040', { roughness: 0.4 });

  const heartTop = new THREE.Vector3(heartCenter.x - 0.01, heartCenter.y + 0.085, heartCenter.z - 0.008);
  const archApex = new THREE.Vector3(heartCenter.x + 0.005, heartCenter.y + 0.185, heartCenter.z - 0.036);
  const aortaSpineMid = new THREE.Vector3(0.012, heartCenter.y - 0.16, -0.048);
  const aortaLumbar = new THREE.Vector3(0.008, pelvisCenter.y + 0.14, -0.042);

  vesselsGroup.add(
    makeTube(
      [
        heartTop,
        new THREE.Vector3(heartCenter.x - 0.012, heartCenter.y + 0.155, heartCenter.z + 0.002),
        archApex,
        new THREE.Vector3(0.022, heartCenter.y + 0.11, -0.056),
        aortaSpineMid,
        aortaLumbar,
      ],
      0.021,
      0.015,
      arteryMat,
      36,
      10,
      'heart'
    )
  );

  // Subtle arm/leg horizontal fit factor so vessels hug female skeleton & limbs cleanly
  const limbX = isFemale ? 0.90 : 1.0;

  ([-1, 1] as const).forEach((s) => {
    const iliacEnd = new THREE.Vector3(s * 0.105 * limbX, pelvisCenter.y - 0.14, 0.015);
    const kneeArt = new THREE.Vector3(s * 0.142 * limbX, -0.78, 0.005);
    const ankleArt = new THREE.Vector3(s * 0.148 * limbX, -1.42, 0.012);
    vesselsGroup.add(makeTube([aortaLumbar, iliacEnd, kneeArt, ankleArt], 0.011, 0.0045, arteryMat, 26, 8, 'heart'));

    const ivcBase = new THREE.Vector3(-0.026, pelvisCenter.y + 0.13, -0.034);
    vesselsGroup.add(
      makeTube(
        [
          ivcBase,
          new THREE.Vector3(s * 0.122 * limbX, pelvisCenter.y - 0.14, 0.022),
          new THREE.Vector3(s * 0.158 * limbX, -0.78, 0.012),
          new THREE.Vector3(s * 0.162 * limbX, -1.42, 0.016),
        ],
        0.011,
        0.0042,
        veinMat,
        26,
        8,
        'heart'
      )
    );

    // Carotids & jugulars
    vesselsGroup.add(
      makeTube(
        [
          new THREE.Vector3(archApex.x + s * 0.02, archApex.y, archApex.z + 0.01),
          new THREE.Vector3(s * 0.046, skullWorldBox.min.y - 0.09, 0.012),
          new THREE.Vector3(s * 0.040, brainWorldCenter.y - 0.075, brainWorldCenter.z + 0.01),
        ],
        0.0085,
        0.005,
        arteryMat,
        18,
        8,
        'heart'
      )
    );
    vesselsGroup.add(
      makeTube(
        [
          new THREE.Vector3(-0.032, heartTop.y + 0.08, heartCenter.z + 0.005),
          new THREE.Vector3(s * 0.064, skullWorldBox.min.y - 0.09, 0.018),
          new THREE.Vector3(s * 0.056, brainWorldCenter.y - 0.08, brainWorldCenter.z - 0.005),
        ],
        0.009,
        0.0052,
        veinMat,
        18,
        8,
        'heart'
      )
    );

    // Subclavian / brachial arm vessels (angled outward on Female to hug the real NIH female arms!)
    const armWristX = isFemale ? 0.69 : 0.56;
    const armElbowX = isFemale ? 0.42 : 0.36;
    const armMidForeX = isFemale ? 0.55 : 0.45;
    const armWristY = isFemale ? -0.11 : -0.05;
    vesselsGroup.add(
      makeTube(
        [
          new THREE.Vector3(archApex.x + s * 0.024, archApex.y - 0.01, -0.01),
          new THREE.Vector3(s * 0.24 * limbX, 1.04, -0.015),
          new THREE.Vector3(s * armElbowX, 0.66, -0.022),
          new THREE.Vector3(s * armMidForeX, 0.27, 0.005),
          new THREE.Vector3(s * armWristX, armWristY, 0.025),
        ],
        0.0082,
        0.0038,
        arteryMat,
        24,
        7,
        'heart'
      )
    );
    vesselsGroup.add(
      makeTube(
        [
          new THREE.Vector3(-0.03, heartTop.y + 0.07, 0.005),
          new THREE.Vector3(s * 0.26 * limbX, 1.02, 0.0),
          new THREE.Vector3(s * (armElbowX + 0.02), 0.64, -0.008),
          new THREE.Vector3(s * (armMidForeX + 0.02), 0.25, 0.016),
          new THREE.Vector3(s * (armWristX + 0.016), armWristY, 0.032),
        ],
        0.0082,
        0.0035,
        veinMat,
        24,
        7,
        'heart'
      )
    );
  });

  // SVC & IVC
  const svcTop = new THREE.Vector3(-0.038, heartTop.y + 0.14, heartCenter.z + 0.01);
  const ivcTop = new THREE.Vector3(-0.036, heartCenter.y - 0.06, -0.015);
  const ivcMid = new THREE.Vector3(-0.026, heartCenter.y - 0.34, -0.038);
  const ivcBottom = new THREE.Vector3(-0.026, pelvisCenter.y + 0.13, -0.034);
  vesselsGroup.add(makeTube([svcTop, new THREE.Vector3(-0.034, heartCenter.y + 0.03, heartCenter.z)], 0.016, 0.018, veinMat, 12, 9, 'heart'));
  vesselsGroup.add(makeTube([ivcTop, ivcMid, ivcBottom], 0.019, 0.016, veinMat, 22, 9, 'heart'));

  // Pulmonary vessels
  const rightLungHilum = new THREE.Vector3(-0.115 * organScaleXZ, lungsCenter.y + 0.02, lungsCenter.z);
  const leftLungHilum = new THREE.Vector3(0.115 * organScaleXZ, lungsCenter.y + 0.02, lungsCenter.z);
  vesselsGroup.add(makeTube([heartTop, rightLungHilum], 0.013, 0.01, veinMat, 10, 8, 'lungs'));
  vesselsGroup.add(makeTube([heartTop, leftLungHilum], 0.013, 0.01, veinMat, 10, 8, 'lungs'));
  vesselsGroup.add(makeTube([new THREE.Vector3(heartCenter.x, heartCenter.y + 0.04, heartCenter.z - 0.015), rightLungHilum.clone().add(new THREE.Vector3(0, -0.028, 0.015))], 0.01, 0.008, arteryMat, 10, 7, 'lungs'));
  vesselsGroup.add(makeTube([new THREE.Vector3(heartCenter.x + 0.02, heartCenter.y + 0.04, heartCenter.z - 0.015), leftLungHilum.clone().add(new THREE.Vector3(0, -0.028, 0.015))], 0.01, 0.008, arteryMat, 10, 7, 'lungs'));

  // Renal arteries & veins plugging cleanly into BOTH scanned kidneys
  const rHilum = new THREE.Vector3(rightKidneyBox ? rightKidneyBox.max.x - 0.015 : rKidCenter.x + 0.04, rKidCenter.y, rKidCenter.z);
  const lHilum = new THREE.Vector3(leftKidneyBox ? leftKidneyBox.min.x + 0.015 : lKidCenter.x - 0.04, lKidCenter.y, lKidCenter.z);
  vesselsGroup.add(makeTube([new THREE.Vector3(0.01, rHilum.y, -0.042), rHilum], 0.008, 0.0068, arteryMat, 10, 7, 'kidneys'));
  vesselsGroup.add(makeTube([new THREE.Vector3(0.01, lHilum.y, -0.042), lHilum], 0.008, 0.0068, arteryMat, 10, 7, 'kidneys'));
  vesselsGroup.add(makeTube([new THREE.Vector3(-0.026, rHilum.y - 0.016, -0.036), rHilum.clone().add(new THREE.Vector3(0, -0.016, 0.01))], 0.0085, 0.007, veinMat, 10, 7, 'kidneys'));
  vesselsGroup.add(makeTube([new THREE.Vector3(-0.026, lHilum.y - 0.016, -0.036), lHilum.clone().add(new THREE.Vector3(0, -0.016, 0.01))], 0.0085, 0.007, veinMat, 10, 7, 'kidneys'));

  // Portal vein & bile duct
  const liverHilum = new THREE.Vector3(liverBox.getCenter(new THREE.Vector3()).x - 0.02, liverBox.min.y + 0.06, liverBox.getCenter(new THREE.Vector3()).z - 0.02);
  vesselsGroup.add(makeTube([new THREE.Vector3(0.02, intBox.max.y - 0.04, intBox.getCenter(new THREE.Vector3()).z - 0.02), pancCenter.clone(), liverHilum], 0.01, 0.012, portalMat, 14, 8, 'liver'));
  vesselsGroup.add(makeTube([spleenPos.clone(), pancCenter.clone()], 0.0075, 0.0075, portalMat, 10, 7, 'spleen'));
  vesselsGroup.add(makeTube([gbPos.clone(), new THREE.Vector3(gbPos.x + 0.022, gbPos.y - 0.055, gbPos.z - 0.01), new THREE.Vector3(0.012, stomachBox.min.y + 0.005, stomachBox.min.z + 0.02)], 0.0046, 0.004, bileMat, 12, 6, 'gallbladder'));

  // Trachea & bronchi
  const larynxPos = new THREE.Vector3(0, skullWorldBox.min.y - 0.145, 0.018);
  const carinaPos = new THREE.Vector3(0, lungsCenter.y + 0.1, -0.018);
  vesselsGroup.add(makeTube([larynxPos, carinaPos], 0.019, 0.017, tracheaMat, 14, 12, 'lungs'));
  for (let i = 0; i < 8; i++) {
    const ry = THREE.MathUtils.lerp(larynxPos.y - 0.02, carinaPos.y + 0.02, i / 7);
    const rz = THREE.MathUtils.lerp(larynxPos.z, carinaPos.z, i / 7);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.003, 6, 16), tracheaMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.set(0, ry, rz);
    ring.userData.organId = 'lungs';
    vesselsGroup.add(ring);
  }
  vesselsGroup.add(makeTube([carinaPos, rightLungHilum.clone().add(new THREE.Vector3(-0.02, 0.02, 0))], 0.013, 0.009, tracheaMat, 10, 8, 'lungs'));
  vesselsGroup.add(makeTube([carinaPos, leftLungHilum.clone().add(new THREE.Vector3(0.02, 0.02, 0))], 0.013, 0.009, tracheaMat, 10, 8, 'lungs'));

  // Esophagus & rectum
  const stomachCardia = new THREE.Vector3(
    stomachBox.min.x + (stomachBox.max.x - stomachBox.min.x) * 0.35,
    stomachBox.max.y - 0.02,
    stomachBox.getCenter(new THREE.Vector3()).z - 0.015
  );
  vesselsGroup.add(makeTube([new THREE.Vector3(0, skullWorldBox.min.y - 0.11, -0.018), new THREE.Vector3(0, heartCenter.y + 0.06, -0.044), new THREE.Vector3(0.015, heartCenter.y - 0.12, -0.028), stomachCardia], 0.011, 0.014, esophagusMat, 20, 9, 'stomach'));
  vesselsGroup.add(makeTube([new THREE.Vector3(0.01, intBox.min.y + 0.03, intBox.getCenter(new THREE.Vector3()).z - 0.03), new THREE.Vector3(0, pelvisCenter.y - 0.08, -0.022), new THREE.Vector3(0, pelvisCenter.y - 0.155, -0.032)], 0.026, 0.019, largeIntMat, 12, 10, 'large_intestine'));

  // Bilateral Ureters plugging straight into the actual (female or male!) bladder base!
  vesselsGroup.add(
    makeTube(
      [
        rHilum.clone().add(new THREE.Vector3(0, -0.025, 0)),
        new THREE.Vector3(rHilum.x + 0.01, pelvisCenter.y + 0.08, -0.015),
        new THREE.Vector3(bladderPos.x - 0.024, bladderPos.y + 0.015, bladderPos.z - 0.022),
      ],
      0.0052,
      0.0044,
      ureterMat,
      16,
      7,
      'kidneys'
    )
  );
  vesselsGroup.add(
    makeTube(
      [
        lHilum.clone().add(new THREE.Vector3(0, -0.025, 0)),
        new THREE.Vector3(lHilum.x - 0.01, pelvisCenter.y + 0.08, -0.015),
        new THREE.Vector3(bladderPos.x + 0.024, bladderPos.y + 0.015, bladderPos.z - 0.022),
      ],
      0.0052,
      0.0044,
      ureterMat,
      16,
      7,
      'kidneys'
    )
  );

  // Spinal cord
  vesselsGroup.add(
    makeTube(
      [
        new THREE.Vector3(0, skullWorldBox.min.y + 0.02, skullCenter.z - 0.042),
        new THREE.Vector3(0, 1.05, -0.068),
        new THREE.Vector3(0, 0.72, -0.088),
        new THREE.Vector3(0, 0.36, -0.062),
        new THREE.Vector3(0, pelvisCenter.y + 0.04, -0.068),
      ],
      0.01,
      0.006,
      nerveMat,
      26,
      8,
      'brain'
    )
  );

  vesselsGroup.traverse((c) => {
    if ((c as THREE.Mesh).isMesh) {
      const m = c as THREE.Mesh;
      track(m.geometry);
      if (m.userData.organId) interactiveMeshes.push(m);
    }
  });
  organsGroup.add(vesselsGroup);

  anchorMap.set('ears', earPosLeft.clone());
  anchorMap.set('skin', new THREE.Vector3(0.18, 0.34, 0.16));
  anchorMap.set('muscles', new THREE.Vector3(-0.34, 0.72, 0.08));
  anchorMap.set('bones', new THREE.Vector3(-0.18, -0.35, 0.04));
  anchorMap.set('teeth', new THREE.Vector3(0, skullWorldBox.min.y + skullSize.y * 0.18, skullWorldBox.max.z - 0.02));
  anchorMap.set('nails', new THREE.Vector3(0.58 * limbX, -0.14, 0.04));

  return {
    sex,
    skinGroup,
    skeletonGroup,
    vesselsGroup,
    organsGroup,
    earsGroup,
    mammaryGroup,
    heartPivot,
    lungsPivot,
    eyesGroup,
    skinMaterials: [skinMat],
    skinShellMaterial: skinShellMat,
    skinMeshes,
    boneMaterials: [boneMat, boneMirroredMat, teethMat],
    cartilageMaterials: [cartilageMat],
    vesselMaterials: [arteryMat, veinMat, tracheaMat, esophagusMat, ureterMat, portalMat, bileMat, nerveMat],
    earMaterials: [earOuterMat, earInnerMat, earCanalMat],
    organRecords,
    anchorMap,
    interactiveMeshes,
    heartCenter,
    lungsCenter,
    floorY,
    boneCount,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
