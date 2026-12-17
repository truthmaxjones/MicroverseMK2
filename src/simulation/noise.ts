/**
 * Deterministic seeded PRNG and continuous 2D/3D multi-octave noise
 * for reproducible procedural voxel planet generation.
 */

export function hashSeedString(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createPRNG(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashCoords2D(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hashCoords3D(x: number, y: number, z: number, seed: number): number {
  let h =
    Math.imul(x, 374761393) +
    Math.imul(y, 668265263) +
    Math.imul(z, 2147483647) +
    Math.imul(seed, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export class SeededNoise {
  public readonly seedInt: number;

  constructor(seed: string | number) {
    this.seedInt = typeof seed === 'number' ? seed >>> 0 : hashSeedString(seed);
  }

  public value2D(x: number, z: number, salt = 0): number {
    const xi = Math.floor(x);
    const zi = Math.floor(z);
    const xf = x - xi;
    const zf = z - zi;
    const u = fade(xf);
    const v = fade(zf);
    const s = (this.seedInt + salt * 1013904223) >>> 0;

    const aa = hashCoords2D(xi, zi, s);
    const ba = hashCoords2D(xi + 1, zi, s);
    const ab = hashCoords2D(xi, zi + 1, s);
    const bb = hashCoords2D(xi + 1, zi + 1, s);

    return lerp(lerp(aa, ba, u), lerp(ab, bb, u), v) * 2 - 1;
  }

  public fbm2D(
    x: number,
    z: number,
    octaves = 4,
    lacunarity = 2.0,
    gain = 0.5,
    salt = 0
  ): number {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.value2D(x * freq, z * freq, salt + i * 31) * amp;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  public ridge2D(x: number, z: number, octaves = 3, salt = 17): number {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(this.value2D(x * freq, z * freq, salt + i * 29));
      sum += n * n * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.05;
    }
    return sum / norm;
  }

  public value3D(x: number, y: number, z: number, salt = 0): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const xf = x - xi;
    const yf = y - yi;
    const zf = z - zi;
    const u = fade(xf);
    const v = fade(yf);
    const w = fade(zf);
    const s = (this.seedInt + salt * 1664525) >>> 0;

    const c000 = hashCoords3D(xi, yi, zi, s);
    const c100 = hashCoords3D(xi + 1, yi, zi, s);
    const c010 = hashCoords3D(xi, yi + 1, zi, s);
    const c110 = hashCoords3D(xi + 1, yi + 1, zi, s);
    const c001 = hashCoords3D(xi, yi, zi + 1, s);
    const c101 = hashCoords3D(xi + 1, yi, zi + 1, s);
    const c011 = hashCoords3D(xi, yi + 1, zi + 1, s);
    const c111 = hashCoords3D(xi + 1, yi + 1, zi + 1, s);

    const x00 = lerp(c000, c100, u);
    const x10 = lerp(c010, c110, u);
    const x01 = lerp(c001, c101, u);
    const x11 = lerp(c011, c111, u);

    const y0 = lerp(x00, x10, v);
    const y1 = lerp(x01, x11, v);

    return lerp(y0, y1, w) * 2 - 1;
  }
}
