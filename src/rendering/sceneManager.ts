import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SimulationEngine } from '../simulation/engine';
import { MaterialId, getMaterial } from '../simulation/materials';
import { createVoxelMaterials } from './textures';
import { buildChunkGeometry } from './chunkMesher';
import {
  InhabitantMeshRig,
  createInhabitantRig,
  updateInhabitantRig,
} from './inhabitantRenderer';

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
  onContextLost?: () => void;
}

interface ChunkMeshPair {
  solid?: THREE.Mesh;
  water?: THREE.Mesh;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3C = new THREE.Vector3();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();
const _dummy = new THREE.Object3D();

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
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

export class MicroverseSceneManager {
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

  // Dynamic rigid-body pooled instanced mesh
  private dynamicBoxGeo: THREE.BoxGeometry;
  private dynamicMat: THREE.MeshStandardMaterial;
  private dynamicInstanced: THREE.InstancedMesh;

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

  // Interactive hover & raycasting (Observer inspection only)
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private hoverOutline: THREE.LineSegments;
  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverTime = 0;

  // Player observer camera state
  public selectedInhabitantId: string | null = null;
  public followSelected = false;
  private cameraTargetOverride: THREE.Vector3 | null = null;
  private keysPressed = new Set<string>();

  // Loop & FPS tracking
  private frameId = 0;
  private disposed = false;
  private lastFrameMs = performance.now();
  private fpsFrames = 0;
  private lastFpsMs = performance.now();

  constructor(
    container: HTMLElement,
    engine: SimulationEngine,
    callbacks: SceneCallbacks
  ) {
    this.container = container;
    this.engine = engine;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    // Renderer configured per Three.js studio PBR & software-WebGL guard rules
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && engine.settings.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    container.appendChild(this.renderer.domElement);

    // Scene + Horizon Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#9ec7e6');
    this.fog = new THREE.FogExp2('#9ec7e6', 0.0115);
    this.scene.fog = this.fog;

    // Mandatory studio environment reflection map on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Camera
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(50, aspect, 0.25, 240);
    const campY = engine.world.getSurfaceY(0, 0);
    this.camera.position.set(16, campY + 15, 20);

    // Smooth OrbitControls (damping disabled on software WebGL per skill guideline)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 5;
    this.controls.maxDistance = 85;
    this.controls.target.set(0, campY + 1, 0);
    this.controls.update();

    // Cancel camera follow or scripted focus immediately if user takes manual control
    this.controls.addEventListener('start', () => {
      this.cameraTargetOverride = null;
      this.followSelected = false;
    });

    // 3-Point Outdoor Lighting Rig (Warm Sun Key + Cool Sky/Ground Hemisphere + Soft Rim Fill)
    this.hemiLight = new THREE.HemisphereLight('#b5dcf7', '#5a503f', 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff2d6', 2.05);
    this.sunLight.position.set(32, 48, 22);
    this.sunLight.castShadow = !this.isSoftwareGl && engine.settings.shadowsEnabled;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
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

    this.fillLight = new THREE.DirectionalLight('#8bb8df', 0.42);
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

    // Pooled InstancedMesh for active physical dynamic objects (falling blocks + resource drops)
    this.dynamicBoxGeo = new THREE.BoxGeometry(1, 1, 1);
    this.dynamicMat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.08 });
    this.dynamicInstanced = new THREE.InstancedMesh(this.dynamicBoxGeo, this.dynamicMat, 180);
    this.dynamicInstanced.count = 0;
    this.dynamicInstanced.frustumCulled = false;
    this.dynamicInstanced.castShadow = !this.isSoftwareGl && engine.settings.shadowsEnabled;
    this.scene.add(this.dynamicInstanced);

    // Subtle construction blueprint outline markers
    this.blueprintGroup = new THREE.Group();
    this.blueprintEdgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.98, 0.98, 0.98));
    this.blueprintLineMat = new THREE.LineBasicMaterial({
      color: '#e6b85c',
      transparent: true,
      opacity: 0.32,
    });
    this.scene.add(this.blueprintGroup);

    // Clan territory overlay group
    this.territoryGroup = new THREE.Group();
    this.scene.add(this.territoryGroup);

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
    this.scene.add(this.cloudMesh);

    // Block Hover Wireframe for Observer Inspection
    const hoverEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.02, 1.02, 1.02));
    this.hoverOutline = new THREE.LineSegments(
      hoverEdges,
      new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 })
    );
    this.hoverOutline.visible = false;
    this.scene.add(this.hoverOutline);

    // Build initial chunks & founding inhabitants
    this.rebuildAllVisuals();

    // Pre-warm shaders on hardware GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.startLoop();
  }

  public setEngine(engine: SimulationEngine): void {
    this.engine = engine;
    this.rebuildAllVisuals();
  }

  public applySettings(): void {
    const enableShadows = !this.isSoftwareGl && this.engine.settings.shadowsEnabled;
    this.renderer.shadowMap.enabled = enableShadows;
    this.sunLight.castShadow = enableShadows;
    this.dynamicInstanced.castShadow = enableShadows;
    for (const pair of this.chunkMeshes.values()) {
      if (pair.solid) {
        pair.solid.castShadow = enableShadows;
        pair.solid.receiveShadow = enableShadows;
      }
    }
  }

  public rebuildAllVisuals(): void {
    // Clear existing chunk meshes cleanly
    for (const pair of this.chunkMeshes.values()) {
      if (pair.solid) {
        this.scene.remove(pair.solid);
        pair.solid.geometry.dispose();
      }
      if (pair.water) {
        this.scene.remove(pair.water);
        pair.water.geometry.dispose();
      }
    }
    this.chunkMeshes.clear();
    this.chunkSolidList = [];

    // Rebuild inhabitant rigs
    for (const rig of this.inhabitantRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.inhabitantRigs.clear();
    this.hitProxyList = [];

    const enableShadows = !this.isSoftwareGl && this.engine.settings.shadowsEnabled;
    for (const agent of this.engine.inhabitants) {
      const rig = createInhabitantRig(agent, enableShadows);
      rig.root.position.set(agent.x, agent.y, agent.z);
      rig.bodyGroup.rotation.y = agent.yaw;
      this.scene.add(rig.root);
      this.inhabitantRigs.set(agent.id, rig);
      this.hitProxyList.push(rig.hitProxy);
    }

    // Mark all chunks dirty so they build immediately
    for (const chunk of this.engine.world.chunks.values()) {
      chunk.dirty = true;
    }
    this.syncDirtyChunks(64);
    this.lastBlueprintHash = '';
    this.lastTerritoryHash = '';
    this.syncBlueprintVisuals();
    this.syncTerritoryOverlays();
  }

  public setShowTerritories(show: boolean): void {
    this.showTerritories = show;
    this.territoryGroup.visible = show;
  }

  public focusOnWorldPoint(x: number, y: number, z: number): void {
    this.followSelected = false;
    this.cameraTargetOverride = new THREE.Vector3(x, y, z);
  }

  public focusOnInhabitant(id: string, follow = true): void {
    const agent = this.engine.inhabitants.find((a) => a.id === id);
    if (!agent) return;
    this.selectedInhabitantId = id;
    this.followSelected = follow && agent.alive;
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
    const sy = this.engine.world.getSurfaceY(0, 0);
    this.followSelected = false;
    this.cameraTargetOverride = new THREE.Vector3(0, sy + 1, 0);
  }

  private syncDirtyChunks(maxPerFrame = 4): void {
    // First remove unloaded chunk meshes
    for (const [key, pair] of this.chunkMeshes.entries()) {
      if (!this.engine.world.chunks.has(key)) {
        if (pair.solid) {
          this.scene.remove(pair.solid);
          pair.solid.geometry.dispose();
        }
        if (pair.water) {
          this.scene.remove(pair.water);
          pair.water.geometry.dispose();
        }
        this.chunkMeshes.delete(key);
      }
    }

    const enableShadows = !this.isSoftwareGl && this.engine.settings.shadowsEnabled;
    let built = 0;

    for (const [key, chunk] of this.engine.world.chunks.entries()) {
      if (!chunk.dirty) continue;
      if (built >= maxPerFrame) break;

      const prev = this.chunkMeshes.get(key);
      if (prev) {
        if (prev.solid) {
          this.scene.remove(prev.solid);
          prev.solid.geometry.dispose();
        }
        if (prev.water) {
          this.scene.remove(prev.water);
          prev.water.geometry.dispose();
        }
      }

      const geos = buildChunkGeometry(this.engine.world, chunk);
      const pair: ChunkMeshPair = {};

      if (geos.solid) {
        const mesh = new THREE.Mesh(geos.solid, this.terrainMaterial);
        mesh.castShadow = enableShadows;
        mesh.receiveShadow = enableShadows;
        mesh.userData.chunkKey = key;
        this.scene.add(mesh);
        pair.solid = mesh;
      }

      if (geos.water) {
        const wMesh = new THREE.Mesh(geos.water, this.waterMaterial);
        wMesh.renderOrder = 2;
        wMesh.userData.isWater = true;
        this.scene.add(wMesh);
        pair.water = wMesh;
      }

      this.chunkMeshes.set(key, pair);
      chunk.dirty = false;
      built++;
    }

    if (built > 0) {
      this.chunkSolidList = [];
      for (const pair of this.chunkMeshes.values()) {
        if (pair.solid) this.chunkSolidList.push(pair.solid);
      }
    }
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
    this.territoryGroup.visible = this.showTerritories;
    if (!this.showTerritories) return;

    const clans = this.engine.society.clans;
    const hash = clans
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
      const ringGeo = new THREE.RingGeometry(r - 0.42, r, 48);
      const ringMat = new THREE.MeshBasicMaterial({
        color: clan.primaryHex,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(clan.territoryCenter.x, sy + 0.25, clan.territoryCenter.z);
      this.territoryGroup.add(ring);
    }
  }

  private syncInhabitantRigs(dt: number): void {
    const enableShadows = !this.isSoftwareGl && this.engine.settings.shadowsEnabled;
    let addedNew = false;

    for (const agent of this.engine.inhabitants) {
      let rig = this.inhabitantRigs.get(agent.id);
      if (!rig && agent.alive) {
        rig = createInhabitantRig(agent, enableShadows);
        rig.root.position.set(agent.x, agent.y, agent.z);
        rig.bodyGroup.rotation.y = agent.yaw;
        this.scene.add(rig.root);
        this.inhabitantRigs.set(agent.id, rig);
        this.hitProxyList.push(rig.hitProxy);
        addedNew = true;
      }
      if (rig) {
        updateInhabitantRig(rig, agent, agent.id === this.selectedInhabitantId, dt);
      }
    }

    if (addedNew) {
      this.hitProxyList = Array.from(this.inhabitantRigs.values()).map((r) => r.hitProxy);
    }
  }

  private syncDynamicObjects(): void {
    const objs = this.engine.world.dynamicObjects;
    const count = Math.min(objs.length, 180);
    this.dynamicInstanced.count = count;

    for (let i = 0; i < count; i++) {
      const o = objs[i];
      const scale = o.isFallingBlock ? 0.96 : 0.34;
      _dummy.position.set(o.x, o.y, o.z);
      _dummy.rotation.set(0, o.isFallingBlock ? 0 : o.ageSec * 1.4, 0);
      _dummy.scale.setScalar(scale);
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
  }

  private updateAtmosphereAndLighting(dt: number): void {
    const h = this.engine.timeOfDay; // 0..24
    // Sun angle: 6:00 sunrise (0), 12:00 zenith (PI/2), 18:00 sunset (PI)
    const sunAngle = ((h - 6) / 24) * Math.PI * 2;
    const sunElev = Math.sin(sunAngle);
    const sunAzim = Math.cos(sunAngle);

    const target = this.controls.target;
    const sunDist = 62;
    this.sunLight.position.set(
      target.x + sunAzim * sunDist,
      target.y + Math.max(8, Math.abs(sunElev) * sunDist),
      target.z + 24
    );
    this.sunLight.target.position.copy(target);
    this.sunLight.target.updateMatrixWorld();

    // Visible celestial disc position
    this.sunDisc.position.set(
      target.x + sunAzim * 130,
      target.y + Math.max(-15, sunElev * 120),
      target.z + 48
    );

    const dayFactor = THREE.MathUtils.clamp((sunElev + 0.12) / 0.55, 0, 1);
    const duskFactor = THREE.MathUtils.clamp(1 - Math.abs(sunElev - 0.06) / 0.28, 0, 1);

    // Blend sky color: Night deep indigo -> Dawn/Dusk warm apricot-slate -> Crisp Earth daylight blue
    const nightSky = _colorA.set('#141c2c');
    const daySky = _colorB.set('#93c2e6');
    const skyColor = nightSky.clone().lerp(daySky, dayFactor);
    if (duskFactor > 0.05) {
      skyColor.lerp(new THREE.Color('#d98c5f'), duskFactor * 0.48);
    }

    (this.scene.background as THREE.Color).copy(skyColor);
    this.fog.color.copy(skyColor);

    // Sun light warmth & intensity (moonlit soft glow at night so world remains inspectable)
    this.sunLight.intensity = 0.45 + dayFactor * 1.75;
    this.sunLight.color.set('#a8c5eb').lerp(new THREE.Color('#fff1d4'), dayFactor);
    if (duskFactor > 0.1) {
      this.sunLight.color.lerp(new THREE.Color('#ffad6b'), duskFactor * 0.55);
    }

    this.hemiLight.intensity = 0.36 + dayFactor * 0.46;
    this.hemiLight.color.copy(skyColor);
    this.hemiLight.groundColor.set('#28241e').lerp(new THREE.Color('#6b5e4a'), dayFactor);

    (this.sunDisc.material as THREE.MeshBasicMaterial).color.set(
      sunElev >= 0 ? '#fff4c9' : '#c6d8f2'
    );

    // Drift procedural clouds gently
    for (let i = 0; i < this.cloudOffsets.length; i++) {
      const c = this.cloudOffsets[i];
      c.x += c.speed * dt;
      if (c.x > target.x + 95) c.x = target.x - 95;
      _dummy.position.set(c.x, c.y, c.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(c.sx, 1.35, c.sz);
      _dummy.updateMatrix();
      this.cloudMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  private updateCameraControls(dt: number): void {
    // WASD / Arrow keyboard panning relative to camera facing direction
    const panSpeed = 18 * this.engine.settings.cameraPanSpeed * dt;
    if (
      this.keysPressed.has('KeyW') ||
      this.keysPressed.has('ArrowUp') ||
      this.keysPressed.has('KeyS') ||
      this.keysPressed.has('ArrowDown') ||
      this.keysPressed.has('KeyA') ||
      this.keysPressed.has('ArrowLeft') ||
      this.keysPressed.has('KeyD') ||
      this.keysPressed.has('ArrowRight')
    ) {
      this.followSelected = false;
      this.cameraTargetOverride = null;

      this.camera.getWorldDirection(_vec3A);
      _vec3A.y = 0;
      if (_vec3A.lengthSq() > 0.0001) _vec3A.normalize();
      _vec3B.crossVectors(_vec3A, THREE.Object3D.DEFAULT_UP).normalize();
      _vec3C.set(0, 0, 0);

      if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) _vec3C.add(_vec3A);
      if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) _vec3C.sub(_vec3A);
      if (this.keysPressed.has('KeyD') || this.keysPressed.has('ArrowRight')) _vec3C.add(_vec3B);
      if (this.keysPressed.has('KeyA') || this.keysPressed.has('ArrowLeft')) _vec3C.sub(_vec3B);

      if (_vec3C.lengthSq() > 0) {
        _vec3C.normalize().multiplyScalar(panSpeed);
        this.camera.position.add(_vec3C);
        this.controls.target.add(_vec3C);
      }
    }

    // Smooth camera follow if tracking selected inhabitant
    if (this.followSelected && this.selectedInhabitantId) {
      const agent = this.engine.inhabitants.find((a) => a.id === this.selectedInhabitantId);
      if (agent) {
        const damp = 1 - Math.exp(-5.5 * dt);
        _vec3A.set(agent.x, agent.y + 1.0, agent.z);
        _vec3B.subVectors(_vec3A, this.controls.target).multiplyScalar(damp);
        this.controls.target.add(_vec3B);
        this.camera.position.add(_vec3B);
      }
    } else if (this.cameraTargetOverride) {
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

    this.controls.update();
    this.engine.setCameraFocus(this.controls.target.x, this.controls.target.z);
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
        const living = this.engine.inhabitants.find((a) => a.id === id && a.alive);
        if (living) return { inhabitantId: id };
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
  };

  private handlePointerMove = (e: PointerEvent) => {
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
    if (e.button !== 0) return;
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

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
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
    this.callbacks.onContextLost?.();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('resize', this.handleResize);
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

      const now = performance.now();
      const realDt = Math.min(0.1, (now - this.lastFrameMs) / 1000);
      this.lastFrameMs = now;

      // 1. Advance fixed-timestep simulation
      this.engine.advanceFrame(realDt);

      // 2. Sync dirty voxel chunks, blueprint frames, territories, dynamic objects, and inhabitant rigs
      this.syncDirtyChunks(this.isSoftwareGl ? 3 : 5);
      this.syncBlueprintVisuals();
      this.syncTerritoryOverlays();
      this.syncDynamicObjects();
      this.syncInhabitantRigs(realDt);

      // 3. Animate water shader, sky, lighting, clouds, and camera
      this.waterUniforms.uTime.value += realDt * (this.engine.paused ? 0.25 : 1.0);
      this.updateAtmosphereAndLighting(realDt);
      this.updateCameraControls(realDt);

      // 4. Render frame
      this.renderer.render(this.scene, this.camera);

      // 5. Measure FPS
      this.fpsFrames++;
      if (now - this.lastFpsMs >= 500) {
        const fps = Math.round((this.fpsFrames * 1000) / (now - this.lastFpsMs));
        this.callbacks.onFpsUpdate(fps);
        this.fpsFrames = 0;
        this.lastFpsMs = now;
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

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.handleResize);

    for (const pair of this.chunkMeshes.values()) {
      pair.solid?.geometry.dispose();
      pair.water?.geometry.dispose();
    }
    for (const rig of this.inhabitantRigs.values()) {
      rig.dispose();
    }

    this.terrainMaterial.dispose();
    this.waterMaterial.dispose();
    this.atlasTexture.dispose();
    this.dynamicBoxGeo.dispose();
    this.dynamicMat.dispose();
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
