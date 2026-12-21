import * as THREE from 'three';
import { AnatomyTextureSet } from './anatomyTextures';
import { buildVariableTube, mergeNormalizedGeometries } from './humanBodyBuilder';

export interface OrganRecord {
  id: string;
  group: THREE.Group;
  materials: (THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial)[];
  anchorPos: THREE.Vector3;
  baseScale: THREE.Vector3;
}

export interface InternalOrgansRig {
  organsGroup: THREE.Group;
  records: OrganRecord[];
  heartGroup: THREE.Group;
  lungsGroup: THREE.Group;
  interactiveMeshes: THREE.Object3D[];
  disposables: { dispose: () => void }[];
}

function bakeOrganPart(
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

/** Deforms a sphere procedurally into an anatomically realistic organ lobe with optional vertex AO. */
function buildSculptedOrgan(
  radius: number,
  wSeg: number,
  hSeg: number,
  deform: (v: THREE.Vector3, outColor?: THREE.Color) => void,
  useColors = false
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, wSeg, hSeg);
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const col = new THREE.Color();
  const colors = useColors ? new Float32Array(pos.count * 3) : null;

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    deform(v, useColors ? col : undefined);
    pos.setXYZ(i, v.x, v.y, v.z);
    if (colors) {
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }
  }
  if (colors) geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function buildInternalOrgans(textures: AnatomyTextureSet): InternalOrgansRig {
  const organsGroup = new THREE.Group();
  const records: OrganRecord[] = [];
  const interactiveMeshes: THREE.Object3D[] = [];
  const disposables: { dispose: () => void }[] = [];

  const registerOrgan = (
    id: string,
    group: THREE.Group,
    materials: (THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial)[],
    anchorPos: THREE.Vector3,
    renderOrder = 5
  ) => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.userData.organId = id;
        obj.renderOrder = renderOrder;
        interactiveMeshes.push(obj);
      }
    });
    organsGroup.add(group);
    records.push({
      id,
      group,
      materials,
      anchorPos: anchorPos.clone(),
      baseScale: group.scale.clone(),
    });
  };

  const glossyMat = (opts: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial({
      roughness: 0.34,
      metalness: 0.02,
      envMapIntensity: 1.0,
      ...opts,
    });
    disposables.push(m);
    return m;
  };

  // ── 1. BRAIN (sculpted frontal/parietal/temporal/occipital lobes + cerebellum + stem) ──
  const brainGroup = new THREE.Group();
  const brainMat = glossyMat({
    map: textures.brainMap,
    bumpMap: textures.brainBump,
    bumpScale: 0.018,
    color: new THREE.Color('#f4dcd6'),
    roughness: 0.46,
    envMapIntensity: 0.72,
  });

  const makeHemisphere = (side: 1 | -1) =>
    buildSculptedOrgan(0.088, 22, 18, (v) => {
      const y = v.y;
      const z = v.z;
      const x = v.x;
      // Flatten medial longitudinal fissure wall so both hemispheres kiss cleanly
      const medialWall = side * x < -0.02 ? -0.45 * (side * x + 0.02) : 0;
      // Temporal lobe bulge lower-lateral
      const temporal = Math.exp(-Math.pow((y + 0.028) / 0.036, 2) - Math.pow((z + 0.005) / 0.05, 2)) * (side * x > 0 ? 0.018 : 0);
      // Sylvian fissure groove above temporal lobe
      const sylvian = Math.exp(-Math.pow((y + 0.002 - z * 0.25) / 0.010, 2) - Math.pow((z - 0.015) / 0.048, 2)) * (side * x > 0.02 ? -0.010 : 0);
      v.set(
        x * 0.62 + side * (temporal + sylvian) - medialWall * side,
        y * 0.90 + (z > 0.04 ? -0.006 : 0),
        z * 1.18
      );
      v.x += side * 0.046;
      v.y += 1.448;
      v.z += -0.012;
    });

  const brainGeo = mergeNormalizedGeometries([
    makeHemisphere(-1),
    makeHemisphere(1),
    bakeOrganPart(new THREE.SphereGeometry(0.050, 14, 12), [0, 1.356, -0.068], [0, 0, 0], [1.18, 0.62, 0.82]),
    buildVariableTube(
      [
        new THREE.Vector3(0, 1.375, -0.020),
        new THREE.Vector3(0, 1.335, -0.030),
        new THREE.Vector3(0, 1.255, -0.042),
      ],
      8,
      9,
      (t) => {
        const ponsBulge = Math.exp(-Math.pow((t - 0.35) / 0.25, 2)) * 0.010;
        const r = 0.022 * (1 - t * 0.35) + ponsBulge;
        return { rx: r, ry: r };
      }
    ),
  ]);
  disposables.push(brainGeo);
  brainGroup.add(new THREE.Mesh(brainGeo, brainMat));
  registerOrgan('brain', brainGroup, [brainMat], new THREE.Vector3(0, 1.43, 0.0));

  // ── 2. EYES (sclera + textured radial iris seated inside orbits) ──
  const eyesGroup = new THREE.Group();
  const scleraMat = glossyMat({ color: 0xc2bcb4, roughness: 0.16, envMapIntensity: 1.05 });
  const irisMat = glossyMat({ map: textures.irisMap, roughness: 0.14, envMapIntensity: 1.25 });
  const scleraGeo = mergeNormalizedGeometries([
    bakeOrganPart(new THREE.SphereGeometry(0.019, 14, 12), [-0.042, 1.348, 0.100]),
    bakeOrganPart(new THREE.SphereGeometry(0.019, 14, 12), [0.042, 1.348, 0.100]),
  ]);
  const irisGeo = mergeNormalizedGeometries([
    bakeOrganPart(new THREE.CircleGeometry(0.0098, 16), [-0.042, 1.348, 0.1195]),
    bakeOrganPart(new THREE.CircleGeometry(0.0098, 16), [0.042, 1.348, 0.1195]),
  ]);
  disposables.push(scleraGeo, irisGeo);
  eyesGroup.add(new THREE.Mesh(scleraGeo, scleraMat), new THREE.Mesh(irisGeo, irisMat));
  registerOrgan('eyes', eyesGroup, [scleraMat, irisMat], new THREE.Vector3(0, 1.348, 0.12));

  // ── 3. TEETH (upper & lower curved dental arches with subtle crown ridges) ──
  const teethGroup = new THREE.Group();
  const enamelMat = glossyMat({ color: 0xeae3d2, roughness: 0.22, envMapIntensity: 1.15 });
  const teethGeo = mergeNormalizedGeometries([
    buildVariableTube(
      [
        new THREE.Vector3(-0.044, 1.258, 0.068),
        new THREE.Vector3(-0.030, 1.255, 0.104),
        new THREE.Vector3(0.0, 1.253, 0.114),
        new THREE.Vector3(0.030, 1.255, 0.104),
        new THREE.Vector3(0.044, 1.258, 0.068),
      ],
      20,
      7,
      (t) => {
        const ridge = 0.85 + 0.15 * Math.abs(Math.sin(t * Math.PI * 10));
        return { rx: 0.0085 * ridge, ry: 0.011 * ridge };
      }
    ),
    buildVariableTube(
      [
        new THREE.Vector3(-0.040, 1.236, 0.066),
        new THREE.Vector3(-0.028, 1.233, 0.100),
        new THREE.Vector3(0.0, 1.231, 0.110),
        new THREE.Vector3(0.028, 1.233, 0.100),
        new THREE.Vector3(0.040, 1.236, 0.066),
      ],
      20,
      7,
      (t) => {
        const ridge = 0.85 + 0.15 * Math.abs(Math.sin(t * Math.PI * 10));
        return { rx: 0.008 * ridge, ry: 0.010 * ridge };
      }
    ),
  ]);
  disposables.push(teethGeo);
  teethGroup.add(new THREE.Mesh(teethGeo, enamelMat));
  registerOrgan('teeth', teethGroup, [enamelMat], new THREE.Vector3(0, 1.245, 0.112));

  // ── 4. LUNGS & TRACHEA (asymmetrical lobes + concave base + cardiac notch!) ──
  const lungsGroup = new THREE.Group();
  const lungMat = glossyMat({
    map: textures.lungMap,
    color: new THREE.Color('#ffffff'),
    vertexColors: true,
    roughness: 0.50,
    envMapIntensity: 0.65,
    transparent: true,
    opacity: 0.44,
    depthWrite: false, // Heart renders crisply inside the cardiac notch!
  });
  const tracheaMat = glossyMat({
    color: new THREE.Color('#d2c6be'),
    roughness: 0.52,
    envMapIntensity: 0.58,
  });

  const makeLungLobe = (side: 1 | -1) =>
    buildSculptedOrgan(
      0.115,
      24,
      20,
      (v, outCol) => {
        const ny = v.y / 0.115; // -1 bottom .. +1 apex
        const nx = v.x / 0.115;
        const nz = v.z / 0.115;

        // Taper smoothly toward upper apex, broaden gently near lower base
        const taper = ny > 0 ? 1 - ny * 0.44 : 1 + (-ny) * 0.18;
        let x = v.x * 0.86 * taper;
        let y = v.y * 1.78;
        let z = v.z * 0.88 * (ny > 0 ? 1 - ny * 0.25 : 1 + (-ny) * 0.12);

        // Concave diaphragmatic dome on underside
        if (ny < -0.45) {
          y += Math.pow((-ny - 0.45) / 0.55, 1.6) * 0.048 * (1 - Math.hypot(nx, nz) * 0.45);
        }

        // Deep cardiac notch carved out of the anterior-medial left lung (+X anatomical left)
        const isLeftLung = side === 1;
        if (isLeftLung && nx < 0.05 && ny > -0.65 && ny < 0.35 && nz > -0.45) {
          const notch = Math.exp(-Math.pow((ny + 0.18) / 0.42, 2)) * (0.05 - nx) * 0.095;
          x += notch * 0.72;
        }
        // Subtle oblique fissure darkening in vertex colors
        const fissure = Math.exp(-Math.pow((ny + nz * 0.45) / 0.08, 2));
        const horizFissure = !isLeftLung ? Math.exp(-Math.pow((ny - 0.12) / 0.06, 2)) * (nz > 0 ? 1 : 0) : 0;
        const shade = 1.0 - clamp01(fissure * 0.28 + horizFissure * 0.22);

        if (outCol) {
          // Slightly dusky-blue carbon shading near base & deeper rose toward lobes
          outCol.setRGB(0.95 * shade, 0.84 * shade, 0.86 * shade);
        }
        v.set(x + side * (isLeftLung ? 0.118 : 0.112), y + 0.678, z + 0.008);
      },
      true
    );

  const tracheaParts: THREE.BufferGeometry[] = [
    bakeOrganPart(new THREE.CylinderGeometry(0.019, 0.021, 0.27, 12), [0, 0.945, 0.024]),
    // Carina bifurcating left & right main bronchi
    buildVariableTube(
      [new THREE.Vector3(0, 0.82, 0.024), new THREE.Vector3(-0.048, 0.785, 0.018), new THREE.Vector3(-0.082, 0.76, 0.012)],
      7,
      7,
      () => ({ rx: 0.014, ry: 0.014 })
    ),
    buildVariableTube(
      [new THREE.Vector3(0, 0.82, 0.024), new THREE.Vector3(0.052, 0.79, 0.018), new THREE.Vector3(0.090, 0.765, 0.012)],
      7,
      7,
      () => ({ rx: 0.013, ry: 0.013 })
    ),
  ];
  for (let i = 0; i < 8; i++) {
    tracheaParts.push(
      bakeOrganPart(new THREE.TorusGeometry(0.021, 0.0038, 6, 14), [0, 0.845 + i * 0.029, 0.024], [Math.PI / 2, 0, 0])
    );
  }
  const tracheaGeo = mergeNormalizedGeometries(tracheaParts);
  const lungsGeo = mergeNormalizedGeometries([makeLungLobe(-1), makeLungLobe(1)]);
  disposables.push(tracheaGeo, lungsGeo);
  lungsGroup.add(new THREE.Mesh(tracheaGeo, tracheaMat), new THREE.Mesh(lungsGeo, lungMat));
  // Render lungs *after* heart (renderOrder 8) with depthWrite:false so heart stays vivid inside!
  registerOrgan('lungs', lungsGroup, [lungMat, tracheaMat], new THREE.Vector3(0.095, 0.69, 0.04), 8);

  // ── 5. HEART (conical left/right ventricles, atria, aortic arch + 3 trunks, SVC/IVC, pulmonary!) ──
  const heartGroup = new THREE.Group();
  const heartMat = new THREE.MeshPhysicalMaterial({
    map: textures.heartMap,
    bumpMap: textures.heartBump,
    bumpScale: 0.010,
    color: new THREE.Color('#dc3c38'),
    roughness: 0.26,
    metalness: 0.02,
    clearcoat: 0.76,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.15,
  });
  const arteryMat = glossyMat({ color: 0xa6262a, roughness: 0.30, envMapIntensity: 1.25 });
  const veinMat = glossyMat({ color: 0x355888, roughness: 0.32, envMapIntensity: 1.15 });
  disposables.push(heartMat);

  const ventricleGeo = buildSculptedOrgan(0.072, 22, 18, (v) => {
    const ny = v.y / 0.072;
    // Conical ventricular apex tapering inferiorly-left
    const apexTaper = ny < 0 ? 1 - (-ny) * 0.42 : 1;
    const x = v.x * 0.90 * apexTaper + (ny < 0 ? -ny * 0.022 : 0);
    const y = v.y * 1.24;
    const z = v.z * 0.88 * apexTaper;
    v.set(x, y, z);
  });
  bakeOrganPart(ventricleGeo, [0.028, 0.630, 0.056], [0.18, -0.15, -0.44]);
  // Right & left atrial domes
  const rightAtrium = bakeOrganPart(new THREE.SphereGeometry(0.036, 12, 10), [-0.014, 0.676, 0.050], [0, 0, 0], [0.95, 1.05, 0.9]);
  const leftAtrium = bakeOrganPart(new THREE.SphereGeometry(0.030, 12, 10), [0.044, 0.684, 0.028], [0, 0, 0], [1.05, 0.9, 0.9]);
  const hBodyGeo = mergeNormalizedGeometries([ventricleGeo, rightAtrium, leftAtrium]);

  // Aortic arch + brachiocephalic, left carotid, left subclavian trunks!
  const aortaGeo = mergeNormalizedGeometries([
    buildVariableTube(
      [
        new THREE.Vector3(0.014, 0.685, 0.055),
        new THREE.Vector3(0.004, 0.770, 0.040),
        new THREE.Vector3(0.038, 0.790, -0.002),
        new THREE.Vector3(0.046, 0.680, -0.048),
        new THREE.Vector3(0.024, 0.360, -0.052),
      ],
      24,
      9,
      (t) => ({ rx: 0.016 * (1 - t * 0.14), ry: 0.016 * (1 - t * 0.14) })
    ),
    buildVariableTube([new THREE.Vector3(0.008, 0.785, 0.028), new THREE.Vector3(-0.012, 0.855, 0.024)], 6, 7, () => ({ rx: 0.0072, ry: 0.0072 })),
    buildVariableTube([new THREE.Vector3(0.026, 0.792, 0.008), new THREE.Vector3(0.028, 0.865, 0.008)], 6, 7, () => ({ rx: 0.0056, ry: 0.0056 })),
    buildVariableTube([new THREE.Vector3(0.042, 0.785, -0.012), new THREE.Vector3(0.058, 0.855, -0.014)], 6, 7, () => ({ rx: 0.0058, ry: 0.0058 })),
  ]);

  const veinGeo = mergeNormalizedGeometries([
    // Superior Vena Cava
    buildVariableTube(
      [new THREE.Vector3(-0.028, 0.675, 0.048), new THREE.Vector3(-0.032, 0.785, 0.040), new THREE.Vector3(-0.034, 0.875, 0.032)],
      10,
      8,
      () => ({ rx: 0.013, ry: 0.013 })
    ),
    // Pulmonary Trunk Bifurcation
    buildVariableTube(
      [new THREE.Vector3(0.034, 0.680, 0.082), new THREE.Vector3(0.042, 0.735, 0.060), new THREE.Vector3(0.095, 0.728, 0.016)],
      10,
      8,
      () => ({ rx: 0.0115, ry: 0.0115 })
    ),
    buildVariableTube(
      [new THREE.Vector3(0.034, 0.725, 0.062), new THREE.Vector3(-0.045, 0.722, 0.028), new THREE.Vector3(-0.088, 0.718, 0.014)],
      8,
      8,
      () => ({ rx: 0.010, ry: 0.010 })
    ),
  ]);
  disposables.push(hBodyGeo, aortaGeo, veinGeo);
  heartGroup.add(new THREE.Mesh(hBodyGeo, heartMat), new THREE.Mesh(aortaGeo, arteryMat), new THREE.Mesh(veinGeo, veinMat));
  registerOrgan('heart', heartGroup, [heartMat, arteryMat, veinMat], new THREE.Vector3(0.030, 0.648, 0.062), 4);

  // ── 6. LIVER (wedge-shaped anatomical right & tapered left lobes) ──
  const liverGroup = new THREE.Group();
  const liverMat = glossyMat({
    map: textures.liverMap,
    color: new THREE.Color('#a44639'),
    roughness: 0.24,
    envMapIntensity: 1.35,
  });
  const liverGeo = buildSculptedOrgan(0.135, 22, 18, (v) => {
    const nx = v.x / 0.135; // -1 right lobe (viewer's left) .. +1 left lobe tip
    const ny = v.y / 0.135;
    // Broad domed right lobe tapering sharply across midline to left wedge
    const wedge = nx > 0 ? Math.max(0.24, 1 - nx * 0.78) : 1.05;
    const x = v.x * 1.18 - 0.042;
    const y = v.y * 0.62 * wedge + 0.452 + (nx > 0 ? nx * 0.028 : 0) - (ny < 0 ? 0.018 * (1 - nx) : 0);
    const z = v.z * 0.74 * wedge + 0.044;
    v.set(x, y, z);
  });
  disposables.push(liverGeo);
  liverGroup.add(new THREE.Mesh(liverGeo, liverMat));
  registerOrgan('liver', liverGroup, [liverMat], new THREE.Vector3(-0.080, 0.448, 0.055));

  // ── 7. GALLBLADDER (pear-shaped sac tucked beneath liver margin) ──
  const gbGroup = new THREE.Group();
  const gbMat = glossyMat({ color: 0x3b7a4f, roughness: 0.24, envMapIntensity: 1.3 });
  const gbGeo = buildVariableTube(
    [new THREE.Vector3(-0.072, 0.388, 0.068), new THREE.Vector3(-0.082, 0.360, 0.084), new THREE.Vector3(-0.088, 0.340, 0.094)],
    10,
    9,
    (t) => {
      const r = 0.008 + Math.sin(t * Math.PI * 0.92) * 0.019;
      return { rx: r, ry: r };
    }
  );
  disposables.push(gbGeo);
  gbGroup.add(new THREE.Mesh(gbGeo, gbMat));
  registerOrgan('gallbladder', gbGroup, [gbMat], new THREE.Vector3(-0.082, 0.362, 0.084));

  // ── 8. STOMACH (variable-radius J-shaped fundus, body, pylorus & duodenal C-loop) ──
  const stomachGroup = new THREE.Group();
  const stomachMat = glossyMat({
    map: textures.gutMap,
    color: new THREE.Color('#c8766c'),
    roughness: 0.32,
    envMapIntensity: 1.05,
  });
  const stGeo = buildVariableTube(
    [
      new THREE.Vector3(0.016, 0.560, 0.022), // esophagus entry
      new THREE.Vector3(0.092, 0.505, 0.036), // fundus dome
      new THREE.Vector3(0.118, 0.415, 0.054), // greater curvature body
      new THREE.Vector3(0.068, 0.348, 0.056), // antrum
      new THREE.Vector3(-0.008, 0.362, 0.036), // pylorus
      new THREE.Vector3(-0.042, 0.322, 0.010), // duodenum C-loop
    ],
    26,
    12,
    (t) => {
      // Narrow esophagus → wide muscular pouch → narrow pyloric sphincter
      const pouch = Math.exp(-Math.pow((t - 0.38) / 0.25, 2));
      const r = 0.016 + pouch * 0.044;
      return { rx: r * 1.06, ry: r * 0.88 };
    }
  );
  disposables.push(stGeo);
  stomachGroup.add(new THREE.Mesh(stGeo, stomachMat));
  registerOrgan('stomach', stomachGroup, [stomachMat], new THREE.Vector3(0.085, 0.415, 0.054));

  // ── 9. SPLEEN (curved wedge-shaped crimson organ) ──
  const spleenGroup = new THREE.Group();
  const spleenMat = glossyMat({ color: 0x6f283d, roughness: 0.28, envMapIntensity: 1.25 });
  const spGeo = bakeOrganPart(new THREE.SphereGeometry(0.046, 14, 12), [0.168, 0.430, -0.022], [0.12, 0.25, 0.30], [0.68, 1.32, 0.96]);
  disposables.push(spGeo);
  spleenGroup.add(new THREE.Mesh(spGeo, spleenMat));
  registerOrgan('spleen', spleenGroup, [spleenMat], new THREE.Vector3(0.168, 0.430, -0.022));

  // ── 10. PANCREAS (lobulated tapered head → body → tail) ──
  const pancreasGroup = new THREE.Group();
  const pancMat = glossyMat({ color: 0xd6ac82, roughness: 0.44, envMapIntensity: 0.82 });
  const pancGeo = buildVariableTube(
    [
      new THREE.Vector3(-0.032, 0.335, -0.008),
      new THREE.Vector3(0.035, 0.352, -0.016),
      new THREE.Vector3(0.132, 0.382, -0.028),
    ],
    16,
    9,
    (t) => {
      const lobule = 0.88 + 0.12 * Math.sin(t * Math.PI * 10);
      const r = (0.030 - t * 0.016) * lobule;
      return { rx: r, ry: r * 0.78 };
    }
  );
  disposables.push(pancGeo);
  pancreasGroup.add(new THREE.Mesh(pancGeo, pancMat));
  registerOrgan('pancreas', pancreasGroup, [pancMat], new THREE.Vector3(0.040, 0.352, -0.016));

  // ── 11. KIDNEYS (true bean-shaped with medial hilum indent!) + ADRENALS + URETERS ──
  const kidneysGroup = new THREE.Group();
  const kidneyMat = glossyMat({ color: 0x7e2d2b, roughness: 0.26, envMapIntensity: 1.25 });
  const adrenalMat = glossyMat({ color: 0xc9964a, roughness: 0.46, envMapIntensity: 0.7 });
  const ureterMat = glossyMat({ color: 0xcfb89c, roughness: 0.50, envMapIntensity: 0.6 });

  const kParts: THREE.BufferGeometry[] = [];
  const adrParts: THREE.BufferGeometry[] = [];
  const uParts: THREE.BufferGeometry[] = [];

  [-1, 1].forEach((side) => {
    const ky = side === -1 ? 0.285 : 0.305;
    kParts.push(
      buildSculptedOrgan(0.046, 16, 14, (v) => {
        const nx = v.x / 0.046;
        const ny = v.y / 0.046;
        // Indent medial side to carve realistic renal hilum!
        const medial = -side * nx > 0 ? Math.exp(-Math.pow(ny / 0.52, 2)) * (-side * nx) * 0.022 : 0;
        const x = v.x * 0.76 + side * medial + side * 0.095;
        const y = v.y * 1.32 + ky;
        const z = v.z * 0.64 - 0.070;
        v.set(x, y, z);
      })
    );
    adrParts.push(
      bakeOrganPart(new THREE.ConeGeometry(0.022, 0.028, 7), [side * 0.090, ky + 0.056, -0.070], [0, 0, -side * 0.25], [1.15, 0.9, 0.68])
    );
    uParts.push(
      buildVariableTube(
        [
          new THREE.Vector3(side * 0.074, ky - 0.008, -0.064),
          new THREE.Vector3(side * 0.060, 0.14, -0.038),
          new THREE.Vector3(side * 0.032, -0.075, 0.046),
        ],
        10,
        6,
        () => ({ rx: 0.0055, ry: 0.0055 })
      )
    );
  });
  const kGeo = mergeNormalizedGeometries(kParts);
  const adrGeo = mergeNormalizedGeometries(adrParts);
  const uGeo = mergeNormalizedGeometries(uParts);
  disposables.push(kGeo, adrGeo, uGeo);
  kidneysGroup.add(new THREE.Mesh(kGeo, kidneyMat), new THREE.Mesh(adrGeo, adrenalMat), new THREE.Mesh(uGeo, ureterMat));
  registerOrgan('kidneys', kidneysGroup, [kidneyMat, adrenalMat, ureterMat], new THREE.Vector3(-0.095, 0.295, -0.070));

  // ── 12. LARGE INTESTINE (haustrated segmented colon!) ──
  const colonGroup = new THREE.Group();
  const colonMat = glossyMat({
    map: textures.gutMap,
    color: new THREE.Color('#c27d70'),
    roughness: 0.36,
    envMapIntensity: 0.95,
  });
  const colonGeo = buildVariableTube(
    [
      new THREE.Vector3(-0.145, 0.042, 0.034), // cecum
      new THREE.Vector3(-0.150, 0.155, 0.042),
      new THREE.Vector3(-0.146, 0.268, 0.046), // hepatic flexure
      new THREE.Vector3(-0.075, 0.302, 0.076),
      new THREE.Vector3(0.055, 0.285, 0.088), // transverse dip
      new THREE.Vector3(0.145, 0.312, 0.052), // splenic flexure
      new THREE.Vector3(0.146, 0.175, 0.036),
      new THREE.Vector3(0.138, 0.055, 0.028), // descending
      new THREE.Vector3(0.082, -0.035, 0.018), // sigmoid
      new THREE.Vector3(0.0, -0.105, -0.032), // rectum
    ],
    64,
    10,
    (t) => {
      // Rhythmic haustra pouches characteristic of real human colon
      const haustra = 0.86 + 0.14 * Math.pow(Math.abs(Math.sin(t * Math.PI * 19)), 0.75);
      const cecumBoost = 0.008 * Math.exp(-Math.pow(t / 0.10, 2));
      const rectumTaper = 1 - Math.max(0, t - 0.86) * 1.4;
      const r = (0.031 * haustra + cecumBoost) * rectumTaper;
      return { rx: r, ry: r };
    },
    (t, _a, out) => {
      // Subtle ambient occlusion darkening in the creases between haustral pouches
      const shade = 0.82 + 0.18 * Math.abs(Math.sin(t * Math.PI * 19));
      out.setRGB(shade, shade * 0.94, shade * 0.92);
    }
  );
  colonMat.vertexColors = true;
  disposables.push(colonGeo);
  colonGroup.add(new THREE.Mesh(colonGeo, colonMat));
  registerOrgan('large_intestine', colonGroup, [colonMat], new THREE.Vector3(-0.142, 0.21, 0.05));

  // ── 13. SMALL INTESTINE (densely folded organic jejunum/ileum coil!) ──
  const smallGroup = new THREE.Group();
  const smallMat = glossyMat({
    map: textures.gutMap,
    color: new THREE.Color('#cf8e80'),
    roughness: 0.34,
    envMapIntensity: 1.0,
    vertexColors: true,
  });
  const coilPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 38; i++) {
    const t = i / 38;
    const sweepX = Math.sin(t * Math.PI * 9.5) * 0.095 + Math.cos(t * Math.PI * 4.0) * 0.015;
    const sweepY = THREE.MathUtils.lerp(0.245, 0.015, t) + Math.sin(t * Math.PI * 19.0) * 0.012;
    const sweepZ = 0.052 + Math.cos(t * Math.PI * 11.5) * 0.022;
    coilPts.push(new THREE.Vector3(sweepX, sweepY, sweepZ));
  }
  const smallGeo = buildVariableTube(
    coilPts,
    92,
    8,
    (t) => {
      const r = 0.0175 + 0.002 * Math.sin(t * Math.PI * 24);
      return { rx: r, ry: r };
    },
    (t, a, out) => {
      // Deepen underside/rear coil shading for authentic mesenteric depth!
      const depthAO = 0.68 + 0.32 * (Math.cos(a) * 0.5 + 0.5);
      const loopAO = 0.85 + 0.15 * Math.sin(t * Math.PI * 9.5);
      const s = depthAO * loopAO;
      out.setRGB(s, s * 0.92, s * 0.90);
    }
  );
  disposables.push(smallGeo);
  smallGroup.add(new THREE.Mesh(smallGeo, smallMat));
  registerOrgan('small_intestine', smallGroup, [smallMat], new THREE.Vector3(0.0, 0.135, 0.068));

  // ── 14. BLADDER ──
  const bladderGroup = new THREE.Group();
  const bladderMat = glossyMat({ color: 0xc99276, roughness: 0.30, envMapIntensity: 1.15 });
  const blGeo = bakeOrganPart(new THREE.SphereGeometry(0.044, 14, 12), [0, -0.098, 0.056], [0, 0, 0], [1.08, 0.86, 0.92]);
  disposables.push(blGeo);
  bladderGroup.add(new THREE.Mesh(blGeo, bladderMat));
  registerOrgan('bladder', bladderGroup, [bladderMat], new THREE.Vector3(0, -0.098, 0.056));

  // ── 15. REPRODUCTIVE ──
  const repGroup = new THREE.Group();
  const repMat = glossyMat({ color: 0xb67580, roughness: 0.36, envMapIntensity: 0.98 });
  const repGeo = bakeOrganPart(new THREE.SphereGeometry(0.030, 12, 10), [0, -0.172, 0.038], [0, 0, 0], [1.22, 0.82, 0.78]);
  disposables.push(repGeo);
  repGroup.add(new THREE.Mesh(repGeo, repMat));
  registerOrgan('reproductive', repGroup, [repMat], new THREE.Vector3(0, -0.172, 0.038));

  return {
    organsGroup,
    records,
    heartGroup,
    lungsGroup,
    interactiveMeshes,
    disposables,
  };
}
