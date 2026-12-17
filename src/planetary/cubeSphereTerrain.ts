/**
 * Full Spherical Multiresolution Cube-Sphere Quadtree Terrain for Earth & Moon.
 *
 * Architecture:
 * - 6 cube faces (+X, -X, +Y, -Y, +Z, -Z) projected to unit sphere via tangential spherified cube
 *   mapping: eliminates pole pinching and ±180° antimeridian seams completely.
 * - Permanent Level-0 global root tiles (6 faces) remain resident at all times so planetary
 *   silhouettes never vanish.
 * - Crack/seam prevention: exact shared border sampling on unit sphere + downward radial skirts
 *   along all 4 edges of every tile.
 * - Floating-origin precision: each tile's vertex positions are stored relative to that tile's
 *   double-precision ECEF center, and mesh.position is updated relative to FloatingOrigin every frame.
 * - Adaptive LOD (screen-space angular error), horizon culling, frustum culling, bounded LRU cache,
 *   and per-frame tile build budget with cancellation of stale requests.
 * - Authoritative physical elevation comes from planetaryGeoStore (1:1000 canonical meters);
 *   raking surface normals use visual relief weighting without distorting canonical vertex radii.
 */

import * as THREE from 'three';
import {
  BODY_SPECS,
  CelestialBodyId,
  FloatingOrigin,
  Vec3d,
  ecefToGeodetic,
} from './scaleAndCoords';
import { PlanetaryGeoDataStore, planetaryGeoStore } from './geoDataStore';

export type CubeFaceId = 0 | 1 | 2 | 3 | 4 | 5; // +X, -X, +Y, -Y, +Z, -Z

export interface CubeSphereLodConfig {
  /** Maximum quadtree subdivision depth (0..6) */
  maxLod: number;
  /** Grid segments per tile edge (e.g., 14 or 16) */
  segments: number;
  /** Split threshold: tileArcM / distToCameraM > splitRatio triggers subdivision */
  splitRatio: number;
  /** Maximum cached tiles per planetary body (LRU bounded) */
  maxCachedTiles: number;
  /** Maximum new tiles built per frame to prevent frame spikes */
  maxBuildsPerFrame: number;
}

export interface CubeSphereTelemetry {
  body: CelestialBodyId;
  visibleTiles: number;
  cachedTiles: number;
  maxCachedTiles: number;
  cacheHits: number;
  cacheMisses: number;
  cacheEvictions: number;
  builtThisFrame: number;
  pendingSplits: number;
  lodDistribution: Record<number, number>;
  lastUpdateMs: number;
}

interface TileRecord {
  key: string;
  face: CubeFaceId;
  level: number;
  tx: number;
  ty: number;
  /** Tile center in body-centered double-precision ECEF canonical meters */
  centerEcef: Vec3d;
  /** Outward unit direction at tile center */
  centerDir: Vec3d;
  /** Bounding sphere radius in canonical meters */
  boundingRadiusM: number;
  /** Approximate arc length across tile in canonical meters */
  arcSizeM: number;
  mesh: THREE.Mesh;
  lastUsedFrame: number;
  pinned: boolean;
}

const _frustum = new THREE.Frustum();
const _projScreenMat = new THREE.Matrix4();
const _sphere = new THREE.Sphere();
const _tmpVec = new THREE.Vector3();

/**
 * Maps a cube face (0..5) and normalized face UV (u, v in [-1, +1]) onto a unit sphere direction
 * using tangential equal-area-style warping (tan(u * PI/4)) to minimize distortion at cube corners.
 */
export function cubeFaceUvToUnitSphere(face: CubeFaceId, u: number, v: number): Vec3d {
  const tu = Math.tan(u * (Math.PI * 0.25));
  const tv = Math.tan(v * (Math.PI * 0.25));
  let x = 0;
  let y = 0;
  let z = 0;
  switch (face) {
    case 0: // +X
      x = 1;
      y = tv;
      z = -tu;
      break;
    case 1: // -X
      x = -1;
      y = tv;
      z = tu;
      break;
    case 2: // +Y (North Pole)
      x = tu;
      y = 1;
      z = tv;
      break;
    case 3: // -Y (South Pole)
      x = tu;
      y = -1;
      z = -tv;
      break;
    case 4: // +Z
      x = tu;
      y = tv;
      z = 1;
      break;
    case 5: // -Z
      x = -tu;
      y = tv;
      z = -1;
      break;
  }
  const invLen = 1 / Math.hypot(x, y, z);
  return { x: x * invLen, y: y * invLen, z: z * invLen };
}

export function tileKey(face: CubeFaceId, level: number, tx: number, ty: number): string {
  return `${face}:${level}:${tx}:${ty}`;
}

export class CubeSpherePlanetRenderer {
  public readonly body: CelestialBodyId;
  public readonly group: THREE.Group;
  private readonly geoStore: PlanetaryGeoDataStore;
  private readonly surfaceMaterial: THREE.MeshStandardMaterial;
  private readonly oceanMesh: THREE.Mesh | null;
  private readonly atmosphereMesh: THREE.Mesh | null;

  private config: CubeSphereLodConfig;
  private cache: Map<string, TileRecord> = new Map();
  private frameCounter = 0;
  private bodyCenterEcef: Vec3d = { x: 0, y: 0, z: 0 };

  // Telemetry
  private cacheHits = 0;
  private cacheMisses = 0;
  private cacheEvictions = 0;
  private visibleTiles = 0;
  private builtThisFrame = 0;
  private pendingSplits = 0;
  private lodDistribution: Record<number, number> = {};
  private lastUpdateMs = 0;

  constructor(
    body: CelestialBodyId,
    config: Partial<CubeSphereLodConfig> = {},
    geoStore: PlanetaryGeoDataStore = planetaryGeoStore
  ) {
    this.body = body;
    this.geoStore = geoStore;
    this.config = {
      maxLod: body === 'earth' ? 4 : 3,
      segments: 16,
      splitRatio: 0.72,
      maxCachedTiles: body === 'earth' ? 128 : 64,
      maxBuildsPerFrame: 4,
      ...config,
    };

    this.group = new THREE.Group();
    this.group.name = `CubeSphere_${body}`;

    this.surfaceMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: body === 'earth' ? 0.86 : 0.96,
      metalness: 0.02,
      flatShading: false,
    });

    const spec = BODY_SPECS[body];

    if (body === 'earth') {
      // Lightweight Ocean Sphere at exact mean sea level (R = 6,371 m canonical 1:1000)
      const oceanGeo = new THREE.SphereGeometry(spec.meanRadiusM - 0.04, 64, 48);
      const oceanMat = new THREE.MeshStandardMaterial({
        color: '#114574',
        roughness: 0.34,
        metalness: 0.12,
      });
      this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
      this.oceanMesh.name = 'EarthOceanSphere';
      this.group.add(this.oceanMesh);

      // Subtle Atmospheric Rim Shell (strictly Earth — Moon is airless!)
      const atmoGeo = new THREE.SphereGeometry(spec.meanRadiusM * 1.018, 48, 36);
      const atmoMat = new THREE.MeshBasicMaterial({
        color: '#6bb4f2',
        transparent: true,
        opacity: 0.14,
        side: THREE.BackSide,
        depthWrite: false,
      });
      this.atmosphereMesh = new THREE.Mesh(atmoGeo, atmoMat);
      this.atmosphereMesh.name = 'EarthAtmosphereShell';
      this.group.add(this.atmosphereMesh);
    } else {
      this.oceanMesh = null;
      this.atmosphereMesh = null;
    }

    // Always pre-build the 6 permanent Level-0 root tiles so global planetary silhouette is immediately available
    for (let f = 0; f < 6; f++) {
      const rec = this.buildTile(f as CubeFaceId, 0, 0, 0, true);
      this.cache.set(rec.key, rec);
      this.group.add(rec.mesh);
    }
  }

  public setConfig(next: Partial<CubeSphereLodConfig>): void {
    this.config = { ...this.config, ...next };
    this.evictExcessTiles();
  }

  public setBodyCenterEcef(center: Vec3d): void {
    this.bodyCenterEcef.x = center.x;
    this.bodyCenterEcef.y = center.y;
    this.bodyCenterEcef.z = center.z;
  }

  public getBodyCenterEcef(): Vec3d {
    return { ...this.bodyCenterEcef };
  }

  /** Rebuilds cached tiles when higher-resolution planetary data finishes loading. */
  public invalidateAllTiles(): void {
    for (const rec of this.cache.values()) {
      this.group.remove(rec.mesh);
      rec.mesh.geometry.dispose();
    }
    this.cache.clear();
    for (let f = 0; f < 6; f++) {
      const rec = this.buildTile(f as CubeFaceId, 0, 0, 0, true);
      this.cache.set(rec.key, rec);
      this.group.add(rec.mesh);
    }
  }

  /**
   * Builds a single Cube-Sphere tile with shared unit-sphere borders + radial skirts
   * so adjacent tiles at different LOD levels have zero cracks/seams.
   * All vertex positions are centered around the tile's double-precision ECEF center.
   */
  public buildTile(
    face: CubeFaceId,
    level: number,
    tx: number,
    ty: number,
    pinned = false
  ): TileRecord {
    const spec = BODY_SPECS[this.body];
    const N = this.config.segments;
    const tilesPerSide = 1 << level;
    const step = 2 / tilesPerSide;
    const u0 = -1 + tx * step;
    const v0 = -1 + ty * step;

    // Tile center in double-precision body-centered ECEF
    const centerDir = cubeFaceUvToUnitSphere(face, u0 + step * 0.5, v0 + step * 0.5);
    const centerGeo = ecefToGeodetic(
      {
        x: centerDir.x * spec.meanRadiusM,
        y: centerDir.y * spec.meanRadiusM,
        z: centerDir.z * spec.meanRadiusM,
      },
      this.body
    );
    const centerH = this.geoStore.samplePhysicalSurfaceHeightCanonicalM(
      centerGeo.latDeg,
      centerGeo.lonDeg,
      this.body
    );
    const centerRadius = spec.meanRadiusM + centerH;
    const centerEcef: Vec3d = {
      x: centerDir.x * centerRadius,
      y: centerDir.y * centerRadius,
      z: centerDir.z * centerRadius,
    };

    const arcSizeM = (Math.PI * 0.5 * spec.meanRadiusM) / tilesPerSide;
    const skirtDepthM = Math.max(0.8, arcSizeM * 0.032);

    const gridVerts = (N + 1) * (N + 1);
    const skirtVerts = (N + 1) * 4;
    const totalVerts = gridVerts + skirtVerts;

    const positions = new Float32Array(totalVerts * 3);
    const normals = new Float32Array(totalVerts * 3);
    const colors = new Float32Array(totalVerts * 3);

    // Store raw surface radial directions & elevations for normal/skirt computation
    const dirsX = new Float64Array(gridVerts);
    const dirsY = new Float64Array(gridVerts);
    const dirsZ = new Float64Array(gridVerts);
    const radii = new Float64Array(gridVerts);

    let maxDistSq = 0;

    for (let iy = 0; iy <= N; iy++) {
      const v = v0 + (iy / N) * step;
      for (let ix = 0; ix <= N; ix++) {
        const u = u0 + (ix / N) * step;
        const vi = iy * (N + 1) + ix;

        const dir = cubeFaceUvToUnitSphere(face, u, v);
        const geo = ecefToGeodetic(
          {
            x: dir.x * spec.meanRadiusM,
            y: dir.y * spec.meanRadiusM,
            z: dir.z * spec.meanRadiusM,
          },
          this.body
        );

        // Authoritative physical elevation in canonical 1:1000 meters
        let elevCanonicalM = this.geoStore.samplePhysicalSurfaceHeightCanonicalM(
          geo.latDeg,
          geo.lonDeg,
          this.body
        );
        // Slightly recess ocean bathymetry beneath the ocean sphere so coastal shelves look crisp
        if (this.body === 'earth') {
          const eSample = this.geoStore.sampleEarth(geo.latDeg, geo.lonDeg, false);
          if (!eSample.isLand) {
            elevCanonicalM = -0.35;
          } else {
            elevCanonicalM = Math.max(0.12, elevCanonicalM);
          }
        }

        const r = spec.meanRadiusM + elevCanonicalM;
        dirsX[vi] = dir.x;
        dirsY[vi] = dir.y;
        dirsZ[vi] = dir.z;
        radii[vi] = r;

        // Float32-safe position relative to tile's double-precision center
        const rx = dir.x * r - centerEcef.x;
        const ry = dir.y * r - centerEcef.y;
        const rz = dir.z * r - centerEcef.z;

        const pOff = vi * 3;
        positions[pOff] = rx;
        positions[pOff + 1] = ry;
        positions[pOff + 2] = rz;

        const dSq = rx * rx + ry * ry + rz * rz;
        if (dSq > maxDistSq) maxDistSq = dSq;

        const rgb = this.geoStore.sampleVisualSurfaceRgb(geo.latDeg, geo.lonDeg, this.body);
        colors[pOff] = rgb[0];
        colors[pOff + 1] = rgb[1];
        colors[pOff + 2] = rgb[2];
      }
    }

    // Compute smooth shaded normals using finite differences along grid (subtle relief lighting without distorting radius!)
    const reliefNormalBoost = this.body === 'earth' ? 6.0 : 4.5;
    for (let iy = 0; iy <= N; iy++) {
      for (let ix = 0; ix <= N; ix++) {
        const vi = iy * (N + 1) + ix;
        const ix0 = Math.max(0, ix - 1);
        const ix1 = Math.min(N, ix + 1);
        const iy0 = Math.max(0, iy - 1);
        const iy1 = Math.min(N, iy + 1);

        const vL = iy * (N + 1) + ix0;
        const vR = iy * (N + 1) + ix1;
        const vD = iy0 * (N + 1) + ix;
        const vU = iy1 * (N + 1) + ix;

        // Tangents with slightly boosted elevation slope strictly for lighting normal relief
        const rMid = radii[vi];
        const drX = (radii[vR] - radii[vL]) * reliefNormalBoost;
        const drY = (radii[vU] - radii[vD]) * reliefNormalBoost;

        const txX = (dirsX[vR] - dirsX[vL]) * rMid + dirsX[vi] * drX;
        const txY = (dirsY[vR] - dirsY[vL]) * rMid + dirsY[vi] * drX;
        const txZ = (dirsZ[vR] - dirsZ[vL]) * rMid + dirsZ[vi] * drX;

        const tyX = (dirsX[vU] - dirsX[vD]) * rMid + dirsX[vi] * drY;
        const tyY = (dirsY[vU] - dirsY[vD]) * rMid + dirsY[vi] * drY;
        const tyZ = (dirsZ[vU] - dirsZ[vD]) * rMid + dirsZ[vi] * drY;

        let nx = txY * tyZ - txZ * tyY;
        let ny = txZ * tyX - txX * tyZ;
        let nz = txX * tyY - txY * tyX;

        // Ensure outward normal points along radial direction
        if (nx * dirsX[vi] + ny * dirsY[vi] + nz * dirsZ[vi] < 0) {
          nx = -nx;
          ny = -ny;
          nz = -nz;
        }
        const nLen = Math.hypot(nx, ny, nz);
        const pOff = vi * 3;
        if (nLen > 1e-8) {
          normals[pOff] = nx / nLen;
          normals[pOff + 1] = ny / nLen;
          normals[pOff + 2] = nz / nLen;
        } else {
          normals[pOff] = dirsX[vi];
          normals[pOff + 1] = dirsY[vi];
          normals[pOff + 2] = dirsZ[vi];
        }
      }
    }

    // Build indices for main grid (check winding against center outward normal)
    const p00 = 0;
    const p10 = 1;
    const p01 = N + 1;
    const e1x = positions[p10 * 3] - positions[p00 * 3];
    const e1y = positions[p10 * 3 + 1] - positions[p00 * 3 + 1];
    const e1z = positions[p10 * 3 + 2] - positions[p00 * 3 + 2];
    const e2x = positions[p01 * 3] - positions[p00 * 3];
    const e2y = positions[p01 * 3 + 1] - positions[p00 * 3 + 1];
    const e2z = positions[p01 * 3 + 2] - positions[p00 * 3 + 2];
    const crossDot =
      (e1y * e2z - e1z * e2y) * centerDir.x +
      (e1z * e2x - e1x * e2z) * centerDir.y +
      (e1x * e2y - e1y * e2x) * centerDir.z;
    const flipWinding = crossDot < 0;

    const gridTris = N * N * 2;
    const skirtTris = N * 4 * 2;
    const indices = new Uint32Array((gridTris + skirtTris) * 3);
    let idxPtr = 0;

    for (let iy = 0; iy < N; iy++) {
      for (let ix = 0; ix < N; ix++) {
        const a = iy * (N + 1) + ix;
        const b = a + 1;
        const c = a + (N + 1);
        const d = c + 1;
        if (!flipWinding) {
          indices[idxPtr++] = a;
          indices[idxPtr++] = b;
          indices[idxPtr++] = d;
          indices[idxPtr++] = a;
          indices[idxPtr++] = d;
          indices[idxPtr++] = c;
        } else {
          indices[idxPtr++] = a;
          indices[idxPtr++] = d;
          indices[idxPtr++] = b;
          indices[idxPtr++] = a;
          indices[idxPtr++] = c;
          indices[idxPtr++] = d;
        }
      }
    }

    // Build 4 geometric border skirts pointing radially inward to seal LOD cracks
    let skirtVertCursor = gridVerts;
    const addSkirtEdge = (edgeIndices: number[], reverse: boolean) => {
      const startSkirt = skirtVertCursor;
      for (let k = 0; k <= N; k++) {
        const src = edgeIndices[k];
        const dst = skirtVertCursor++;
        const sOff = src * 3;
        const dOff = dst * 3;
        positions[dOff] = positions[sOff] - dirsX[src] * skirtDepthM;
        positions[dOff + 1] = positions[sOff + 1] - dirsY[src] * skirtDepthM;
        positions[dOff + 2] = positions[sOff + 2] - dirsZ[src] * skirtDepthM;
        normals[dOff] = normals[sOff];
        normals[dOff + 1] = normals[sOff + 1];
        normals[dOff + 2] = normals[sOff + 2];
        colors[dOff] = colors[sOff];
        colors[dOff + 1] = colors[sOff + 1];
        colors[dOff + 2] = colors[sOff + 2];
      }
      for (let k = 0; k < N; k++) {
        const top0 = edgeIndices[k];
        const top1 = edgeIndices[k + 1];
        const bot0 = startSkirt + k;
        const bot1 = startSkirt + k + 1;
        const rev = flipWinding ? !reverse : reverse;
        if (!rev) {
          indices[idxPtr++] = top0;
          indices[idxPtr++] = bot0;
          indices[idxPtr++] = bot1;
          indices[idxPtr++] = top0;
          indices[idxPtr++] = bot1;
          indices[idxPtr++] = top1;
        } else {
          indices[idxPtr++] = top0;
          indices[idxPtr++] = bot1;
          indices[idxPtr++] = bot0;
          indices[idxPtr++] = top0;
          indices[idxPtr++] = top1;
          indices[idxPtr++] = bot1;
        }
      }
    };

    const bottomEdge: number[] = [];
    const topEdge: number[] = [];
    const leftEdge: number[] = [];
    const rightEdge: number[] = [];
    for (let k = 0; k <= N; k++) {
      bottomEdge.push(k);
      topEdge.push(N * (N + 1) + k);
      leftEdge.push(k * (N + 1));
      rightEdge.push(k * (N + 1) + N);
    }
    addSkirtEdge(bottomEdge, false);
    addSkirtEdge(topEdge, true);
    addSkirtEdge(leftEdge, true);
    addSkirtEdge(rightEdge, false);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingSphere();

    const mesh = new THREE.Mesh(geometry, this.surfaceMaterial);
    mesh.frustumCulled = false; // Managed explicitly via horizon + frustum culling in double precision
    mesh.visible = false;

    const key = tileKey(face, level, tx, ty);
    return {
      key,
      face,
      level,
      tx,
      ty,
      centerEcef,
      centerDir,
      boundingRadiusM: Math.sqrt(maxDistSq) + skirtDepthM,
      arcSizeM,
      mesh,
      lastUsedFrame: this.frameCounter,
      pinned,
    };
  }

  /**
   * Updates visible LOD quadtree tiles, applies horizon + frustum culling,
   * updates floating-origin positions, and enforces bounded LRU cache & build budget.
   */
  public update(
    cameraWorldEcef: Vec3d,
    camera: THREE.PerspectiveCamera,
    floatingOrigin: FloatingOrigin
  ): void {
    const t0 = performance.now();
    this.frameCounter++;
    this.builtThisFrame = 0;
    this.pendingSplits = 0;
    this.visibleTiles = 0;
    this.lodDistribution = {};

    // Update camera frustum in render space
    camera.updateMatrixWorld();
    _projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMat);

    // Position ocean & atmosphere shells relative to active FloatingOrigin
    const bodyRel = floatingOrigin.worldToRender(this.bodyCenterEcef);
    if (this.oceanMesh) {
      this.oceanMesh.position.set(bodyRel.x, bodyRel.y, bodyRel.z);
    }
    if (this.atmosphereMesh) {
      this.atmosphereMesh.position.set(bodyRel.x, bodyRel.y, bodyRel.z);
    }

    // Hide all cached meshes first; traversal re-enables only selected leaf tiles
    for (const rec of this.cache.values()) {
      rec.mesh.visible = false;
    }

    // Camera position in body-centered ECEF
    const camBodyX = cameraWorldEcef.x - this.bodyCenterEcef.x;
    const camBodyY = cameraWorldEcef.y - this.bodyCenterEcef.y;
    const camBodyZ = cameraWorldEcef.z - this.bodyCenterEcef.z;
    const camDistFromBodyCenter = Math.hypot(camBodyX, camBodyY, camBodyZ);
    const spec = BODY_SPECS[this.body];

    // Horizon angle cosine: points further around the sphere than horizon + tile angular radius are occluded
    const horizonCos =
      camDistFromBodyCenter > spec.meanRadiusM
        ? spec.meanRadiusM / camDistFromBodyCenter
        : -1;
    const camDirX = camDistFromBodyCenter > 1e-6 ? camBodyX / camDistFromBodyCenter : 0;
    const camDirY = camDistFromBodyCenter > 1e-6 ? camBodyY / camDistFromBodyCenter : 1;
    const camDirZ = camDistFromBodyCenter > 1e-6 ? camBodyZ / camDistFromBodyCenter : 0;

    const visit = (face: CubeFaceId, level: number, tx: number, ty: number) => {
      const key = tileKey(face, level, tx, ty);
      let rec = this.cache.get(key);
      if (rec) {
        this.cacheHits++;
        rec.lastUsedFrame = this.frameCounter;
      } else {
        this.cacheMisses++;
        if (this.builtThisFrame >= this.config.maxBuildsPerFrame) {
          this.pendingSplits++;
          return false;
        }
        rec = this.buildTile(face, level, tx, ty, level === 0);
        this.cache.set(key, rec);
        this.group.add(rec.mesh);
        this.builtThisFrame++;
      }

      // Horizon culling (skip level-0 so global silhouette always survives extreme angles)
      const tileHalfAngle = Math.min(Math.PI * 0.48, (rec.arcSizeM * 0.85) / spec.meanRadiusM);
      const dotToCam =
        rec.centerDir.x * camDirX + rec.centerDir.y * camDirY + rec.centerDir.z * camDirZ;
      const horizonThreshold = horizonCos - Math.sin(tileHalfAngle) - 0.12;
      if (level > 0 && dotToCam < horizonThreshold) {
        return true; // Validly culled behind horizon
      }

      // World-to-render position for bounding sphere frustum check
      const rx = bodyRel.x + rec.centerEcef.x;
      const ry = bodyRel.y + rec.centerEcef.y;
      const rz = bodyRel.z + rec.centerEcef.z;
      _tmpVec.set(rx, ry, rz);
      _sphere.set(_tmpVec, rec.boundingRadiusM);
      if (level > 0 && !_frustum.intersectsSphere(_sphere)) {
        return true; // Validly frustum-culled
      }

      // Screen-space angular size LOD split criterion
      const distToTile = Math.max(
        1,
        Math.hypot(
          camBodyX - rec.centerEcef.x,
          camBodyY - rec.centerEcef.y,
          camBodyZ - rec.centerEcef.z
        )
      );
      const angularRatio = rec.arcSizeM / distToTile;
      const shouldSplit =
        level < this.config.maxLod &&
        angularRatio > this.config.splitRatio &&
        camDistFromBodyCenter < spec.meanRadiusM * 18;

      if (shouldSplit) {
        const c0 = visit(face, level + 1, tx * 2, ty * 2);
        const c1 = visit(face, level + 1, tx * 2 + 1, ty * 2);
        const c2 = visit(face, level + 1, tx * 2, ty * 2 + 1);
        const c3 = visit(face, level + 1, tx * 2 + 1, ty * 2 + 1);
        if (c0 && c1 && c2 && c3) {
          return true;
        }
        // If any child was deferred by build budget, show this parent tile seamlessly until children finish!
      }

      rec.mesh.position.set(rx, ry, rz);
      rec.mesh.visible = true;
      this.visibleTiles++;
      this.lodDistribution[level] = (this.lodDistribution[level] ?? 0) + 1;
      return true;
    };

    for (let f = 0; f < 6; f++) {
      visit(f as CubeFaceId, 0, 0, 0);
    }

    this.evictExcessTiles();
    this.lastUpdateMs = performance.now() - t0;
  }

  private evictExcessTiles(): void {
    if (this.cache.size <= this.config.maxCachedTiles) return;
    const evictable: TileRecord[] = [];
    for (const rec of this.cache.values()) {
      if (!rec.pinned && !rec.mesh.visible) {
        evictable.push(rec);
      }
    }
    evictable.sort((a, b) => a.lastUsedFrame - b.lastUsedFrame);
    const excess = this.cache.size - this.config.maxCachedTiles;
    for (let i = 0; i < Math.min(excess, evictable.length); i++) {
      const rec = evictable[i];
      this.group.remove(rec.mesh);
      rec.mesh.geometry.dispose();
      this.cache.delete(rec.key);
      this.cacheEvictions++;
    }
  }

  public getTelemetry(): CubeSphereTelemetry {
    return {
      body: this.body,
      visibleTiles: this.visibleTiles,
      cachedTiles: this.cache.size,
      maxCachedTiles: this.config.maxCachedTiles,
      cacheHits: this.cacheHits,
      cacheMisses: this.cacheMisses,
      cacheEvictions: this.cacheEvictions,
      builtThisFrame: this.builtThisFrame,
      pendingSplits: this.pendingSplits,
      lodDistribution: { ...this.lodDistribution },
      lastUpdateMs: Number(this.lastUpdateMs.toFixed(2)),
    };
  }

  public dispose(): void {
    for (const rec of this.cache.values()) {
      this.group.remove(rec.mesh);
      rec.mesh.geometry.dispose();
    }
    this.cache.clear();
    this.surfaceMaterial.dispose();
    if (this.oceanMesh) {
      this.oceanMesh.geometry.dispose();
      (this.oceanMesh.material as THREE.Material).dispose();
    }
    if (this.atmosphereMesh) {
      this.atmosphereMesh.geometry.dispose();
      (this.atmosphereMesh.material as THREE.Material).dispose();
    }
  }
}
