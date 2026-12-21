import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { useTranslation } from 'react-i18next';
import { AtlasViewSide, statusHex } from './atlasConfig';
import { AtlasOrganStatus } from './PhotorealAtlasViewer';
import { AnatomySex, loadRealAnatomyRig, RealAnatomyRig } from './realAnatomyLoader';
import { createAnatomyTextures } from './anatomyTextures';
import { buildHumanBody } from './humanBodyBuilder';
import { buildInternalOrgans } from './organs3DBuilder';

type AnatomyQuality = 'lite' | 'balanced' | 'high';

function makeLiteStudioEnv(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 32;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 32);
  grad.addColorStop(0, '#c8d6e5');
  grad.addColorStop(0.35, '#64748b');
  grad.addColorStop(0.6, '#1e293b');
  grad.addColorStop(1, '#0f1419');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 32);
  // Subtle warm studio key softbox highlight
  const key = ctx.createRadialGradient(44, 8, 1, 44, 8, 14);
  key.addColorStop(0, 'rgba(255,244,230,0.95)');
  key.addColorStop(1, 'rgba(255,244,230,0)');
  ctx.fillStyle = key;
  ctx.fillRect(0, 0, 64, 32);
  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface Anatomy3DViewerProps {
  organs: { id: string; iconClass: string }[];
  organStatuses: Record<string, AtlasOrganStatus>;
  selectedOrganId: string | null;
  hoveredOrganId: string | null;
  onSelectOrgan: (id: string) => void;
  onHoverOrgan: (id: string | null) => void;
  viewSide: AtlasViewSide;
  onViewSideChange: (side: AtlasViewSide) => void;
  depthPeel: number; // 0 = Surface, 0.34 = Vessels/Cutaway, 0.67 = Skeletal, 1 = Internal Organs
  onDepthPeelChange: (val: number) => void;
  explodeLayers: number; // 0 = nested flush, 1 = 3-column exploded museum view
  onExplodeLayersChange: (val: number) => void;
  activeSynergyLinks?: { from: string; to: string; severity: 'warn' | 'critical' }[];
  heartBpm?: number;
  sex?: AnatomySex;
  onContextLostFallback?: () => void;
}

// Reusable scratch math helpers to eliminate GC in the animation loop
const _tmpColor = new THREE.Color();
const _tmpVecA = new THREE.Vector3();
const _tmpVecB = new THREE.Vector3();
const _tmpMid = new THREE.Vector3();
const _sphCur = new THREE.Spherical();
const _sphGoal = new THREE.Spherical();

const EXPLODE_SPAN = 1.92;
const DEFAULT_DIST = 5.45;
const EXPLODE_DIST = 8.6;

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function isWebGLAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function makeContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, 'rgba(0,0,0,0.62)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.2)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.needsUpdate = true;
  return t;
}

/**
 * Neutral clinical slate-charcoal studio backdrop inspired by TeachMeAnatomy,
 * subtly tinted with the active Omni theme accent so alpha:false runs at peak FPS.
 */
function paintStudioBackground(canvas: HTMLCanvasElement, accentHex: string) {
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = '#0c1116';
  ctx.fillRect(0, 0, w, h);

  const tmp = _tmpColor.set(accentHex || '#34d399');
  const r = Math.round(THREE.MathUtils.lerp(28, tmp.r * 255, 0.14));
  const g = Math.round(THREE.MathUtils.lerp(36, tmp.g * 255, 0.14));
  const b = Math.round(THREE.MathUtils.lerp(44, tmp.b * 255, 0.14));

  const grad = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.46, Math.max(w, h) * 0.64);
  grad.addColorStop(0, `rgb(${r},${g},${b})`);
  grad.addColorStop(0.55, '#121920');
  grad.addColorStop(1, '#0a0e12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function isObjectChainVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

function setMaterialOpacity(
  m: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  opacity: number,
  forceTransparent?: boolean
) {
  if (Math.abs(m.opacity - opacity) > 0.002) {
    m.opacity = opacity;
  }
  const wantTransparent = forceTransparent ?? opacity < 0.985;
  if (m.transparent !== wantTransparent) {
    m.transparent = wantTransparent;
    m.needsUpdate = true;
  }
}

export const Anatomy3DViewer: React.FC<Anatomy3DViewerProps> = ({
  organStatuses,
  selectedOrganId,
  hoveredOrganId,
  onSelectOrgan,
  onHoverOrgan,
  viewSide,
  onViewSideChange,
  depthPeel,
  onDepthPeelChange,
  explodeLayers,
  onExplodeLayersChange,
  activeSynergyLinks = [],
  heartBpm = 72,
  sex = 'male',
  onContextLostFallback,
}) => {
  const { t } = useTranslation();
  const mountRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [loadPct, setLoadPct] = useState(8);
  const [usingRealModel, setUsingRealModel] = useState(true);
  const [quality, setQuality] = useState<AnatomyQuality>(() => {
    if (typeof localStorage === 'undefined') return 'balanced';
    const saved = localStorage.getItem('omni_anatomy_quality');
    return saved === 'lite' || saved === 'high' ? saved : 'balanced';
  });
  const qualityRef = useRef<AnatomyQuality>(quality);
  const applyQualityRef = useRef<((q: AnatomyQuality) => void) | null>(null);
  const sexRef = useRef<AnatomySex>(sex);
  const reloadRigRef = useRef<((nextSex: AnatomySex) => void) | null>(null);

  const handleQualityChange = (next: AnatomyQuality) => {
    setQuality(next);
    qualityRef.current = next;
    try {
      localStorage.setItem('omni_anatomy_quality', next);
    } catch {
      // ignore storage errors
    }
    applyQualityRef.current?.(next);
  };

  const linksKey = activeSynergyLinks.map((l) => `${l.from}>${l.to}:${l.severity}`).join(',');
  const statusesKey = Object.entries(organStatuses)
    .map(([k, v]) => `${k}:${v.status}`)
    .join(',');

  const stateRef = useRef({
    depthPeel,
    explodeLayers,
    viewSide,
    selectedOrganId,
    hoveredOrganId,
    organStatuses,
    statusesKey,
    heartBpm,
    activeSynergyLinks,
    linksKey,
    onSelectOrgan,
    onHoverOrgan,
  });
  stateRef.current = {
    depthPeel,
    explodeLayers,
    viewSide,
    selectedOrganId,
    hoveredOrganId,
    organStatuses,
    statusesKey,
    heartBpm,
    activeSynergyLinks,
    linksKey,
    onSelectOrgan,
    onHoverOrgan,
  };

  const [camPreset, setCamPreset] = useState<'front' | 'side' | 'back'>(viewSide);
  const cameraGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const triggerRenderRef = useRef<(() => void) | null>(null);
  const anchorLookupRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const lastViewSideRef = useRef<AtlasViewSide>(viewSide);
  const lastExplodeRef = useRef<number>(explodeLayers);
  const lastSelectedRef = useRef<string | null>(selectedOrganId);

  const jumpToSidePreset = (preset: 'front' | 'side' | 'back') => {
    setCamPreset(preset);
    const dist = explodeLayers > 0.3 ? EXPLODE_DIST : DEFAULT_DIST;
    if (preset === 'front') {
      onViewSideChange('front');
      cameraGoalRef.current = { pos: new THREE.Vector3(0.24, 0.14, dist), target: new THREE.Vector3(0, -0.02, 0) };
    } else if (preset === 'back') {
      onViewSideChange('back');
      cameraGoalRef.current = { pos: new THREE.Vector3(-0.24, 0.14, -dist), target: new THREE.Vector3(0, -0.02, 0) };
    } else {
      cameraGoalRef.current = { pos: new THREE.Vector3(dist * 0.96, 0.12, 0.22), target: new THREE.Vector3(0, -0.02, 0) };
    }
    triggerRenderRef.current?.();
  };

  useEffect(() => {
    triggerRenderRef.current?.();
  }, [depthPeel, explodeLayers, hoveredOrganId, selectedOrganId, statusesKey, linksKey]);

  useEffect(() => {
    if (sexRef.current !== sex) {
      sexRef.current = sex;
      reloadRigRef.current?.(sex);
    }
  }, [sex]);

  useEffect(() => {
    const wasExploded = lastExplodeRef.current > 0.3;
    const isExploded = explodeLayers > 0.3;
    if (wasExploded !== isExploded) {
      const dist = isExploded ? EXPLODE_DIST : DEFAULT_DIST;
      cameraGoalRef.current = {
        pos: new THREE.Vector3(viewSide === 'front' ? 0.24 : -0.24, 0.14, viewSide === 'front' ? dist : -dist),
        target: new THREE.Vector3(0, -0.02, 0),
      };
      triggerRenderRef.current?.();
    }
    lastExplodeRef.current = explodeLayers;
  }, [explodeLayers, viewSide]);

  useEffect(() => {
    if (lastViewSideRef.current !== viewSide) {
      lastViewSideRef.current = viewSide;
      setCamPreset(viewSide);
      const dist = explodeLayers > 0.3 ? EXPLODE_DIST : DEFAULT_DIST;
      cameraGoalRef.current = {
        pos: new THREE.Vector3(viewSide === 'front' ? 0.24 : -0.24, 0.14, viewSide === 'front' ? dist : -dist),
        target: new THREE.Vector3(0, -0.02, 0),
      };
      triggerRenderRef.current?.();
    }
  }, [viewSide, explodeLayers]);

  useEffect(() => {
    if (selectedOrganId && selectedOrganId !== lastSelectedRef.current) {
      const anchor = anchorLookupRef.current.get(selectedOrganId);
      if (anchor) {
        const rearOrgan = selectedOrganId === 'kidneys' || viewSide === 'back';
        const ex = stateRef.current.explodeLayers;
        const offsetX = ex > 0.25 ? (selectedOrganId === 'skin' ? -EXPLODE_SPAN * ex : selectedOrganId === 'bones' ? 0 : EXPLODE_SPAN * ex) : 0;
        const target = new THREE.Vector3(anchor.x + offsetX, anchor.y, anchor.z);
        const isSmallDetail = selectedOrganId === 'ears' || selectedOrganId === 'eyes' || selectedOrganId === 'teeth' || selectedOrganId === 'gallbladder' || selectedOrganId === 'reproductive';
        const dist = selectedOrganId === 'reproductive' ? 1.5 : isSmallDetail ? 1.35 : 2.15;
        const sideX = selectedOrganId === 'ears' ? (anchor.x >= 0 ? 1.15 : -1.15) : rearOrgan ? -0.32 : 0.42;
        cameraGoalRef.current = {
          pos: new THREE.Vector3(target.x + sideX, target.y + 0.12, target.z + (rearOrgan ? -dist : dist)),
          target,
        };
        triggerRenderRef.current?.();
      }
    }
    lastSelectedRef.current = selectedOrganId;
  }, [selectedOrganId, viewSide]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    const width = Math.max(260, container.clientWidth);
    const height = Math.max(460, container.clientHeight);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
        stencil: false,
      });
    } catch {
      onContextLostFallback?.();
      return;
    }

    const getTargetDpr = (q: AnatomyQuality, interacting: boolean) => {
      if (isSoftwareGl) return 1;
      const hw = window.devicePixelRatio || 1;
      if (q === 'lite') return 0.85;
      if (q === 'balanced') return interacting ? 1.0 : Math.min(hw, 1.15);
      return Math.min(hw, 1.5);
    };

    renderer.setSize(width, height);
    renderer.setPixelRatio(getTargetDpr(qualityRef.current, false));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = false;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      onContextLostFallback?.();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const accentHex = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#34d399';
    const bgCanvas = document.createElement('canvas');
    bgCanvas.width = 256;
    bgCanvas.height = 256;
    paintStudioBackground(bgCanvas, accentHex);
    const bgTex = new THREE.CanvasTexture(bgCanvas);
    bgTex.colorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.background = bgTex;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.08, 42);
    camera.position.set(0.24, 0.14, DEFAULT_DIST);

    // Lightweight gradient envMap by default (tiny VRAM); full RoomEnvironment PMREM only in High mode!
    const liteEnvTex = makeLiteStudioEnv();
    let highEnvTex: THREE.Texture | null = null;

    const applyEnvForQuality = (q: AnatomyQuality) => {
      if (q === 'lite') {
        scene.environment = null;
      } else if (q === 'balanced') {
        scene.environment = liteEnvTex;
      } else {
        if (!highEnvTex) {
          const pmrem = new THREE.PMREMGenerator(renderer);
          highEnvTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
          pmrem.dispose();
        }
        scene.environment = highEnvTex;
      }
    };
    applyEnvForQuality(qualityRef.current);

    // Lean 3-light clinical museum rig (40% less fragment shading cost than 5 lights, richer contrast)
    const hemi = new THREE.HemisphereLight(0xdce6f0, 0x26201a, 0.58);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.52);
    keyLight.position.set(2.8, 4.2, 4.0);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(new THREE.Color(accentHex).lerp(new THREE.Color(0xc8dcf0), 0.65), 0.72);
    rimLight.position.set(-2.4, 2.1, -3.6);
    scene.add(rimLight);

    // Subtle grounded turntable disc + contact shadow
    const floorGroup = new THREE.Group();
    floorGroup.position.set(0, -1.59, 0);
    const shadowTex = makeContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(1.9, 1.9);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.56, depthWrite: false });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.004;

    const accentColor = new THREE.Color(accentHex);
    const outerRingGeo = new THREE.RingGeometry(0.84, 0.86, 64);
    const innerRingGeo = new THREE.RingGeometry(0.50, 0.514, 56);
    const ringMat = new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.38 });
    const innerRingMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide, transparent: true, opacity: 0.16 });

    const outerRing = new THREE.Mesh(outerRingGeo, ringMat);
    outerRing.rotation.x = -Math.PI / 2;
    const innerRing = new THREE.Mesh(innerRingGeo, innerRingMat);
    innerRing.rotation.x = -Math.PI / 2;
    floorGroup.add(shadowPlane, innerRing, outerRing);
    scene.add(floorGroup);

    const twinRoot = new THREE.Group();
    scene.add(twinRoot);

    const arcGroup = new THREE.Group();
    scene.add(arcGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, -0.02, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.minDistance = 0.85;
    controls.maxDistance = 12.0;
    controls.maxPolarAngle = Math.PI * 0.68;
    controls.minPolarAngle = Math.PI * 0.12;

    let disposed = false;
    let inViewport = true;
    let windowVisible = true;
    let frameId = 0;
    let idleTimerId = 0;
    let renderBusy = false;
    let renderDirty = false;
    let activeUntil = performance.now() + 900; // bump to full 60fps for 0.9s after user interaction
    let currentExplode = Math.max(0, Math.min(1, stateRef.current.explodeLayers));
    let lastLayerStateKey = '';
    let lastHighlightKey = '';
    let lastArcKey = '';
    const startTime = performance.now();
    let lastTime = startTime;

    const bumpActive = (ms = 650) => {
      activeUntil = Math.max(activeUntil, performance.now() + ms);
    };
    const isPaused = () => disposed || document.hidden || !inViewport || !windowVisible;

    let realRig: RealAnatomyRig | null = null;
    let fallbackCleanup: (() => void) | null = null;
    let fallbackRef: {
      skinGroup: THREE.Group;
      muscleGroup: THREE.Group;
      skeletonGroup: THREE.Group;
      organsGroup: THREE.Group;
      skinMaterials: (THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial)[];
      muscleMaterials: (THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial)[];
      boneMaterials: (THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial)[];
      heartGroup: THREE.Group;
      lungsGroup: THREE.Group;
      records: { id: string; group: THREE.Group; materials: (THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial)[]; anchorPos: THREE.Vector3 }[];
    } | null = null;

    let interactiveMeshes: THREE.Object3D[] = [];
    const anchorMap = new Map<string, THREE.Vector3>();
    anchorLookupRef.current = anchorMap;

    function rebuildSynergyArcs(ex: number) {
      const st = stateRef.current;
      const key = `${st.linksKey}|${Math.round(ex * 40)}`;
      if (key === lastArcKey) return;
      lastArcKey = key;

      while (arcGroup.children.length > 0) {
        const ch = arcGroup.children.pop() as THREE.Mesh;
        ch.geometry?.dispose();
        (ch.material as THREE.Material)?.dispose();
      }

      const links = st.activeSynergyLinks;
      if (!links || links.length === 0) return;

      const organOffsetX = ex * EXPLODE_SPAN;
      links.forEach((lnk, idx) => {
        const a = anchorMap.get(lnk.from);
        const b = anchorMap.get(lnk.to);
        if (!a || !b) return;
        _tmpVecA.copy(a).setX(a.x + organOffsetX);
        _tmpVecB.copy(b).setX(b.x + organOffsetX);
        _tmpMid.copy(_tmpVecA).lerp(_tmpVecB, 0.5);
        _tmpMid.x += idx % 2 === 0 ? -0.3 : 0.3;
        _tmpMid.z += 0.28;
        const curve = new THREE.CatmullRomCurve3([_tmpVecA.clone(), _tmpMid.clone(), _tmpVecB.clone()]);
        const geo = new THREE.TubeGeometry(curve, 18, 0.009, 6, false);
        const color = lnk.severity === 'critical' ? 0xf87171 : 0xfbbf24;
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 });
        arcGroup.add(new THREE.Mesh(geo, mat));
      });
    }

    function applySceneState(elapsedSec: number, dt: number) {
      const st = stateRef.current;
      const d = Math.max(0, Math.min(1, st.depthPeel));
      const targetEx = Math.max(0, Math.min(1, st.explodeLayers));
      currentExplode = isSoftwareGl
        ? targetEx
        : THREE.MathUtils.damp(currentExplode, targetEx, 7.5, Math.min(0.08, dt));
      if (Math.abs(currentExplode - targetEx) < 0.001) currentExplode = targetEx;
      const ex = currentExplode;

      const layerStateKey = `${d.toFixed(3)}|${ex.toFixed(3)}`;

      if (realRig) {
        if (layerStateKey !== lastLayerStateKey) {
          lastLayerStateKey = layerStateKey;
          const isExploded = ex > 0.08;

          // Real scanned skin: opaque warm skin at Surface (d < 0.14) or Exploded; frosted glass silhouette otherwise!
          const useOpaqueSkin = isExploded || d < 0.14;
          const desiredSkinMat = useOpaqueSkin ? realRig.skinMaterials[0] : realRig.skinShellMaterial;
          realRig.skinMeshes.forEach((m) => {
            if (m.material !== desiredSkinMat) m.material = desiredSkinMat;
          });

          const skinOpacity = isExploded
            ? 0.99
            : d < 0.14
              ? 0.99
              : d < 0.45
                ? THREE.MathUtils.lerp(0.16, 0.09, (d - 0.14) / 0.31)
                : 0.075;
          setMaterialOpacity(desiredSkinMat, skinOpacity, !isExploded && d >= 0.14);
          desiredSkinMat.depthWrite = isExploded || d < 0.14;
          realRig.skinGroup.visible = true;

          // Skeleton visibility: hidden in pure Surface, crisp in Muscular/Cutaway & Skeletal, subtle ghost in Internal Organs!
          const boneOp = isExploded
            ? 1.0
            : d < 0.14
              ? 0.0
              : d < 0.48
                ? THREE.MathUtils.lerp(0.72, 0.96, (d - 0.14) / 0.34)
                : d < 0.78
                  ? 1.0
                  : 0.14;
          realRig.skeletonGroup.visible = boneOp > 0.02;
          realRig.boneMaterials.forEach((m) => {
            setMaterialOpacity(m, boneOp);
            m.depthWrite = boneOp > 0.55;
          });
          realRig.cartilageMaterials.forEach((m) => {
            setMaterialOpacity(m, boneOp * 0.85);
            m.depthWrite = boneOp > 0.65;
          });

          // Organs + Vessels + Tracts: hidden in Surface, partially revealed in Cutaway (0.34), pure ghost/off in pure Skeletal (0.67), HERO in Internal Organs (1.0)!
          const organsOp = isExploded
            ? 1.0
            : d < 0.14
              ? 0.0
              : d < 0.50
                ? 0.85
                : d < 0.80
                  ? 0.0
                  : 1.0;
          const vesselsVisible = isExploded || d >= 0.16 && d < 0.56 || d >= 0.78;
          const organsVisible = organsOp > 0.02;
          realRig.organsGroup.visible = organsVisible || vesselsVisible;
          realRig.vesselsGroup.visible = vesselsVisible;

          // Individual organ records visibility when viewing Skeletal vs Cutaway vs Organs
          realRig.organRecords.forEach((rec) => {
            if (rec.id === 'ears') return; // handled separately so Ears stay visible!
            if (rec.id === 'eyes') {
              rec.group.visible = isExploded || d >= 0.78 || (d >= 0.16 && d < 0.52);
              return;
            }
            rec.group.visible = organsVisible;
          });

          // Ears (Outer auricle + canal + eardrum + cochlea + semicircular canals) ALWAYS visible except covered opaque Surface!
          realRig.earsGroup.visible = isExploded || d >= 0.14;

          // Smooth 3-column museum Explode layout: Skin | Skeleton | Organs+Vessels+Ears
          realRig.skinGroup.position.x = -EXPLODE_SPAN * ex;
          realRig.skeletonGroup.position.x = 0;
          realRig.organsGroup.position.x = EXPLODE_SPAN * ex;
          realRig.earsGroup.position.x = EXPLODE_SPAN * ex;

          floorGroup.scale.set(1 + ex * 1.95, 1, 1 + ex * 0.14);
        }

        // Gentle living heartbeat & breathing motion around true scanned anatomical pivots
        if (realRig.organsGroup.visible) {
          const bpmHz = Math.max(0.7, Math.min(2.2, st.heartBpm / 60));
          const phase = elapsedSec * Math.PI * 2 * bpmHz;
          const beat = Math.pow(Math.max(0, Math.sin(phase)), 6);
          const beatSub = Math.pow(Math.max(0, Math.sin(phase - 0.52)), 8) * 0.55;
          realRig.heartPivot.scale.setScalar(1 + (beat + beatSub) * 0.055);

          const sBreath = Math.sin(elapsedSec * 1.32);
          realRig.lungsPivot.scale.set(1 + sBreath * 0.025, 1 + sBreath * 0.012, 1 + sBreath * 0.025);
        }

        // Dirty-checked highlight emissives
        const activeId = st.hoveredOrganId || st.selectedOrganId;
        const highlightKey = `${activeId || ''}|${st.statusesKey}`;
        if (highlightKey !== lastHighlightKey) {
          lastHighlightKey = highlightKey;
          for (const rec of realRig.organRecords) {
            const status = st.organStatuses[rec.id]?.status ?? 'green';
            const isActive = activeId === rec.id;
            _tmpColor.set(statusHex(status));
            const emissiveGain = isActive ? 0.14 : status === 'red' ? 0.14 : status === 'yellow' ? 0.06 : 0.0;
            for (const m of rec.materials) {
              m.emissive.copy(_tmpColor);
              m.emissiveIntensity = emissiveGain;
            }
          }
          realRig.boneMaterials.forEach((m) => {
            const active = activeId === 'bones';
            m.emissive.set(active ? statusHex(st.organStatuses.bones?.status) : '#000000');
            m.emissiveIntensity = active ? 0.2 : 0;
          });
        }
      } else if (fallbackRef) {
        if (layerStateKey !== lastLayerStateKey) {
          lastLayerStateKey = layerStateKey;
          const skinOp = ex > 0.12 ? 0.99 : d < 0.1 ? 0.99 : 0.1;
          const muscleOp = ex > 0.12 ? 1 : d >= 0.1 && d < 0.5 ? 1 : 0;
          const boneOp = ex > 0.12 ? 1 : d >= 0.5 && d < 0.8 ? 1 : d >= 0.8 ? 0.2 : 0;
          fallbackRef.skinGroup.visible = skinOp > 0.02;
          fallbackRef.muscleGroup.visible = muscleOp > 0.02;
          fallbackRef.skeletonGroup.visible = boneOp > 0.02;
          fallbackRef.organsGroup.visible = ex > 0.12 || d >= 0.55;
          fallbackRef.skinMaterials.forEach((m) => setMaterialOpacity(m, skinOp));
          fallbackRef.muscleMaterials.forEach((m) => setMaterialOpacity(m, muscleOp));
          fallbackRef.boneMaterials.forEach((m) => setMaterialOpacity(m, boneOp));
        }
      }

      rebuildSynergyArcs(ex);

      if (cameraGoalRef.current) {
        const goal = cameraGoalRef.current;
        const k = isSoftwareGl ? 0.9 : 0.14;
        controls.target.lerp(goal.target, k);
        _tmpVecA.copy(camera.position).sub(controls.target);
        _tmpVecB.copy(goal.pos).sub(goal.target);
        _sphCur.setFromVector3(_tmpVecA);
        _sphGoal.setFromVector3(_tmpVecB);
        let dTheta = _sphGoal.theta - _sphCur.theta;
        while (dTheta > Math.PI) dTheta -= Math.PI * 2;
        while (dTheta < -Math.PI) dTheta += Math.PI * 2;
        _sphCur.theta += dTheta * k;
        _sphCur.phi = THREE.MathUtils.lerp(_sphCur.phi, _sphGoal.phi, k);
        _sphCur.radius = THREE.MathUtils.lerp(_sphCur.radius, _sphGoal.radius, k);
        camera.position.setFromSpherical(_sphCur).add(controls.target);
        if (
          camera.position.distanceTo(goal.pos) < 0.04 &&
          controls.target.distanceTo(goal.target) < 0.04
        ) {
          camera.position.copy(goal.pos);
          controls.target.copy(goal.target);
          cameraGoalRef.current = null;
        }
      }
    }

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl.fenceSync) {
        frameId = window.setTimeout(cb, 85);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function renderFrame() {
      if (isPaused()) return;
      renderBusy = true;
      renderDirty = false;
      const now = performance.now();
      const elapsedSec = (now - startTime) / 1000;
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      const q = qualityRef.current;
      const explodeMoving = Math.abs(currentExplode - Math.max(0, Math.min(1, stateRef.current.explodeLayers))) > 0.002;
      const interacting = now < activeUntil || Boolean(cameraGoalRef.current) || explodeMoving;
      const wantDpr = getTargetDpr(q, interacting);
      if (Math.abs(renderer.getPixelRatio() - wantDpr) > 0.01) {
        renderer.setPixelRatio(wantDpr);
        renderer.setSize(
          Math.max(260, container?.clientWidth || width),
          Math.max(460, container?.clientHeight || height),
          false
        );
      }

      applySceneState(elapsedSec, dt);
      controls.update();
      renderer.render(scene, camera);

      const done = () => {
        renderBusy = false;
        if (isPaused()) return;
        if (isSoftwareGl) {
          if (renderDirty || cameraGoalRef.current || explodeMoving) {
            frameId = requestAnimationFrame(renderFrame);
          }
          return;
        }
        if (renderDirty || interacting) {
          frameId = requestAnimationFrame(renderFrame);
        } else if (q === 'high') {
          frameId = requestAnimationFrame(renderFrame);
        } else if (q === 'balanced') {
          // ~14 FPS calm idle breathing/heartbeat slashes continuous GPU/CPU pressure by ~75%!
          window.clearTimeout(idleTimerId);
          idleTimerId = window.setTimeout(() => {
            if (!isPaused()) frameId = requestAnimationFrame(renderFrame);
          }, 72);
        }
        // In 'lite' mode: pure 0 FPS when idle! Only renders when user interacts or state updates.
      };
      if (isSoftwareGl) afterDraw(done);
      else done();
    }

    function scheduleRender() {
      if (isPaused()) return;
      bumpActive(550);
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      window.clearTimeout(idleTimerId);
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(renderFrame);
    }

    applyQualityRef.current = (q: AnatomyQuality) => {
      applyEnvForQuality(q);
      renderer.setPixelRatio(getTargetDpr(q, false));
      renderer.setSize(Math.max(260, container.clientWidth), Math.max(460, container.clientHeight), false);
      if (q === 'lite') {
        hemi.intensity = 0.92;
        keyLight.intensity = 1.65;
        rimLight.intensity = 0.85;
      } else {
        hemi.intensity = 0.58;
        keyLight.intensity = 1.52;
        rimLight.intensity = 0.72;
      }
      scheduleRender();
    };

    let loadSeq = 0;

    function loadRigForSex(targetSex: AnatomySex) {
      const mySeq = ++loadSeq;
      setReady(false);
      setLoadPct(10);

      loadRealAnatomyRig(targetSex, (frac) => {
        if (!disposed && mySeq === loadSeq) setLoadPct(Math.max(10, Math.round(frac * 100)));
      })
        .then((rig) => {
          if (disposed || mySeq !== loadSeq) {
            rig.dispose();
            return;
          }
          // Dispose previous rig cleanly before mounting the new Male/Female anatomy
          if (realRig) {
            twinRoot.remove(realRig.skinGroup, realRig.skeletonGroup, realRig.organsGroup, realRig.earsGroup);
            realRig.dispose();
          }
          if (fallbackCleanup) {
            fallbackCleanup();
            fallbackCleanup = null;
            fallbackRef = null;
            twinRoot.clear();
          }

          realRig = rig;
          rig.lungsPivot.traverse((ch) => {
            if ((ch as THREE.Mesh).isMesh) ch.renderOrder = 4;
          });
          rig.skinGroup.traverse((ch) => {
            if ((ch as THREE.Mesh).isMesh) ch.renderOrder = 6;
          });
          twinRoot.add(rig.skinGroup, rig.skeletonGroup, rig.organsGroup, rig.earsGroup);
          floorGroup.position.y = rig.floorY - 0.012;
          interactiveMeshes = rig.interactiveMeshes;
          anchorMap.clear();
          rig.anchorMap.forEach((v, k) => anchorMap.set(k, v));
          lastLayerStateKey = '';
          lastHighlightKey = '';
          lastArcKey = '';
          if (!isSoftwareGl) renderer.compile(scene, camera);
          setUsingRealModel(true);
          setReady(true);
          scheduleRender();
        })
        .catch(() => {
          if (disposed || mySeq !== loadSeq || realRig) return;
          const maxAniso = renderer.capabilities.getMaxAnisotropy();
          const textures = createAnatomyTextures(maxAniso);
          const bodyLayers = buildHumanBody(textures, accentHex);
          const organsRig = buildInternalOrgans(textures);
          twinRoot.add(bodyLayers.skinGroup, bodyLayers.muscleGroup, bodyLayers.skeletonGroup, organsRig.organsGroup);
          fallbackRef = {
            skinGroup: bodyLayers.skinGroup,
            muscleGroup: bodyLayers.muscleGroup,
            skeletonGroup: bodyLayers.skeletonGroup,
            organsGroup: organsRig.organsGroup,
            skinMaterials: bodyLayers.skinMaterials,
            muscleMaterials: bodyLayers.muscleMaterials,
            boneMaterials: bodyLayers.boneMaterials,
            heartGroup: organsRig.heartGroup,
            lungsGroup: organsRig.lungsGroup,
            records: organsRig.records,
          };
          interactiveMeshes = [...organsRig.interactiveMeshes, ...bodyLayers.interactiveMeshes];
          organsRig.records.forEach((r) => anchorMap.set(r.id, r.anchorPos.clone()));
          fallbackCleanup = () => {
            bodyLayers.disposables.forEach((d) => d.dispose());
            organsRig.disposables.forEach((d) => d.dispose());
            textures.dispose();
          };
          setUsingRealModel(false);
          setReady(true);
          scheduleRender();
        });
    }

    reloadRigRef.current = loadRigForSex;
    loadRigForSex(sexRef.current);

    // Throttled Visibility-Aware Raycasting
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const visibleScratch: THREE.Object3D[] = [];
    let downPos = { x: 0, y: 0 };
    let isPointerDown = false;
    let lastRaycastTime = 0;

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const pickOrgan = (): string | null => {
      visibleScratch.length = 0;
      for (let i = 0; i < interactiveMeshes.length; i++) {
        if (isObjectChainVisible(interactiveMeshes[i])) visibleScratch.push(interactiveMeshes[i]);
      }
      if (visibleScratch.length === 0) return null;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(visibleScratch, false);
      return hits.length > 0 ? String(hits[0].object.userData.organId || '') || null : null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      isPointerDown = true;
      downPos = { x: ev.clientX, y: ev.clientY };
      cameraGoalRef.current = null;
    };
    const onPointerMove = (ev: PointerEvent) => {
      if (isPointerDown) return;
      const now = performance.now();
      if (now - lastRaycastTime < 65) return;
      lastRaycastTime = now;
      updatePointer(ev);
      const hitId = pickOrgan();
      renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      if (hitId !== stateRef.current.hoveredOrganId) {
        stateRef.current.onHoverOrgan(hitId);
      }
    };
    const onPointerUp = (ev: PointerEvent) => {
      isPointerDown = false;
      if (Math.hypot(ev.clientX - downPos.x, ev.clientY - downPos.y) > 6) return;
      updatePointer(ev);
      const organId = pickOrgan();
      if (organId) stateRef.current.onSelectOrgan(organId);
    };
    const onPointerLeave = () => {
      isPointerDown = false;
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const syncThemeColor = () => {
      const hex = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#34d399';
      paintStudioBackground(bgCanvas, hex);
      bgTex.needsUpdate = true;
      const c = _tmpColor.set(hex);
      rimLight.color.copy(c).lerp(new THREE.Color(0xc8dcf0), 0.65);
      ringMat.color.copy(c);
      scheduleRender();
    };
    window.addEventListener('omni:theme-changed', syncThemeColor);

    const onVisibilityChange = () => {
      if (!isPaused()) scheduleRender();
      else {
        window.clearTimeout(idleTimerId);
        window.clearTimeout(frameId);
        cancelAnimationFrame(frameId);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    // Freeze GPU loop completely when desktop Tauri app minimizes or hides to the system tray!
    const onNativeVisibility = (ev: Event) => {
      const visible = Boolean((ev as CustomEvent).detail);
      windowVisible = visible;
      onVisibilityChange();
    };
    window.addEventListener('omni:window-visibility', onNativeVisibility);

    let unlistenTauriVis: (() => void) | null = null;
    const tauriGlobal = (window as any).__TAURI__;
    if (tauriGlobal?.event?.listen) {
      Promise.resolve(
        tauriGlobal.event.listen('omni-window-visibility', (event: any) => {
          windowVisible = Boolean(event?.payload);
          onVisibilityChange();
        })
      )
        .then((fn: () => void) => {
          if (disposed) fn?.();
          else unlistenTauriVis = fn;
        })
        .catch(() => {});
    }

    // Pause WebGL completely when scrolled off-screen
    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries.some((e) => e.isIntersecting);
        onVisibilityChange();
      },
      { threshold: 0.01 }
    );
    io.observe(container);

    const ro = new ResizeObserver(() => {
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(460, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      scheduleRender();
    });
    ro.observe(container);

    controls.addEventListener('change', scheduleRender);
    triggerRenderRef.current = scheduleRender;
    scheduleRender();

    return () => {
      disposed = true;
      reloadRigRef.current = null;
      applyQualityRef.current = null;
      triggerRenderRef.current = null;
      window.clearTimeout(idleTimerId);
      window.clearTimeout(frameId);
      cancelAnimationFrame(frameId);
      controls.dispose();
      ro.disconnect();
      io.disconnect();
      unlistenTauriVis?.();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('omni:window-visibility', onNativeVisibility);
      window.removeEventListener('omni:theme-changed', syncThemeColor);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      while (arcGroup.children.length > 0) {
        const ch = arcGroup.children.pop() as THREE.Mesh;
        ch.geometry?.dispose();
        (ch.material as THREE.Material)?.dispose();
      }
      realRig?.dispose();
      fallbackCleanup?.();
      bgTex.dispose();
      shadowTex.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      outerRingGeo.dispose();
      innerRingGeo.dispose();
      ringMat.dispose();
      innerRingMat.dispose();
      liteEnvTex.dispose();
      highEnvTex?.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeId = hoveredOrganId || selectedOrganId;
  const activeStatus = activeId ? organStatuses[activeId] : null;
  const depthPct = Math.round(depthPeel * 100);
  const spreadPct = Math.round(explodeLayers * 100);

  return (
    <div
      className="relative w-full overflow-hidden rounded-2xl border flex flex-col"
      style={{
        height: 'clamp(540px, 73vh, 770px)',
        background: '#0c1116',
        borderColor: 'var(--border-light)',
        boxShadow: '0 26px 64px -24px rgba(0,0,0,0.58)',
        contain: 'layout paint',
      }}
    >
      {/* Top Clinical Toolbar (cleanly outside the model silhouette) */}
      <div
        className="relative z-10 shrink-0 px-3 py-2 flex flex-wrap items-center justify-between gap-1.5 border-b"
        style={{
          backgroundColor: 'rgba(12, 17, 22, 0.96)',
          borderColor: 'rgba(255, 255, 255, 0.09)',
        }}
      >
        <div
          className="flex items-center gap-0.5 p-0.5 rounded-xl border"
          style={{ backgroundColor: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.1)' }}
        >
          {(['front', 'side', 'back'] as const).map((preset) => {
            const active = camPreset === preset;
            return (
              <button
                key={preset}
                type="button"
                data-omni-styled="true"
                onClick={() => jumpToSidePreset(preset)}
                className="px-2 py-1 rounded-lg text-[10.5px] font-semibold transition-colors whitespace-nowrap"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'transparent',
                  color: active ? 'var(--accent-text)' : '#cbd5e1',
                }}
              >
                {preset === 'front'
                  ? t('anatomy.front', { defaultValue: 'Anterior' })
                  : preset === 'back'
                    ? t('anatomy.back', { defaultValue: 'Posterior' })
                    : '90°'}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div
            className="flex items-center gap-0.5 p-0.5 rounded-xl border"
            style={{ backgroundColor: 'rgba(255,255,255,0.04)', borderColor: 'rgba(255,255,255,0.1)' }}
          >
            {(['lite', 'balanced', 'high'] as const).map((qMode) => {
              const active = quality === qMode;
              return (
                <button
                  key={qMode}
                  type="button"
                  data-omni-styled="true"
                  onClick={() => handleQualityChange(qMode)}
                  className="px-1.5 py-1 rounded-lg text-[10px] font-semibold transition-colors whitespace-nowrap"
                  style={{
                    backgroundColor: active ? 'rgba(255,255,255,0.14)' : 'transparent',
                    color: active ? '#f8fafc' : '#94a3b8',
                  }}
                >
                  {qMode === 'lite'
                    ? t('anatomy.quality_lite', { defaultValue: 'Lite' })
                    : qMode === 'balanced'
                      ? t('anatomy.quality_balanced', { defaultValue: 'Balanced' })
                      : t('anatomy.quality_high', { defaultValue: 'High' })}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-omni-styled="true"
            onClick={() => onExplodeLayersChange(explodeLayers > 0.3 ? 0 : 1)}
            className="px-2.5 py-1 rounded-xl border text-[10.5px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            style={{
              backgroundColor: explodeLayers > 0.3 ? 'var(--accent)' : 'rgba(255,255,255,0.05)',
              borderColor: explodeLayers > 0.3 ? 'var(--accent)' : 'rgba(255,255,255,0.14)',
              color: explodeLayers > 0.3 ? 'var(--accent-text)' : '#e2e8f0',
            }}
          >
            <i className="fas fa-layer-group text-[10px]" />
            <span>
              {explodeLayers > 0.3
                ? t('anatomy.collapse_3d', { defaultValue: 'Nest Layers' })
                : t('anatomy.explode_3d', { defaultValue: 'Explode 3D Layers' })}
            </span>
          </button>
        </div>
      </div>

      {/* Main WebGL Viewport */}
      <div className="relative flex-1 min-h-0 w-full">
        <div ref={mountRef} className="w-full h-full" />

        {!ready && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 bg-[#0c1116]">
            <div className="w-44 h-1 rounded-full overflow-hidden bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-200"
                style={{ width: `${loadPct}%`, backgroundColor: 'var(--accent)' }}
              />
            </div>
            <span className="text-xs font-medium text-slate-300">
              {t('anatomy.loading_3d', { defaultValue: 'Initializing 3D anatomical stage…' })}
            </span>
          </div>
        )}

        {/* Crisp High-Contrast Active Organ Pill (top-corner clear of feet & sliders) */}
        {ready && activeId && (
          <div
            className="pointer-events-none absolute top-3 start-3 max-w-[calc(100%-24px)] px-3 py-2 rounded-xl border flex items-center gap-2.5"
            style={{
              backgroundColor: 'rgba(12, 17, 22, 0.88)',
              borderColor: 'rgba(255, 255, 255, 0.14)',
            }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: statusHex(activeStatus?.status) }}
            />
            <span className="text-xs font-bold text-white truncate">
              {t(`organs.${activeId}`)}
            </span>
            {activeStatus?.lastValue ? (
              <>
                <span className="text-white/25 text-xs">·</span>
                <span className="text-[11px] font-medium tabular-nums text-slate-200 truncate">
                  {activeStatus.lastValue}
                </span>
              </>
            ) : null}
          </div>
        )}
      </div>

      {/* Slim RTL-Safe Bottom Control Dock (separate flex row — never overlaps feet!) */}
      <div
        className="shrink-0 px-3.5 py-2.5 border-t space-y-2"
        style={{
          backgroundColor: 'rgba(12, 17, 22, 0.97)',
          borderColor: 'rgba(255, 255, 255, 0.09)',
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-5 gap-y-2">
          {/* Depth Peel Slider */}
          <div className="min-w-0 flex flex-col gap-0.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
              <span className="text-slate-300 truncate">
                {t('anatomy.layer_peel', { defaultValue: 'Depth Peel' })}
              </span>
              <span className="tabular-nums text-slate-100 shrink-0">{depthPct}%</span>
            </div>
            <div dir="ltr" className="w-full min-w-0 flex items-center">
              <input
                type="range"
                data-omni-styled="true"
                min={0}
                max={100}
                value={depthPct}
                onChange={(e) => onDepthPeelChange(Number(e.target.value) / 100)}
                aria-label={t('anatomy.layer_peel', { defaultValue: 'Depth Peel' })}
                className="omni-anatomy-range"
                style={{ '--omni-range-pct': `${depthPct}%` } as React.CSSProperties}
              />
            </div>
          </div>

          {/* 3D Layer Spread Slider */}
          <div className="min-w-0 flex flex-col gap-0.5">
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold">
              <span className="text-slate-300 truncate">
                {t('anatomy.layer_spread', { defaultValue: '3D Spread' })}
              </span>
              <span className="tabular-nums text-slate-100 shrink-0">{spreadPct}%</span>
            </div>
            <div dir="ltr" className="w-full min-w-0 flex items-center">
              <input
                type="range"
                data-omni-styled="true"
                min={0}
                max={100}
                value={spreadPct}
                onChange={(e) => onExplodeLayersChange(Number(e.target.value) / 100)}
                aria-label={t('anatomy.layer_spread', { defaultValue: '3D Spread' })}
                className="omni-anatomy-range"
                style={{ '--omni-range-pct': `${spreadPct}%` } as React.CSSProperties}
              />
            </div>
          </div>
        </div>

        {/* Discreet Commercial-Safe Attribution */}
        {usingRealModel && (
          <div className="flex items-center justify-end text-[9px] text-slate-400/80 tracking-wide">
            <span>BodyParts3D · Open3Dmodel · NIH HRA (CC BY / BY-SA)</span>
          </div>
        )}
      </div>
    </div>
  );
};
