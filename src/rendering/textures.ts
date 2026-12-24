import * as THREE from 'three';

export const ATLAS_COLS = 8;
export const ATLAS_ROWS = 4;
export const TILE_PX = 32;

function tileHash(x: number, y: number, salt: number): number {
  let h = Math.imul(x + 17, 374761393) + Math.imul(y + 31, 668265263) + Math.imul(salt, 1442695041);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function drawTilePixels(
  ctx: CanvasRenderingContext2D,
  tileIndex: number,
  pixelFn: (px: number, py: number) => [number, number, number, number?]
): void {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  const ox = col * TILE_PX;
  const oy = row * TILE_PX;
  const img = ctx.createImageData(TILE_PX, TILE_PX);
  const data = img.data;

  for (let py = 0; py < TILE_PX; py++) {
    for (let px = 0; px < TILE_PX; px++) {
      const [r, g, b, a = 255] = pixelFn(px, py);
      const i = (py * TILE_PX + px) * 4;
      data[i] = clampByte(r);
      data[i + 1] = clampByte(g);
      data[i + 2] = clampByte(b);
      data[i + 3] = clampByte(a);
    }
  }
  ctx.putImageData(img, ox, oy);
}

function noisyRgb(base: [number, number, number], px: number, py: number, salt: number, variance: number): [number, number, number] {
  const n = (tileHash(px, py, salt) - 0.5) * 2 * variance;
  const macro = (tileHash(Math.floor(px / 4), Math.floor(py / 4), salt + 99) - 0.5) * variance * 0.75;
  const d = n + macro;
  return [base[0] + d, base[1] + d, base[2] + d];
}

/**
 * Procedurally synthesizes the PBR voxel texture atlas and water surface material.
 * Zero external image dependencies.
 */
export function createVoxelMaterials(maxAnisotropy: number, isSoftwareGl: boolean): {
  terrainMaterial: THREE.MeshStandardMaterial;
  waterMaterial: THREE.MeshStandardMaterial;
  atlasTexture: THREE.CanvasTexture;
  waterUniforms: { uTime: { value: number } };
} {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE_PX;
  canvas.height = ATLAS_ROWS * TILE_PX;
  const ctx = canvas.getContext('2d')!;

  // 0: Grass Top (rich organic meadow variations)
  const grassA = hexToRgb('#4f9639');
  const grassB = hexToRgb('#3f812e');
  drawTilePixels(ctx, 0, (px, py) => {
    const n = tileHash(px, py, 1);
    const base = n > 0.55 ? grassA : grassB;
    const blade = tileHash(px, Math.floor(py / 2), 2) > 0.85 ? 14 : 0;
    const rgb = noisyRgb(base, px, py, 3, 14);
    return [rgb[0] + blade * 0.4, rgb[1] + blade, rgb[2] + blade * 0.2];
  });

  // 1: Grass Side (turf overhang + rich soil below)
  const soilBase = hexToRgb('#72553a');
  drawTilePixels(ctx, 1, (px, py) => {
    const edge = 5 + Math.floor(tileHash(px, 0, 11) * 5);
    if (py < edge) {
      return noisyRgb(grassA, px, py, 12, 13);
    }
    if (py === edge) {
      return noisyRgb(hexToRgb('#435e2c'), px, py, 13, 10);
    }
    const pebble = tileHash(px, py, 14) > 0.93 ? -18 : 0;
    const rgb = noisyRgb(soilBase, px, py, 15, 16);
    return [rgb[0] + pebble, rgb[1] + pebble, rgb[2] + pebble];
  });

  // 2: Ordinary Soil
  drawTilePixels(ctx, 2, (px, py) => {
    const pebble = tileHash(px, py, 21) > 0.92 ? 20 : tileHash(px, py, 22) > 0.92 ? -18 : 0;
    const rgb = noisyRgb(soilBase, px, py, 23, 16);
    return [rgb[0] + pebble, rgb[1] + pebble, rgb[2] + pebble];
  });

  // 3: Fertile Loam (dark rich humus)
  const loamBase = hexToRgb('#463222');
  drawTilePixels(ctx, 3, (px, py) => {
    const fleck = tileHash(px, py, 31) > 0.91 ? 18 : 0;
    const rgb = noisyRgb(loamBase, px, py, 32, 12);
    return [rgb[0] + fleck, rgb[1] + fleck * 0.9, rgb[2] + fleck * 0.6];
  });

  // 4: Sand (fine warm silica grains + subtle ripple)
  const sandBase = hexToRgb('#d7c290');
  drawTilePixels(ctx, 4, (px, py) => {
    const ripple = Math.sin((px * 0.35 + py * 0.6)) * 6;
    const rgb = noisyRgb(sandBase, px, py, 41, 12);
    return [rgb[0] + ripple, rgb[1] + ripple * 0.9, rgb[2] + ripple * 0.7];
  });

  // 5: Stone (layered geological strata)
  const stoneBase = hexToRgb('#7f858b');
  drawTilePixels(ctx, 5, (px, py) => {
    const strata = Math.sin(py * 0.45 + tileHash(Math.floor(px / 4), Math.floor(py / 4), 51) * 2) * 10;
    const crack = (py % 11 === 0 && tileHash(px, py, 52) > 0.35) ? -22 : 0;
    const rgb = noisyRgb(stoneBase, px, py, 53, 14);
    return [rgb[0] + strata + crack, rgb[1] + strata + crack, rgb[2] + strata + crack];
  });

  // 6: Alluvial Clay
  const clayBase = hexToRgb('#9d7764');
  drawTilePixels(ctx, 6, (px, py) => {
    const band = Math.sin(py * 0.35 + px * 0.15) * 8;
    const rgb = noisyRgb(clayBase, px, py, 61, 10);
    return [rgb[0] + band, rgb[1] + band * 0.85, rgb[2] + band * 0.75];
  });

  // 7: Wood Bark Side (vertical fibrous bark ridges)
  const barkBase = hexToRgb('#67472c');
  drawTilePixels(ctx, 7, (px, py) => {
    const groove = (px % 4 === 0 || (px % 7 === 0 && tileHash(px, Math.floor(py / 3), 71) > 0.4)) ? -18 : 6;
    const rgb = noisyRgb(barkBase, px, Math.floor(py / 2), 72, 12);
    return [rgb[0] + groove, rgb[1] + groove * 0.85, rgb[2] + groove * 0.7];
  });

  // 8: Wood Log Top (concentric growth rings)
  const heartBase = hexToRgb('#a68258');
  drawTilePixels(ctx, 8, (px, py) => {
    const dist = Math.hypot(px - 15.5, py - 15.5);
    if (dist > 13.5) return noisyRgb(barkBase, px, py, 81, 10);
    const ring = Math.sin(dist * 1.45) > 0.25 ? -14 : 6;
    const rgb = noisyRgb(heartBase, px, py, 82, 8);
    return [rgb[0] + ring, rgb[1] + ring * 0.85, rgb[2] + ring * 0.7];
  });

  // 9: Leaves (dappled sunlit canopy clusters)
  const leafDark = hexToRgb('#245c28');
  const leafMid = hexToRgb('#39853a');
  const leafLight = hexToRgb('#62a947');
  drawTilePixels(ctx, 9, (px, py) => {
    const cluster = tileHash(Math.floor(px / 3), Math.floor(py / 3), 91);
    const fine = tileHash(px, py, 92);
    const base = cluster > 0.68 ? leafLight : cluster > 0.3 ? leafMid : leafDark;
    const d = (fine - 0.5) * 20;
    return [base[0] + d, base[1] + d * 1.1, base[2] + d * 0.7];
  });

  // 10: Water tile fallback
  const waterBase = hexToRgb('#168fbd');
  drawTilePixels(ctx, 10, (px, py) => noisyRgb(waterBase, px, py, 101, 10));

  // 11: Iron Ore (stone host + rusty hematite metallic veins)
  const ironVein = hexToRgb('#a86a4b');
  drawTilePixels(ctx, 11, (px, py) => {
    const v = tileHash(Math.floor(px / 3), Math.floor(py / 3), 111);
    if (v > 0.74 && tileHash(px, py, 112) > 0.35) {
      return noisyRgb(ironVein, px, py, 113, 18);
    }
    return noisyRgb(stoneBase, px, py, 114, 15);
  });

  // 12: Copper Ore (stone host + malachite green & copper flecks)
  const copperVein = hexToRgb('#4da386');
  const copperBright = hexToRgb('#c87649');
  drawTilePixels(ctx, 12, (px, py) => {
    const v = tileHash(Math.floor(px / 3), Math.floor(py / 3), 121);
    if (v > 0.74) {
      return noisyRgb(tileHash(px, py, 122) > 0.65 ? copperBright : copperVein, px, py, 123, 16);
    }
    return noisyRgb(stoneBase, px, py, 124, 15);
  });

  // 13: Coal Seam (stone host + glossy dark anthracite chunks)
  const coalDark = hexToRgb('#202328');
  drawTilePixels(ctx, 13, (px, py) => {
    const v = tileHash(Math.floor(px / 4), Math.floor(py / 4), 131);
    if (v > 0.6) {
      const glint = tileHash(px, py, 132) > 0.9 ? 28 : 0;
      const rgb = noisyRgb(coalDark, px, py, 133, 10);
      return [rgb[0] + glint, rgb[1] + glint, rgb[2] + glint];
    }
    return noisyRgb(stoneBase, px, py, 134, 14);
  });

  // 14: Crystalline Quartz
  const quartzBright = hexToRgb('#eae6dc');
  drawTilePixels(ctx, 14, (px, py) => {
    const v = tileHash(Math.floor(px / 3), Math.floor(py / 3), 141);
    if (v > 0.64) {
      return noisyRgb(quartzBright, px, py, 142, 12);
    }
    return noisyRgb(stoneBase, px, py, 143, 14);
  });

  // 15: Raw Stone (cobble fracture texture)
  const rawStoneBase = hexToRgb('#8d9297');
  drawTilePixels(ctx, 15, (px, py) => {
    const seam = (px % 8 === 0 || (py + Math.floor(px / 8) * 3) % 8 === 0) ? -22 : 0;
    const rgb = noisyRgb(rawStoneBase, px, py, 151, 16);
    return [rgb[0] + seam, rgb[1] + seam, rgb[2] + seam];
  });

  // 16: Edible Wild Plant (lush herbs & bright shoots)
  const herbBase = hexToRgb('#6ea842');
  const herbTip = hexToRgb('#a4cf5e');
  drawTilePixels(ctx, 16, (px, py) => {
    const isBlossom = tileHash(Math.floor(px / 3), Math.floor(py / 3), 161) > 0.8;
    return noisyRgb(isBlossom ? herbTip : herbBase, px, py, 162, 18);
  });

  // 17: Berry Bush (deep green foliage dotted with vivid crimson berries)
  const berryRed = hexToRgb('#d43448');
  const berryHighlight = hexToRgb('#f06c7a');
  drawTilePixels(ctx, 17, (px, py) => {
    const bx = Math.floor(px / 4);
    const by = Math.floor(py / 4);
    const hasBerry = tileHash(bx, by, 171) > 0.72;
    const dx = (px % 4) - 1.5;
    const dy = (py % 4) - 1.5;
    if (hasBerry && dx * dx + dy * dy <= 2.1) {
      return dx < 0 && dy < 0 ? berryHighlight : berryRed;
    }
    return noisyRgb(leafMid, px, py, 172, 16);
  });

  // 18: Timber Plank (horizontal dressed lumber planks)
  const plankBase = hexToRgb('#b18858');
  drawTilePixels(ctx, 18, (px, py) => {
    const seam = py % 8 === 0 ? -32 : py % 8 === 1 ? 10 : 0;
    const joint = ((px + Math.floor(py / 8) * 16) % 32 === 0) ? -24 : 0;
    const grain = Math.sin(px * 0.4 + py * 0.15) * 6;
    const rgb = noisyRgb(plankBase, px, py, 181, 10);
    return [rgb[0] + seam + joint + grain, rgb[1] + seam + joint + grain * 0.85, rgb[2] + seam + joint + grain * 0.65];
  });

  // 19: Stone Brick (offset dressed ashlar masonry)
  const brickBase = hexToRgb('#999ea2');
  drawTilePixels(ctx, 19, (px, py) => {
    const row = Math.floor(py / 8);
    const mortarH = py % 8 === 0;
    const mortarV = ((px + (row % 2) * 8) % 16 === 0);
    if (mortarH || mortarV) {
      return noisyRgb(hexToRgb('#656a6f'), px, py, 191, 8);
    }
    const bevel = py % 8 === 1 ? 12 : 0;
    const rgb = noisyRgb(brickBase, px, py, 192, 12);
    return [rgb[0] + bevel, rgb[1] + bevel, rgb[2] + bevel];
  });

  // 20: Storage Crate (framed reinforced wood chest)
  const crateWood = hexToRgb('#9a6d42');
  const crateFrame = hexToRgb('#5c3e24');
  const ironBand = hexToRgb('#485058');
  drawTilePixels(ctx, 20, (px, py) => {
    const border = px < 3 || px >= TILE_PX - 3 || py < 3 || py >= TILE_PX - 3;
    const diag = Math.abs(px - py) < 2;
    const cornerIron = (px < 5 || px >= TILE_PX - 5) && (py < 5 || py >= TILE_PX - 5);
    if (cornerIron) return noisyRgb(ironBand, px, py, 201, 10);
    if (border || diag) return noisyRgb(crateFrame, px, py, 202, 10);
    const slat = py % 6 === 0 ? -16 : 0;
    const rgb = noisyRgb(crateWood, px, py, 203, 10);
    return [rgb[0] + slat, rgb[1] + slat, rgb[2] + slat];
  });

  // 21: Market Trading Stall (striped crimson & cream linen awning over timber counter)
  const awningRed = hexToRgb('#b64a3e');
  const awningCream = hexToRgb('#ebe0c8');
  drawTilePixels(ctx, 21, (px, py) => {
    if (py < 11) {
      const stripe = Math.floor(px / 4) % 2 === 0;
      const shade = py === 10 ? -24 : 0;
      const base = noisyRgb(stripe ? awningRed : awningCream, px, py, 211, 8);
      return [base[0] + shade, base[1] + shade, base[2] + shade];
    }
    if (py < 15) {
      return noisyRgb(crateFrame, px, py, 212, 8);
    }
    const slat = py % 6 === 0 ? -14 : 0;
    const rgb = noisyRgb(plankBase, px, py, 213, 10);
    return [rgb[0] + slat, rgb[1] + slat, rgb[2] + slat];
  });

  // 22: Young Sapling (fresh bright green shoots & slender brown stem)
  const saplingLeaf = hexToRgb('#67aa44');
  const saplingBright = hexToRgb('#8fcf5c');
  drawTilePixels(ctx, 22, (px, py) => {
    if (py > 18 && Math.abs(px - 16) <= 3) {
      return noisyRgb(barkBase, px, py, 221, 10);
    }
    const bright = tileHash(Math.floor(px / 3), Math.floor(py / 3), 222) > 0.55;
    return noisyRgb(bright ? saplingBright : saplingLeaf, px, py, 223, 14);
  });

  // 23: Fired Terracotta Brick (staggered kiln-fired masonry with lime mortar)
  const firedBrickA = hexToRgb('#a64d36');
  const firedBrickB = hexToRgb('#8f402c');
  const limeMortar = hexToRgb('#cfc7b8');
  drawTilePixels(ctx, 23, (px, py) => {
    const row = Math.floor(py / 6);
    if (py % 6 === 0 || ((px + (row % 2) * 8) % 16 === 0)) {
      return noisyRgb(limeMortar, px, py, 231, 8);
    }
    const base = tileHash(Math.floor((px + (row % 2) * 8) / 16), row, 232) > 0.5 ? firedBrickA : firedBrickB;
    return noisyRgb(base, px, py, 233, 10);
  });

  // 24: Lime Plaster / Stucco (warm architectural troweled finish)
  const stuccoBase = hexToRgb('#dfd5c3');
  drawTilePixels(ctx, 24, (px, py) => {
    const trowel = Math.sin(px * 0.25 + py * 0.35) * 5;
    const rgb = noisyRgb(stuccoBase, px, py, 241, 8);
    return [rgb[0] + trowel, rgb[1] + trowel * 0.95, rgb[2] + trowel * 0.85];
  });

  // 25: Oxidized Copper / Verdigris Patina (weathered bronze-copper roofing)
  const patinaBase = hexToRgb('#4f9484');
  const copperWarm = hexToRgb('#9d6b47');
  drawTilePixels(ctx, 25, (px, py) => {
    const seam = px % 8 === 0 ? -18 : 0;
    const raw = tileHash(Math.floor(px / 4), Math.floor(py / 4), 251) > 0.82 ? copperWarm : patinaBase;
    const rgb = noisyRgb(raw, px, py, 252, 12);
    return [rgb[0] + seam, rgb[1] + seam, rgb[2] + seam];
  });

  // 26: Brushed Structural Steel (directional metallic grain + rivets)
  const steelBase = hexToRgb('#8a96a3');
  drawTilePixels(ctx, 26, (px, py) => {
    const brush = (tileHash(0, py, 261) - 0.5) * 14;
    const rivet = (px === 3 || px === 28) && (py === 3 || py === 28) ? -32 : 0;
    const border = px === 0 || py === 0 ? -20 : 0;
    const rgb = noisyRgb(steelBase, px, py, 262, 6);
    return [rgb[0] + brush + rivet + border, rgb[1] + brush + rivet + border, rgb[2] + brush + rivet + border];
  });

  // 27: Architectural Glazed Glass (mullion grid + sky specular reflection)
  const glassBase = hexToRgb('#99cde0');
  const mullion = hexToRgb('#4b5661');
  drawTilePixels(ctx, 27, (px, py) => {
    if (px < 2 || px >= 30 || py < 2 || py >= 30 || px === 16 || py === 16) {
      return noisyRgb(mullion, px, py, 271, 6);
    }
    const diagSheen = Math.abs((px + py) - 24) < 3 ? 28 : 0;
    const rgb = noisyRgb(glassBase, px, py, 272, 7);
    return [rgb[0] + diagSheen, rgb[1] + diagSheen, rgb[2] + diagSheen];
  });

  // 28: Photovoltaic Solar Panel (deep cobalt silicon cells + silver busbars)
  const pvCell = hexToRgb('#1b325c');
  const pvBus = hexToRgb('#b6c2cf');
  drawTilePixels(ctx, 28, (px, py) => {
    if (px % 8 === 0 || py % 8 === 0) return pvBus;
    if (px % 4 === 2) {
      const rgb = noisyRgb(pvCell, px, py, 281, 6);
      return [rgb[0] + 14, rgb[1] + 18, rgb[2] + 24];
    }
    return noisyRgb(pvCell, px, py, 282, 8);
  });

  // 29: Poured Concrete Slab (matte industrial formwork + expansion joints)
  const concreteBase = hexToRgb('#a4a8ab');
  drawTilePixels(ctx, 29, (px, py) => {
    const joint = px === 0 || py === 16 ? -24 : 0;
    const pit = tileHash(px, py, 291) > 0.94 ? -16 : 0;
    const rgb = noisyRgb(concreteBase, px, py, 292, 10);
    return [rgb[0] + joint + pit, rgb[1] + joint + pit, rgb[2] + joint + pit];
  });

  // 30: Aerospace Composite Panel (carbon/ceramic thermal tiling)
  const compBase = hexToRgb('#d8dde3');
  const compSeam = hexToRgb('#59636e');
  drawTilePixels(ctx, 30, (px, py) => {
    if (px % 16 === 0 || py % 16 === 0) return compSeam;
    const weave = ((px + py) % 2 === 0) ? 5 : -5;
    const rgb = noisyRgb(compBase, px, py, 301, 5);
    return [rgb[0] + weave, rgb[1] + weave, rgb[2] + weave];
  });

  // 31: Lunar Regolith (fine cratered basaltic gray dust)
  const regolithBase = hexToRgb('#8a8c90');
  drawTilePixels(ctx, 31, (px, py) => {
    const d1 = Math.hypot(px - 10, py - 12);
    const d2 = Math.hypot(px - 23, py - 21);
    const crater =
      (d1 < 5 ? (d1 > 3.8 ? 14 : -14) : 0) +
      (d2 < 4 ? (d2 > 2.9 ? 12 : -12) : 0);
    const rgb = noisyRgb(regolithBase, px, py, 311, 12);
    return [rgb[0] + crater, rgb[1] + crater, rgb[2] + crater];
  });

  const atlasTexture = new THREE.CanvasTexture(canvas);
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.magFilter = THREE.NearestFilter;
  atlasTexture.minFilter = THREE.LinearMipmapLinearFilter;
  atlasTexture.anisotropy = Math.min(8, maxAnisotropy);
  atlasTexture.needsUpdate = true;

  const terrainMaterial = new THREE.MeshStandardMaterial({
    map: atlasTexture,
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
  });

  // Translucent PBR water with subtle procedural wave displacement & shimmer
  const waterUniforms = { uTime: { value: 0 } };
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2888ac'),
    roughness: 0.14,
    metalness: 0.18,
    transparent: true,
    opacity: isSoftwareGl ? 0.72 : 0.78,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  waterMaterial.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = waterUniforms.uTime;
    shader.vertexShader = `uniform float uTime;\nvarying vec3 vWaterWorldPosition;\n` + shader.vertexShader;
    shader.fragmentShader = `uniform float uTime;\nvarying vec3 vWaterWorldPosition;\n` + shader.fragmentShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      // Low-amplitude, long-period motion avoids harsh flicker while retaining
      // a readable water surface on both desktop and mobile GPUs.
      float waveA = sin(transformed.x * 0.72 + transformed.z * 0.38 + uTime * 0.42) * 0.018;
      float waveB = cos(transformed.z * 0.61 - transformed.x * 0.27 - uTime * 0.31) * 0.014;
      transformed.y += waveA + waveB;
      `
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <worldpos_vertex>',
      `
      #include <worldpos_vertex>
      vWaterWorldPosition = worldPosition.xyz;
      `
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      // Soft Fresnel edge light and broad, slow-moving highlights add depth
      // without screen-space noise or high-frequency flashing.
      float waterViewDot = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
      float waterFresnel = pow(1.0 - waterViewDot, 2.4);
      float waterGlint = 0.5 + 0.5 * sin(
        vWaterWorldPosition.x * 0.34 +
        vWaterWorldPosition.z * 0.29 +
        uTime * 0.22
      );
      float waterHighlight = waterFresnel * 0.10 + waterGlint * 0.025;
      diffuseColor.rgb += vec3(0.10, 0.22, 0.27) * waterHighlight;
      `
    );
  };

  return { terrainMaterial, waterMaterial, atlasTexture, waterUniforms };
}

export function getAtlasUVBounds(tileIndex: number): { u0: number; v0: number; u1: number; v1: number } {
  const col = tileIndex % ATLAS_COLS;
  const row = Math.floor(tileIndex / ATLAS_COLS);
  // Inset slightly by half a texel to eliminate atlas bleeding seams
  const padU = 0.002;
  const padV = 0.002;
  const u0 = col / ATLAS_COLS + padU;
  const u1 = (col + 1) / ATLAS_COLS - padU;
  // Canvas Y=0 is top; UV V=1 is top
  const v1 = 1 - row / ATLAS_ROWS - padV;
  const v0 = 1 - (row + 1) / ATLAS_ROWS + padV;
  return { u0, v0, u1, v1 };
}
