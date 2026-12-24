import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SimulationEngine } from '../simulation/engine';
import { MaterialId, getMaterial } from '../simulation/materials';
import type { SavedViewpoint } from '../simulation/persistence';
import { createVoxelMaterials } from './textures';
import { buildChunkGeometry } from './chunkMesher';
import {
  InhabitantMeshRig,
  createInhabitantRig,
  updateInhabitantRig,
} from './inhabitantRenderer';
import { CivilizationPropsRenderer } from './civilizationPropsRenderer';
import { GamesAndUfoRenderer } from './gamesAndUfoRenderer';
import {
  AuthoritativeDayNightController,
  type DayNightLightingState,
} from './dayNightController';

import {
  CubeSpherePlanetRenderer,
  CubeSphereTelemetry,
} from '../planetary/cubeSphereTerrain';
import {
  BODY_SPECS,
  EARTH_MEAN_RADIUS_M,
  FloatingOrigin,
  MOON_MEAN_RADIUS_M,
  Vec3d,
  computeMoonOrbitalState,
  ecefToGeodetic,
  formatGeodeticCoord,
  geodeticToEcef,
} from '../planetary/scaleAndCoords';
import { planetaryGeoStore } from '../planetary/geoDataStore';
import type { ConcreteQualityTier, QualityPresetId } from '../simulation/performanceManager';

export type CameraMode = 'orbit' | 'freefly' | 'overview' | 'orbital_earth' | 'orbital_moon';

export interface RenderTelemetrySnapshot {
  fps: number;
  frameTimeMsP50: number;
  frameTimeMsP95: number;
  frameTimeMsP99: number;
  lastChunkMeshMs: number;
  visibleChunks: number;
  culledChunks: number;
  visibleArticulatedPeople: number;
  visibleInstancedPeople: number;
  visibleTotalPeople: number;
  totalSimulatedPeople: number;
  culledPeople: number;
  heapUsedMb: number | null;
  drawCalls: number;
  renderedTriangles: number;
  geometryCount: number;
  textureCount: number;
  activeQualityTier: ConcreteQualityTier;
  requestedQualityPreset: QualityPresetId;
  cameraGeoLabel: string;
  earthTiles: CubeSphereTelemetry | null;
  moonTiles: CubeSphereTelemetry | null;
}

export interface OverviewClanMarker {
  clanId: string;
  name: string;
  regionName: string;
  primaryHex: string;
  livingCount: number;
  discoveredCount: number;
  totalOtherClans: number;
  screenX: number;
  screenY: number;
  visible: boolean;
}

export interface SelectedBlockInfo {
  x: number;
  y: number;
  z: number;
  materialId: MaterialId;
  waterLevel: number;
}

export interface SceneCallbacks {
  onSelectInhabitant: (id: string | null) => void;
  onSelectBlock: (block: SelectedBlockInfo | null) => void;
  onFpsUpdate: (fps: number) => void;
  onTelemetryUpdate?: (telemetry: RenderTelemetrySnapshot) => void;
  onCameraModeChange?: (mode: CameraMode) => void;
  onOverviewMarkersUpdate?: (markers: OverviewClanMarker[]) => void;
  onFreeFlyLookChange?: (active: boolean) => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
}

interface ChunkMeshPair {
  cx: number;
  cz: number;
  solid?: THREE.Mesh;
  water?: THREE.Mesh;
}

interface StoredCameraPose {
  mode: CameraMode;
  position: [number, number, number];
  target: [number, number, number];
  yaw: number;
  pitch: number;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _dummy = new THREE.Object3D();

function detectMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const coarse = Boolean(window.matchMedia?.('(pointer: coarse)').matches);
  const uaMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const devMem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  const lowMem = typeof devMem === 'number' && devMem > 0 && devMem <= 4;
  return coarse || uaMobile || lowMem;
}

function detectSoftwareRendererFromContext(gl: WebGLRenderingContext | WebGL2RenderingContext | null): boolean {
  if (!gl) return true;
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class MicroverseSceneManager {
  public readonly isMobileDevice: boolean;
  public readonly isSoftwareGl: boolean;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;

  private container: HTMLElement;
  private engine: SimulationEngine;
  private callbacks: SceneCallbacks;

  private terrainMaterial: THREE.MeshStandardMaterial;
  private waterMaterial: THREE.MeshStandardMaterial;
  private atlasTexture: THREE.CanvasTexture;
  private waterUniforms: { uTime: { value: number } };

  private chunkMeshes: Map<string, ChunkMeshPair> = new Map();
  private chunkSolidList: THREE.Mesh[] = [];
  private inhabitantRigs: Map<string, InhabitantMeshRig> = new Map();
  private hitProxyList: THREE.Object3D[] = [];
  // Mid-range GPU-instanced humanoid LOD (decouples rendering cost from total simulated population)
  private inhabitantBodyInstanced: THREE.InstancedMesh;
  private inhabitantHeadInstanced: THREE.InstancedMesh;
  private instancedAgentIds: string[] = [];
  private visibleArticulatedPeople = 0;
  private visibleInstancedPeople = 0;
  private totalSimulatedPeople = 0;
  private culledPeople = 0;

  // Dynamic rigid-body pooled instanced mesh
  private dynamicBoxGeo: THREE.BoxGeometry;
  private dynamicMat: THREE.MeshStandardMaterial;
  private dynamicInstanced: THREE.InstancedMesh;
  // Pooled falling-tree visuals (zero per-frame allocations)
  private fellingTreePool: Array<{ pivot: THREE.Group; trunk: THREE.Mesh; crown: THREE.Mesh }> = [];
  // Pooled world-entity instanced meshes (animals, fish, farm plots, hearths/fires, workstations, Wish rain)
  private faunaInstanced: THREE.InstancedMesh;
  private fishInstanced: THREE.InstancedMesh;
  private farmInstanced: THREE.InstancedMesh;
  private fireInstanced: THREE.InstancedMesh;
  private stationInstanced: THREE.InstancedMesh;
  private rainInstanced: THREE.InstancedMesh;
  private civPropsRenderer: CivilizationPropsRenderer;
  private gamesUfoRenderer: GamesAndUfoRenderer;
  private worldAnimTime = 0;

  // Construction blueprint subtle wireframe markers (shelter + family homes + market stalls)
  private blueprintGroup: THREE.Group;
  private blueprintEdgeGeo: THREE.EdgesGeometry;
  private blueprintLineMat: THREE.LineBasicMaterial;
  private lastBlueprintHash = '';

  // Toggleable Clan Territory Overlays (derived from real clan settlement footprints)
  private territoryGroup: THREE.Group;
  private lastTerritoryHash = '';
  public showTerritories = true;

  // Clouds
  private cloudMesh: THREE.InstancedMesh;
  private cloudOffsets: Array<{ x: number; y: number; z: number; sx: number; sz: number; speed: number }> = [];

  // Lighting & Sky
  private sunLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private sunDisc: THREE.Mesh;
  private fog: THREE.FogExp2;
  private dayNightController = new AuthoritativeDayNightController();
  private lastLightingState: DayNightLightingState | null = null;

  // Interactive hover & raycasting (Observer inspection only)
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private hoverOutline: THREE.LineSegments;
  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverTime = 0;

  // Player observer camera state
  public cameraMode: CameraMode = 'orbit';
  public freeFlyLookActive = false;
  public selectedInhabitantId: string | null = null;
  public followSelected = false;
  private cameraTargetOverride: THREE.Vector3 | null = null;
  private keysPressed = new Set<string>();
  private flyVelocity = new THREE.Vector3();
  private flyYaw = 0;
  private flyPitch = -0.4;
  private isDraggingFreeLook = false;
  private lastLookPointer = { x: 0, y: 0 };
  private virtualMove = { forward: 0, right: 0, up: 0 };
  private previousViewpoints: StoredCameraPose[] = [];

  // Local voxel stage vs Planetary Orbital stage (clean precision isolation via FloatingOrigin)
  private localStageGroup: THREE.Group;
  private planetaryStageGroup: THREE.Group;
  private floatingOrigin = new FloatingOrigin();
  private earthRenderer: CubeSpherePlanetRenderer;
  private moonRenderer: CubeSpherePlanetRenderer;
  private orbitalBeaconGroup: THREE.Group;
  private starfieldPoints: THREE.Points;
  private orbitalSunLight: THREE.DirectionalLight;
  private orbitalAmbientLight: THREE.AmbientLight;
  private unsubGeoStore: (() => void) | null = null;
  private lastCameraGeoLabel = '';

  // Loop, FPS & real frame-time percentile telemetry
  private frameId = 0;
  private disposed = false;
  private contextLost = false;
  private highResGeoRequested = false;
  private deferredGeoTimer: number | null = null;
  private lastTickErrorMs = 0;
  private lastFrameMs = performance.now();
  private fpsFrames = 0;
  private lastFpsMs = performance.now();
  private frameTimesMs: number[] = [];
  private lastChunkMeshMs = 0;
  private visibleChunks = 0;
  private culledChunks = 0;
  private lastFpsValue = 60;
  private lastOverviewEmitMs = 0;

  constructor(
    container: HTMLElement,
    engine: SimulationEngine,
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.engine = engine;
    this.callbacks = callbacks;
    this.isMobileDevice = detectMobileDevice();

    // Create a single WebGL context with mobile-safe defaults (avoids destructive probe contexts)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isMobileDevice,
      powerPreference: this.isMobileDevice ? 'default' : 'high-performance',
    });
    this.isSoftwareGl = detectSoftwareRendererFromContext(this.renderer.getContext());

    // Configure adaptive quality tier BEFORE allocating pixel buffers or shadow maps
    this.engine.perf.setPreset(
      this.engine.settings.qualityPreset ?? 'auto',
      this.isSoftwareGl || this.isMobileDevice
    );
    const initialQCfg = this.engine.perf.getActiveConfig();
    const initialShadowsEnabled =
      !this.isSoftwareGl &&
      !this.isMobileDevice &&
      engine.settings.shadowsEnabled &&
      initialQCfg.shadowsEnabled;

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, initialQCfg.pixelRatioCap)
    );
    this.renderer.shadowMap.enabled = initialShadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    // Scene + Horizon Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#91c9ed');
    this.fog = new THREE.FogExp2('#91c9ed', 0.0115);
    this.scene.fog = this.fog;

    // Studio environment reflection map (guarded for constrained mobile WebGL drivers)
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
    } catch {
      // Fallback cleanly to 3-point hemisphere + directional lighting if PMREM float target fails
    }

    // Camera (centers on Region 0 / Clan 1 in six-clan worlds, or (0,0) in legacy worlds)
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.25, 240);
    const camp = this.getPrimaryCampTarget();
    this.camera.position.set(camp.x + 16, camp.y + 15, camp.z + 20);

    // Smooth OrbitControls (damping disabled on software WebGL per skill guideline)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 85;
    this.controls.target.set(camp.x, camp.y + 1, camp.z);
    this.controls.update();

    // Cancel camera follow or scripted focus immediately if user takes manual control
    this.controls.addEventListener('start', () => {
      this.cameraTargetOverride = null;
      this.followSelected = false;
    });

    // 3-Point Outdoor Lighting Rig (Warm Sun Key + Cool Sky/Ground Hemisphere + Soft Rim Fill)
    this.hemiLight = new THREE.HemisphereLight('#c3e8ff', '#566342', 0.76);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff0c9', 2.05);
    this.sunLight.position.set(32, 48, 22);
    this.sunLight.castShadow = initialShadowsEnabled;
    const shadowRes =
      !this.isMobileDevice && (initialQCfg.tier === 'high' || initialQCfg.tier === 'ultra') ? 2048 : 1024;
    this.sunLight.shadow.mapSize.width = shadowRes;
    this.sunLight.shadow.mapSize.height = shadowRes;
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 140;
    const d = 38;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#91c8f5', 0.48);
    this.fillLight.position.set(-28, 20, -24);
    this.scene.add(this.fillLight);

    // Visible celestial sun/moon disc
    const sunGeo = new THREE.SphereGeometry(2.6, 16, 12);
    const sunMat = new THREE.MeshBasicMaterial({ color: '#fff5cc', fog: false });
    this.sunDisc = new THREE.Mesh(sunGeo, sunMat);
    this.scene.add(this.sunDisc);

    // Procedural Voxel Materials
    const mats = createVoxelMaterials(this.renderer.capabilities.getMaxAnisotropy(), this.isSoftwareGl);
    this.terrainMaterial = mats.terrainMaterial;
    this.waterMaterial = mats.waterMaterial;
    this.atlasTexture = mats.atlasTexture;
    this.waterUniforms = mats.waterUniforms;

    // Local surface stage group (holds voxel chunks, inhabitants, blueprints, territories, clouds)
    this.localStageGroup = new THREE.Group();
    this.localStageGroup.name = 'LocalVoxelStage';
    this.scene.add(this.localStageGroup);

    // Pooled InstancedMesh for active physical dynamic objects (falling blocks + resource drops)
    this.dynamicBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.dynamicMat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.08 });
    this.dynamicInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, this.dynamicMat, 180);
    this.dynamicInstanced.count = 0;
    this.dynamicInstanced.frustumCulled = false;
    this.dynamicInstanced.castShadow = !this.isSoftwareGl && engine.settings.shadowsEnabled;
    this.localStageGroup.add(this.dynamicInstanced);

    // Pooled controlled tree-fall visuals (max 8 concurrent falling trees)
    const fellTrunkGeo = new THREE.BoxGeometry(0.62, 1, 0.62);
    const fellCrownGeo = new THREE.BoxGeometry(2.4, 2.0, 2.4);
    const fellTrunkMat = new THREE.MeshStandardMaterial({ color: '#6d4b2f', roughness: 0.9 });
    const fellCrownMat = new THREE.MeshStandardMaterial({ color: '#3b6e35', roughness: 0.92 });
    for (let i = 0; i < 8; i++) {
      const pivot = new THREE.Group();
      pivot.visible = false;
      const trunk = new THREE.Mesh(fellTrunkGeo, fellTrunkMat);
      const crown = new THREE.Mesh(fellCrownGeo, fellCrownMat);
      pivot.add(trunk);
      pivot.add(crown);
      this.localStageGroup.add(pivot);
      this.fellingTreePool.push({ pivot, trunk, crown });
    }

    // Pooled InstancedMeshes for mid-range humanoid LOD (up to 2,048 visible mid-range people in 2 draw calls)
    this.inhabitantBodyInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, this.dynamicMat, 2048);
    this.inhabitantBodyInstanced.count = 0;
    this.inhabitantBodyInstanced.frustumCulled = false;
    this.inhabitantBodyInstanced.castShadow = false;
    this.localStageGroup.add(this.inhabitantBodyInstanced);

    this.inhabitantHeadInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, this.dynamicMat, 2048);
    this.inhabitantHeadInstanced.count = 0;
    this.inhabitantHeadInstanced.frustumCulled = false;
    this.inhabitantHeadInstanced.castShadow = false;
    this.localStageGroup.add(this.inhabitantHeadInstanced);

    // Pooled InstancedMeshes for live animals, swimming fish, farm plots, hearths/fires, workstations, and Wish rain
    this.faunaInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, this.dynamicMat, 360);
    this.faunaInstanced.count = 0;
    this.faunaInstanced.frustumCulled = false;
    this.faunaInstanced.castShadow = !this.isSoftwareGl && engine.settings.shadowsEnabled;
    this.localStageGroup.add(this.faunaInstanced);

    const fishMat = new THREE.MeshStandardMaterial({ roughness: 0.3, metalness: 0.45 });
    this.fishInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, fishMat, 160);
    this.fishInstanced.count = 0;
    this.fishInstanced.frustumCulled = false;
    this.localStageGroup.add(this.fishInstanced);

    this.farmInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, this.dynamicMat, 260);
    this.farmInstanced.count = 0;
    this.farmInstanced.frustumCulled = false;
    this.localStageGroup.add(this.farmInstanced);

    const fireMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.88 });
    this.fireInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, fireMat, 120);
    this.fireInstanced.count = 0;
    this.fireInstanced.frustumCulled = false;
    this.localStageGroup.add(this.fireInstanced);

    this.stationInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, this.dynamicMat, 96);
    this.stationInstanced.count = 0;
    this.stationInstanced.frustumCulled = false;
    this.stationInstanced.castShadow = !this.isSoftwareGl && engine.settings.shadowsEnabled;
    this.localStageGroup.add(this.stationInstanced);

    const rainMat = new THREE.MeshBasicMaterial({ color: '#9bd3ff', transparent: true, opacity: 0.55 });
    this.rainInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, rainMat, 140);
    this.rainInstanced.count = 0;
    this.rainInstanced.frustumCulled = false;
    this.localStageGroup.add(this.rainInstanced);

    this.civPropsRenderer = new CivilizationPropsRenderer();
    this.localStageGroup.add(this.civPropsRenderer.group);
    this.gamesUfoRenderer = new GamesAndUfoRenderer();
    this.localStageGroup.add(this.gamesUfoRenderer.group);

    // Subtle construction blueprint outline markers
    this.blueprintGroup = new THREE.Group();
    this.blueprintEdgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.98, 0.98, 0.98));
    this.blueprintLineMat = new THREE.LineBasicMaterial({
      color: '#e6b85c',
      transparent: true,
      opacity: 0.32,
    });
    this.localStageGroup.add(this.blueprintGroup);

    // Clan territory overlay group
    this.territoryGroup = new THREE.Group();
    this.localStageGroup.add(this.territoryGroup);

    // Atmospheric procedural voxel clouds (InstancedMesh)
    const cloudGeo = new THREE.BoxGeometry(1, 1, 1);
    const cloudMat = new THREE.MeshStandardMaterial({
      color: '#f7f9fb',
      roughness: 0.96,
      metalness: 0,
      transparent: true,
      opacity: 0.72,
    });
    const cloudCount = 26;
    this.cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
    this.cloudMesh.frustumCulled = false;
    for (let i = 0; i < cloudCount; i++) {
      this.cloudOffsets.push({
        x: ((i * 37) % 160) - 80,
        y: 41 + (i % 5) * 1.4,
        z: ((i * 53) % 160) - 80,
        sx: 5 + (i % 4) * 3.2,
        sz: 4 + ((i + 2) % 3) * 2.8,
        speed: 0.35 + (i % 4) * 0.12,
      });
    }
    this.localStageGroup.add(this.cloudMesh);

    // Block Hover Wireframe for Observer Inspection
    const hoverEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
    this.hoverOutline = new THREE.LineSegments(
      hoverEdges,
      new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 })
    );
    this.hoverOutline.visible = false;
    this.localStageGroup.add(this.hoverOutline);

    // Planetary Orbital Stage (1:1000 Spherical Cube-Sphere Earth + Uncompressed 384.4 km Moon)
    this.planetaryStageGroup = new THREE.Group();
    this.planetaryStageGroup.name = 'PlanetaryOrbitalStage';
    this.planetaryStageGroup.visible = false;
    this.scene.add(this.planetaryStageGroup);

    // Reuse initial adaptive quality config computed before renderer setup
    const qCfg = initialQCfg;

    this.earthRenderer = new CubeSpherePlanetRenderer('earth', {
      maxLod: qCfg.earthMaxLod,
      maxCachedTiles: qCfg.earthMaxCachedTiles,
      maxBuildsPerFrame: qCfg.cubeSphereBuildsPerFrame,
      splitRatio: qCfg.lodSplitRatio,
    });
    this.moonRenderer = new CubeSpherePlanetRenderer('moon', {
      maxLod: qCfg.moonMaxLod,
      maxCachedTiles: qCfg.moonMaxCachedTiles,
      maxBuildsPerFrame: Math.max(2, Math.floor(qCfg.cubeSphereBuildsPerFrame * 0.5)),
      splitRatio: qCfg.lodSplitRatio,
    });
    this.planetaryStageGroup.add(this.earthRenderer.group);
    this.planetaryStageGroup.add(this.moonRenderer.group);

    this.orbitalBeaconGroup = new THREE.Group();
    this.planetaryStageGroup.add(this.orbitalBeaconGroup);

    // Procedural deep-space starfield surrounding planetary view
    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const u = ((i * 7919) % 10000) / 10000;
      const v = ((i * 104729) % 10000) / 10000;
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 440000;
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: '#dce8ff',
      size: 2.2,
      sizeAttenuation: false,
      fog: false,
    });
    this.starfieldPoints = new THREE.Points(starGeo, starMat);
    this.starfieldPoints.frustumCulled = false;
    this.planetaryStageGroup.add(this.starfieldPoints);

    // Dedicated orbital solar directional & faint earthshine ambient lights (toggled in orbital modes)
    this.orbitalSunLight = new THREE.DirectionalLight('#fff8eb', 2.45);
    this.orbitalSunLight.position.set(160000, 52000, 90000);
    this.orbitalSunLight.visible = false;
    this.scene.add(this.orbitalSunLight);

    this.orbitalAmbientLight = new THREE.AmbientLight('#445778', 0.36);
    this.orbitalAmbientLight.visible = false;
    this.scene.add(this.orbitalAmbientLight);

    // Subscribe to planetary high-res upgrade; defer raster fetch so startup memory stays low
    this.unsubGeoStore = planetaryGeoStore.subscribe(() => {
      if (this.disposed) return;
      this.earthRenderer.invalidateAllTiles();
      this.moonRenderer.invalidateAllTiles();
    });
    if (!this.isMobileDevice) {
      this.deferredGeoTimer = window.setTimeout(() => {
        if (!this.disposed) {
          this.ensureHighResGeoLoaded();
        }
      }, 9000);
    }

    // Build initial nearby chunks & founding inhabitants (remaining chunks stream per-frame)
    this.rebuildAllVisuals();
    this.applyQualityTier();

    // Pre-warm shaders only on desktop hardware GPUs (skip on mobile/software to avoid watchdog kills)
    if (!this.isSoftwareGl && !this.isMobileDevice) {
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {
        // Non-fatal: Three.js compiles shaders lazily on first draw
      }
    }

    this.bindEvents();
    this.startLoop();
  }

  private ensureHighResGeoLoaded(): void {
    if (this.highResGeoRequested) return;
    this.highResGeoRequested = true;
    void planetaryGeoStore.loadHighResInBrowser().catch(() => {
      // Fall back cleanly to built-in planetary dataset
    });
  }

  public setEngine(engine: SimulationEngine): void {
    this.engine = engine;
    this.rebuildAllVisuals();
  }

  public applyQualityTier(): void {
    const cfg = this.engine.perf.getActiveConfig();
    const pixelCap = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, cfg.pixelRatioCap);
    this.renderer.setPixelRatio(pixelCap);

    const enableShadows = !this.isSoftwareGl && this.engine.settings.shadowsEnabled && cfg.shadowsEnabled;
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    this.dynamicInstanced.castShadow = enableShadows;
    for (const pair of this.chunkMeshes.values()) {
      if (pair.solid) {
        pair.solid.castShadow = enableShadows;
        pair.solid.receiveShadow = enableShadows;
      }
    }

    this.earthRenderer.setConfig({
      maxLod: cfg.earthMaxLod,
      maxCachedTiles: cfg.earthMaxCachedTiles,
      maxBuildsPerFrame: cfg.cubeSphereBuildsPerFrame,
      splitRatio: cfg.lodSplitRatio,
    });
    this.moonRenderer.setConfig({
      maxLod: cfg.moonMaxLod,
      maxCachedTiles: cfg.moonMaxCachedTiles,
      maxBuildsPerFrame: Math.max(2, Math.floor(cfg.cubeSphereBuildsPerFrame * 0.5)),
      splitRatio: cfg.lodSplitRatio,
    });
  }

  public setQualityPreset(preset: QualityPresetId): void {
    const isCoarsePointer =
      typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    this.engine.settings.qualityPreset = preset;
    this.engine.perf.setPreset(preset, this.isSoftwareGl || isCoarsePointer);
    this.applyQualityTier();
  }

  public applySettings(): void {
    if (this.engine.settings.qualityPreset) {
      const isCoarsePointer =
        typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
      this.engine.perf.setPreset(this.engine.settings.qualityPreset, this.isSoftwareGl || isCoarsePointer);
    }
    this.applyQualityTier();
  }

  public rebuildAllVisuals(): void {
    // Clear existing chunk meshes cleanly
    for (const pair of this.chunkMeshes.values()) {
      if (pair.solid) {
        this.localStageGroup.remove(pair.solid);
        pair.solid.geometry.dispose();
      }
      if (pair.water) {
        this.localStageGroup.remove(pair.water);
        pair.water.geometry.dispose();
      }
    }
    this.chunkMeshes.clear();
    this.chunkSolidList = [];

    // Clear inhabitant rigs & instanced LOD cleanly; syncInhabitantRigs populates only camera-visible nearby/mid-range people
    for (const rig of this.inhabitantRigs.values()) {
      this.localStageGroup.remove(rig.root);
      rig.dispose();
    }
    this.inhabitantRigs.clear();
    this.hitProxyList = [];
    this.inhabitantBodyInstanced.count = 0;
    this.inhabitantHeadInstanced.count = 0;
    this.instancedAgentIds.length = 0;
    this.syncInhabitantRigs(0.016);

    // Mark all chunks dirty and mesh only the immediate viewport synchronously; rest stream smoothly per frame
    for (const chunk of this.engine.world.chunks.values()) {
      chunk.dirty = true;
    }
    const initialMeshBurst = this.isSoftwareGl || this.isMobileDevice ? 10 : 20;
    this.syncDirtyChunks(initialMeshBurst);
    this.lastBlueprintHash = '';
    this.lastTerritoryHash = '';
    this.syncBlueprintVisuals();
    this.syncTerritoryOverlays();
    this.rebuildOrbitalClanBeacons();
  }

  private rebuildOrbitalClanBeacons(): void {
    while (this.orbitalBeaconGroup.children.length > 0) {
      const child = this.orbitalBeaconGroup.children[0] as THREE.Mesh;
      this.orbitalBeaconGroup.remove(child);
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }

    const anchors = this.engine.world.earthAnchors;
    const clans = this.engine.society.clans;
    for (let i = 0; i < anchors.length; i++) {
      const anchor = anchors[i];
      const clan = clans[i];
      const color = clan?.primaryHex ?? '#f59e0b';
      const geo = new THREE.SphereGeometry(95, 14, 10);
      const mat = new THREE.MeshBasicMaterial({ color, fog: false });
      const marker = new THREE.Mesh(geo, mat);
      marker.userData.anchorIndex = i;
      marker.userData.clanId = clan?.id ?? null;
      this.orbitalBeaconGroup.add(marker);
    }
  }

  private getPrimaryCampTarget(): { x: number; y: number; z: number } {
    const firstClan = this.engine.society.clans[0];
    if (firstClan) {
      const x = firstClan.territoryCenter.x;
      const z = firstClan.territoryCenter.z;
      return { x, y: this.engine.world.getSurfaceY(x, z), z };
    }
    const firstStockpile = this.engine.stockpiles[0];
    if (firstStockpile) {
      const x = firstStockpile.position.x;
      const z = firstStockpile.position.z;
      return { x, y: this.engine.world.getSurfaceY(x, z), z };
    }
    return { x: 0, y: this.engine.world.getSurfaceY(0, 0), z: 0 };
  }

  private pushPreviousViewpoint(): void {
    const pose: StoredCameraPose = {
      mode: this.cameraMode,
      position: [
        Number(this.camera.position.x.toFixed(2)),
        Number(this.camera.position.y.toFixed(2)),
        Number(this.camera.position.z.toFixed(2)),
      ],
      target: [
        Number(this.controls.target.x.toFixed(2)),
        Number(this.controls.target.y.toFixed(2)),
        Number(this.controls.target.z.toFixed(2)),
      ],
      yaw: this.flyYaw,
      pitch: this.flyPitch,
    };
    this.previousViewpoints.push(pose);
    if (this.previousViewpoints.length > 16) {
      this.previousViewpoints.shift();
    }
  }

  public hasPreviousViewpoint(): boolean {
    return this.previousViewpoints.length > 0;
  }

  public setFreeFlyLookActive(active: boolean): void {
    const next = this.cameraMode === 'freefly' ? active : false;
    if (this.freeFlyLookActive === next) return;
    this.freeFlyLookActive = next;
    this.renderer.domElement.style.cursor = next ? 'crosshair' : '';
    this.callbacks.onFreeFlyLookChange?.(next);
  }

  public setVirtualMoveInput(forward: number, right: number, up: number): void {
    this.virtualMove.forward = THREE.MathUtils.clamp(forward, -1, 1);
    this.virtualMove.right = THREE.MathUtils.clamp(right, -1, 1);
    this.virtualMove.up = THREE.MathUtils.clamp(up, -1, 1);
  }

  public applyVirtualLookDelta(dx: number, dy: number): void {
    if (this.cameraMode === 'freefly') {
      this.flyYaw -= dx * 0.0045;
      this.flyPitch = THREE.MathUtils.clamp(this.flyPitch - dy * 0.0045, -1.42, 1.42);
      this.applyFreeFlyOrientation();
    } else {
      // Smooth orbit azimuth/polar nudge from mobile look pad
      _vec3A.subVectors(this.camera.position, this.controls.target);
      const spherical = new THREE.Spherical().setFromVector3(_vec3A);
      spherical.theta -= dx * 0.0055;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi - dy * 0.0045, 0.18, Math.PI * 0.48);
      _vec3A.setFromSpherical(spherical);
      this.camera.position.copy(this.controls.target).add(_vec3A);
      this.controls.update();
    }
  }

  private syncYawPitchFromCamera(): void {
    this.camera.getWorldDirection(_vec3A);
    this.flyYaw = Math.atan2(-_vec3A.x, -_vec3A.z);
    this.flyPitch = Math.asin(THREE.MathUtils.clamp(_vec3A.y, -0.99, 0.99));
  }

  private applyFreeFlyOrientation(): void {
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.y = this.flyYaw;
    this.camera.rotation.x = this.flyPitch;
    this.camera.rotation.z = 0;
  }

  public isOrbitalMode(mode: CameraMode = this.cameraMode): boolean {
    return mode === 'orbital_earth' || mode === 'orbital_moon';
  }

  public setCameraMode(mode: CameraMode, recordPrevious = true): void {
    if (this.cameraMode === mode) return;
    if (recordPrevious) {
      this.pushPreviousViewpoint();
    }

    const prevMode = this.cameraMode;
    this.cameraMode = mode;
    this.flyVelocity.set(0, 0, 0);
    this.isDraggingFreeLook = false;

    const orbital = this.isOrbitalMode(mode);
    if (orbital) {
      this.ensureHighResGeoLoaded();
    }
    this.localStageGroup.visible = !orbital;
    this.planetaryStageGroup.visible = orbital;
    this.sunLight.visible = !orbital;
    this.fillLight.visible = !orbital;
    this.hemiLight.visible = !orbital;
    this.sunDisc.visible = !orbital;
    this.orbitalSunLight.visible = orbital;
    this.orbitalAmbientLight.visible = orbital;

    if (mode === 'orbital_earth') {
      this.setFreeFlyLookActive(false);
      this.followSelected = false;
      this.cameraTargetOverride = null;
      this.hoverOutline.visible = false;
      this.scene.fog = null;
      (this.scene.background as THREE.Color).set('#04070f');

      // Recenter FloatingOrigin at Earth's center (0,0,0) in canonical 1:1000 space
      this.floatingOrigin.setOrigin({ x: 0, y: 0, z: 0 });
      this.controls.enabled = true;
      this.controls.maxPolarAngle = Math.PI * 0.96;
      this.controls.minDistance = EARTH_MEAN_RADIUS_M + 380;
      this.controls.maxDistance = 42000;
      this.camera.near = 25;
      this.camera.far = 520000; // Sees Moon at true 384,400 m + starfield!
      this.camera.updateProjectionMatrix();

      // Frame the sunlit side of Earth centered near Clan 1's Earth anchor
      const a0 = this.engine.world.earthAnchors[0];
      const viewDir = a0
        ? geodeticToEcef(a0.latDeg, a0.lonDeg, 0, 'earth')
        : { x: 1, y: 0.45, z: 0.6 };
      const len = Math.max(1, Math.hypot(viewDir.x, viewDir.y, viewDir.z));
      const orbitDist = EARTH_MEAN_RADIUS_M * 2.55;
      this.controls.target.set(0, 0, 0);
      this.camera.position.set(
        (viewDir.x / len) * orbitDist,
        (viewDir.y / len) * orbitDist,
        (viewDir.z / len) * orbitDist
      );
      this.controls.update();
      this.updatePlanetaryStage();
      this.emitOverviewMarkers();
    } else if (mode === 'orbital_moon') {
      this.setFreeFlyLookActive(false);
      this.followSelected = false;
      this.cameraTargetOverride = null;
      this.hoverOutline.visible = false;
      this.scene.fog = null;
      (this.scene.background as THREE.Color).set('#03050a');

      // Recenter FloatingOrigin directly at the Moon's exact 384,400 m orbital center (zero float32 jitter!)
      const moonOrbit = computeMoonOrbitalState(this.engine.getDayFloat());
      this.floatingOrigin.setOrigin(moonOrbit.centerEcef);
      this.controls.enabled = true;
      this.controls.maxPolarAngle = Math.PI * 0.96;
      this.controls.minDistance = MOON_MEAN_RADIUS_M + 220;
      this.controls.maxDistance = 14000;
      this.camera.near = 10;
      this.camera.far = 520000; // Sees Earth across true 384,400 m space!
      this.camera.updateProjectionMatrix();

      // Position observer above lunar nearside so Earth is visible in the distance!
      const toEarthLen = Math.max(1, moonOrbit.distanceM);
      const ex = -moonOrbit.centerEcef.x / toEarthLen;
      const ey = -moonOrbit.centerEcef.y / toEarthLen;
      const ez = -moonOrbit.centerEcef.z / toEarthLen;
      const moonOrbitDist = MOON_MEAN_RADIUS_M * 2.85;
      this.controls.target.set(0, 0, 0);
      this.camera.position.set(
        (ex * 0.75 + 0.45) * moonOrbitDist,
        (ey * 0.75 + 0.35) * moonOrbitDist,
        (ez * 0.75 + 0.45) * moonOrbitDist
      );
      this.controls.update();
      this.updatePlanetaryStage();
    } else if (mode === 'freefly') {
      this.scene.fog = this.fog;
      this.controls.maxPolarAngle = Math.PI * 0.485;
      this.followSelected = false;
      this.cameraTargetOverride = null;
      this.controls.enabled = false;
      this.camera.near = 0.25;
      this.camera.far = 320;
      this.camera.updateProjectionMatrix();
      this.fog.density = 0.0095;
      if (this.isOrbitalMode(prevMode)) {
        const camp = this.getPrimaryCampTarget();
        this.camera.position.set(camp.x + 14, camp.y + 12, camp.z + 16);
        this.camera.lookAt(camp.x, camp.y + 1, camp.z);
      }
      this.syncYawPitchFromCamera();
      this.applyFreeFlyOrientation();
    } else if (mode === 'overview') {
      this.scene.fog = this.fog;
      this.setFreeFlyLookActive(false);
      this.followSelected = false;
      this.cameraTargetOverride = null;
      this.controls.enabled = true;
      this.controls.maxPolarAngle = Math.PI * 0.485;
      this.controls.maxDistance = 360;
      this.controls.minDistance = 40;
      this.camera.near = 0.25;
      this.camera.far = 760;
      this.camera.updateProjectionMatrix();
      this.fog.density = 0.0018;

      const clans = this.engine.society.clans;
      let cx = 0;
      let cz = 0;
      let maxR = 40;
      if (clans.length > 0) {
        for (const c of clans) {
          cx += c.territoryCenter.x;
          cz += c.territoryCenter.z;
        }
        cx /= clans.length;
        cz /= clans.length;
        for (const c of clans) {
          maxR = Math.max(maxR, Math.hypot(c.territoryCenter.x - cx, c.territoryCenter.z - cz));
        }
      }
      const elev = Math.max(115, Math.min(240, maxR * 1.38));
      const zOffset = Math.max(85, Math.min(200, maxR * 1.15));
      this.controls.target.set(cx, 16, cz);
      this.camera.position.set(cx, elev, cz + zOffset);
      this.controls.update();
      this.lastTerritoryHash = '';
      this.syncTerritoryOverlays();
      this.emitOverviewMarkers();
    } else {
      // Local Surface Orbit / Focus mode
      this.scene.fog = this.fog;
      this.setFreeFlyLookActive(false);
      this.controls.enabled = true;
      this.controls.maxPolarAngle = Math.PI * 0.485;
      this.controls.maxDistance = 85;
      this.controls.minDistance = 5;
      this.camera.near = 0.25;
      this.camera.far = 240;
      this.camera.updateProjectionMatrix();
      this.fog.density = 0.0115;

      if (this.isOrbitalMode(prevMode)) {
        const camp = this.getPrimaryCampTarget();
        this.controls.target.set(camp.x, camp.y + 1, camp.z);
        this.camera.position.set(camp.x + 16, camp.y + 15, camp.z + 20);
      } else if (prevMode === 'freefly') {
        this.camera.getWorldDirection(_vec3A);
        const dist = 20;
        const tx = this.camera.position.x + _vec3A.x * dist;
        const tz = this.camera.position.z + _vec3A.z * dist;
        const groundY = this.engine.world.getSurfaceY(tx, tz);
        const ty = THREE.MathUtils.clamp(this.camera.position.y + _vec3A.y * dist, groundY + 0.5, groundY + 24);
        this.controls.target.set(tx, ty, tz);
      }
      this.controls.update();
      this.lastTerritoryHash = '';
      this.syncTerritoryOverlays();
    }

    this.callbacks.onCameraModeChange?.(mode);
  }

  private updatePlanetaryStage(): void {
    const t0 = performance.now();
    const simDay = this.engine.getDayFloat();
    const moonOrbit = computeMoonOrbitalState(simDay);
    this.earthRenderer.setBodyCenterEcef({ x: 0, y: 0, z: 0 });
    this.moonRenderer.setBodyCenterEcef(moonOrbit.centerEcef);

    if (this.cameraMode === 'orbital_moon') {
      // Keep floating origin locked to Moon's live orbital center so camera controls remain rock-solid
      this.floatingOrigin.setOrigin(moonOrbit.centerEcef);
    } else {
      this.floatingOrigin.setOrigin({ x: 0, y: 0, z: 0 });
    }

    const camWorldEcef: Vec3d = this.floatingOrigin.renderToWorld({
      x: this.camera.position.x,
      y: this.camera.position.y,
      z: this.camera.position.z,
    });

    this.earthRenderer.update(camWorldEcef, this.camera, this.floatingOrigin);
    this.moonRenderer.update(camWorldEcef, this.camera, this.floatingOrigin);

    // Position the 6 real-Earth clan beacons on Earth's spherical surface relative to FloatingOrigin
    const anchors = this.engine.world.earthAnchors;
    for (let i = 0; i < this.orbitalBeaconGroup.children.length; i++) {
      const marker = this.orbitalBeaconGroup.children[i];
      const anchor = anchors[i];
      if (!anchor) continue;
      const ecef = geodeticToEcef(
        anchor.latDeg,
        anchor.lonDeg,
        anchor.elevationCanonicalM + 65,
        'earth'
      );
      const rel = this.floatingOrigin.worldToRender(ecef);
      marker.position.set(rel.x, rel.y, rel.z);
    }

    // Update orbital camera geodetic readout
    if (this.cameraMode === 'orbital_moon') {
      const moonLocal = {
        x: camWorldEcef.x - moonOrbit.centerEcef.x,
        y: camWorldEcef.y - moonOrbit.centerEcef.y,
        z: camWorldEcef.z - moonOrbit.centerEcef.z,
      };
      const g = ecefToGeodetic(moonLocal, 'moon');
      this.lastCameraGeoLabel = `Moon ${formatGeodeticCoord(g.latDeg, g.lonDeg)} · Alt ${(g.altM / 1000).toFixed(2)} km (1:1000)`;
    } else {
      const g = ecefToGeodetic(camWorldEcef, 'earth');
      this.lastCameraGeoLabel = `Earth ${formatGeodeticCoord(g.latDeg, g.lonDeg)} · Alt ${(g.altM / 1000).toFixed(2)} km (1:1000)`;
    }

    this.engine.perf.recordTiming('planetaryLodMs', performance.now() - t0);
  }

  public captureCurrentViewpoint(name: string): SavedViewpoint {
    const cleanName = name.trim() || `Viewpoint ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    if (this.cameraMode === 'freefly') {
      this.camera.getWorldDirection(_vec3A);
      this.controls.target.set(
        this.camera.position.x + _vec3A.x * 18,
        this.camera.position.y + _vec3A.y * 18,
        this.camera.position.z + _vec3A.z * 18
      );
    }
    return {
      id: `vp_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: cleanName,
      mode: this.cameraMode,
      position: [
        Number(this.camera.position.x.toFixed(2)),
        Number(this.camera.position.y.toFixed(2)),
        Number(this.camera.position.z.toFixed(2)),
      ],
      target: [
        Number(this.controls.target.x.toFixed(2)),
        Number(this.controls.target.y.toFixed(2)),
        Number(this.controls.target.z.toFixed(2)),
      ],
      yaw: Number(this.flyYaw.toFixed(4)),
      pitch: Number(this.flyPitch.toFixed(4)),
      createdAtIso: new Date().toISOString(),
    };
  }

  public jumpToViewpoint(vp: SavedViewpoint): void {
    this.pushPreviousViewpoint();
    this.followSelected = false;
    this.cameraTargetOverride = null;

    // Stream chunks around destination immediately
    const focusX = vp.mode === 'freefly' ? vp.position[0] : vp.target[0];
    const focusZ = vp.mode === 'freefly' ? vp.position[2] : vp.target[2];
    this.engine.setCameraFocus(focusX, focusZ);
    this.engine.world.syncChunksAround(
      [{ x: focusX, z: focusZ, radius: this.engine.settings.renderRadius }],
      this.engine.tick,
      24
    );

    this.setCameraMode(vp.mode, false);
    this.camera.position.set(vp.position[0], vp.position[1], vp.position[2]);
    this.controls.target.set(vp.target[0], vp.target[1], vp.target[2]);

    if (vp.mode === 'freefly') {
      if (typeof vp.yaw === 'number' && typeof vp.pitch === 'number') {
        this.flyYaw = vp.yaw;
        this.flyPitch = vp.pitch;
        this.applyFreeFlyOrientation();
      } else {
        this.camera.lookAt(this.controls.target);
        this.syncYawPitchFromCamera();
      }
    } else {
      this.controls.update();
    }

    this.syncDirtyChunks(18);
    this.syncTerritoryOverlays();
    if (vp.mode === 'overview') {
      this.emitOverviewMarkers();
    }
  }

  public returnToPreviousViewpoint(): boolean {
    const prev = this.previousViewpoints.pop();
    if (!prev) return false;
    this.followSelected = false;
    this.cameraTargetOverride = null;

    const focusX = prev.mode === 'freefly' ? prev.position[0] : prev.target[0];
    const focusZ = prev.mode === 'freefly' ? prev.position[2] : prev.target[2];
    this.engine.setCameraFocus(focusX, focusZ);
    this.engine.world.syncChunksAround(
      [{ x: focusX, z: focusZ, radius: this.engine.settings.renderRadius }],
      this.engine.tick,
      20
    );

    this.setCameraMode(prev.mode, false);
    this.camera.position.set(prev.position[0], prev.position[1], prev.position[2]);
    this.controls.target.set(prev.target[0], prev.target[1], prev.target[2]);
    if (prev.mode === 'freefly') {
      this.flyYaw = prev.yaw;
      this.flyPitch = prev.pitch;
      this.applyFreeFlyOrientation();
    } else {
      this.controls.update();
    }
    this.syncDirtyChunks(16);
    this.syncTerritoryOverlays();
    return true;
  }

  public getOverviewMarkers(): OverviewClanMarker[] {
    const clans = this.engine.society.clans;
    const totalOtherClans = Math.max(0, clans.length - 1);
    const width = this.container.clientWidth || window.innerWidth;
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    return clans.map((clan, idx) => {
      let visible = false;
      let screenX = 0;
      let screenY = 0;

      if (this.cameraMode === 'orbital_earth') {
        const anchor = this.engine.world.earthAnchors[idx];
        if (anchor) {
          const ecef = geodeticToEcef(anchor.latDeg, anchor.lonDeg, anchor.elevationCanonicalM + 80, 'earth');
          // Front-hemisphere visibility check so far-side Earth clan markers hide cleanly behind globe
          const dotFront =
            ecef.x * this.camera.position.x +
            ecef.y * this.camera.position.y +
            ecef.z * this.camera.position.z;
          const rel = this.floatingOrigin.worldToRender(ecef);
          _vec3A.set(rel.x, rel.y, rel.z).project(this.camera);
          visible = dotFront > 0 && _vec3A.z >= -1 && _vec3A.z <= 1;
          screenX = (_vec3A.x * 0.5 + 0.5) * width;
          screenY = (-_vec3A.y * 0.5 + 0.5) * height;
        }
      } else {
        const sy = this.engine.world.getSurfaceY(clan.territoryCenter.x, clan.territoryCenter.z);
        _vec3A.set(clan.territoryCenter.x, sy + 5, clan.territoryCenter.z);
        _vec3A.project(this.camera);
        visible = _vec3A.z >= -1 && _vec3A.z <= 1;
        screenX = (_vec3A.x * 0.5 + 0.5) * width;
        screenY = (-_vec3A.y * 0.5 + 0.5) * height;
      }

      const livingCount = this.engine.inhabitants.filter((a) => a.alive && a.clanId === clan.id).length;

      return {
        clanId: clan.id,
        name: clan.name,
        regionName: clan.regionName ?? 'Territory',
        primaryHex: clan.primaryHex,
        livingCount,
        discoveredCount: clan.discoveredClanIds?.length ?? 0,
        totalOtherClans,
        screenX: Math.round(screenX),
        screenY: Math.round(screenY),
        visible: visible && screenX >= -40 && screenX <= width + 40 && screenY >= -40 && screenY <= height + 40,
      };
    });
  }

  private emitOverviewMarkers(): void {
    if (
      (this.cameraMode !== 'overview' && this.cameraMode !== 'orbital_earth') ||
      !this.callbacks.onOverviewMarkersUpdate
    ) {
      return;
    }
    this.callbacks.onOverviewMarkersUpdate(this.getOverviewMarkers());
  }

  public getRenderTelemetry(): RenderTelemetrySnapshot {
    const sorted = [...this.frameTimesMs].sort((a, b) => a - b);
    const pick = (p: number) => {
      if (sorted.length === 0) return 16.7;
      const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
      return Number(sorted[idx].toFixed(1));
    };
    const perfMem = (performance as unknown as { memory?: { usedJSHeapSize?: number } }).memory;
    const heapUsedMb =
      perfMem && typeof perfMem.usedJSHeapSize === 'number'
        ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024))
        : null;

    return {
      fps: this.lastFpsValue,
      frameTimeMsP50: pick(0.5),
      frameTimeMsP95: pick(0.95),
      frameTimeMsP99: pick(0.99),
      lastChunkMeshMs: Number(this.lastChunkMeshMs.toFixed(1)),
      visibleChunks: this.visibleChunks,
      culledChunks: this.culledChunks,
      visibleArticulatedPeople: this.visibleArticulatedPeople,
      visibleInstancedPeople: this.visibleInstancedPeople,
      visibleTotalPeople: this.visibleArticulatedPeople + this.visibleInstancedPeople,
      totalSimulatedPeople: this.totalSimulatedPeople,
      culledPeople: this.culledPeople,
      heapUsedMb,
      drawCalls: this.renderer.info.render.calls,
      renderedTriangles: this.renderer.info.render.triangles,
      geometryCount: this.renderer.info.memory.geometries,
      textureCount: this.renderer.info.memory.textures,
      activeQualityTier: this.engine.perf.activeTier,
      requestedQualityPreset: this.engine.perf.requestedPreset,
      cameraGeoLabel: this.lastCameraGeoLabel,
      earthTiles: this.earthRenderer.getTelemetry(),
      moonTiles: this.moonRenderer.getTelemetry(),
    };
  }

  private jumpCameraIfDistant(x: number, y: number, z: number): boolean {
    const dist = Math.hypot(x - this.controls.target.x, z - this.controls.target.z);
    if (dist <= 55 && this.cameraMode === 'orbit') return false;

    // Immediately stream local chunks around the destination so distant biomes appear crisp on arrival
    this.engine.setCameraFocus(x, z);
    this.engine.world.syncChunksAround(
      [{ x, z, radius: this.engine.settings.renderRadius }],
      this.engine.tick,
      24
    );
    const groundY = this.engine.world.getSurfaceY(x, z);
    const targetY = Number.isFinite(y) ? Math.max(groundY + 0.5, y) : groundY + 1;

    _vec3A.subVectors(this.camera.position, this.controls.target);
    const offsetLen = _vec3A.length();
    if (offsetLen < 8 || offsetLen > 65) {
      _vec3A.set(16, 14, 20);
    }
    this.controls.target.set(x, targetY, z);
    this.camera.position.set(x + _vec3A.x, targetY + _vec3A.y, z + _vec3A.z);
    this.controls.update();
    this.syncDirtyChunks(18);
    this.syncTerritoryOverlays();
    return true;
  }

  public setShowTerritories(show: boolean): void {
    this.showTerritories = show;
    this.territoryGroup.visible = show || this.cameraMode === 'overview';
  }

  public focusOnWorldPoint(x: number, y: number, z: number): void {
    this.pushPreviousViewpoint();
    if (this.cameraMode !== 'orbit') {
      this.setCameraMode('orbit', false);
    }
    this.followSelected = false;
    if (this.jumpCameraIfDistant(x, y, z)) {
      this.cameraTargetOverride = null;
      return;
    }
    this.cameraTargetOverride = new THREE.Vector3(x, y, z);
  }

  public focusOnInhabitant(id: string, follow = true): void {
    const agent = this.engine.inhabitants.find((a) => a.id === id);
    if (!agent) return;
    this.pushPreviousViewpoint();
    if (this.cameraMode !== 'orbit') {
      this.setCameraMode('orbit', false);
    }
    this.selectedInhabitantId = id;
    this.followSelected = follow && agent.alive;
    if (this.jumpCameraIfDistant(agent.x, agent.y + 1.0, agent.z)) {
      this.cameraTargetOverride = null;
      return;
    }
    this.cameraTargetOverride = new THREE.Vector3(agent.x, agent.y + 1.0, agent.z);
  }

  public focusOnHousehold(householdId: string): void {
    const hh = this.engine.society.getHousehold(householdId);
    if (!hh) return;
    const home = this.engine.housing.getProperty(hh.homePropertyId);
    if (home) {
      this.focusOnWorldPoint(home.origin.x + home.width * 0.5, home.origin.y + 1, home.origin.z + home.depth * 0.5);
      return;
    }
    const member = this.engine.inhabitants.find((a) => a.alive && a.householdId === householdId);
    if (member) this.focusOnInhabitant(member.id, true);
  }

  public focusOnClan(clanId: string): void {
    const clan = this.engine.society.getClan(clanId);
    if (!clan) return;
    const sy = this.engine.world.getSurfaceY(clan.territoryCenter.x, clan.territoryCenter.z);
    this.focusOnWorldPoint(clan.territoryCenter.x, sy + 1, clan.territoryCenter.z);
  }

  public resetCameraToCamp(): void {
    const camp = this.getPrimaryCampTarget();
    this.followSelected = false;
    this.focusOnWorldPoint(camp.x, camp.y + 1, camp.z);
  }

  public focusOnGamesArena(): void {
    const session = this.engine.games.liveSession;
    if (!session) return;
    if (this.cameraMode !== 'orbit') {
      this.setCameraMode('orbit', true);
    }
    this.followSelected = false;
    const { x, y, z } = session.arenaCenter;
    this.engine.setCameraFocus(x, z);
    this.engine.world.syncChunksAround([{ x, z, radius: this.engine.settings.renderRadius }], this.engine.tick, 18);
    this.controls.target.set(x, y + 1.5, z);
    this.camera.position.set(x + 22, y + 16, z + 24);
    this.controls.update();
    this.syncDirtyChunks(16);
  }

  public focusOnUfoSite(location: { x: number; y: number; z: number }): void {
    if (this.cameraMode !== 'orbit') {
      this.setCameraMode('orbit', true);
    }
    this.followSelected = false;
    const { x, y, z } = location;
    this.engine.setCameraFocus(x, z);
    this.engine.world.syncChunksAround([{ x, z, radius: this.engine.settings.renderRadius }], this.engine.tick, 18);
    this.controls.target.set(x, y + 4.5, z);
    this.camera.position.set(x + 18, y + 14, z + 20);
    this.controls.update();
    this.syncDirtyChunks(16);
  }

  private syncDirtyChunks(maxPerFrame = 4): void {
    const meshStartMs = performance.now();
    // First remove unloaded chunk meshes
    for (const [key, pair] of this.chunkMeshes.entries()) {
      if (!this.engine.world.chunks.has(key)) {
        if (pair.solid) {
          this.localStageGroup.remove(pair.solid);
          pair.solid.geometry.dispose();
        }
        if (pair.water) {
          this.localStageGroup.remove(pair.water);
          pair.water.geometry.dispose();
        }
        this.chunkMeshes.delete(key);
      }
    }

    // Collect dirty chunks and prioritize those closest to the active camera focus
    const dirtyEntries: Array<[string, typeof this.engine.world.chunks extends Map<string, infer V> ? V : never, number]> = [];
    const camX = this.cameraMode === 'freefly' ? this.camera.position.x : (this.controls?.target.x ?? 0);
    const camZ = this.cameraMode === 'freefly' ? this.camera.position.z : (this.controls?.target.z ?? 0);
    const maxBuildDistSq = this.cameraMode === 'overview' ? 380 * 380 : 155 * 155;

    for (const [key, chunk] of this.engine.world.chunks.entries()) {
      if (!chunk.dirty) continue;
      const centerX = chunk.cx * 16 + 8;
      const centerZ = chunk.cz * 16 + 8;
      const dx = centerX - camX;
      const dz = centerZ - camZ;
      const distSq = dx * dx + dz * dz;
      // Skip rebuilding distant non-visible chunks while keeping distant simulation active
      if (distSq > maxBuildDistSq && this.chunkMeshes.has(key)) continue;
      dirtyEntries.push([key, chunk, distSq]);
    }

    if (dirtyEntries.length > 1) {
      dirtyEntries.sort((a, b) => a[2] - b[2]);
    }

    const qCfg = this.engine.perf.getActiveConfig();
    const enableShadows =
      !this.isSoftwareGl &&
      this.engine.settings.shadowsEnabled &&
      qCfg.shadowsEnabled &&
      this.cameraMode !== 'overview';
    const shadowDistSq = qCfg.shadowDistanceM * qCfg.shadowDistanceM;
    let built = 0;

    for (const [key, chunk, distSq] of dirtyEntries) {
      if (built >= maxPerFrame) break;

      const prev = this.chunkMeshes.get(key);
      if (prev) {
        if (prev.solid) {
          this.localStageGroup.remove(prev.solid);
          prev.solid.geometry.dispose();
        }
        if (prev.water) {
          this.localStageGroup.remove(prev.water);
          prev.water.geometry.dispose();
        }
      }

      const geos = buildChunkGeometry(this.engine.world, chunk);
      const pair: ChunkMeshPair = { cx: chunk.cx, cz: chunk.cz };

      if (geos.solid) {
        const mesh = new THREE.Mesh(geos.solid, this.terrainMaterial);
        mesh.castShadow = enableShadows && distSq <= shadowDistSq;
        mesh.receiveShadow = enableShadows;
        mesh.userData.chunkKey = key;
        this.localStageGroup.add(mesh);
        pair.solid = mesh;
      }

      if (geos.water) {
        const wMesh = new THREE.Mesh(geos.water, this.waterMaterial);
        wMesh.renderOrder = 2;
        wMesh.userData.isWater = true;
        this.localStageGroup.add(wMesh);
        pair.water = wMesh;
      }

      this.chunkMeshes.set(key, pair);
      chunk.dirty = false;
      built++;
    }

    if (built > 0) {
      this.lastChunkMeshMs = performance.now() - meshStartMs;
      this.engine.perf.recordTiming('voxelMeshingMs', this.lastChunkMeshMs);
      this.chunkSolidList = [];
      for (const pair of this.chunkMeshes.values()) {
        if (pair.solid) this.chunkSolidList.push(pair.solid);
      }
    }

    this.updateChunkVisibilityAndCulling();
  }

  /**
   * Distance-tiered visibility & shadow culling across separated clan regions.
   * Distant clans continue full CPU simulation while off-range GPU draw calls & shadow casters are culled.
   */
  private updateChunkVisibilityAndCulling(): void {
    const camX = this.cameraMode === 'freefly' ? this.camera.position.x : this.controls.target.x;
    const camZ = this.cameraMode === 'freefly' ? this.camera.position.z : this.controls.target.z;
    const isOverview = this.cameraMode === 'overview';
    const cullDist = isOverview ? 380 : Math.max(96, (this.engine.settings.renderRadius + 2.5) * 16);
    const cullDistSq = cullDist * cullDist;
    const shadowDistSq = 58 * 58;
    const enableShadows = !this.isSoftwareGl && this.engine.settings.shadowsEnabled && !isOverview;

    let visible = 0;
    let culled = 0;

    for (const pair of this.chunkMeshes.values()) {
      const centerX = pair.cx * 16 + 8;
      const centerZ = pair.cz * 16 + 8;
      const dx = centerX - camX;
      const dz = centerZ - camZ;
      const distSq = dx * dx + dz * dz;
      const isVisible = distSq <= cullDistSq;

      if (pair.solid) {
        pair.solid.visible = isVisible;
        pair.solid.castShadow = enableShadows && isVisible && distSq <= shadowDistSq;
      }
      if (pair.water) {
        pair.water.visible = isVisible;
      }
      if (isVisible) visible++;
      else culled++;
    }

    this.visibleChunks = visible;
    this.culledChunks = culled;
  }

  private syncBlueprintVisuals(): void {
    const props = this.engine.housing.properties;
    const hash = props.map((p) => `${p.id}:${p.builtCount}`).join('|');
    if (hash === this.lastBlueprintHash) return;
    this.lastBlueprintHash = hash;

    while (this.blueprintGroup.children.length > 0) {
      this.blueprintGroup.remove(this.blueprintGroup.children[0]);
    }

    // Show next few unbuilt blocks across active properties as subtle golden guide frames
    let shown = 0;
    for (const prop of props) {
      if (prop.completed) continue;
      let perProp = 0;
      for (const b of prop.blocks) {
        if (b.built) continue;
        const line = new THREE.LineSegments(this.blueprintEdgeGeo, this.blueprintLineMat);
        line.position.set(b.x + 0.5, b.y + 0.5, b.z + 0.5);
        this.blueprintGroup.add(line);
        perProp++;
        shown++;
        if (perProp >= 6 || shown >= 20) break;
      }
      if (shown >= 20) break;
    }
  }

  private syncTerritoryOverlays(): void {
    const visible = this.showTerritories || this.cameraMode === 'overview';
    this.territoryGroup.visible = visible;
    if (!visible) return;

    const isOverview = this.cameraMode === 'overview';
    const clans = this.engine.society.clans;
    const hash =
      (isOverview ? 'OV|' : 'OR|') +
      clans
        .map((c) => `${c.id}:${Math.round(c.territoryCenter.x)},${Math.round(c.territoryCenter.z)}:${Math.round(c.territoryRadius)}`)
        .join('|');
    if (hash === this.lastTerritoryHash) return;
    this.lastTerritoryHash = hash;

    while (this.territoryGroup.children.length > 0) {
      const child = this.territoryGroup.children[0] as THREE.Mesh;
      this.territoryGroup.remove(child);
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }

    for (const clan of clans) {
      const sy = this.engine.world.getSurfaceY(clan.territoryCenter.x, clan.territoryCenter.z);
      const r = Math.max(8, clan.territoryRadius);
      const ringWidth = isOverview ? 2.2 : 0.45;
      const ringGeo = new THREE.RingGeometry(Math.max(1, r - ringWidth), r, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: clan.primaryHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: isOverview ? 0.78 : 0.45,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(clan.territoryCenter.x, sy + (isOverview ? 0.9 : 0.25), clan.territoryCenter.z);
      this.territoryGroup.add(ring);
    }
  }

  private syncInhabitantRigs(dt: number): void {
    const enableShadows = !this.isSoftwareGl && this.engine.settings.shadowsEnabled;
    const tierCfg = this.engine.perf.getActiveConfig();
    const maxArticulated = tierCfg.maxArticulatedRigs;
    const maxInstanced = Math.min(2048, tierCfg.maxInstancedPeople);
    const renderRadius = tierCfg.inhabitantRenderRadiusM;
    const closeRadius = Math.min(68, renderRadius * 0.5);
    const closeRadiusSq = closeRadius * closeRadius;

    const focusX = this.controls.target.x;
    const focusZ = this.controls.target.z;

    const livingTotal = this.engine.spatialIndex.getLivingAgents().length;
    this.totalSimulatedPeople =
      livingTotal > 0
        ? livingTotal
        : this.engine.inhabitants.reduce((cnt, a) => cnt + (a.alive ? 1 : 0), 0);

    // Query only camera-local & regional candidates from hierarchical spatial index
    const candidates =
      livingTotal > 0
        ? this.engine.spatialIndex.queryCameraVisibleCandidates(
            focusX,
            focusZ,
            renderRadius,
            maxArticulated + maxInstanced
          )
        : this.engine.inhabitants.filter((a) => a.alive);

    // Ensure selected inhabitant is always represented at articulated fidelity if alive
    const selectedAgent = this.selectedInhabitantId
      ? this.engine.spatialIndex.getAgentById(this.selectedInhabitantId) ??
        this.engine.inhabitants.find((a) => a.id === this.selectedInhabitantId)
      : undefined;

    // Partition candidates into close articulated vs mid-range instanced proxies
    const closeList: Array<{ agent: typeof candidates[number]; distSq: number }> = [];
    const midList: typeof candidates = [];
    const seenIds = new Set<string>();

    if (selectedAgent && selectedAgent.alive) {
      closeList.push({ agent: selectedAgent, distSq: -1 });
      seenIds.add(selectedAgent.id);
    }

    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i];
      if (!a.alive || seenIds.has(a.id)) continue;
      seenIds.add(a.id);
      const dx = a.x - focusX;
      const dz = a.z - focusZ;
      const distSq = dx * dx + dz * dz;
      if (distSq <= closeRadiusSq) {
        closeList.push({ agent: a, distSq });
      } else {
        midList.push(a);
      }
    }

    if (closeList.length > maxArticulated) {
      closeList.sort((a, b) => a.distSq - b.distSq);
      for (let i = maxArticulated; i < closeList.length; i++) {
        midList.push(closeList[i].agent);
      }
      closeList.length = maxArticulated;
    }

    const activeRigIds = new Set<string>();
    let rigTopologyChanged = false;

    // 1. Update / allocate close-range articulated rigs
    for (let i = 0; i < closeList.length; i++) {
      const agent = closeList[i].agent;
      activeRigIds.add(agent.id);
      let rig = this.inhabitantRigs.get(agent.id);
      if (!rig) {
        rig = createInhabitantRig(agent, enableShadows);
        rig.root.position.set(agent.x, agent.y, agent.z);
        rig.bodyGroup.rotation.y = agent.yaw;
        this.localStageGroup.add(rig.root);
        this.inhabitantRigs.set(agent.id, rig);
        rigTopologyChanged = true;
      }
      const equippedTool = this.engine.crafting.getToolById(agent.equippedToolId);
      updateInhabitantRig(rig, agent, agent.id === this.selectedInhabitantId, dt, equippedTool);
    }

    // 2. Dispose articulated rigs for inhabitants that moved out of close range or died
    for (const [id, rig] of this.inhabitantRigs.entries()) {
      if (!activeRigIds.has(id)) {
        this.localStageGroup.remove(rig.root);
        rig.dispose();
        this.inhabitantRigs.delete(id);
        rigTopologyChanged = true;
      }
    }

    if (rigTopologyChanged) {
      this.hitProxyList = Array.from(this.inhabitantRigs.values()).map((r) => r.hitProxy);
    }

    // 3. Render mid-range visible inhabitants via 2 GPU InstancedMesh draw calls (body + head)
    let instIdx = 0;
    this.instancedAgentIds.length = 0;
    const cap = Math.min(midList.length, maxInstanced);
    for (let i = 0; i < cap; i++) {
      const a = midList[i];
      const hScale = Math.max(0.4, a.body.heightM / 1.72);
      const bob = a.currentAction === 'MOVE' ? Math.abs(Math.sin(a.animPhase)) * 0.05 : 0;

      // Body proxy
      _dummy.position.set(a.x, a.y + 0.62 * hScale + bob, a.z);
      _dummy.rotation.set(0, a.yaw, 0);
      _dummy.scale.set(0.46 * hScale, 1.15 * hScale, 0.30 * hScale);
      _dummy.updateMatrix();
      this.inhabitantBodyInstanced.setMatrixAt(instIdx, _dummy.matrix);
      _colorA.set(a.appearance.tunicHex);
      this.inhabitantBodyInstanced.setColorAt(instIdx, _colorA);

      // Head proxy
      _dummy.position.set(a.x, a.y + 1.42 * hScale + bob, a.z);
      _dummy.rotation.set(0, a.yaw, 0);
      _dummy.scale.set(0.34 * hScale, 0.34 * hScale, 0.34 * hScale);
      _dummy.updateMatrix();
      this.inhabitantHeadInstanced.setMatrixAt(instIdx, _dummy.matrix);
      _colorB.set(a.appearance.skinHex);
      this.inhabitantHeadInstanced.setColorAt(instIdx, _colorB);

      this.instancedAgentIds.push(a.id);
      instIdx++;
    }

    this.inhabitantBodyInstanced.count = instIdx;
    this.inhabitantHeadInstanced.count = instIdx;
    if (instIdx > 0) {
      this.inhabitantBodyInstanced.instanceMatrix.needsUpdate = true;
      if (this.inhabitantBodyInstanced.instanceColor) {
        this.inhabitantBodyInstanced.instanceColor.needsUpdate = true;
      }
      this.inhabitantHeadInstanced.instanceMatrix.needsUpdate = true;
      if (this.inhabitantHeadInstanced.instanceColor) {
        this.inhabitantHeadInstanced.instanceColor.needsUpdate = true;
      }
    }

    this.visibleArticulatedPeople = activeRigIds.size;
    this.visibleInstancedPeople = instIdx;
    this.culledPeople = Math.max(0, this.totalSimulatedPeople - (activeRigIds.size + instIdx));
  }

  private syncWorldEcosystemVisuals(dt: number): void {
    this.worldAnimTime += dt;
    const t = this.worldAnimTime;
    const world = this.engine.world;

    // 1. Living wild & domesticated animals (2 boxes per animal: body + head)
    const speciesColors: Record<string, { body: string; head: string; sx: number; sy: number; sz: number }> = {
      chicken: { body: '#f0ece1', head: '#d9534f', sx: 0.34, sy: 0.32, sz: 0.42 },
      wild_fowl: { body: '#9c7853', head: '#c25b38', sx: 0.32, sy: 0.3, sz: 0.4 },
      rabbit: { body: '#c7b8a1', head: '#d6c8b4', sx: 0.28, sy: 0.24, sz: 0.38 },
      sheep: { body: '#ecebe6', head: '#47433e', sx: 0.56, sy: 0.55, sz: 0.84 },
      goat: { body: '#c8bfb0', head: '#7a6f61', sx: 0.52, sy: 0.58, sz: 0.8 },
      pig: { body: '#df9c92', head: '#d4877d', sx: 0.54, sy: 0.48, sz: 0.82 },
      boar: { body: '#634d3d', head: '#4a392d', sx: 0.58, sy: 0.52, sz: 0.88 },
      cattle: { body: '#7c5338', head: '#593a27', sx: 0.82, sy: 0.88, sz: 1.38 },
      deer: { body: '#9c6e44', head: '#7c5533', sx: 0.54, sy: 0.78, sz: 1.05 },
      fox: { body: '#c8602a', head: '#e6ded2', sx: 0.36, sy: 0.34, sz: 0.68 },
      wolf: { body: '#737980', head: '#585d63', sx: 0.46, sy: 0.52, sz: 0.92 },
    };

    let faunaIdx = 0;
    const animals = this.engine.fauna.animals;
    for (let i = 0; i < animals.length && faunaIdx + 1 < 360; i++) {
      const a = animals[i];
      if (!a.alive) continue;
      const spec = speciesColors[a.species] ?? speciesColors.sheep;
      const gy = world.getSafeGroundY(Math.floor(a.x), Math.floor(a.z));
      const phase = (i * 1.37) % (Math.PI * 2);
      const bob = Math.abs(Math.sin(t * 2.2 + phase)) * 0.04;
      const yaw = Math.sin(t * 0.45 + phase) * 1.6 + phase;

      // Body
      _dummy.position.set(a.x, gy + spec.sy * 0.55 + bob, a.z);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(spec.sx, spec.sy, spec.sz);
      _dummy.updateMatrix();
      this.faunaInstanced.setMatrixAt(faunaIdx, _dummy.matrix);
      _colorA.set(spec.body);
      this.faunaInstanced.setColorAt(faunaIdx, _colorA);
      faunaIdx++;

      // Head
      const hx = a.x + Math.sin(yaw) * (spec.sz * 0.56);
      const hz = a.z + Math.cos(yaw) * (spec.sz * 0.56);
      _dummy.position.set(hx, gy + spec.sy * 0.88 + bob, hz);
      _dummy.rotation.set(0, yaw, 0);
      _dummy.scale.set(spec.sx * 0.58, spec.sy * 0.52, spec.sx * 0.62);
      _dummy.updateMatrix();
      this.faunaInstanced.setMatrixAt(faunaIdx, _dummy.matrix);
      _colorA.set(spec.head);
      this.faunaInstanced.setColorAt(faunaIdx, _colorA);
      faunaIdx++;
    }
    this.faunaInstanced.count = faunaIdx;
    if (faunaIdx > 0) {
      this.faunaInstanced.instanceMatrix.needsUpdate = true;
      if (this.faunaInstanced.instanceColor) this.faunaInstanced.instanceColor.needsUpdate = true;
    }

    // 2. Aquatic fish shoals swimming inside real water bodies
    let fishIdx = 0;
    const shoals = this.engine.fauna.fishShoals;
    for (let sIdx = 0; sIdx < shoals.length && fishIdx < 160; sIdx++) {
      const shoal = shoals[sIdx];
      const visualCount = Math.min(6, Math.max(0, Math.ceil(shoal.population / 3)));
      const fishHex =
        shoal.species === 'river_trout' ? '#7ba7b8' : shoal.species === 'coastal_perch' ? '#8cb8cc' : '#c99b66';
      for (let f = 0; f < visualCount && fishIdx < 160; f++) {
        const ang = t * (0.9 + (f % 3) * 0.25) + f * 1.15 + sIdx * 2.1;
        const rad = 0.6 + (f % 3) * 0.55;
        const fx = shoal.x + Math.cos(ang) * rad;
        const fz = shoal.z + Math.sin(ang) * rad;
        _dummy.position.set(fx, shoal.y + 0.22 + Math.sin(t * 2.4 + f) * 0.05, fz);
        _dummy.rotation.set(0, -ang, 0);
        _dummy.scale.set(0.14, 0.12, 0.42);
        _dummy.updateMatrix();
        this.fishInstanced.setMatrixAt(fishIdx, _dummy.matrix);
        _colorA.set(fishHex);
        this.fishInstanced.setColorAt(fishIdx, _colorA);
        fishIdx++;
      }
    }
    this.fishInstanced.count = fishIdx;
    if (fishIdx > 0) {
      this.fishInstanced.instanceMatrix.needsUpdate = true;
      if (this.fishInstanced.instanceColor) this.fishInstanced.instanceColor.needsUpdate = true;
    }

    // 3. Cultivated farm plots (tilled dark soil bed + crop canopy scaled by growth stage)
    let farmIdx = 0;
    const plots = this.engine.agriculture.plots;
    for (let i = 0; i < plots.length && farmIdx + 1 < 260; i++) {
      const p = plots[i];
      const gy = world.getSafeGroundY(p.x, p.z);

      // Tilled soil bed
      _dummy.position.set(p.x + 0.5, gy + 0.06, p.z + 0.5);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1.65, 0.12, 1.65);
      _dummy.updateMatrix();
      this.farmInstanced.setMatrixAt(farmIdx, _dummy.matrix);
      _colorA.set(p.moisture > 0.5 ? '#432f1f' : '#6b5139');
      this.farmInstanced.setColorAt(farmIdx, _colorA);
      farmIdx++;

      // Crop foliage at real stage
      const stageHeight =
        p.stage === 'mature'
          ? p.crop === 'orchard' ? 1.55 : 0.72
          : p.stage === 'growing'
          ? p.crop === 'orchard' ? 1.0 : 0.44
          : p.stage === 'sprouting'
          ? 0.2
          : p.stage === 'withered'
          ? 0.22
          : 0.08;
      const cropColor =
        p.stage === 'withered'
          ? '#876b44'
          : p.stage === 'mature'
          ? p.crop === 'grain'
            ? '#deb64b'
            : p.crop === 'legumes'
            ? '#5ea356'
            : p.crop === 'herbs'
            ? '#3c9c78'
            : p.crop === 'orchard'
            ? '#d9644a'
            : '#68b045'
          : '#569c46';
      _dummy.position.set(p.x + 0.5, gy + 0.12 + stageHeight * 0.5, p.z + 0.5);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(p.crop === 'orchard' ? 1.1 : 1.35, stageHeight, p.crop === 'orchard' ? 1.1 : 1.35);
      _dummy.updateMatrix();
      this.farmInstanced.setMatrixAt(farmIdx, _dummy.matrix);
      _colorA.set(cropColor);
      this.farmInstanced.setColorAt(farmIdx, _colorA);
      farmIdx++;
    }
    this.farmInstanced.count = farmIdx;
    if (farmIdx > 0) {
      this.farmInstanced.instanceMatrix.needsUpdate = true;
      if (this.farmInstanced.instanceColor) this.farmInstanced.instanceColor.needsUpdate = true;
    }

    // 3b. Grounded 3D Civilization Props (Greenhouses, Wells, Water Towers, Dams, Generators, Machines, Lit/Unlit Lamps, Vehicles, Shared Towns)
    this.civPropsRenderer.sync(this.engine, performance.now(), t);
    // 3c. Grand Civilization Games Arena & Legendary UFO Craft / Landing Sites
    this.gamesUfoRenderer.sync(this.engine, t);

    // 4. Lit Hearths & Wildfires (flickering flame core + rising smoke puff)
    let fireIdx = 0;
    const fires = this.engine.fire.fires;
    for (let i = 0; i < fires.length && fireIdx + 1 < 120; i++) {
      const f = fires[i];
      if (f.fuelBurnSecRemaining <= 0) continue;
      const flicker = 0.85 + Math.sin(t * 11.5 + i * 2.3) * 0.22;
      const gy = Math.max(f.y, world.getSafeGroundY(f.x, f.z));

      // Flame core
      _dummy.position.set(f.x + 0.5, gy + 0.38 * flicker, f.z + 0.5);
      _dummy.rotation.set(0, t * 2.5 + i, 0);
      _dummy.scale.set(0.42 * flicker, 0.65 * flicker, 0.42 * flicker);
      _dummy.updateMatrix();
      this.fireInstanced.setMatrixAt(fireIdx, _dummy.matrix);
      _colorA.set(f.kind === 'wildfire' ? '#ff511c' : '#ff9f2e');
      this.fireInstanced.setColorAt(fireIdx, _colorA);
      fireIdx++;

      // Rising smoke puff
      const smokePhase = (t * 0.75 + i * 0.4) % 1;
      _dummy.position.set(
        f.x + 0.5 + Math.sin(t * 1.6 + i) * 0.16,
        gy + 0.95 + smokePhase * 1.45,
        f.z + 0.5
      );
      _dummy.rotation.set(0, smokePhase * 2, 0);
      const sSize = 0.26 + smokePhase * 0.34;
      _dummy.scale.set(sSize, sSize, sSize);
      _dummy.updateMatrix();
      this.fireInstanced.setMatrixAt(fireIdx, _dummy.matrix);
      _colorA.set('#9ea4ad');
      this.fireInstanced.setColorAt(fireIdx, _colorA);
      fireIdx++;
    }
    this.fireInstanced.count = fireIdx;
    if (fireIdx > 0) {
      this.fireInstanced.instanceMatrix.needsUpdate = true;
      if (this.fireInstanced.instanceColor) this.fireInstanced.instanceColor.needsUpdate = true;
    }

    // 5. Physical Workstations (workbenches, clay/stone kilns, drying racks)
    let stIdx = 0;
    const stations = this.engine.crafting.workstations;
    for (let i = 0; i < stations.length && stIdx + 1 < 96; i++) {
      const ws = stations[i];
      if (!ws.active) continue;
      const gy = world.getSafeGroundY(ws.x, ws.z);

      if (ws.kind === 'kiln') {
        // Stone/clay kiln dome
        _dummy.position.set(ws.x + 0.5, gy + 0.55, ws.z + 0.5);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1.1, 1.1, 1.1);
        _dummy.updateMatrix();
        this.stationInstanced.setMatrixAt(stIdx, _dummy.matrix);
        _colorA.set('#a35c3e');
        this.stationInstanced.setColorAt(stIdx, _colorA);
        stIdx++;
        // Chimney cap
        _dummy.position.set(ws.x + 0.5, gy + 1.25, ws.z + 0.5);
        _dummy.scale.set(0.45, 0.42, 0.45);
        _dummy.updateMatrix();
        this.stationInstanced.setMatrixAt(stIdx, _dummy.matrix);
        _colorA.set('#6e7075');
        this.stationInstanced.setColorAt(stIdx, _colorA);
        stIdx++;
      } else if (ws.kind === 'drying_rack') {
        // Vertical frame + drying bar
        _dummy.position.set(ws.x + 0.5, gy + 0.65, ws.z + 0.5);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1.25, 1.3, 0.24);
        _dummy.updateMatrix();
        this.stationInstanced.setMatrixAt(stIdx, _dummy.matrix);
        _colorA.set('#87613a');
        this.stationInstanced.setColorAt(stIdx, _colorA);
        stIdx++;
      } else {
        // Timber Workbench table + stone anvil block
        _dummy.position.set(ws.x + 0.5, gy + 0.42, ws.z + 0.5);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1.3, 0.84, 0.85);
        _dummy.updateMatrix();
        this.stationInstanced.setMatrixAt(stIdx, _dummy.matrix);
        _colorA.set('#7a5330');
        this.stationInstanced.setColorAt(stIdx, _colorA);
        stIdx++;
        _dummy.position.set(ws.x + 0.5, gy + 0.92, ws.z + 0.5);
        _dummy.scale.set(0.44, 0.16, 0.36);
        _dummy.updateMatrix();
        this.stationInstanced.setMatrixAt(stIdx, _dummy.matrix);
        _colorA.set('#8f959c');
        this.stationInstanced.setColorAt(stIdx, _colorA);
        stIdx++;
      }
    }
    this.stationInstanced.count = stIdx;
    if (stIdx > 0) {
      this.stationInstanced.instanceMatrix.needsUpdate = true;
      if (this.stationInstanced.instanceColor) this.stationInstanced.instanceColor.needsUpdate = true;
    }

    // 6. Active Localized Wish Rain Events
    let rainIdx = 0;
    const activeRains = this.engine.agriculture.activeRainEvents.filter((r) => r.expiresDay >= this.engine.dayCount);
    for (const r of activeRains) {
      const dropsPerRain = Math.min(35, Math.floor(140 / Math.max(1, activeRains.length)));
      for (let d = 0; d < dropsPerRain && rainIdx < 140; d++) {
        const ang = (d * 2.39996) % (Math.PI * 2);
        const dist = 2 + ((d * 5.7) % 18);
        const fall = ((t * 14 + d * 1.9) % 16);
        const rx = r.x + Math.cos(ang) * dist;
        const rz = r.z + Math.sin(ang) * dist;
        const gy = world.getSafeGroundY(Math.floor(rx), Math.floor(rz));
        _dummy.position.set(rx, gy + 16 - fall, rz);
        _dummy.rotation.set(0, 0, 0.08);
        _dummy.scale.set(0.05, 1.15, 0.05);
        _dummy.updateMatrix();
        this.rainInstanced.setMatrixAt(rainIdx, _dummy.matrix);
        rainIdx++;
      }
    }
    this.rainInstanced.count = rainIdx;
    if (rainIdx > 0) {
      this.rainInstanced.instanceMatrix.needsUpdate = true;
    }
  }

  private syncDynamicObjects(): void {
    const objs = this.engine.world.dynamicObjects;
    const count = Math.min(objs.length, 180);
    this.dynamicInstanced.count = count;

    for (let i = 0; i < count; i++) {
      const o = objs[i];
      // Deterministic yaw from object id so grounded bundles rest naturally without spinning
      const seedYaw = ((o.id.charCodeAt(o.id.length - 1) || 3) * 0.85) % Math.PI;
      if (o.isFallingBlock) {
        _dummy.position.set(o.x, o.y, o.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(0.96, 0.96, 0.96);
      } else if (o.materialId === MaterialId.WOOD) {
        _dummy.position.set(o.x, o.y - 0.12, o.z);
        _dummy.rotation.set(0, seedYaw, 0);
        _dummy.scale.set(0.72, 0.26, 0.28);
      } else if (o.materialId === MaterialId.FIREWOOD) {
        _dummy.position.set(o.x, o.y - 0.14, o.z);
        _dummy.rotation.set(0, seedYaw, 0);
        _dummy.scale.set(0.46, 0.22, 0.34);
      } else if (o.materialId === MaterialId.BRANCHES) {
        _dummy.position.set(o.x, o.y - 0.16, o.z);
        _dummy.rotation.set(0, seedYaw, 0);
        _dummy.scale.set(0.56, 0.14, 0.22);
      } else if (o.materialId === MaterialId.LEAVES) {
        _dummy.position.set(o.x, o.y - 0.16, o.z);
        _dummy.rotation.set(0, seedYaw, 0);
        _dummy.scale.set(0.44, 0.14, 0.44);
      } else {
        _dummy.position.set(o.x, o.y, o.z);
        _dummy.rotation.set(0, o.grounded ? seedYaw : o.ageSec * 1.4, 0);
        _dummy.scale.setScalar(0.32);
      }
      _dummy.updateMatrix();
      this.dynamicInstanced.setMatrixAt(i, _dummy.matrix);
      _colorA.set(getMaterial(o.materialId).visual.hex);
      this.dynamicInstanced.setColorAt(i, _colorA);
    }

    if (count > 0) {
      this.dynamicInstanced.instanceMatrix.needsUpdate = true;
      if (this.dynamicInstanced.instanceColor) {
        this.dynamicInstanced.instanceColor.needsUpdate = true;
      }
    }

    // Sync active controlled tree-fall visuals
    const activeFalls = this.engine.world.fellingTrees;
    for (let i = 0; i < this.fellingTreePool.length; i++) {
      const slot = this.fellingTreePool[i];
      const f = activeFalls[i];
      if (!f) {
        slot.pivot.visible = false;
        continue;
      }
      slot.pivot.visible = true;
      const t = Math.min(1, Math.max(0, f.elapsedSec / Math.max(0.1, f.durationSec)));
      const fallAngle = t * t * (Math.PI * 0.48); // Accelerating gravity tip-over to ~86 deg
      const yaw = Math.atan2(f.dirX, f.dirZ);
      slot.pivot.position.set(f.baseX + 0.5, f.baseY, f.baseZ + 0.5);
      slot.pivot.rotation.order = 'YXZ';
      slot.pivot.rotation.set(fallAngle, yaw, 0);
      slot.trunk.scale.set(1, Math.max(2, f.trunkHeight), 1);
      slot.trunk.position.set(0, f.trunkHeight * 0.5, 0);
      const cScale = Math.max(0.7, f.canopyRadius * 0.5);
      slot.crown.scale.set(cScale, cScale * 0.85, cScale);
      slot.crown.position.set(0, f.trunkHeight + 0.3, 0);
    }
  }

  public getLightingState(): DayNightLightingState | null {
    return this.lastLightingState;
  }

  public syncLightingAfterReload(): void {
    this.dayNightController.syncOnWorldLoad(this.engine.timeOfDay, {
      reduceFlashing: this.engine.settings.reduceFlashing !== false,
      reduceMotion: this.engine.settings.reduceMotion !== false,
      lightingMode: this.engine.settings.lightingMode ?? 'gentle_cycle',
    });
  }

  private updateAtmosphereAndLighting(dt: number): void {
    const reduceMotion = this.engine.settings.reduceMotion !== false;
    const lighting = this.dayNightController.update({
      realDtSec: dt,
      canonicalTimeOfDay: this.engine.timeOfDay,
      dayCount: this.engine.dayCount,
      simSpeed: this.engine.simSpeed,
      paused: this.engine.paused,
      config: {
        reduceFlashing: this.engine.settings.reduceFlashing !== false,
        reduceMotion,
        lightingMode: this.engine.settings.lightingMode ?? 'gentle_cycle',
      },
    });
    this.lastLightingState = lighting;

    const target = this.controls.target;
    const sunDist = 62;
    this.sunLight.position.set(
      target.x + lighting.sunAzimuth * sunDist,
      target.y + lighting.sunLightHeightFactor * sunDist,
      target.z + 24
    );
    this.sunLight.target.position.copy(target);
    this.sunLight.target.updateMatrixWorld();

    // Visible celestial disc smoothly tracks elevation without horizon snaps
    this.sunDisc.position.set(
      target.x + lighting.sunAzimuth * 130,
      target.y + Math.max(-12, lighting.sunElevation * 118),
      target.z + 48
    );

    // Apply slew-rate-limited, C^2 blended colors directly (zero per-frame allocations!)
    const bg = this.scene.background as THREE.Color;
    bg.setRGB(lighting.skyColor.r, lighting.skyColor.g, lighting.skyColor.b);
    this.fog.color.setRGB(lighting.skyColor.r, lighting.skyColor.g, lighting.skyColor.b);

    this.sunLight.intensity = lighting.sunIntensity;
    this.sunLight.color.setRGB(lighting.sunColor.r, lighting.sunColor.g, lighting.sunColor.b);

    this.hemiLight.intensity = lighting.hemiIntensity;
    this.hemiLight.color.setRGB(lighting.skyColor.r, lighting.skyColor.g, lighting.skyColor.b);
    this.hemiLight.groundColor.setRGB(lighting.groundColor.r, lighting.groundColor.g, lighting.groundColor.b);

    (this.sunDisc.material as THREE.MeshBasicMaterial).color.setRGB(
      lighting.discColor.r,
      lighting.discColor.g,
      lighting.discColor.b
    );

    // Keep renderer toneMappingExposure fixed — zero auto-exposure pumping
    this.renderer.toneMappingExposure = lighting.exposure;

    // Drift procedural clouds gently (calmly slowed when reduceMotion is active)
    const cloudSpeedScale = reduceMotion ? 0.35 : 1.0;
    for (let i = 0; i < this.cloudOffsets.length; i++) {
      const c = this.cloudOffsets[i];
      c.x += c.speed * cloudSpeedScale * dt;
      if (c.x > target.x + 95) c.x = target.x - 95;
      _dummy.position.set(c.x, c.y, c.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(c.sx, 1.35, c.sz);
      _dummy.updateMatrix();
      this.cloudMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  private updateCameraControls(rawDt: number): void {
    // Decoupled strictly from simulation speed: uses clamped real frame delta
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    const speedBoost = this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight') ? 2.6 : 1.0;

    // Smooth damped Grand Civilization Games Spectator Camera when active in local surface mode
    const gamesLive = this.engine.games.liveSession;
    if (
      gamesLive &&
      gamesLive.spectatorModeActive &&
      gamesLive.phase !== 'complete' &&
      gamesLive.cameraMode !== 'free' &&
      !this.isOrbitalMode()
    ) {
      const cx = gamesLive.arenaCenter.x;
      const cy = gamesLive.arenaCenter.y;
      const cz = gamesLive.arenaCenter.z;
      let desiredTargetX = cx;
      let desiredTargetY = cy + 1.5;
      let desiredTargetZ = cz;
      let desiredPosX = cx + 22;
      let desiredPosY = cy + 15;
      let desiredPosZ = cz + 22;

      if (gamesLive.cameraMode === 'broadcast') {
        const orbitAngle = this.worldAnimTime * 0.16;
        const rad = gamesLive.phase === 'event_4_maze' ? 24 : 25;
        desiredPosX = cx + Math.cos(orbitAngle) * rad;
        desiredPosZ = cz + Math.sin(orbitAngle) * rad;
        desiredPosY = cy + (gamesLive.phase === 'event_4_maze' ? 20 : 14.5);
      } else if (gamesLive.cameraMode === 'overhead') {
        desiredPosX = cx;
        desiredPosZ = cz + 6.5;
        desiredPosY = cy + 34;
      } else if (gamesLive.cameraMode === 'athlete') {
        const ath =
          gamesLive.athletes.find((a) => a.agentId === gamesLive.followedAthleteId) ??
          gamesLive.athletes[0];
        if (ath) {
          desiredTargetX = ath.liveX;
          desiredTargetY = ath.liveY + 1.2;
          desiredTargetZ = ath.liveZ;
          desiredPosX = ath.liveX + 7.5;
          desiredPosY = ath.liveY + 6.2;
          desiredPosZ = ath.liveZ + 8.5;
        }
      }

      const lambda = 4.2;
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, desiredTargetX, lambda, dt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, desiredTargetY, lambda, dt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, desiredTargetZ, lambda, dt);
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredPosX, lambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredPosY, lambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredPosZ, lambda, dt);
      this.controls.update();
      this.engine.setCameraFocus(this.controls.target.x, this.controls.target.z);
      return;
    }

    if (this.cameraMode === 'freefly') {
      // True 3D free-flight camera with smooth exponential acceleration & deceleration
      this.camera.getWorldDirection(_vec3A);
      _vec3B.crossVectors(_vec3A, THREE.Object3D.DEFAULT_UP).normalize();

      const fwdInput =
        (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp') ? 1 : 0) -
        (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown') ? 1 : 0) +
        this.virtualMove.forward;
      const rightInput =
        (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight') ? 1 : 0) -
        (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft') ? 1 : 0) +
        this.virtualMove.right;
      const upInput =
        (this.keysPressed.has('KeyE') || this.keysPressed.has('Space') ? 1 : 0) -
        (this.keysPressed.has('KeyQ') || this.keysPressed.has('KeyC') ? 1 : 0) +
        this.virtualMove.up;

      _vec3C.set(0, 0, 0);
      if (Math.abs(fwdInput) > 0.01) _vec3C.addScaledVector(_vec3A, fwdInput);
      if (Math.abs(rightInput) > 0.01) _vec3C.addScaledVector(_vec3B, rightInput);
      if (Math.abs(upInput) > 0.01) _vec3C.y += upInput;

      const maxSpeed = 24 * this.engine.settings.cameraPanSpeed * speedBoost;
      if (_vec3C.lengthSq() > 0.0001) {
        if (_vec3C.lengthSq() > 1) _vec3C.normalize();
        _vec3C.multiplyScalar(maxSpeed);
        const accel = 1 - Math.exp(-9.5 * dt);
        this.flyVelocity.lerp(_vec3C, accel);
      } else {
        const decel = Math.exp(-10.5 * dt);
        this.flyVelocity.multiplyScalar(decel);
        if (this.flyVelocity.lengthSq() < 0.002) this.flyVelocity.set(0, 0, 0);
      }

      if (this.flyVelocity.lengthSq() > 0) {
        this.camera.position.addScaledVector(this.flyVelocity, dt);
        const groundY = this.engine.world.getSurfaceY(this.camera.position.x, this.camera.position.z);
        this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, groundY + 1.5, 220);
      }

      this.applyFreeFlyOrientation();
      this.engine.setCameraFocus(this.camera.position.x, this.camera.position.z);
      return;
    }

    // Orbit or Strategic Overview mode: WASD / Arrow / Touch panning + Q/E vertical elevation
    const panBase = this.cameraMode === 'overview' ? 58 : 18;
    const panSpeed = panBase * this.engine.settings.cameraPanSpeed * speedBoost * dt;

    const fwd =
      (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp') ? 1 : 0) -
      (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown') ? 1 : 0) +
      this.virtualMove.forward;
    const right =
      (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight') ? 1 : 0) -
      (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft') ? 1 : 0) +
      this.virtualMove.right;
    const vert =
      (this.keysPressed.has('KeyE') ? 1 : 0) -
      (this.keysPressed.has('KeyQ') ? 1 : 0) +
      this.virtualMove.up;

    if (Math.abs(fwd) > 0.01 || Math.abs(right) > 0.01 || Math.abs(vert) > 0.01) {
      this.followSelected = false;
      this.cameraTargetOverride = null;

      this.camera.getWorldDirection(_vec3A);
      _vec3A.y = 0;
      if (_vec3A.lengthSq() > 0.0001) _vec3A.normalize();
      _vec3B.crossVectors(_vec3A, THREE.Object3D.DEFAULT_UP).normalize();
      _vec3C.set(0, 0, 0);

      if (Math.abs(fwd) > 0.01) _vec3C.addScaledVector(_vec3A, fwd);
      if (Math.abs(right) > 0.01) _vec3C.addScaledVector(_vec3B, right);
      if (_vec3C.lengthSq() > 1) _vec3C.normalize();
      _vec3C.multiplyScalar(panSpeed);
      _vec3C.y = vert * panSpeed * 0.7;

      this.camera.position.add(_vec3C);
      this.controls.target.x += _vec3C.x;
      this.controls.target.z += _vec3C.z;
      this.camera.position.y = THREE.MathUtils.clamp(this.camera.position.y, 6, 260);
    }

    // Smooth camera follow if tracking selected inhabitant
    if (this.cameraMode === 'orbit' && this.followSelected && this.selectedInhabitantId) {
      const agent = this.engine.inhabitants.find((a) => a.id === this.selectedInhabitantId);
      if (agent) {
        const damp = 1 - Math.exp(-5.5 * dt);
        _vec3A.set(agent.x, agent.y + 1.0, agent.z);
        _vec3B.subVectors(_vec3A, this.controls.target).multiplyScalar(damp);
        this.controls.target.add(_vec3B);
        this.camera.position.add(_vec3B);
      }
    } else if (this.cameraMode === 'orbit' && this.cameraTargetOverride) {
      const damp = 1 - Math.exp(-6.5 * dt);
      _vec3B.subVectors(this.cameraTargetOverride, this.controls.target);
      if (_vec3B.lengthSq() < 0.01) {
        this.cameraTargetOverride = null;
      } else {
        _vec3B.multiplyScalar(damp);
        this.controls.target.add(_vec3B);
        this.camera.position.add(_vec3B);
      }
    }

    if (this.isOrbitalMode()) {
      this.controls.update();
      return;
    }

    this.controls.update();
    this.engine.setCameraFocus(this.controls.target.x, this.controls.target.z);
    const geo = this.engine.world.getPlanetaryCoordForLocal(
      this.controls.target.x,
      this.controls.target.y,
      this.controls.target.z
    );
    if (geo) {
      this.lastCameraGeoLabel = `Earth ${formatGeodeticCoord(geo.geodetic.latDeg, geo.geodetic.lonDeg)} · Local Voxel`;
    } else {
      this.lastCameraGeoLabel = 'Legacy Local Valley';
    }
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private performRaycast(clientX: number, clientY: number): {
    inhabitantId?: string;
    blockHit?: { x: number; y: number; z: number; nx: number; ny: number; nz: number };
  } {
    this.updatePointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. Check inhabitant hit proxies first (dedicated layer 1)
    this.raycaster.layers.set(1);
    const agentHits = this.raycaster.intersectObjects(this.hitProxyList, false);
    this.raycaster.layers.set(0);

    if (agentHits.length > 0) {
      const id = agentHits[0].object.userData.inhabitantId as string | undefined;
      if (id) {
        const living =
          this.engine.spatialIndex.getAgentById(id) ??
          this.engine.inhabitants.find((a) => a.id === id);
        if (living && living.alive) return { inhabitantId: id };
      }
    }

    // 1b. Check mid-range GPU-instanced humanoid proxies for seamless selection at any distance
    if (this.inhabitantBodyInstanced.count > 0) {
      const instHits = this.raycaster.intersectObject(this.inhabitantBodyInstanced, false);
      if (instHits.length > 0 && typeof instHits[0].instanceId === 'number') {
        const id = this.instancedAgentIds[instHits[0].instanceId];
        if (id) {
          const living = this.engine.spatialIndex.getAgentById(id);
          if (living && living.alive) return { inhabitantId: id };
        }
      }
    }

    // 2. Raycast solid voxel chunk meshes
    const terrainHits = this.raycaster.intersectObjects(this.chunkSolidList, false);
    if (terrainHits.length > 0) {
      const hit = terrainHits[0];
      const n = hit.face?.normal ?? new THREE.Vector3(0, 1, 0);
      const bx = Math.floor(hit.point.x - n.x * 0.02);
      const by = Math.floor(hit.point.y - n.y * 0.02);
      const bz = Math.floor(hit.point.z - n.z * 0.02);
      return {
        blockHit: {
          x: bx,
          y: by,
          z: bz,
          nx: Math.round(n.x),
          ny: Math.round(n.y),
          nz: Math.round(n.z),
        },
      };
    }

    return {};
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;
    if (this.cameraMode === 'freefly') {
      this.isDraggingFreeLook = true;
      this.lastLookPointer.x = e.clientX;
      this.lastLookPointer.y = e.clientY;
    }
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (this.cameraMode === 'freefly' && (this.isDraggingFreeLook || this.freeFlyLookActive)) {
      const dx = this.isDraggingFreeLook ? e.clientX - this.lastLookPointer.x : e.movementX;
      const dy = this.isDraggingFreeLook ? e.clientY - this.lastLookPointer.y : e.movementY;
      this.lastLookPointer.x = e.clientX;
      this.lastLookPointer.y = e.clientY;
      this.flyYaw -= dx * 0.0036;
      this.flyPitch = THREE.MathUtils.clamp(this.flyPitch - dy * 0.0036, -1.44, 1.44);
      this.applyFreeFlyOrientation();
      this.hoverOutline.visible = false;
      return;
    }

    if (this.cameraMode === 'overview' || this.isOrbitalMode()) {
      this.hoverOutline.visible = false;
      return;
    }

    const now = performance.now();
    if (now - this.lastHoverTime < 45) return;
    this.lastHoverTime = now;

    const hit = this.performRaycast(e.clientX, e.clientY);
    if (hit.blockHit) {
      const b = hit.blockHit;
      this.hoverOutline.position.set(b.x + 0.5, b.y + 0.5, b.z + 0.5);
      this.hoverOutline.visible = true;
    } else {
      this.hoverOutline.visible = false;
    }
  };

  private handlePointerUp = (e: PointerEvent) => {
    if (this.cameraMode === 'freefly') {
      this.isDraggingFreeLook = false;
    }
    if (e.button !== 0 || this.cameraMode === 'overview' || this.isOrbitalMode()) return;
    // Ignore drag gestures (camera rotation/panning)
    const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (dist > 7) return;

    const hit = this.performRaycast(e.clientX, e.clientY);

    if (hit.inhabitantId) {
      this.selectedInhabitantId = hit.inhabitantId;
      this.callbacks.onSelectInhabitant(hit.inhabitantId);
      this.callbacks.onSelectBlock(null);
      return;
    }

    if (!hit.blockHit) return;
    const b = hit.blockHit;
    const mat = this.engine.world.getVoxel(b.x, b.y, b.z);
    const wVol = this.engine.world.getWaterLevel(b.x, b.y, b.z);
    this.selectedInhabitantId = null;
    this.followSelected = false;
    this.callbacks.onSelectInhabitant(null);
    this.callbacks.onSelectBlock({ x: b.x, y: b.y, z: b.z, materialId: mat, waterLevel: wVol });
  };

  private handleContextMenu = (e: MouseEvent) => {
    if (this.cameraMode === 'freefly') {
      e.preventDefault();
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'Escape' && this.freeFlyLookActive) {
      this.setFreeFlyLookActive(false);
    }
    this.keysPressed.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keysPressed.delete(e.code);
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLost?.();
  };

  private handleContextRestored = () => {
    if (this.disposed) return;
    this.contextLost = false;
    try {
      this.rebuildAllVisuals();
      this.applyQualityTier();
    } catch {
      // Will retry gracefully on next tick
    }
    this.callbacks.onContextRestored?.();
  };

  private handleViewportChange = () => {
    this.handleResize();
    window.setTimeout(() => {
      if (!this.disposed) this.handleResize();
    }, 120);
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('contextmenu', this.handleContextMenu);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('orientationchange', this.handleViewportChange);
    document.addEventListener('fullscreenchange', this.handleViewportChange);
    document.addEventListener('webkitfullscreenchange', this.handleViewportChange);
    screen.orientation?.addEventListener?.('change', this.handleViewportChange);
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      if (this.contextLost) {
        this.frameId = window.setTimeout(tick, 250);
        return;
      }

      const now = performance.now();
      const frameDeltaMs = Math.max(0.5, now - this.lastFrameMs);
      const wallDt = Math.min(30, frameDeltaMs / 1000);
      const realDt = Math.min(0.1, frameDeltaMs / 1000);
      this.lastFrameMs = now;

      this.frameTimesMs.push(frameDeltaMs);
      if (this.frameTimesMs.length > 180) {
        this.frameTimesMs.shift();
      }

      try {
        // 1. Advance fixed-timestep simulation using truthful wall-clock delta (bounded catch-up preserves time)
        this.engine.advanceFrame(wallDt);
        // 1b. Smoothly step active live Grand Civilization Games broadcast & non-strobing UFO arrival cinematics
        this.engine.stepSpectatorVisuals(realDt);

        // 2. Sync active visual stage
        const qCfg = this.engine.perf.getActiveConfig();
        if (this.isOrbitalMode()) {
          this.updateCameraControls(realDt);
          this.updatePlanetaryStage();
        } else {
          const maxBuilds =
            this.isSoftwareGl || this.isMobileDevice
              ? Math.min(2, qCfg.maxVoxelChunkBuildsPerFrame)
              : qCfg.maxVoxelChunkBuildsPerFrame;
          this.syncDirtyChunks(maxBuilds);
          this.syncBlueprintVisuals();
          this.syncTerritoryOverlays();
          this.syncDynamicObjects();
          this.syncWorldEcosystemVisuals(realDt);
          this.syncInhabitantRigs(realDt);

          // 3. Animate water shader, sky, lighting, clouds, and decoupled camera controls
          this.waterUniforms.uTime.value += realDt * (this.engine.paused ? 0.25 : 1.0);
          this.updateAtmosphereAndLighting(realDt);
          this.updateCameraControls(realDt);
        }

        // 4. Render frame & profile draw cost
        const tDraw0 = performance.now();
        this.renderer.render(this.scene, this.camera);
        this.engine.perf.recordTiming('renderDrawMs', performance.now() - tDraw0);

        // 4b. Project clan markers at ~15Hz while Strategic Overview or Earth Orbit is active
        if ((this.cameraMode === 'overview' || this.cameraMode === 'orbital_earth') && now - this.lastOverviewEmitMs >= 66) {
          this.lastOverviewEmitMs = now;
          this.emitOverviewMarkers();
        }

        // 5. Measure FPS, run Auto Adaptive Quality check, & emit honest render telemetry
        this.fpsFrames++;
        if (now - this.lastFpsMs >= 500) {
          const fps = Math.round((this.fpsFrames * 1000) / (now - this.lastFpsMs));
          this.lastFpsValue = fps;
          const telemetrySnap = this.getRenderTelemetry();
          if (!this.isSoftwareGl && this.engine.perf.evaluateAdaptiveQuality(telemetrySnap.frameTimeMsP95, now)) {
            this.applyQualityTier();
          }
          this.callbacks.onFpsUpdate(fps);
          this.callbacks.onTelemetryUpdate?.(telemetrySnap);
          this.fpsFrames = 0;
          this.lastFpsMs = now;
        }
      } catch (err) {
        if (now - this.lastTickErrorMs > 5000) {
          this.lastTickErrorMs = now;
          const msg = err instanceof Error ? err.message : String(err);
          this.engine.errors.push(`Frame loop recovered: ${msg}`);
          if (this.engine.errors.length > 24) this.engine.errors.shift();
          console.error('[MICROVERSE MK2] Frame loop error (recovered):', err);
        }
      }

      // 6. Schedule next frame cleanly (software WebGL fence-paced vs hardware rAF)
      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    tick();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    if (this.deferredGeoTimer !== null) {
      clearTimeout(this.deferredGeoTimer);
      this.deferredGeoTimer = null;
    }
    this.unsubGeoStore?.();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('contextmenu', this.handleContextMenu);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('orientationchange', this.handleViewportChange);
    document.removeEventListener('fullscreenchange', this.handleViewportChange);
    document.removeEventListener('webkitfullscreenchange', this.handleViewportChange);
    screen.orientation?.removeEventListener?.('change', this.handleViewportChange);

    for (const pair of this.chunkMeshes.values()) {
      pair.solid?.geometry.dispose();
      pair.water?.geometry.dispose();
    }
    for (const rig of this.inhabitantRigs.values()) {
      rig.dispose();
    }

    this.earthRenderer.dispose();
    this.moonRenderer.dispose();
    this.starfieldPoints.geometry.dispose();
    (this.starfieldPoints.material as THREE.Material).dispose();
    for (const child of this.orbitalBeaconGroup.children) {
      const m = child as THREE.Mesh;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }

    this.terrainMaterial.dispose();
    this.waterMaterial.dispose();
    this.atlasTexture.dispose();
    this.dynamicBoxGeo.dispose();
    this.dynamicMat.dispose();
    (this.fishInstanced.material as THREE.Material).dispose();
    (this.fireInstanced.material as THREE.Material).dispose();
    (this.rainInstanced.material as THREE.Material).dispose();
    this.civPropsRenderer.dispose();
    this.gamesUfoRenderer.dispose();
    this.blueprintEdgeGeo.dispose();
    this.blueprintLineMat.dispose();
    this.cloudMesh.geometry.dispose();
    (this.cloudMesh.material as THREE.Material).dispose();
    for (const child of this.territoryGroup.children) {
      const m = child as THREE.Mesh;
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    this.hoverOutline.geometry.dispose();
    (this.hoverOutline.material as THREE.Material).dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
