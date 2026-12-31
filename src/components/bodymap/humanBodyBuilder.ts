import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AnatomyTextureSet } from './anatomyTextures';

export interface CrossSection {
  y: number;
  rx: number;
  rzFront: number;
  rzBack: number;
  cx?: number;
  cz?: number;
  pinch?: number;
}

/**
 * Normalizes and merges multiple BufferGeometries sharing a material into a single draw call.
 * Preserves vertex colors (filling white when absent so AO/tendon tinting blends cleanly).
 */
export function mergeNormalizedGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const hasAnyColor = geos.some((g) => Boolean(g.attributes.color));
  const prepared: THREE.BufferGeometry[] = [];
  for (const raw of geos) {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    if (hasAnyColor && !g.attributes.color) {
      const white = new Float32Array(count * 3).fill(1);
      g.setAttribute('color', new THREE.BufferAttribute(white, 3));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv' && (!hasAnyColor || key !== 'color')) {
        g.deleteAttribute(key);
      }
    }
    prepared.push(g);
    raw.dispose();
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) {
    throw new Error('mergeNormalizedGeometries failed to merge BufferGeometries');
  }
  merged.computeBoundingSphere();
  return merged;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function gauss(x: number, center: number, sigma: number): number {
  const d = (x - center) / sigma;
  return Math.exp(-d * d);
}

/** Catmull-Rom interpolation across cross-sections for smooth organic loft silhouettes. */
function interpolateSections(raw: CrossSection[], totalRows: number): CrossSection[] {
  const n = raw.length;
  if (n < 3 || totalRows <= n) return raw;
  const cr = (p0: number, p1: number, p2: number, p3: number, t: number) => {
    const t2 = t * t;
    const t3 = t2 * t;
    return 0.5 * (
      2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    );
  };
  const out: CrossSection[] = [];
  for (let i = 0; i < totalRows; i++) {
    const f = (i / (totalRows - 1)) * (n - 1);
    const idx = Math.min(n - 2, Math.floor(f));
    const t = f - idx;
    const s0 = raw[Math.max(0, idx - 1)];
    const s1 = raw[idx];
    const s2 = raw[idx + 1];
    const s3 = raw[Math.min(n - 1, idx + 2)];
    out.push({
      y: cr(s0.y, s1.y, s2.y, s3.y, t),
      rx: Math.max(0.005, cr(s0.rx, s1.rx, s2.rx, s3.rx, t)),
      rzFront: Math.max(0.005, cr(s0.rzFront, s1.rzFront, s2.rzFront, s3.rzFront, t)),
      rzBack: Math.max(0.005, cr(s0.rzBack, s1.rzBack, s2.rzBack, s3.rzBack, t)),
      cx: cr(s0.cx ?? 0, s1.cx ?? 0, s2.cx ?? 0, s3.cx ?? 0, t),
      cz: cr(s0.cz ?? 0, s1.cz ?? 0, s2.cz ?? 0, s3.cz ?? 0, t),
      pinch: Math.max(0, cr(s0.pinch ?? 0, s1.pinch ?? 0, s2.pinch ?? 0, s3.pinch ?? 0, t)),
    });
  }
  return out;
}

/**
 * Builds a closed outward-wound organic lofted BufferGeometry with optional
 * radial sculpting displacement AND per-vertex color/AO baking (zero runtime cost).
 */
function buildLoftedMesh(
  sections: CrossSection[],
  radialSegments = 28,
  capBottom = true,
  capTop = true,
  sculpt?: (y: number, theta: number, rowT: number) => { dr?: number; dz?: number; dx?: number },
  colorAt?: (y: number, theta: number, rowT: number, out: THREE.Color) => void
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const tmpCol = new THREE.Color();

  const rows = sections.length;
  const cols = radialSegments + 1;
  const yMin = sections[0].y;
  const yMax = sections[rows - 1].y;
  const ySpan = Math.max(0.001, yMax - yMin);

  for (let r = 0; r < rows; r++) {
    const s = sections[r];
    const rowT = rows > 1 ? r / (rows - 1) : 0;
    const v = clamp01((s.y - yMin) / ySpan);
    const cx = s.cx ?? 0;
    const cz = s.cz ?? 0;
    const pinch = s.pinch ?? 0;

    for (let c = 0; c < cols; c++) {
      const u = c / radialSegments;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      const rz = cosT >= 0 ? s.rzFront : s.rzBack;
      const groove = pinch > 0 ? 1 - pinch * Math.pow(Math.abs(cosT), 6) : 1;
      const sc = sculpt ? sculpt(s.y, theta, rowT) : null;
      const dr = sc?.dr ?? 0;
      const dx = sc?.dx ?? 0;
      const dz = sc?.dz ?? 0;

      const x = cx + sinT * (s.rx + dr * 0.78) + dx;
      const z = cz + cosT * (rz * groove + dr) + dz;
      positions.push(x, s.y, z);
      uvs.push(u, v);

      if (colorAt) {
        colorAt(s.y, theta, rowT, tmpCol);
        colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
      }
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < radialSegments; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      // Outward CCW winding: (+u = +X) × (+v = +Y) = +Z at theta = 0
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  if (capBottom) {
    const bot = sections[0];
    const centerIdx = positions.length / 3;
    positions.push(bot.cx ?? 0, bot.y - 0.005, bot.cz ?? 0);
    uvs.push(0.5, 0);
    if (colorAt) {
      colorAt(bot.y, Math.PI, 0, tmpCol);
      tmpCol.multiplyScalar(0.75);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
    for (let c = 0; c < radialSegments; c++) {
      indices.push(centerIdx, c + 1, c);
    }
  }

  if (capTop) {
    const top = sections[rows - 1];
    const base = (rows - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(top.cx ?? 0, top.y + 0.005, top.cz ?? 0);
    uvs.push(0.5, 1);
    if (colorAt) {
      colorAt(top.y, 0, 1, tmpCol);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
    for (let c = 0; c < radialSegments; c++) {
      indices.push(centerIdx, base + c, base + c + 1);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colorAt) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Variable-radius anatomical tube (supports flattened cross-sections for ribs,
 * flared joint epiphyses for long bones, haustra for colon, and vertex AO).
 */
export function buildVariableTube(
  points: THREE.Vector3[],
  tubularSegments: number,
  radialSegments: number,
  radiusFn: (t: number, angle: number) => { rx: number; ry: number },
  colorFn?: (t: number, angle: number, out: THREE.Color) => void,
  capEnds = true
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const p = new THREE.Vector3();
  const tmpCol = new THREE.Color();
  const cols = radialSegments + 1;

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, p);
    const N = frames.normals[i];
    const B = frames.binormals[i];

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const angle = u * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const { rx, ry } = radiusFn(t, angle);

      const vx = p.x + N.x * cosA * rx + B.x * sinA * ry;
      const vy = p.y + N.y * cosA * rx + B.y * sinA * ry;
      const vz = p.z + N.z * cosA * rx + B.z * sinA * ry;
      positions.push(vx, vy, vz);
      uvs.push(t, u);
      if (colorFn) {
        colorFn(t, angle, tmpCol);
        colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
      }
    }
  }

  for (let i = 0; i < tubularSegments; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      // Outward CCW winding: (dP/dAngle) × (dP/dt) = +(N cosA + B sinA)
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  if (capEnds) {
    const startCenter = positions.length / 3;
    const p0 = curve.getPointAt(0);
    positions.push(p0.x, p0.y, p0.z);
    uvs.push(0, 0.5);
    if (colorFn) {
      colorFn(0, 0, tmpCol);
      tmpCol.multiplyScalar(0.85);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
    for (let j = 0; j < radialSegments; j++) {
      indices.push(startCenter, j, j + 1);
    }

    const endCenter = positions.length / 3;
    const p1 = curve.getPointAt(1);
    const base = tubularSegments * cols;
    positions.push(p1.x, p1.y, p1.z);
    uvs.push(1, 0.5);
    if (colorFn) {
      colorFn(1, 0, tmpCol);
      tmpCol.multiplyScalar(0.85);
      colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
    }
    for (let j = 0; j < radialSegments; j++) {
      indices.push(endCenter, base + j + 1, base + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colorFn) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Paints uniform/shaded vertex color on a primitive geometry so merged AO blends seamlessly. */
function tintGeometry(
  geo: THREE.BufferGeometry,
  colorHex: string,
  modulate?: (x: number, y: number, z: number, out: THREE.Color) => void
): THREE.BufferGeometry {
  const pos = geo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const base = new THREE.Color(colorHex);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    tmp.copy(base);
    if (modulate) modulate(pos.getX(i), pos.getY(i), pos.getZ(i), tmp);
    cols[i * 3] = tmp.r;
    cols[i * 3 + 1] = tmp.g;
    cols[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return geo;
}

function bakePart(
  geo: THREE.BufferGeometry,
  pos: [number, number, number],
  rot: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1]
): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]));
  m.compose(new THREE.Vector3(pos[0], pos[1], pos[2]), q, new THREE.Vector3(scale[0], scale[1], scale[2]));
  geo.applyMatrix4(m);
  return geo;
}

/** Natural S-curve spine centerline (cervical lordosis, thoracic kyphosis, lumbar lordosis). */
function spineZ(y: number): number {
  if (y > 1.02) return 0.01 + Math.sin(((y - 1.02) / 0.20) * Math.PI) * 0.018;
  if (y > 0.34) {
    const t = (y - 0.34) / 0.68;
    return -0.088 - Math.sin(t * Math.PI) * 0.058;
  }
  if (y > -0.14) {
    const t = (y + 0.14) / 0.48;
    return -0.098 + Math.sin(t * Math.PI) * 0.044;
  }
  return -0.112;
}

// ─── Anatomical Surface Sculpting Functions (true facial & muscular relief) ───

function sculptHeadFace(y: number, theta: number, depth = 1) {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const front = Math.max(0, cosT);
  const back = Math.max(0, -cosT);
  const lat = Math.abs(sinT);
  const signedA = Math.abs(Math.atan2(sinT, cosT)); // 0 = dead front, PI = dead back

  // Brow ridge / supraorbital arch
  const brow = 0.011 * gauss(y, 1.405, 0.022) * gauss(signedA, 0.34, 0.32) * Math.pow(front, 1.4);
  const glabella = -0.005 * gauss(y, 1.388, 0.018) * Math.pow(front, 10);

  // Recessed orbital sockets
  const socket = -0.016 * gauss(y, 1.352, 0.027) * gauss(signedA, 0.42, 0.18) * Math.pow(front, 2.2);

  // Integrated sculpted nose bridge, dorsum, tip, and alae (NO stuck-on cone!)
  const noseCenter = gauss(signedA, 0.0, 0.11);
  const noseBridge = 0.021 * gauss(y, 1.348, 0.042) * noseCenter;
  const noseTip = 0.022 * gauss(y, 1.298, 0.021) * gauss(signedA, 0.0, 0.12);
  const noseAlae = 0.009 * gauss(y, 1.292, 0.015) * gauss(signedA, 0.145, 0.075);

  // Subtle cheekbone / zygomatic arch prominence + hollow below cheek
  const cheekBone = 0.012 * gauss(y, 1.305, 0.028) * gauss(signedA, 0.68, 0.25) * Math.pow(front, 0.8);
  const cheekHollow = -0.008 * gauss(y, 1.235, 0.036) * gauss(signedA, 0.72, 0.26);

  // Philtrum & sculpted upper/lower lips
  const upperLip = 0.011 * gauss(y, 1.246, 0.012) * gauss(signedA, 0.0, 0.24) * front;
  const mouthCleft = -0.009 * gauss(y, 1.232, 0.007) * gauss(signedA, 0.0, 0.25) * front;
  const lowerLip = 0.010 * gauss(y, 1.219, 0.012) * gauss(signedA, 0.0, 0.20) * front;

  // Chin prominence & sharp jawline mandibular angle
  const chinFold = -0.007 * gauss(y, 1.204, 0.012) * gauss(signedA, 0.0, 0.22) * front;
  const chin = 0.013 * gauss(y, 1.182, 0.020) * gauss(signedA, 0.0, 0.22) * front;
  const jawAngle = 0.010 * gauss(y, 1.225, 0.028) * gauss(signedA, 1.28, 0.22);

  // Subtle occipital bun & nape hollow at back of skull
  const occiput = 0.012 * gauss(y, 1.40, 0.055) * Math.pow(back, 2.0);
  const nape = -0.010 * gauss(y, 1.26, 0.035) * Math.pow(back, 2.2);

  // Subtle temple flatten
  const temple = -0.006 * gauss(y, 1.42, 0.045) * gauss(lat, 0.94, 0.14);

  const dz = (brow + glabella + socket + noseBridge + noseTip + noseAlae + upperLip + mouthCleft + lowerLip + chinFold + chin) * depth;
  const dr = (cheekBone + cheekHollow + jawAngle + occiput + nape + temple) * depth;
  return { dr, dz };
}

function sculptTorsoAnatomy(y: number, theta: number, depth = 1) {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const front = Math.max(0, cosT);
  const back = Math.max(0, -cosT);
  const lat = Math.abs(sinT);

  // Clavicle ridge & suprasternal notch
  const clavicle = 0.012 * gauss(y, 0.905, 0.018) * gauss(lat, 0.45, 0.34) * Math.pow(front, 1.2);
  const sternalNotch = -0.011 * gauss(y, 0.895, 0.025) * Math.pow(front, 12);

  // Fan-shaped Pectoralis Major with sharp lower inframammary border
  const pecY = gauss(y, 0.725, 0.095) * (y > 0.625 ? 1.0 : 0.68);
  const pec = 0.036 * pecY * gauss(lat, 0.45, 0.28) * Math.pow(front, 1.45);
  const sternalCleft = -0.014 * Math.pow(front, 10) * gauss(y, 0.72, 0.12);

  // Ribcage serratus subtle ridges & costal arch
  const serratus = 0.007 * gauss(y, 0.51, 0.09) * gauss(lat, 0.82, 0.16) * (0.65 + 0.35 * Math.sin(y * 78));

  // Rectus Abdominis (6-pack segmented + linea alba vertical furrow)
  const absEnv = gauss(y, 0.33, 0.20) * gauss(lat, 0.21, 0.145) * Math.pow(front, 2.0);
  const absSeg = 0.62 + 0.38 * Math.cos((y - 0.49) * Math.PI * 10.5);
  const abs = 0.015 * absEnv * absSeg;
  const lineaAlba = -0.012 * Math.pow(front, 12) * gauss(y, 0.30, 0.28);

  // External obliques & iliac crest (V-line)
  const oblique = 0.014 * gauss(y, 0.16, 0.11) * gauss(lat, 0.86, 0.18);
  const inguinal = -0.009 * gauss(y, 0.00 + (1 - lat) * -0.10, 0.028) * Math.pow(front, 1.3);

  // Sternocleidomastoid (SCM) V-cords on anterior neck
  const scmLat = 0.10 + (y - 0.94) * 1.4;
  const scm = 0.009 * gauss(y, 1.04, 0.09) * gauss(lat, Math.min(0.65, Math.max(0.08, scmLat)), 0.13) * Math.pow(front, 1.3);
  const adamsApple = 0.006 * gauss(y, 1.06, 0.022) * Math.pow(front, 14);

  // Posterior: Trapezius diamond, Scapula fullness, Latissimus dorsi V-taper
  const trap = 0.016 * gauss(y, 0.88, 0.08) * gauss(lat, 0.24, 0.26) * Math.pow(back, 1.3);
  const scap = 0.024 * gauss(y, 0.72, 0.12) * gauss(lat, 0.48, 0.24) * Math.pow(back, 1.4);
  const latBack = 0.018 * gauss(y, 0.50, 0.15) * gauss(lat, 0.70, 0.22) * Math.pow(back, 1.0);
  const spineFurrow = -0.018 * Math.pow(back, 12) * gauss(y, 0.46, 0.38);

  // Gluteus maximus + gluteal cleft + infragluteal fold
  const glute = 0.036 * gauss(y, -0.085, 0.105) * gauss(lat, 0.39, 0.27) * Math.pow(back, 1.4);
  const gluteCleft = -0.026 * Math.pow(back, 14) * gauss(y, -0.105, 0.12);
  const gluteFold = -0.013 * gauss(y, -0.19, 0.025) * gauss(lat, 0.38, 0.3) * Math.pow(back, 1.5);

  const dr = (
    clavicle + sternalNotch + pec + sternalCleft + serratus +
    abs + lineaAlba + oblique + inguinal + scm + adamsApple +
    trap + scap + latBack + spineFurrow + glute + gluteCleft + gluteFold
  ) * depth;
  return { dr };
}

function sculptArmAnatomy(y: number, theta: number, depth = 1) {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const front = Math.max(0, cosT);
  const back = Math.max(0, -cosT);
  const lat = Math.abs(sinT);

  // Distinct 3-head deltoid cap wrapping the shoulder
  const deltoid = 0.018 * gauss(y, 0.80, 0.085) * (0.65 + 0.35 * lat);
  // Biceps belly (anterior) & triceps horseshoe (posterior)
  const biceps = 0.015 * gauss(y, 0.56, 0.105) * Math.pow(front, 1.6);
  const triceps = 0.013 * gauss(y, 0.58, 0.115) * Math.pow(back, 1.5);
  // Elbow antecubital crease
  const elbowFold = -0.008 * gauss(y, 0.37, 0.03) * front;
  // Forearm brachioradialis bulge below elbow
  const forearm = 0.011 * gauss(y, 0.26, 0.085) * (0.7 + 0.3 * front);

  return { dr: (deltoid + biceps + triceps + elbowFold + forearm) * depth };
}

function sculptLegAnatomy(y: number, theta: number, side: 1 | -1, depth = 1) {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const front = Math.max(0, cosT);
  const back = Math.max(0, -cosT);
  const medial = Math.max(0, -side * sinT);
  const lateral = Math.max(0, side * sinT);

  // Quadriceps sweep (rectus femoris + vastus lateralis + vastus medialis teardrop)
  const rectus = 0.015 * gauss(y, -0.46, 0.17) * Math.pow(front, 2.2);
  const vastLat = 0.014 * gauss(y, -0.48, 0.16) * lateral;
  const vastMed = 0.012 * gauss(y, -0.68, 0.08) * Math.pow(front, 1.2) * medial;
  // Hamstring fullness
  const hams = 0.013 * gauss(y, -0.48, 0.16) * Math.pow(back, 1.5);
  // Patella kneecap + popliteal hollow
  const patella = 0.011 * gauss(y, -0.82, 0.038) * Math.pow(front, 4.0);
  const popliteal = -0.012 * gauss(y, -0.82, 0.048) * Math.pow(back, 2.4);
  // Asymmetric medial/lateral gastrocnemius calf bellies
  const calfMed = 0.018 * gauss(y, -1.03, 0.105) * Math.pow(back, 1.3) * (0.55 + 0.65 * medial);
  const calfLat = 0.014 * gauss(y, -0.99, 0.095) * Math.pow(back, 1.3) * (0.55 + 0.55 * lateral);
  // Sharp shin bone crest (tibia)
  const shin = 0.005 * gauss(y, -1.16, 0.22) * Math.pow(front, 8);
  // Ankle malleoli bumps
  const malleolus = 0.007 * gauss(y, -1.46, 0.028) * (medial + lateral * 0.9);

  return { dr: (rectus + vastLat + vastMed + hams + patella + popliteal + calfMed + calfLat + shin + malleolus) * depth };
}

// ─── Vertex Color / Ambient Occlusion & Écorché Tendon Painters ───

const _cMuscleDeep = new THREE.Color('#8c2d2a');
const _cMuscleBright = new THREE.Color('#b44842');
const _cTendon = new THREE.Color('#d8cab6');
const _cSep = new THREE.Color('#3b1212');

function colorTorsoMuscle(y: number, theta: number, _rowT: number, out: THREE.Color) {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const front = Math.max(0, cosT);
  const back = Math.max(0, -cosT);
  const lat = Math.abs(sinT);

  // Start with rich oxblood muscle base with brighter bellies on chest/abs/lats
  const belly = clamp01(
    gauss(y, 0.72, 0.11) * gauss(lat, 0.45, 0.28) * front +
    gauss(y, 0.34, 0.19) * gauss(lat, 0.22, 0.16) * front * 0.8 +
    gauss(y, 0.70, 0.15) * gauss(lat, 0.48, 0.28) * back * 0.85
  );
  out.copy(_cMuscleDeep).lerp(_cMuscleBright, belly);

  // Pale ivory tendon / aponeurosis sheets (linea alba, sternal plate, rectus sheath edges, thoracolumbar fascia)
  const lineaAlba = Math.pow(front, 16) * gauss(y, 0.35, 0.34) * 0.85;
  const sternumAp = Math.pow(front, 10) * gauss(y, 0.73, 0.12) * 0.65;
  const absLines = gauss(lat, 0.21, 0.15) * front * Math.pow(Math.max(0, -Math.cos((y - 0.49) * Math.PI * 10.5)), 8) * gauss(y, 0.32, 0.18) * 0.48;
  const lumbarFascia = Math.pow(back, 3.2) * gauss(y, 0.12, 0.14) * 0.72;
  const inguinalBand = gauss(y, -0.02 - (1 - lat) * 0.08, 0.022) * front * 0.62;
  const clavicleTendon = gauss(y, 0.905, 0.018) * gauss(lat, 0.46, 0.34) * front * 0.55;
  const tendonAmt = clamp01(lineaAlba + sternumAp + absLines + lumbarFascia + inguinalBand + clavicleTendon);
  out.lerp(_cTendon, tendonAmt);

  // Darken deep anatomical crevices (spine groove, glute cleft, axilla, pec lower crease)
  const spineAO = Math.pow(back, 12) * gauss(y, 0.46, 0.36) * 0.45;
  const gluteAO = Math.pow(back, 14) * gauss(y, -0.105, 0.12) * 0.55;
  const pecLineAO = gauss(y, 0.615, 0.016) * gauss(lat, 0.44, 0.28) * front * 0.38;
  const ao = clamp01(spineAO + gluteAO + pecLineAO);
  out.lerp(_cSep, ao);
}

function colorLimbMuscle(y: number, theta: number, isLeg: boolean, out: THREE.Color) {
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);
  const lat = Math.abs(sinT);
  const back = Math.max(0, -cosT);
  const front = Math.max(0, cosT);

  out.copy(_cMuscleDeep).lerp(_cMuscleBright, 0.45 * (isLeg ? front * 0.8 + back * 0.4 : front * 0.7 + lat * 0.4));

  if (isLeg) {
    // Iliotibial (IT) band running down outer thigh + patellar tendon + Achilles tendon
    const itBand = Math.pow(lat, 8) * gauss(y, -0.49, 0.24) * 0.58;
    const kneeTendon = gauss(y, -0.82, 0.068) * (0.55 + 0.35 * front);
    const achilles = gauss(y, -1.36, 0.14) * Math.pow(back, 2.2) * 0.78;
    const ankleTendon = gauss(y, -1.48, 0.05) * 0.68;
    out.lerp(_cTendon, clamp01(itBand + kneeTendon + achilles + ankleTendon));
  } else {
    // Bicep/elbow aponeurosis + wrist flexor tendons + shoulder acromion
    const elbowTendon = gauss(y, 0.36, 0.055) * 0.52;
    const wristTendon = gauss(y, 0.05, 0.07) * 0.72;
    const deltoidSep = gauss(y, 0.70, 0.02) * 0.28;
    out.lerp(_cTendon, clamp01(elbowTendon + wristTendon));
    out.lerp(_cSep, deltoidSep);
  }
}

function colorHeadMuscle(y: number, theta: number, _rowT: number, out: THREE.Color) {
  const cosT = Math.cos(theta);
  const front = Math.max(0, cosT);
  const signedA = Math.abs(Math.atan2(Math.sin(theta), cosT));

  out.copy(_cMuscleDeep).lerp(_cMuscleBright, 0.35 * front);
  // Temporalis/galea aponeurotica pale crown cap
  const galea = gauss(y, 1.54, 0.09) * 0.62;
  // Darkened eye sockets
  const socketAO = gauss(y, 1.352, 0.028) * gauss(signedA, 0.42, 0.18) * front * 0.65;
  out.lerp(_cTendon, clamp01(galea));
  out.lerp(_cSep, clamp01(socketAO));
}

const _cSkinBase = new THREE.Color('#a48374');
const _cSkinWarm = new THREE.Color('#bc8b7c');
const _cSkinShadow = new THREE.Color('#4c342d');

function colorSkinSurface(y: number, theta: number, region: 'head' | 'torso' | 'arm' | 'leg', out: THREE.Color) {
  const cosT = Math.cos(theta);
  const front = Math.max(0, cosT);
  const back = Math.max(0, -cosT);
  const lat = Math.abs(Math.sin(theta));
  const signedA = Math.abs(Math.atan2(Math.sin(theta), cosT));

  out.copy(_cSkinBase);
  if (region === 'head') {
    const blush = gauss(y, 1.30, 0.036) * gauss(signedA, 0.56, 0.25) * front * 0.42;
    const lip = gauss(y, 1.233, 0.015) * gauss(signedA, 0.0, 0.22) * front * 0.55;
    const browLit = gauss(y, 1.408, 0.022) * front * 0.22;
    const noseLit = gauss(y, 1.320, 0.038) * gauss(signedA, 0.0, 0.11) * front * 0.25;
    const eyeAO = gauss(y, 1.352, 0.028) * gauss(signedA, 0.42, 0.17) * front * 0.62;
    const cheekHollowAO = gauss(y, 1.235, 0.035) * gauss(signedA, 0.72, 0.26) * 0.28;
    const chinAO = gauss(y, 1.155, 0.028) * front * 0.45;
    const noseUnderAO = gauss(y, 1.278, 0.013) * gauss(signedA, 0.0, 0.14) * front * 0.52;
    const mouthAO = gauss(y, 1.232, 0.008) * gauss(signedA, 0.0, 0.24) * front * 0.42;
    out.lerp(_cSkinWarm, clamp01(blush + lip + browLit + noseLit));
    out.lerp(_cSkinShadow, clamp01(eyeAO + cheekHollowAO + chinAO + noseUnderAO + mouthAO));
  } else if (region === 'torso') {
    const pecLit = gauss(y, 0.74, 0.085) * gauss(lat, 0.44, 0.25) * front * 0.26;
    const sternAO = Math.pow(front, 12) * gauss(y, 0.72, 0.12) * 0.38;
    const absAO = Math.pow(front, 12) * gauss(y, 0.30, 0.26) * 0.28;
    const spineAO = Math.pow(back, 12) * gauss(y, 0.46, 0.36) * 0.46;
    const gluteAO = Math.pow(back, 14) * gauss(y, -0.105, 0.12) * 0.52;
    const underPecAO = gauss(y, 0.625, 0.022) * gauss(lat, 0.45, 0.26) * front * 0.44;
    const clavicleAO = gauss(y, 0.935, 0.022) * gauss(lat, 0.42, 0.28) * front * 0.32;
    const neckAO = gauss(y, 1.12, 0.04) * front * 0.26;
    out.lerp(_cSkinWarm, clamp01(pecLit));
    out.lerp(_cSkinShadow, clamp01(sternAO + absAO + spineAO + gluteAO + underPecAO + clavicleAO + neckAO));
  } else if (region === 'arm') {
    const deltLit = gauss(y, 0.79, 0.08) * lat * 0.20;
    const elbowAO = gauss(y, 0.37, 0.032) * front * 0.32;
    out.lerp(_cSkinWarm, deltLit);
    out.lerp(_cSkinShadow, elbowAO);
  } else if (region === 'leg') {
    const kneeWarm = gauss(y, -0.82, 0.055) * front * 0.30;
    const backKneeAO = gauss(y, -0.82, 0.05) * back * 0.38;
    const calfAO = gauss(y, -1.16, 0.08) * back * 0.22;
    out.lerp(_cSkinWarm, kneeWarm);
    out.lerp(_cSkinShadow, clamp01(backKneeAO + calfAO));
  }
}

export interface HumanBodyLayers {
  skinGroup: THREE.Group;
  muscleGroup: THREE.Group;
  skeletonGroup: THREE.Group;
  skinMaterials: THREE.MeshStandardMaterial[];
  muscleMaterials: THREE.MeshStandardMaterial[];
  boneMaterials: THREE.MeshStandardMaterial[];
  disposables: { dispose: () => void }[];
  interactiveMeshes: THREE.Object3D[];
}

// ─── Classical 8-Head Adult Proportions (Cross-Sections) ───

function getHeadSections(scale: number): CrossSection[] {
  return interpolateSections(
    [
      { y: 1.13, rx: 0.068 * scale, rzFront: 0.072 * scale, rzBack: 0.066 * scale, cz: 0.012 },
      { y: 1.165, rx: 0.076 * scale, rzFront: 0.105 * scale, rzBack: 0.072 * scale, cz: 0.018 },
      { y: 1.225, rx: 0.104 * scale, rzFront: 0.126 * scale, rzBack: 0.092 * scale, cz: 0.012 },
      { y: 1.295, rx: 0.118 * scale, rzFront: 0.132 * scale, rzBack: 0.116 * scale, cz: 0.006 },
      { y: 1.365, rx: 0.124 * scale, rzFront: 0.134 * scale, rzBack: 0.136 * scale, cz: -0.002 },
      { y: 1.445, rx: 0.128 * scale, rzFront: 0.132 * scale, rzBack: 0.142 * scale, cz: -0.008 },
      { y: 1.525, rx: 0.108 * scale, rzFront: 0.106 * scale, rzBack: 0.122 * scale, cz: -0.010 },
      { y: 1.585, rx: 0.058 * scale, rzFront: 0.056 * scale, rzBack: 0.066 * scale, cz: -0.010 },
      { y: 1.608, rx: 0.014 * scale, rzFront: 0.014 * scale, rzBack: 0.014 * scale, cz: -0.010 },
    ],
    26
  );
}

function getTorsoSections(scale: number): CrossSection[] {
  return interpolateSections(
    [
      { y: -0.185, rx: 0.102 * scale, rzFront: 0.095 * scale, rzBack: 0.104 * scale, cz: -0.004, pinch: 0.12 },
      { y: -0.135, rx: 0.215 * scale, rzFront: 0.134 * scale, rzBack: 0.165 * scale, cz: -0.010, pinch: 0.14 },
      { y: -0.05, rx: 0.270 * scale, rzFront: 0.148 * scale, rzBack: 0.180 * scale, cz: -0.008, pinch: 0.09 },
      { y: 0.05, rx: 0.264 * scale, rzFront: 0.148 * scale, rzBack: 0.156 * scale, cz: 0.001, pinch: 0.05 },
      { y: 0.16, rx: 0.234 * scale, rzFront: 0.144 * scale, rzBack: 0.138 * scale, cz: 0.006, pinch: 0.06 },
      { y: 0.30, rx: 0.246 * scale, rzFront: 0.156 * scale, rzBack: 0.146 * scale, cz: 0.009, pinch: 0.06 },
      { y: 0.48, rx: 0.284 * scale, rzFront: 0.178 * scale, rzBack: 0.164 * scale, cz: 0.012, pinch: 0.07 },
      { y: 0.68, rx: 0.326 * scale, rzFront: 0.198 * scale, rzBack: 0.178 * scale, cz: 0.012, pinch: 0.08 },
      { y: 0.84, rx: 0.344 * scale, rzFront: 0.172 * scale, rzBack: 0.162 * scale, cz: 0.006, pinch: 0.05 },
      { y: 0.93, rx: 0.256 * scale, rzFront: 0.132 * scale, rzBack: 0.132 * scale, cz: 0.003 },
      { y: 1.00, rx: 0.132 * scale, rzFront: 0.094 * scale, rzBack: 0.096 * scale, cz: 0.006 },
      { y: 1.08, rx: 0.088 * scale, rzFront: 0.082 * scale, rzBack: 0.084 * scale, cz: 0.009 },
      { y: 1.18, rx: 0.084 * scale, rzFront: 0.080 * scale, rzBack: 0.080 * scale, cz: 0.014 },
    ],
    34
  );
}

function getArmSections(side: 1 | -1, scale: number): CrossSection[] {
  // Starts nestled seamlessly inside torso shoulder capsule so zero harsh step appears!
  return interpolateSections(
    [
      { y: 0.01, rx: 0.044 * scale, rzFront: 0.036 * scale, rzBack: 0.036 * scale, cx: side * 0.562, cz: 0.028 },
      { y: 0.20, rx: 0.064 * scale, rzFront: 0.066 * scale, rzBack: 0.064 * scale, cx: side * 0.520, cz: 0.010 },
      { y: 0.36, rx: 0.062 * scale, rzFront: 0.064 * scale, rzBack: 0.062 * scale, cx: side * 0.482, cz: -0.008 },
      { y: 0.56, rx: 0.078 * scale, rzFront: 0.082 * scale, rzBack: 0.078 * scale, cx: side * 0.435, cz: -0.005 },
      { y: 0.76, rx: 0.094 * scale, rzFront: 0.096 * scale, rzBack: 0.094 * scale, cx: side * 0.382, cz: -0.002 },
      { y: 0.85, rx: 0.098 * scale, rzFront: 0.098 * scale, rzBack: 0.096 * scale, cx: side * 0.320, cz: 0.0 },
      { y: 0.90, rx: 0.062 * scale, rzFront: 0.068 * scale, rzBack: 0.066 * scale, cx: side * 0.228, cz: 0.002 },
    ],
    22
  );
}

function getLegSections(side: 1 | -1, scale: number): CrossSection[] {
  // Natural Q-angle tapering upward cleanly inside the rounded hip/glute capsule
  return interpolateSections(
    [
      { y: -1.50, rx: 0.048 * scale, rzFront: 0.054 * scale, rzBack: 0.060 * scale, cx: side * 0.165, cz: -0.002 },
      { y: -1.32, rx: 0.064 * scale, rzFront: 0.060 * scale, rzBack: 0.078 * scale, cx: side * 0.166, cz: -0.010 },
      { y: -1.06, rx: 0.086 * scale, rzFront: 0.076 * scale, rzBack: 0.106 * scale, cx: side * 0.168, cz: -0.018 },
      { y: -0.82, rx: 0.078 * scale, rzFront: 0.084 * scale, rzBack: 0.074 * scale, cx: side * 0.164, cz: 0.010 },
      { y: -0.58, rx: 0.114 * scale, rzFront: 0.124 * scale, rzBack: 0.112 * scale, cx: side * 0.158, cz: 0.008 },
      { y: -0.32, rx: 0.142 * scale, rzFront: 0.138 * scale, rzBack: 0.148 * scale, cx: side * 0.146, cz: 0.001 },
      { y: -0.10, rx: 0.144 * scale, rzFront: 0.136 * scale, rzBack: 0.154 * scale, cx: side * 0.128, cz: -0.006 },
      { y: 0.01, rx: 0.122 * scale, rzFront: 0.114 * scale, rzBack: 0.134 * scale, cx: side * 0.118, cz: -0.008 },
    ],
    26
  );
}

/** Solid skin-toned pinna (sculpted shell, helix rim, lobe) flush on the temporal bone. */
function buildSculptedEar(side: 1 | -1, scale: number): THREE.BufferGeometry {
  const H = 0.031 * scale;
  const W = 0.017 * scale;
  const cx = side * 0.1265 * scale;
  const cy = 1.356;
  const cz = -0.008 * scale;
  const rimNarrow = (yn: number) => 1 - 0.38 * Math.pow(Math.abs(yn), 1.5);
  const flare = (z: number) => (cz - z) * 0.30;

  const shell = new THREE.SphereGeometry(1, 18, 14);
  {
    const pos = shell.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const vy = v.y;
      const z = cz + v.z * W * rimNarrow(vy);
      const x = cx + side * (0.0025 * scale + v.x * 0.0022 * scale + flare(z));
      pos.setXYZ(i, x, cy + vy * H, z);
    }
    shell.computeVertexNormals();
  }
  const shellGeo = bakePart(shell, [0, 0, 0], [0, 0, 0], [1, 1, 1]);

  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const a = THREE.MathUtils.lerp(-0.7, 2.95, t);
    const yn = Math.cos(a);
    const zn = -Math.sin(a);
    const z = cz + zn * W * rimNarrow(yn);
    pts.push(new THREE.Vector3(cx + side * (0.0045 * scale + flare(z)), cy + yn * H, z));
  }
  const helix = buildVariableTube(pts, 16, 6, () => ({
    rx: 0.0022 * scale,
    ry: 0.0026 * scale,
  }));
  const lobe = bakePart(
    new THREE.SphereGeometry(0.007 * scale, 10, 8),
    [cx + side * 0.004 * scale, cy - H + 0.001, cz - 0.001],
    [0, 0, 0],
    [0.55, 1.0, 1.0]
  );
  return mergeNormalizedGeometries([shellGeo, helix, lobe]);
}

/** Sculpted anatomical palm + tapered 3-phalanx articulated fingers + flush rounded nails. */
function appendHandGeos(
  side: 1 | -1,
  bodyOut: THREE.BufferGeometry[],
  nailOut: THREE.BufferGeometry[] | null,
  scale: number,
  colorHex: string
) {
  const groupMat = new THREE.Matrix4();
  const groupQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, side * 0.22, side * 0.16));
  groupMat.compose(new THREE.Vector3(side * 0.562, 0.01, 0.030), groupQ, new THREE.Vector3(1, 1, 1));

  const push = (g: THREE.BufferGeometry, tint = colorHex) => {
    tintGeometry(g, tint);
    g.applyMatrix4(groupMat);
    bodyOut.push(g);
  };

  // Sculpted palm (wider across knuckles, tapered to wrist)
  push(bakePart(new THREE.SphereGeometry(0.052 * scale, 12, 10), [0, -0.056, 0], [0, 0, 0], [1.02, 1.24, 0.42]));
  // Thenar (thumb) muscular pad
  push(bakePart(new THREE.SphereGeometry(0.032 * scale, 10, 8), [-side * 0.028, -0.052, 0.016], [0, 0, side * 0.3], [0.9, 1.25, 0.65]));

  const fingerSpecs = [
    { x: -side * 0.036, y: -0.105, len: 0.098, r: 0.0125, splay: -side * 0.07 },
    { x: -side * 0.012, y: -0.109, len: 0.110, r: 0.0130, splay: -side * 0.01 },
    { x: side * 0.012, y: -0.106, len: 0.102, r: 0.0122, splay: side * 0.03 },
    { x: side * 0.034, y: -0.098, len: 0.080, r: 0.0108, splay: side * 0.09 },
  ];

  fingerSpecs.forEach((f) => {
    const fPts = [
      new THREE.Vector3(f.x, f.y, 0.0),
      new THREE.Vector3(f.x + f.splay * 0.4, f.y - f.len * 0.48, 0.008),
      new THREE.Vector3(f.x + f.splay * 0.7, f.y - f.len, 0.020),
    ];
    const fg = buildVariableTube(fPts, 8, 7, (t) => {
      const taper = 1 - t * 0.28 + 0.06 * Math.sin(t * Math.PI * 3);
      return { rx: f.r * scale * taper, ry: f.r * scale * taper * 0.88 };
    });
    push(fg);

    if (nailOut) {
      const n = bakePart(
        new THREE.SphereGeometry(f.r * scale * 0.72, 8, 6),
        [f.x + f.splay * 0.68, f.y - f.len * 0.90, 0.026],
        [0.18, 0, 0],
        [0.92, 1.35, 0.26]
      );
      n.applyMatrix4(groupMat);
      nailOut.push(n);
    }
  });

  // Natural opposable thumb
  const thumbPts = [
    new THREE.Vector3(-side * 0.044, -0.048, 0.014),
    new THREE.Vector3(-side * 0.068, -0.086, 0.028),
    new THREE.Vector3(-side * 0.072, -0.126, 0.042),
  ];
  push(buildVariableTube(thumbPts, 7, 7, (t) => ({ rx: 0.0145 * scale * (1 - t * 0.25), ry: 0.013 * scale * (1 - t * 0.25) })));
}

/** Sculpted arched foot (heel calcaneus + plantar arch + sloped instep + subtle forefoot contour). */
function appendFootGeo(side: 1 | -1, out: THREE.BufferGeometry[], scale: number, colorHex: string) {
  const footPts = [
    new THREE.Vector3(side * 0.165, -1.552, -0.036),
    new THREE.Vector3(side * 0.166, -1.540, 0.025),
    new THREE.Vector3(side * 0.168, -1.556, 0.105),
    new THREE.Vector3(side * 0.170, -1.564, 0.182),
  ];
  const fg = buildVariableTube(footPts, 12, 10, (t, angle) => {
    const sinA = Math.sin(angle);
    const widthProfile = t < 0.3 ? 0.044 : 0.044 + (t - 0.3) * 0.026 - Math.max(0, t - 0.8) * 0.095;
    const heightProfile = (1 - t * 0.56) * 0.048;
    // Slight plantar flatten on bottom
    const bottomFlat = sinA < 0 ? 0.62 : 1.0;
    return {
      rx: Math.max(0.012, widthProfile * scale),
      ry: Math.max(0.010, heightProfile * scale * bottomFlat),
    };
  });
  tintGeometry(fg, colorHex);
  out.push(fg);
}

/** Builds a curved bone with flared anatomical epiphyses/condyles. */
function buildLongBone(
  pts: THREE.Vector3[],
  shaftR: number,
  proximalFlare: number,
  distalFlare: number,
  segs = 12,
  radial = 8
): THREE.BufferGeometry {
  return buildVariableTube(
    pts,
    segs,
    radial,
    (t) => {
      const pEnd = Math.pow(1 - t, 3.2) * (proximalFlare - 1);
      const dEnd = Math.pow(t, 3.2) * (distalFlare - 1);
      const r = shaftR * (1 + pEnd + dEnd);
      return { rx: r, ry: r * 0.94 };
    },
    (t, _a, out) => {
      // Slightly warmer darker epiphyses at joint ends for museum bone realism
      const endShade = 0.84 + 0.16 * Math.sin(t * Math.PI);
      out.setRGB(0.95 * endShade, 0.91 * endShade, 0.83 * endShade);
    }
  );
}

export function buildHumanBody(textures: AnatomyTextureSet, accentHex: string): HumanBodyLayers {
  const disposables: { dispose: () => void }[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  const skinMaterials: THREE.MeshStandardMaterial[] = [];
  const muscleMaterials: THREE.MeshStandardMaterial[] = [];
  const boneMaterials: THREE.MeshStandardMaterial[] = [];

  // ── 1. SCULPTED ALABASTER-WARM SURFACE SKIN SHELL (3 merged draw calls) ──
  const skinGroup = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c9ad9f'), // balanced with vertex AO so form never clips to white!
    vertexColors: true,
    bumpMap: textures.skinBump,
    bumpScale: 0.007,
    roughness: 0.66,
    metalness: 0.0,
    envMapIntensity: 0.36,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.FrontSide,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.0,
  });
  const nailMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c9a89d'),
    roughness: 0.26,
    metalness: 0.02,
    transparent: true,
    opacity: 0.92,
  });
  const earMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#96654f'),
    roughness: 0.74,
    metalness: 0.0,
    transparent: true,
    opacity: 0.95,
  });
  skinMaterials.push(skinMat, nailMat, earMat);
  disposables.push(skinMat, nailMat, earMat);

  const skinGeos: THREE.BufferGeometry[] = [
    buildLoftedMesh(
      getHeadSections(1.03),
      32,
      true,
      true,
      (y, t) => sculptHeadFace(y, t, 0.95),
      (y, t, _r, out) => colorSkinSurface(y, t, 'head', out)
    ),
    buildLoftedMesh(
      getTorsoSections(1.03),
      34,
      true,
      true,
      (y, t) => sculptTorsoAnatomy(y, t, 0.72),
      (y, t, _r, out) => colorSkinSurface(y, t, 'torso', out)
    ),
    buildLoftedMesh(
      getArmSections(-1, 1.03),
      20,
      true,
      true,
      (y, t) => sculptArmAnatomy(y, t, 0.65),
      (y, t, _r, out) => colorSkinSurface(y, t, 'arm', out)
    ),
    buildLoftedMesh(
      getArmSections(1, 1.03),
      20,
      true,
      true,
      (y, t) => sculptArmAnatomy(y, t, 0.65),
      (y, t, _r, out) => colorSkinSurface(y, t, 'arm', out)
    ),
    buildLoftedMesh(
      getLegSections(-1, 1.03),
      22,
      true,
      true,
      (y, t) => sculptLegAnatomy(y, t, -1, 0.68),
      (y, t, _r, out) => colorSkinSurface(y, t, 'leg', out)
    ),
    buildLoftedMesh(
      getLegSections(1, 1.03),
      22,
      true,
      true,
      (y, t) => sculptLegAnatomy(y, t, 1, 0.68),
      (y, t, _r, out) => colorSkinSurface(y, t, 'leg', out)
    ),
  ];
  const nailGeos: THREE.BufferGeometry[] = [];
  appendHandGeos(-1, skinGeos, nailGeos, 1.02, '#a48374');
  appendHandGeos(1, skinGeos, nailGeos, 1.02, '#a48374');
  appendFootGeo(-1, skinGeos, 1.02, '#9a7a6b');
  appendFootGeo(1, skinGeos, 1.02, '#9a7a6b');

  const mergedSkinGeo = mergeNormalizedGeometries(skinGeos);
  const mergedNailGeo = mergeNormalizedGeometries(nailGeos);
  const mergedEarGeo = mergeNormalizedGeometries([buildSculptedEar(-1, 1.03), buildSculptedEar(1, 1.03)]);
  disposables.push(mergedSkinGeo, mergedNailGeo, mergedEarGeo);

  const skinMesh = new THREE.Mesh(mergedSkinGeo, skinMat);
  skinMesh.userData.organId = 'skin';
  skinMesh.renderOrder = 30;
  const nailMesh = new THREE.Mesh(mergedNailGeo, nailMat);
  nailMesh.userData.organId = 'nails';
  nailMesh.renderOrder = 30;
  const earMesh = new THREE.Mesh(mergedEarGeo, earMat);
  earMesh.userData.organId = 'ears';
  earMesh.renderOrder = 30;

  skinGroup.add(skinMesh, nailMesh, earMesh);
  interactiveMeshes.push(skinMesh, nailMesh, earMesh);

  // ── 2. MUSEUM ÉCORCHÉ MUSCULAR LAYER (1 merged draw call w/ baked tendon aprons!) ──
  const muscleGroup = new THREE.Group();
  const muscleMat = new THREE.MeshStandardMaterial({
    map: textures.muscleMap,
    bumpMap: textures.muscleBump,
    bumpScale: 0.018,
    color: new THREE.Color('#e8dcd4'),
    vertexColors: true,
    roughness: 0.52,
    metalness: 0.02,
    envMapIntensity: 0.58,
    transparent: true,
    opacity: 0.99,
    side: THREE.FrontSide,
  });
  muscleMaterials.push(muscleMat);
  disposables.push(muscleMat);

  const musGeos: THREE.BufferGeometry[] = [
    buildLoftedMesh(
      getHeadSections(0.97),
      30,
      true,
      true,
      (y, t) => sculptHeadFace(y, t, 1.0),
      colorHeadMuscle
    ),
    buildLoftedMesh(
      getTorsoSections(0.975),
      34,
      true,
      true,
      (y, t) => sculptTorsoAnatomy(y, t, 1.15),
      colorTorsoMuscle
    ),
    buildLoftedMesh(
      getArmSections(-1, 0.965),
      20,
      true,
      true,
      (y, t) => sculptArmAnatomy(y, t, 1.12),
      (y, t, _r, out) => colorLimbMuscle(y, t, false, out)
    ),
    buildLoftedMesh(
      getArmSections(1, 0.965),
      20,
      true,
      true,
      (y, t) => sculptArmAnatomy(y, t, 1.12),
      (y, t, _r, out) => colorLimbMuscle(y, t, false, out)
    ),
    buildLoftedMesh(
      getLegSections(-1, 0.965),
      22,
      true,
      true,
      (y, t) => sculptLegAnatomy(y, t, -1, 1.15),
      (y, t, _r, out) => colorLimbMuscle(y, t, true, out)
    ),
    buildLoftedMesh(
      getLegSections(1, 0.965),
      22,
      true,
      true,
      (y, t) => sculptLegAnatomy(y, t, 1, 1.15),
      (y, t, _r, out) => colorLimbMuscle(y, t, true, out)
    ),
  ];
  appendHandGeos(-1, musGeos, null, 0.94, '#b8766a');
  appendHandGeos(1, musGeos, null, 0.94, '#b8766a');
  appendFootGeo(-1, musGeos, 0.94, '#b26c62');
  appendFootGeo(1, musGeos, 0.94, '#b26c62');

  const mergedMusGeo = mergeNormalizedGeometries(musGeos);
  disposables.push(mergedMusGeo);
  const muscleMesh = new THREE.Mesh(mergedMusGeo, muscleMat);
  muscleMesh.userData.organId = 'muscles';
  muscleMesh.renderOrder = 20;
  muscleGroup.add(muscleMesh);
  interactiveMeshes.push(muscleMesh);

  // ── 3. MUSEUM-GRADE ARTICULATED 3D SKELETON (3 merged draw calls) ──
  const skeletonGroup = new THREE.Group();
  const boneMat = new THREE.MeshStandardMaterial({
    map: textures.boneMap,
    bumpMap: textures.boneBump,
    bumpScale: 0.008,
    color: new THREE.Color('#ffffff'),
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.01,
    envMapIntensity: 0.65,
    transparent: true,
    opacity: 0.99,
  });
  const cartilageMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b6c2c2'),
    roughness: 0.48,
    metalness: 0.0,
    transparent: true,
    opacity: 0.92,
  });
  const socketMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1a1412'),
    roughness: 0.94,
    metalness: 0.0,
    transparent: true,
    opacity: 0.96,
  });
  boneMaterials.push(boneMat, cartilageMat, socketMat);
  disposables.push(boneMat, cartilageMat, socketMat);

  const boneGeos: THREE.BufferGeometry[] = [];
  const cartilageGeos: THREE.BufferGeometry[] = [];
  const socketGeos: THREE.BufferGeometry[] = [];

  // A) Anatomically sculpted Cranium + Zygomatic Arches + Maxilla + Mandible
  const skullSections = interpolateSections(
    [
      { y: 1.255, rx: 0.068, rzFront: 0.095, rzBack: 0.056, cz: 0.025 },
      { y: 1.310, rx: 0.098, rzFront: 0.112, rzBack: 0.092, cz: 0.008 },
      { y: 1.380, rx: 0.110, rzFront: 0.118, rzBack: 0.122, cz: -0.005 },
      { y: 1.460, rx: 0.118, rzFront: 0.116, rzBack: 0.130, cz: -0.010 },
      { y: 1.535, rx: 0.096, rzFront: 0.092, rzBack: 0.108, cz: -0.012 },
      { y: 1.582, rx: 0.048, rzFront: 0.044, rzBack: 0.052, cz: -0.012 },
    ],
    18
  );
  boneGeos.push(
    buildLoftedMesh(
      skullSections,
      26,
      true,
      true,
      (y, theta) => {
        const front = Math.max(0, Math.cos(theta));
        const signedA = Math.abs(Math.atan2(Math.sin(theta), Math.cos(theta)));
        const brow = 0.011 * gauss(y, 1.395, 0.020) * front;
        const cheek = 0.015 * gauss(y, 1.308, 0.024) * gauss(signedA, 0.66, 0.24) * front;
        const orbit = -0.024 * gauss(y, 1.348, 0.028) * gauss(signedA, 0.42, 0.17) * Math.pow(front, 1.8);
        const noseHole = -0.016 * gauss(y, 1.292, 0.024) * gauss(signedA, 0.0, 0.13) * front;
        return { dr: cheek + orbit + noseHole, dz: brow };
      },
      (y, theta, _r, out) => {
        const front = Math.max(0, Math.cos(theta));
        const signedA = Math.abs(Math.atan2(Math.sin(theta), Math.cos(theta)));
        const orbitAO = gauss(y, 1.348, 0.028) * gauss(signedA, 0.42, 0.16) * front * 0.72;
        const noseAO = gauss(y, 1.292, 0.022) * gauss(signedA, 0.0, 0.12) * front * 0.68;
        const s = 0.96 - clamp01(orbitAO + noseAO) * 0.62;
        out.setRGB(s, s * 0.95, s * 0.85);
      }
    )
  );
  // Dark recessed orbital cavities & piriform nasal aperture (flush inside skull!)
  [-1, 1].forEach((s) => {
    socketGeos.push(bakePart(new THREE.SphereGeometry(0.025, 10, 8), [s * 0.042, 1.348, 0.098], [0, 0, 0], [1.05, 0.88, 0.55]));
    // Zygomatic arches connecting maxilla to temporal bone
    boneGeos.push(
      tintGeometry(
        buildVariableTube(
          [
            new THREE.Vector3(s * 0.068, 1.312, 0.072),
            new THREE.Vector3(s * 0.098, 1.312, 0.036),
            new THREE.Vector3(s * 0.096, 1.320, -0.024),
          ],
          8,
          6,
          () => ({ rx: 0.0085, ry: 0.011 })
        ),
        '#f2e6cf'
      )
    );
  });
  socketGeos.push(bakePart(new THREE.ConeGeometry(0.014, 0.038, 6), [0, 1.294, 0.106]));

  // Sculpted U-shaped Mandible (with ramus ascending behind jaw angle)
  boneGeos.push(
    tintGeometry(
      buildVariableTube(
        [
          new THREE.Vector3(-0.078, 1.315, -0.008),
          new THREE.Vector3(-0.072, 1.228, 0.012),
          new THREE.Vector3(-0.052, 1.186, 0.066),
          new THREE.Vector3(0.0, 1.174, 0.106),
          new THREE.Vector3(0.052, 1.186, 0.066),
          new THREE.Vector3(0.072, 1.228, 0.012),
          new THREE.Vector3(0.078, 1.315, -0.008),
        ],
        20,
        8,
        (t) => {
          const chinBoost = 0.007 * gauss(t, 0.5, 0.12);
          return { rx: 0.014 + chinBoost * 0.5, ry: 0.021 + chinBoost };
        }
      ),
      '#e8dabf'
    )
  );

  // B) S-Curved Spine (24 vertebrae with transverse & spinous processes + discs)
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const y = THREE.MathUtils.lerp(1.14, -0.02, t);
    const z = spineZ(y);
    const sf = 0.68 + t * 0.54;
    boneGeos.push(
      tintGeometry(
        bakePart(new THREE.CylinderGeometry(0.032, 0.035, 0.032, 10), [0, y, z], [0, 0, 0], [sf, 1, sf * 0.88]),
        '#dfd1b4'
      )
    );
    boneGeos.push(
      tintGeometry(
        bakePart(new THREE.BoxGeometry(0.016, 0.020, 0.052), [0, y - 0.008, z - 0.038 * sf], [0.38, 0, 0]),
        '#d6c6a8'
      )
    );
    boneGeos.push(
      tintGeometry(
        bakePart(new THREE.CylinderGeometry(0.008, 0.008, 0.088 * sf, 6), [0, y, z - 0.016], [0, 0, Math.PI / 2]),
        '#dfd1b4'
      )
    );
    if (i < 23) {
      cartilageGeos.push(
        bakePart(new THREE.CylinderGeometry(0.030, 0.030, 0.012, 9), [0, y - 0.022, z], [0, 0, 0], [sf, 1, sf * 0.88])
      );
    }
  }

  // C) Sacrum & Sculpted Sternum (Manubrium + Body + Xiphoid!)
  boneGeos.push(
    tintGeometry(
      bakePart(new THREE.ConeGeometry(0.086, 0.195, 8), [0, -0.11, -0.102], [Math.PI, 0, 0], [1.0, 1.0, 0.42]),
      '#d8c8a8'
    )
  );
  const sternumSections: CrossSection[] = [
    { y: 0.56, rx: 0.012, rzFront: 0.008, rzBack: 0.008, cz: 0.158 },
    { y: 0.62, rx: 0.026, rzFront: 0.012, rzBack: 0.011, cz: 0.166 },
    { y: 0.78, rx: 0.028, rzFront: 0.012, rzBack: 0.012, cz: 0.164 },
    { y: 0.86, rx: 0.044, rzFront: 0.014, rzBack: 0.014, cz: 0.154 },
  ];
  boneGeos.push(buildLoftedMesh(sternumSections, 12, true, true, undefined, (_y, _t, _r, out) => out.setRGB(0.95, 0.90, 0.80)));

  // D) 12 Pairs of Flattened Pitched Ribs + Distinct Costal Cartilage Arches
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const y = THREE.MathUtils.lerp(0.86, 0.35, t);
    const wp = Math.sin(t * Math.PI * 0.86 + 0.34);
    const rx = 0.145 + wp * 0.118;
    const rzF = 0.125 + wp * 0.048;
    const rzB = -0.095 - wp * 0.048;
    const isTrue = i < 7;
    const isFloating = i >= 10;

    [-1, 1].forEach((side) => {
      const bonePts = [
        new THREE.Vector3(side * 0.030, y + 0.022, spineZ(y)),
        new THREE.Vector3(side * rx * 0.72, y + 0.006, rzB - 0.010),
        new THREE.Vector3(side * rx, y - 0.026, -0.008),
        new THREE.Vector3(side * rx * 0.74, y - 0.072, rzF * 0.76),
      ];
      // Flattened blade cross-section so ribs read as real bone blades, NOT tubes!
      boneGeos.push(
        tintGeometry(
          buildVariableTube(bonePts, 14, 6, () => ({ rx: 0.0065, ry: 0.0145 })),
          '#e6d8be'
        )
      );

      if (!isFloating) {
        const endPt = new THREE.Vector3(
          side * (isTrue ? 0.028 : 0.055 + (i - 6) * 0.028),
          y - (isTrue ? 0.048 : 0.042 - (i - 6) * 0.016),
          isTrue ? 0.162 : 0.132
        );
        const startPt = bonePts[3];
        const midPt = startPt.clone().lerp(endPt, 0.5).add(new THREE.Vector3(0, -0.008, 0.015));
        cartilageGeos.push(
          buildVariableTube([startPt, midPt, endPt], 8, 6, () => ({ rx: 0.0058, ry: 0.012 }))
        );
      }
    });
  }

  // E) Clavicles, Scapulae, Sculpted Iliac Pelvis Blades & Variable-Radius Long Bones
  [-1, 1].forEach((side) => {
    // S-curved Clavicle
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.032, 0.872, 0.155),
          new THREE.Vector3(side * 0.135, 0.892, 0.122),
          new THREE.Vector3(side * 0.260, 0.902, 0.036),
          new THREE.Vector3(side * 0.342, 0.888, -0.012),
        ],
        0.011,
        1.4,
        1.5,
        12,
        7
      )
    );
    // Triangular contoured Scapula with spine ridge
    boneGeos.push(
      tintGeometry(
        bakePart(
          new THREE.ConeGeometry(0.105, 0.195, 3),
          [side * 0.178, 0.725, -0.162],
          [Math.PI + 0.16, 0, side * 0.18],
          [1.05, 1.0, 0.14]
        ),
        '#dccba9'
      )
    );
    boneGeos.push(
      tintGeometry(
        buildVariableTube(
          [
            new THREE.Vector3(side * 0.095, 0.78, -0.168),
            new THREE.Vector3(side * 0.22, 0.82, -0.165),
            new THREE.Vector3(side * 0.33, 0.87, -0.05),
          ],
          8,
          6,
          () => ({ rx: 0.008, ry: 0.016 })
        ),
        '#e6d8be'
      )
    );

    // Sculpted Pelvis: flared iliac wing + pelvic ring + pubic symphysis
    const iliumWing = buildVariableTube(
      [
        new THREE.Vector3(side * 0.045, -0.03, -0.092),
        new THREE.Vector3(side * 0.168, 0.065, -0.062),
        new THREE.Vector3(side * 0.232, 0.035, 0.032),
        new THREE.Vector3(side * 0.182, -0.088, 0.064),
        new THREE.Vector3(side * 0.020, -0.175, 0.082),
      ],
      16,
      8,
      (t) => ({
        rx: 0.015,
        ry: 0.032 + 0.048 * Math.sin(t * Math.PI * 0.88),
      })
    );
    boneGeos.push(tintGeometry(iliumWing, '#dfcfa8'));
    // Lower ischiopubic arch
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.160, -0.150, 0.008),
          new THREE.Vector3(side * 0.125, -0.235, -0.018),
          new THREE.Vector3(side * 0.045, -0.215, 0.045),
          new THREE.Vector3(side * 0.016, -0.178, 0.082),
        ],
        0.015,
        1.25,
        1.15,
        10,
        7
      )
    );

    // Humerus (flared head & condyles)
    boneGeos.push(
      tintGeometry(bakePart(new THREE.SphereGeometry(0.034, 10, 8), [side * 0.342, 0.865, -0.012]), '#ebe0c9')
    );
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.348, 0.855, -0.012),
          new THREE.Vector3(side * 0.415, 0.615, -0.005),
          new THREE.Vector3(side * 0.482, 0.365, -0.008),
        ],
        0.019,
        1.55,
        1.65
      )
    );
    // Radius & Ulna pair
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.470, 0.355, 0.002),
          new THREE.Vector3(side * 0.520, 0.185, 0.015),
          new THREE.Vector3(side * 0.554, 0.015, 0.028),
        ],
        0.011,
        1.35,
        1.45
      )
    );
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.494, 0.355, -0.015),
          new THREE.Vector3(side * 0.538, 0.185, 0.00),
          new THREE.Vector3(side * 0.570, 0.015, 0.022),
        ],
        0.010,
        1.45,
        1.25
      )
    );
    // Skeletal metacarpal hand fan
    [-0.028, -0.010, 0.009, 0.026].forEach((ox, idx) => {
      const fLen = [0.095, 0.112, 0.104, 0.082][idx];
      boneGeos.push(
        buildLongBone(
          [
            new THREE.Vector3(side * 0.562 + ox, 0.0, 0.028),
            new THREE.Vector3(side * 0.570 + ox * 1.15, -fLen * 0.9, 0.042),
          ],
          0.006,
          1.3,
          1.2,
          5,
          6
        )
      );
    });

    // Femur (with angled femoral neck & ball head seated inside pelvis acetabulum!)
    boneGeos.push(
      tintGeometry(bakePart(new THREE.SphereGeometry(0.036, 12, 10), [side * 0.156, -0.148, 0.0]), '#ebe0c9')
    );
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.156, -0.148, 0.0),
          new THREE.Vector3(side * 0.205, -0.205, 0.0),
          new THREE.Vector3(side * 0.182, -0.50, 0.016),
          new THREE.Vector3(side * 0.164, -0.815, 0.010),
        ],
        0.025,
        1.45,
        1.78,
        14,
        8
      )
    );
    // Patella
    boneGeos.push(
      tintGeometry(
        bakePart(new THREE.SphereGeometry(0.028, 10, 8), [side * 0.164, -0.815, 0.056], [0, 0, 0], [0.92, 0.95, 0.52]),
        '#ebe0c9'
      )
    );
    // Tibia & Fibula
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.164, -0.838, 0.008),
          new THREE.Vector3(side * 0.166, -1.16, 0.006),
          new THREE.Vector3(side * 0.165, -1.495, 0.0),
        ],
        0.022,
        1.75,
        1.55,
        12,
        8
      )
    );
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.198, -0.875, -0.016),
          new THREE.Vector3(side * 0.196, -1.20, -0.015),
          new THREE.Vector3(side * 0.192, -1.495, -0.010),
        ],
        0.0085,
        1.45,
        1.55,
        10,
        6
      )
    );
    // Tarsal/metatarsal arched skeletal foot
    boneGeos.push(
      buildLongBone(
        [
          new THREE.Vector3(side * 0.165, -1.540, -0.032),
          new THREE.Vector3(side * 0.166, -1.522, 0.045),
          new THREE.Vector3(side * 0.168, -1.552, 0.165),
        ],
        0.022,
        1.25,
        1.15,
        8,
        7
      )
    );
  });

  const mergedBoneGeo = mergeNormalizedGeometries(boneGeos);
  const mergedCartilageGeo = mergeNormalizedGeometries(cartilageGeos);
  const mergedSocketGeo = mergeNormalizedGeometries(socketGeos);
  disposables.push(mergedBoneGeo, mergedCartilageGeo, mergedSocketGeo);

  const boneMesh = new THREE.Mesh(mergedBoneGeo, boneMat);
  boneMesh.userData.organId = 'bones';
  boneMesh.renderOrder = 10;
  const cartilageMesh = new THREE.Mesh(mergedCartilageGeo, cartilageMat);
  cartilageMesh.renderOrder = 10;
  const socketMesh = new THREE.Mesh(mergedSocketGeo, socketMat);
  socketMesh.renderOrder = 10;

  skeletonGroup.add(boneMesh, cartilageMesh, socketMesh);
  interactiveMeshes.push(boneMesh);

  return {
    skinGroup,
    muscleGroup,
    skeletonGroup,
    skinMaterials,
    muscleMaterials,
    boneMaterials,
    disposables,
    interactiveMeshes,
  };
}
