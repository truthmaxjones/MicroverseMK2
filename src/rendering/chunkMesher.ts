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
  voxelIndex,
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

/** Computes subtle baked voxel Ambient Occlusion (0.62..1.0) for a face corner. */
function computeVertexAO(
  world: VoxelWorld,
  wx: number,
  wy: number,
  wz: number,
  dir: [number, number, number],
  corner: [number, number, number]
): number {
  const nx = wx + dir[0];
  const ny = wy + dir[1];
  const nz = wz + dir[2];

  // Determine the two tangent offsets pointing outward from voxel center toward this corner
  const ox = corner[0] === 0 ? -1 : 1;
  const oy = corner[1] === 0 ? -1 : 1;
  const oz = corner[2] === 0 ? -1 : 1;

  let s1 = 0;
  let s2 = 0;
  let c = 0;

  if (dir[1] !== 0) {
    s1 = isSolidMaterial(world.getVoxel(nx + ox, ny, nz)) ? 1 : 0;
    s2 = isSolidMaterial(world.getVoxel(nx, ny, nz + oz)) ? 1 : 0;
    c = isSolidMaterial(world.getVoxel(nx + ox, ny, nz + oz)) ? 1 : 0;
  } else if (dir[0] !== 0) {
    s1 = isSolidMaterial(world.getVoxel(nx, ny + oy, nz)) ? 1 : 0;
    s2 = isSolidMaterial(world.getVoxel(nx, ny, nz + oz)) ? 1 : 0;
    c = isSolidMaterial(world.getVoxel(nx, ny + oy, nz + oz)) ? 1 : 0;
  } else {
    s1 = isSolidMaterial(world.getVoxel(nx + ox, ny, nz)) ? 1 : 0;
    s2 = isSolidMaterial(world.getVoxel(nx, ny + oy, nz)) ? 1 : 0;
    c = isSolidMaterial(world.getVoxel(nx + ox, ny + oy, nz)) ? 1 : 0;
  }

  const occ = s1 && s2 ? 3 : s1 + s2 + c;
  return 1.0 - occ * 0.12;
}

function pushQuad(
  positions: number[],
  normals: number[],
  uvs: number[],
  colors: number[],
  indices: number[],
  verts: Array<[number, number, number]>,
  normal: [number, number, number],
  uvRect: { u0: number; v0: number; u1: number; v1: number },
  shades: [number, number, number, number]
): void {
  const base = positions.length / 3;
  const uvCoords: Array<[number, number]> = [
    [uvRect.u0, uvRect.v0],
    [uvRect.u1, uvRect.v0],
    [uvRect.u1, uvRect.v1],
    [uvRect.u0, uvRect.v1],
  ];

  for (let i = 0; i < 4; i++) {
    const v = verts[i];
    positions.push(v[0], v[1], v[2]);
    normals.push(normal[0], normal[1], normal[2]);
    uvs.push(uvCoords[i][0], uvCoords[i][1]);
    const s = shades[i];
    colors.push(s, s, s);
  }

  // Flip diagonal if needed to avoid AO interpolation artifacts
  if (shades[0] + shades[2] < shades[1] + shades[3]) {
    indices.push(base, base + 1, base + 3, base + 1, base + 2, base + 3);
  } else {
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

/**
 * Builds neighbor-culled solid and translucent fluid BufferGeometries for a chunk,
 * with baked voxel ambient occlusion and sculpted botanical volumes for wild flora & berry bushes.
 */
export function buildChunkGeometry(world: VoxelWorld, chunk: Chunk): ChunkGeometries {
  const sPos: number[] = [];
  const sNorm: number[] = [];
  const sUv: number[] = [];
  const sCol: number[] = [];
  const sIdx: number[] = [];

  const wPos: number[] = [];
  const wNorm: number[] = [];
  const wUv: number[] = [];
  const wCol: number[] = [];
  const wIdx: number[] = [];

  const wx0 = chunk.cx * CHUNK_SIZE;
  const wz0 = chunk.cz * CHUNK_SIZE;

  for (let y = 0; y < CHUNK_HEIGHT; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const idx = voxelIndex(lx, y, lz);
        const mat = chunk.voxels[idx] as MaterialId;
        if (mat === MaterialId.AIR) continue;

        const wx = wx0 + lx;
        const wz = wz0 + lz;

        if (mat === MaterialId.WATER) {
          const vol = Math.max(1, chunk.water[idx]);
          const h = Math.min(0.92, (vol / MAX_WATER_VOLUME) * 0.92);
          const uvRect = getAtlasUVBounds(10);

          // Render top water surface unless water is directly above
          const above = world.getVoxel(wx, y + 1, wz);
          if (above !== MaterialId.WATER) {
            pushQuad(
              wPos,
              wNorm,
              wUv,
              wCol,
              wIdx,
              [
                [wx, y + h, wz + 1],
                [wx + 1, y + h, wz + 1],
                [wx + 1, y + h, wz],
                [wx, y + h, wz],
              ],
              [0, 1, 0],
              uvRect,
              [1, 1, 1, 1]
            );
          }

          // Side water faces where exposed to non-water air/plant
          const sideDirs: Array<{ dir: [number, number, number]; corners: Array<[number, number, number]> }> = [
            { dir: [1, 0, 0], corners: [[1, 0, 1], [1, 0, 0], [1, h, 0], [1, h, 1]] },
            { dir: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, h, 1], [0, h, 0]] },
            { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, h, 1], [0, h, 1]] },
            { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, h, 0], [1, h, 0]] },
          ];
          for (const sd of sideDirs) {
            const nMat = world.getVoxel(wx + sd.dir[0], y, wz + sd.dir[2]);
            if (nMat === MaterialId.AIR || nMat === MaterialId.WILD_PLANT || nMat === MaterialId.BERRY_BUSH) {
              pushQuad(
                wPos,
                wNorm,
                wUv,
                wCol,
                wIdx,
                sd.corners.map((c) => [wx + c[0], y + c[1], wz + c[2]] as [number, number, number]),
                sd.dir,
                uvRect,
                [0.9, 0.9, 0.95, 0.95]
              );
            }
          }
          continue;
        }

        const def = getMaterial(mat);

        // Sculpt berry bushes, edible wild plants, and young saplings as organic recessed botanical clusters
        if (
          mat === MaterialId.BERRY_BUSH ||
          mat === MaterialId.WILD_PLANT ||
          mat === MaterialId.SAPLING
        ) {
          const inset = mat === MaterialId.SAPLING ? 0.30 : mat === MaterialId.BERRY_BUSH ? 0.14 : 0.24;
          const height = mat === MaterialId.SAPLING ? 0.72 : mat === MaterialId.BERRY_BUSH ? 0.76 : 0.52;
          const uvRect = getAtlasUVBounds(def.visual.atlasIndexTop);
          for (const f of FACES) {
            if (f.faceType === 'bottom') continue;
            const verts = f.corners.map(([cx, cy, cz]) => [
              wx + (cx === 0 ? inset : 1 - inset),
              y + (cy === 0 ? 0 : height),
              wz + (cz === 0 ? inset : 1 - inset),
            ] as [number, number, number]);
            const s = f.shade;
            pushQuad(sPos, sNorm, sUv, sCol, sIdx, verts, f.dir, uvRect, [s, s, s, s]);
          }
          continue;
        }

        // Standard solid opaque voxel block with cross-chunk neighbor culling + baked AO
        for (const face of FACES) {
          const nx = wx + face.dir[0];
          const ny = y + face.dir[1];
          const nz = wz + face.dir[2];

          const neighbor = world.getVoxel(nx, ny, nz);
          if (
            isOpaqueMaterial(neighbor) &&
            neighbor !== MaterialId.BERRY_BUSH &&
            neighbor !== MaterialId.WILD_PLANT &&
            neighbor !== MaterialId.SAPLING
          ) {
            continue;
          }

          const tileIdx =
            face.faceType === 'top'
              ? def.visual.atlasIndexTop
              : face.faceType === 'bottom'
              ? def.visual.atlasIndexBottom
              : def.visual.atlasIndexSide;
          const uvRect = getAtlasUVBounds(tileIdx);

          const verts: Array<[number, number, number]> = [];
          const shades: [number, number, number, number] = [1, 1, 1, 1];
          for (let i = 0; i < 4; i++) {
            const c = face.corners[i];
            verts.push([wx + c[0], y + c[1], wz + c[2]]);
            const ao = computeVertexAO(world, wx, y, wz, face.dir, c);
            shades[i] = face.shade * ao;
          }

          pushQuad(sPos, sNorm, sUv, sCol, sIdx, verts, face.dir, uvRect, shades);
        }
      }
    }
  }

  let solid: THREE.BufferGeometry | null = null;
  if (sIdx.length > 0) {
    solid = new THREE.BufferGeometry();
    solid.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3));
    solid.setAttribute('normal', new THREE.Float32BufferAttribute(sNorm, 3));
    solid.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2));
    solid.setAttribute('color', new THREE.Float32BufferAttribute(sCol, 3));
    solid.setIndex(sIdx);
    solid.computeBoundingBox();
    solid.computeBoundingSphere();
  }

  let water: THREE.BufferGeometry | null = null;
  if (wIdx.length > 0) {
    water = new THREE.BufferGeometry();
    water.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
    water.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
    water.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
    water.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3));
    water.setIndex(wIdx);
    water.computeBoundingBox();
    water.computeBoundingSphere();
  }

  return { solid, water };
}
