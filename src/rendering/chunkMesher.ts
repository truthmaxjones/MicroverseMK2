import * as THREE from 'three';
import {
  MaterialId,
  getMaterial,
  isOpaqueMaterial,
  isSolidMaterial,
} from '../simulation/materials';
import {
  CHUNK_HEIGHT,
  CHUNK_SIZE,
  Chunk,
  MAX_WATER_VOLUME,
  VoxelWorld,
  chunkKey,
} from '../simulation/world';
import { getAtlasUVBounds } from './textures';

interface FaceDef {
  dir: [number, number, number];
  /** 4 vertices in CCW winding */
  corners: Array<[number, number, number]>;
  /** Directional ambient shade multiplier */
  shade: number;
  faceType: 'top' | 'bottom' | 'side';
}

const FACES: FaceDef[] = [
  // +Y Top
  {
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    shade: 1.0,
    faceType: 'top',
  },
  // -Y Bottom
  {
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    shade: 0.64,
    faceType: 'bottom',
  },
  // +X East
  {
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    shade: 0.86,
    faceType: 'side',
  },
  // -X West
  {
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    shade: 0.82,
    faceType: 'side',
  },
  // +Z South
  {
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    shade: 0.92,
    faceType: 'side',
  },
  // -Z North
  {
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    shade: 0.9,
    faceType: 'side',
  },
];

export interface ChunkGeometries {
  solid: THREE.BufferGeometry | null;
  water: THREE.BufferGeometry | null;
}

// ============================================================================
// PRECOMPUTED MATERIAL & ATLAS LOOKUP TABLES (eliminates hot-loop allocations)
// ============================================================================

const MAX_MAT_ID = 64;
const OPAQUE_FULL_CUBE = new Uint8Array(MAX_MAT_ID);
const SOLID_AO_TABLE = new Uint8Array(MAX_MAT_ID);
const UV_TOP = new Float32Array(MAX_MAT_ID * 4);
const UV_BOT = new Float32Array(MAX_MAT_ID * 4);
const UV_SIDE = new Float32Array(MAX_MAT_ID * 4);
let WATER_U0 = 0;
let WATER_V0 = 0;
let WATER_U1 = 1;
let WATER_V1 = 1;
let tablesInitialized = false;

function ensureLookupTables(): void {
  if (tablesInitialized) return;
  tablesInitialized = true;

  const wUv = getAtlasUVBounds(10);
  WATER_U0 = wUv.u0;
  WATER_V0 = wUv.v0;
  WATER_U1 = wUv.u1;
  WATER_V1 = wUv.v1;

  for (let id = 0; id < MAX_MAT_ID; id++) {
    const mat = id as MaterialId;
    SOLID_AO_TABLE[id] = isSolidMaterial(mat) ? 1 : 0;
    const isPlant =
      mat === MaterialId.BERRY_BUSH ||
      mat === MaterialId.WILD_PLANT ||
      mat === MaterialId.SAPLING;
    OPAQUE_FULL_CUBE[id] = isOpaqueMaterial(mat) && !isPlant ? 1 : 0;

    try {
      const def = getMaterial(mat);
      if (def?.visual) {
        const t = getAtlasUVBounds(def.visual.atlasIndexTop);
        const b = getAtlasUVBounds(def.visual.atlasIndexBottom);
        const s = getAtlasUVBounds(def.visual.atlasIndexSide);
        const o = id * 4;
        UV_TOP[o] = t.u0; UV_TOP[o + 1] = t.v0; UV_TOP[o + 2] = t.u1; UV_TOP[o + 3] = t.v1;
        UV_BOT[o] = b.u0; UV_BOT[o + 1] = b.v0; UV_BOT[o + 2] = b.u1; UV_BOT[o + 3] = b.v1;
        UV_SIDE[o] = s.u0; UV_SIDE[o + 1] = s.v0; UV_SIDE[o + 2] = s.u1; UV_SIDE[o + 3] = s.v1;
      }
    } catch {
      // Unused material ID slot
    }
  }
}

// ============================================================================
// REUSABLE SCRATCH TYPED ARRAYS (zero dynamic JS Array resizing per chunk)
// ============================================================================

const INITIAL_QUAD_CAP = 6144;

class QuadBufferBuilder {
  public pos: Float32Array;
  public norm: Float32Array;
  public uv: Float32Array;
  public col: Float32Array;
  public idx: Uint32Array;
  public vertCount = 0;
  public idxCount = 0;
  private quadCap: number;

  constructor(initialQuads = INITIAL_QUAD_CAP) {
    this.quadCap = initialQuads;
    this.pos = new Float32Array(initialQuads * 12);
    this.norm = new Float32Array(initialQuads * 12);
    this.uv = new Float32Array(initialQuads * 8);
    this.col = new Float32Array(initialQuads * 12);
    this.idx = new Uint32Array(initialQuads * 6);
  }

  public reset(): void {
    this.vertCount = 0;
    this.idxCount = 0;
  }

  private grow(): void {
    const nextCap = this.quadCap * 2;
    const growF32 = (src: Float32Array, stride: number) => {
      const dst = new Float32Array(nextCap * stride);
      dst.set(src);
      return dst;
    };
    this.pos = growF32(this.pos, 12);
    this.norm = growF32(this.norm, 12);
    this.uv = growF32(this.uv, 8);
    this.col = growF32(this.col, 12);
    const nextIdx = new Uint32Array(nextCap * 6);
    nextIdx.set(this.idx);
    this.idx = nextIdx;
    this.quadCap = nextCap;
  }

  public pushQuad(
    v0x: number, v0y: number, v0z: number,
    v1x: number, v1y: number, v1z: number,
    v2x: number, v2y: number, v2z: number,
    v3x: number, v3y: number, v3z: number,
    nx: number, ny: number, nz: number,
    u0: number, v0: number, u1: number, v1: number,
    s0: number, s1: number, s2: number, s3: number
  ): void {
    const base = this.vertCount;
    if ((base >> 2) >= this.quadCap) {
      this.grow();
    }
    const p = this.pos;
    const n = this.norm;
    const u = this.uv;
    const c = this.col;
    const ix = this.idx;

    const po = base * 3;
    p[po] = v0x; p[po + 1] = v0y; p[po + 2] = v0z;
    p[po + 3] = v1x; p[po + 4] = v1y; p[po + 5] = v1z;
    p[po + 6] = v2x; p[po + 7] = v2y; p[po + 8] = v2z;
    p[po + 9] = v3x; p[po + 10] = v3y; p[po + 11] = v3z;

    n[po] = nx; n[po + 1] = ny; n[po + 2] = nz;
    n[po + 3] = nx; n[po + 4] = ny; n[po + 5] = nz;
    n[po + 6] = nx; n[po + 7] = ny; n[po + 8] = nz;
    n[po + 9] = nx; n[po + 10] = ny; n[po + 11] = nz;

    const uo = base * 2;
    u[uo] = u0; u[uo + 1] = v0;
    u[uo + 2] = u1; u[uo + 3] = v0;
    u[uo + 4] = u1; u[uo + 5] = v1;
    u[uo + 6] = u0; u[uo + 7] = v1;

    c[po] = s0; c[po + 1] = s0; c[po + 2] = s0;
    c[po + 3] = s1; c[po + 4] = s1; c[po + 5] = s1;
    c[po + 6] = s2; c[po + 7] = s2; c[po + 8] = s2;
    c[po + 9] = s3; c[po + 10] = s3; c[po + 11] = s3;

    const io = this.idxCount;
    if (s0 + s2 < s1 + s3) {
      ix[io] = base; ix[io + 1] = base + 1; ix[io + 2] = base + 3;
      ix[io + 3] = base + 1; ix[io + 4] = base + 2; ix[io + 5] = base + 3;
    } else {
      ix[io] = base; ix[io + 1] = base + 1; ix[io + 2] = base + 2;
      ix[io + 3] = base; ix[io + 4] = base + 2; ix[io + 5] = base + 3;
    }

    this.vertCount = base + 4;
    this.idxCount = io + 6;
  }

  public toGeometry(): THREE.BufferGeometry | null {
    if (this.idxCount === 0) return null;
    const geo = new THREE.BufferGeometry();
    const vc3 = this.vertCount * 3;
    const vc2 = this.vertCount * 2;
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, vc3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(this.norm.slice(0, vc3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(this.uv.slice(0, vc2), 2));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col.slice(0, vc3), 3));
    if (this.vertCount < 65535) {
      const idx16 = new Uint16Array(this.idxCount);
      for (let i = 0; i < this.idxCount; i++) idx16[i] = this.idx[i];
      geo.setIndex(new THREE.BufferAttribute(idx16, 1));
    } else {
      geo.setIndex(new THREE.BufferAttribute(this.idx.slice(0, this.idxCount), 1));
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
}

const solidScratch = new QuadBufferBuilder(6144);
const waterScratch = new QuadBufferBuilder(1024);

// Reusable 3x3 chunk neighborhood array (avoids per-chunk array allocation)
const nbGrid: Array<Uint8Array | null> = new Array(9).fill(null);

function sampleNb(lx: number, y: number, lz: number, centerVoxels: Uint8Array): number {
  if (y < 0) return MaterialId.STONE;
  if (y >= CHUNK_HEIGHT) return MaterialId.AIR;
  if ((lx | lz) >= 0 && lx < CHUNK_SIZE && lz < CHUNK_SIZE) {
    return centerVoxels[(y << 8) | (lz << 4) | lx];
  }
  let ox = 1;
  let rx = lx;
  if (lx < 0) {
    ox = 0;
    rx = lx + CHUNK_SIZE;
  } else if (lx >= CHUNK_SIZE) {
    ox = 2;
    rx = lx - CHUNK_SIZE;
  }
  let oz = 1;
  let rz = lz;
  if (lz < 0) {
    oz = 0;
    rz = lz + CHUNK_SIZE;
  } else if (lz >= CHUNK_SIZE) {
    oz = 2;
    rz = lz - CHUNK_SIZE;
  }
  const nb = nbGrid[oz * 3 + ox];
  if (!nb) return MaterialId.AIR;
  return nb[(y << 8) | (rz << 4) | rx];
}

function computeAO(
  lx: number,
  y: number,
  lz: number,
  dx: number,
  dy: number,
  dz: number,
  cx: number,
  cy: number,
  cz: number,
  centerVoxels: Uint8Array
): number {
  const nx = lx + dx;
  const ny = y + dy;
  const nz = lz + dz;
  const ox = cx === 0 ? -1 : 1;
  const oy = cy === 0 ? -1 : 1;
  const oz = cz === 0 ? -1 : 1;

  let s1: number;
  let s2: number;
  let c: number;

  if (dy !== 0) {
    s1 = SOLID_AO_TABLE[sampleNb(nx + ox, ny, nz, centerVoxels)];
    s2 = SOLID_AO_TABLE[sampleNb(nx, ny, nz + oz, centerVoxels)];
    c = SOLID_AO_TABLE[sampleNb(nx + ox, ny, nz + oz, centerVoxels)];
  } else if (dx !== 0) {
    s1 = SOLID_AO_TABLE[sampleNb(nx, ny + oy, nz, centerVoxels)];
    s2 = SOLID_AO_TABLE[sampleNb(nx, ny, nz + oz, centerVoxels)];
    c = SOLID_AO_TABLE[sampleNb(nx, ny + oy, nz + oz, centerVoxels)];
  } else {
    s1 = SOLID_AO_TABLE[sampleNb(nx + ox, ny, nz, centerVoxels)];
    s2 = SOLID_AO_TABLE[sampleNb(nx, ny + oy, nz, centerVoxels)];
    c = SOLID_AO_TABLE[sampleNb(nx + ox, ny + oy, nz, centerVoxels)];
  }

  const occ = s1 && s2 ? 3 : s1 + s2 + c;
  return 1.0 - occ * 0.12;
}

/**
 * Builds neighbor-culled solid and translucent fluid BufferGeometries for a chunk,
 * with pre-fetched 3x3 chunk neighborhood indexing, flat material/UV tables,
 * zero-allocation scratch typed buffers, interior fast-path face culling,
 * baked voxel ambient occlusion, and sculpted botanical volumes.
 */
export function buildChunkGeometry(world: VoxelWorld, chunk: Chunk): ChunkGeometries {
  ensureLookupTables();
  solidScratch.reset();
  waterScratch.reset();

  const cx = chunk.cx;
  const cz = chunk.cz;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const c = dx === 0 && dz === 0 ? chunk : world.chunks.get(chunkKey(cx + dx, cz + dz));
      nbGrid[(dz + 1) * 3 + (dx + 1)] = c ? c.voxels : null;
    }
  }

  const wx0 = cx * CHUNK_SIZE;
  const wz0 = cz * CHUNK_SIZE;
  const voxels = chunk.voxels;
  const water = chunk.water;

  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    const yBase = y << 8;
    const yInterior = y > 0 && y < CHUNK_HEIGHT - 1;

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      const rowBase = yBase | (lz << 4);
      const wz = wz0 + lz;
      const zInterior = lz > 0 && lz < CHUNK_SIZE - 1;

      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const idx = rowBase | lx;
        const mat = voxels[idx];
        if (mat === MaterialId.AIR) continue;

        const interior = yInterior && zInterior && lx > 0 && lx < CHUNK_SIZE - 1;

        // Ultra-fast completely-occluded interior solid cube early-exit (skips ~80% of underground stone/dirt voxels!)
        if (
          interior &&
          OPAQUE_FULL_CUBE[mat] &&
          OPAQUE_FULL_CUBE[voxels[idx + 256]] &&
          OPAQUE_FULL_CUBE[voxels[idx - 256]] &&
          OPAQUE_FULL_CUBE[voxels[idx + 1]] &&
          OPAQUE_FULL_CUBE[voxels[idx - 1]] &&
          OPAQUE_FULL_CUBE[voxels[idx + 16]] &&
          OPAQUE_FULL_CUBE[voxels[idx - 16]]
        ) {
          continue;
        }

        const wx = wx0 + lx;

        if (mat === MaterialId.WATER) {
          const vol = water[idx] > 0 ? water[idx] : 1;
          const h = Math.min(0.92, (vol / MAX_WATER_VOLUME) * 0.92);

          const upMat = y + 1 < CHUNK_HEIGHT ? voxels[idx + 256] : MaterialId.AIR;
          if (upMat !== MaterialId.WATER) {
            waterScratch.pushQuad(
              wx, y + h, wz + 1,
              wx + 1, y + h, wz + 1,
              wx + 1, y + h, wz,
              wx, y + h, wz,
              0, 1, 0,
              WATER_U0, WATER_V0, WATER_U1, WATER_V1,
              1, 1, 1, 1
            );
          }

          const nE = lx + 1 < CHUNK_SIZE ? voxels[idx + 1] : sampleNb(lx + 1, y, lz, voxels);
          if (nE === MaterialId.AIR || nE === MaterialId.WILD_PLANT || nE === MaterialId.BERRY_BUSH) {
            waterScratch.pushQuad(
              wx + 1, y, wz + 1, wx + 1, y, wz, wx + 1, y + h, wz, wx + 1, y + h, wz + 1,
              1, 0, 0, WATER_U0, WATER_V0, WATER_U1, WATER_V1, 0.9, 0.9, 0.95, 0.95
            );
          }
          const nW = lx > 0 ? voxels[idx - 1] : sampleNb(lx - 1, y, lz, voxels);
          if (nW === MaterialId.AIR || nW === MaterialId.WILD_PLANT || nW === MaterialId.BERRY_BUSH) {
            waterScratch.pushQuad(
              wx, y, wz, wx, y, wz + 1, wx, y + h, wz + 1, wx, y + h, wz,
              -1, 0, 0, WATER_U0, WATER_V0, WATER_U1, WATER_V1, 0.9, 0.9, 0.95, 0.95
            );
          }
          const nS = lz + 1 < CHUNK_SIZE ? voxels[idx + 16] : sampleNb(lx, y, lz + 1, voxels);
          if (nS === MaterialId.AIR || nS === MaterialId.WILD_PLANT || nS === MaterialId.BERRY_BUSH) {
            waterScratch.pushQuad(
              wx, y, wz + 1, wx + 1, y, wz + 1, wx + 1, y + h, wz + 1, wx, y + h, wz + 1,
              0, 0, 1, WATER_U0, WATER_V0, WATER_U1, WATER_V1, 0.9, 0.9, 0.95, 0.95
            );
          }
          const nN = lz > 0 ? voxels[idx - 16] : sampleNb(lx, y, lz - 1, voxels);
          if (nN === MaterialId.AIR || nN === MaterialId.WILD_PLANT || nN === MaterialId.BERRY_BUSH) {
            waterScratch.pushQuad(
              wx + 1, y, wz, wx, y, wz, wx, y + h, wz, wx + 1, y + h, wz,
              0, 0, -1, WATER_U0, WATER_V0, WATER_U1, WATER_V1, 0.9, 0.9, 0.95, 0.95
            );
          }
          continue;
        }

        const uvOff = mat * 4;

        if (
          mat === MaterialId.BERRY_BUSH ||
          mat === MaterialId.WILD_PLANT ||
          mat === MaterialId.SAPLING
        ) {
          const inset = mat === MaterialId.SAPLING ? 0.30 : mat === MaterialId.BERRY_BUSH ? 0.14 : 0.24;
          const height = mat === MaterialId.SAPLING ? 0.72 : mat === MaterialId.BERRY_BUSH ? 0.76 : 0.52;
          const u0 = UV_TOP[uvOff];
          const v0 = UV_TOP[uvOff + 1];
          const u1 = UV_TOP[uvOff + 2];
          const v1 = UV_TOP[uvOff + 3];
          for (let fi = 0; fi < 6; fi++) {
            if (fi === 1) continue; // skip bottom face
            const f = FACES[fi];
            const c0 = f.corners[0];
            const c1 = f.corners[1];
            const c2 = f.corners[2];
            const c3 = f.corners[3];
            const s = f.shade;
            solidScratch.pushQuad(
              wx + (c0[0] === 0 ? inset : 1 - inset), y + (c0[1] === 0 ? 0 : height), wz + (c0[2] === 0 ? inset : 1 - inset),
              wx + (c1[0] === 0 ? inset : 1 - inset), y + (c1[1] === 0 ? 0 : height), wz + (c1[2] === 0 ? inset : 1 - inset),
              wx + (c2[0] === 0 ? inset : 1 - inset), y + (c2[1] === 0 ? 0 : height), wz + (c2[2] === 0 ? inset : 1 - inset),
              wx + (c3[0] === 0 ? inset : 1 - inset), y + (c3[1] === 0 ? 0 : height), wz + (c3[2] === 0 ? inset : 1 - inset),
              f.dir[0], f.dir[1], f.dir[2],
              u0, v0, u1, v1,
              s, s, s, s
            );
          }
          continue;
        }

        for (let fi = 0; fi < 6; fi++) {
          const face = FACES[fi];
          const dx = face.dir[0];
          const dy = face.dir[1];
          const dz = face.dir[2];

          let neighbor: number;
          if (interior) {
            neighbor = voxels[idx + dx + (dz << 4) + (dy << 8)];
          } else {
            neighbor = sampleNb(lx + dx, y + dy, lz + dz, voxels);
          }

          if (OPAQUE_FULL_CUBE[neighbor]) continue;

          const uvTable = fi === 0 ? UV_TOP : fi === 1 ? UV_BOT : UV_SIDE;
          const u0 = uvTable[uvOff];
          const v0 = uvTable[uvOff + 1];
          const u1 = uvTable[uvOff + 2];
          const v1 = uvTable[uvOff + 3];

          const c0 = face.corners[0];
          const c1 = face.corners[1];
          const c2 = face.corners[2];
          const c3 = face.corners[3];
          const sh = face.shade;

          const s0 = sh * computeAO(lx, y, lz, dx, dy, dz, c0[0], c0[1], c0[2], voxels);
          const s1 = sh * computeAO(lx, y, lz, dx, dy, dz, c1[0], c1[1], c1[2], voxels);
          const s2 = sh * computeAO(lx, y, lz, dx, dy, dz, c2[0], c2[1], c2[2], voxels);
          const s3 = sh * computeAO(lx, y, lz, dx, dy, dz, c3[0], c3[1], c3[2], voxels);

          solidScratch.pushQuad(
            wx + c0[0], y + c0[1], wz + c0[2],
            wx + c1[0], y + c1[1], wz + c1[2],
            wx + c2[0], y + c2[1], wz + c2[2],
            wx + c3[0], y + c3[1], wz + c3[2],
            dx, dy, dz,
            u0, v0, u1, v1,
            s0, s1, s2, s3
          );
        }
      }
    }
  }

  return {
    solid: solidScratch.toGeometry(),
    water: waterScratch.toGeometry(),
  };
}
