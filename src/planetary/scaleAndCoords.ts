/**
 * Authoritative 1:1000 Planetary Scale, Geodetic/ECEF Coordinates,
 * Local Tangent ENU Frames, Earth–Moon Transforms, and Floating Origin.
 *
 * SINGLE SOURCE OF TRUTH: No scattered planetary scale constants elsewhere.
 * All physical coordinates are stored in IEEE-754 double precision (64-bit float),
 * providing sub-nanometer precision even at Earth–Moon orbital distance (384,400 m).
 */

export type CelestialBodyId = 'earth' | 'moon';

export interface Vec3d {
  x: number;
  y: number;
  z: number;
}

export interface GeodeticCoord {
  body: CelestialBodyId;
  /** Geodetic latitude in degrees [-90, +90] */
  latDeg: number;
  /** Geodetic longitude in degrees [-180, +180) */
  lonDeg: number;
  /** Altitude above body mean spherical radius in canonical 1:1000 meters */
  altM: number;
}

export interface LocalEnuFrame {
  body: CelestialBodyId;
  geodetic: GeodeticCoord;
  /** Anchor position in body-centered ECEF canonical meters */
  origin: Vec3d;
  /** Unit vector pointing local East (+longitude) */
  east: Vec3d;
  /** Unit vector pointing local North (+latitude) */
  north: Vec3d;
  /** Unit vector pointing local Up (outward surface normal) */
  up: Vec3d;
}

export interface BodyPhysicalSpec {
  id: CelestialBodyId;
  name: string;
  /** Mean spherical radius in canonical 1:1000 meters */
  meanRadiusM: number;
  /** Mean diameter in canonical 1:1000 meters */
  meanDiameterM: number;
  /** Equatorial radius in canonical 1:1000 meters */
  equatorialRadiusM: number;
  /** Equatorial diameter in canonical 1:1000 meters */
  equatorialDiameterM: number;
  /** Polar radius in canonical 1:1000 meters */
  polarRadiusM: number;
  /** Surface area in canonical km² */
  surfaceAreaKm2: number;
  /** Equatorial circumference in canonical km */
  equatorialCircumferenceKm: number;
  /** Surface gravity magnitude in m/s² (preserved real physical gravity) */
  surfaceGravityMs2: number;
  /** Whether body has a breathable/scattering atmosphere */
  hasAtmosphere: boolean;
  /** Highest known terrain elevation above datum in canonical 1:1000 meters */
  maxElevationCanonicalM: number;
  /** Lowest known terrain/bathymetry elevation in canonical 1:1000 meters */
  minElevationCanonicalM: number;
}

export interface MoonOrbitalState {
  simDay: number;
  /** Moon center in Earth-centered canonical ECEF meters (exact distance = 384,400 m) */
  centerEcef: Vec3d;
  /** Center-to-center distance from Earth in canonical meters */
  distanceM: number;
  /** Orbital phase angle in radians */
  phaseRad: number;
  /** Simplified orbital model metadata */
  modelDescription: string;
}

// ============================================================================
// AUTHORITATIVE 1:1000 SCALE CONSTANTS (Single Source of Truth)
// ============================================================================

export const PLANETARY_SCALE_DENOMINATOR = 1000;
export const PLANETARY_SCALE_FACTOR = 1 / PLANETARY_SCALE_DENOMINATOR;

// Earth (1:1000 of real WGS84 / IUGG Earth)
export const EARTH_MEAN_RADIUS_M = 6371.0;
export const EARTH_MEAN_DIAMETER_M = 12742.0;
export const EARTH_EQUATORIAL_RADIUS_M = 6378.137;
export const EARTH_EQUATORIAL_DIAMETER_M = 12756.274;
export const EARTH_POLAR_RADIUS_M = 6356.752;
export const EARTH_SURFACE_AREA_KM2 = 510.072; // ~510 km² at 1:1000
export const EARTH_EQUATORIAL_CIRCUMFERENCE_KM =
  (2 * Math.PI * EARTH_EQUATORIAL_RADIUS_M) / 1000; // ~40.075017 km
export const EARTH_GRAVITY_MS2 = 9.80665;

// Moon (1:1000 of real IAU Moon)
export const MOON_MEAN_RADIUS_M = 1737.4;
export const MOON_MEAN_DIAMETER_M = 3474.8;
export const MOON_EQUATORIAL_RADIUS_M = 1738.1;
export const MOON_POLAR_RADIUS_M = 1736.0;
export const MOON_SURFACE_AREA_KM2 =
  (4 * Math.PI * MOON_MEAN_RADIUS_M * MOON_MEAN_RADIUS_M) / 1_000_000; // ~37.932 km²
export const MOON_EQUATORIAL_CIRCUMFERENCE_KM =
  (2 * Math.PI * MOON_EQUATORIAL_RADIUS_M) / 1000; // ~10.921 km
export const MOON_GRAVITY_MS2 = 1.62; // ~1/6 Earth gravity (0.1652 g)

// Earth–Moon Separation (NEVER compressed!)
export const EARTH_MOON_MEAN_DISTANCE_M = 384400.0; // 384.4 km center-to-center
export const EARTH_MOON_SURFACE_GAP_M =
  EARTH_MOON_MEAN_DISTANCE_M - EARTH_MEAN_RADIUS_M - MOON_MEAN_RADIUS_M; // 376,291.6 m
export const MOON_SIDEREAL_ORBIT_DAYS = 27.321661;
export const MOON_ORBIT_INCLINATION_DEG = 5.145;

// Human & Local Voxel Canonical 1:1000 Scale
export const REAL_HUMAN_HEIGHT_M = 1.7;
export const CANONICAL_HUMAN_HEIGHT_M = REAL_HUMAN_HEIGHT_M * PLANETARY_SCALE_FACTOR; // 0.0017 m (1.7 mm)
export const REAL_VOXEL_SIZE_M = 1.0;
export const CANONICAL_VOXEL_SIZE_M = REAL_VOXEL_SIZE_M * PLANETARY_SCALE_FACTOR; // 0.001 m (1 mm)

/**
 * Isolated rendering presentation note:
 * In canonical planetary space, 1 local voxel = 0.001 m (1 mm) and 1 adult human = 0.0017 m (1.7 mm).
 * When the observer zooms into a local voxel settlement, the local render stage displays the local
 * tangent voxel neighborhood at 1 render-unit = 1 local meter (1000x camera magnification relative to
 * planetary meters) strictly in the visual presentation layer while canonical ECEF/geodetic coordinates
 * and physics remain exact 1:1000 scale.
 */
export const LOCAL_RENDER_PRESENTATION_SCALE = PLANETARY_SCALE_DENOMINATOR;

export const BODY_SPECS: Record<CelestialBodyId, BodyPhysicalSpec> = {
  earth: {
    id: 'earth',
    name: 'Earth',
    meanRadiusM: EARTH_MEAN_RADIUS_M,
    meanDiameterM: EARTH_MEAN_DIAMETER_M,
    equatorialRadiusM: EARTH_EQUATORIAL_RADIUS_M,
    equatorialDiameterM: EARTH_EQUATORIAL_DIAMETER_M,
    polarRadiusM: EARTH_POLAR_RADIUS_M,
    surfaceAreaKm2: EARTH_SURFACE_AREA_KM2,
    equatorialCircumferenceKm: EARTH_EQUATORIAL_CIRCUMFERENCE_KM,
    surfaceGravityMs2: EARTH_GRAVITY_MS2,
    hasAtmosphere: true,
    maxElevationCanonicalM: 8.84886,
    minElevationCanonicalM: -10.984,
  },
  moon: {
    id: 'moon',
    name: 'Moon',
    meanRadiusM: MOON_MEAN_RADIUS_M,
    meanDiameterM: MOON_MEAN_DIAMETER_M,
    equatorialRadiusM: MOON_EQUATORIAL_RADIUS_M,
    equatorialDiameterM: MOON_EQUATORIAL_RADIUS_M * 2,
    polarRadiusM: MOON_POLAR_RADIUS_M,
    surfaceAreaKm2: MOON_SURFACE_AREA_KM2,
    equatorialCircumferenceKm: MOON_EQUATORIAL_CIRCUMFERENCE_KM,
    surfaceGravityMs2: MOON_GRAVITY_MS2,
    hasAtmosphere: false,
    maxElevationCanonicalM: 10.786,
    minElevationCanonicalM: -9.12,
  },
};

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;

// ============================================================================
// ANGLE & COORDINATE NORMALIZATION (Poles & Antimeridian Safe)
// ============================================================================

/** Clamps latitude safely into [-90, +90] degrees. */
export function clampLatDeg(latDeg: number): number {
  if (!Number.isFinite(latDeg)) return 0;
  return Math.max(-90, Math.min(90, latDeg));
}

/**
 * Wraps longitude cleanly into [-180, +180) degrees across any number of wraps,
 * handling the ±180° antimeridian seam deterministically.
 */
export function normalizeLonDeg(lonDeg: number): number {
  if (!Number.isFinite(lonDeg)) return 0;
  let wrapped = ((lonDeg + 180) % 360 + 360) % 360 - 180;
  // Normalize -0 to +0
  if (Object.is(wrapped, -0)) wrapped = 0;
  return wrapped;
}

/** Shortest signed angular difference (lonB - lonA) in [-180, +180] degrees across antimeridian. */
export function deltaLonDeg(lonADeg: number, lonBDeg: number): number {
  const diff = normalizeLonDeg(lonBDeg - lonADeg);
  return diff === -180 ? 180 : diff;
}

export function getBodySpec(body: CelestialBodyId): BodyPhysicalSpec {
  return BODY_SPECS[body];
}

// ============================================================================
// GEODETIC <-> PLANETARY ECEF TRANSFORMS (Right-Handed Y-Up)
// +Y = North Pole, +X = (lat 0°, lon 0°), -Z = (lat 0°, lon +90°E)
// ============================================================================

export function geodeticToEcef(
  latDeg: number,
  lonDeg: number,
  altM = 0,
  body: CelestialBodyId = 'earth'
): Vec3d {
  const lat = clampLatDeg(latDeg) * DEG_TO_RAD;
  const lon = normalizeLonDeg(lonDeg) * DEG_TO_RAD;
  const r = BODY_SPECS[body].meanRadiusM + altM;
  const cosLat = Math.cos(lat);
  return {
    x: r * cosLat * Math.cos(lon),
    y: r * Math.sin(lat),
    z: -r * cosLat * Math.sin(lon),
  };
}

export function ecefToGeodetic(
  pos: Vec3d,
  body: CelestialBodyId = 'earth'
): GeodeticCoord {
  const r = Math.hypot(pos.x, pos.y, pos.z);
  const spec = BODY_SPECS[body];
  if (r < 1e-12) {
    return { body, latDeg: 0, lonDeg: 0, altM: -spec.meanRadiusM };
  }
  const sinLat = Math.max(-1, Math.min(1, pos.y / r));
  const latDeg = Math.asin(sinLat) * RAD_TO_DEG;
  const horiz = Math.hypot(pos.x, pos.z);
  const lonDeg = horiz < 1e-12 ? 0 : normalizeLonDeg(Math.atan2(-pos.z, pos.x) * RAD_TO_DEG);
  return {
    body,
    latDeg,
    lonDeg,
    altM: r - spec.meanRadiusM,
  };
}

/** Unit sphere normal at (latDeg, lonDeg) in body-centered ECEF. */
export function geodeticSurfaceNormal(latDeg: number, lonDeg: number): Vec3d {
  const lat = clampLatDeg(latDeg) * DEG_TO_RAD;
  const lon = normalizeLonDeg(lonDeg) * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return {
    x: cosLat * Math.cos(lon),
    y: Math.sin(lat),
    z: -cosLat * Math.sin(lon),
  };
}

// ============================================================================
// LOCAL TANGENT ENU FRAME & SPHERICAL GRAVITY
// East × North = Up (exact right-handed orthonormal basis everywhere, even at poles)
// ============================================================================

export function computeLocalEnuFrame(
  latDeg: number,
  lonDeg: number,
  altM = 0,
  body: CelestialBodyId = 'earth'
): LocalEnuFrame {
  const clampedLat = clampLatDeg(latDeg);
  const normLon = normalizeLonDeg(lonDeg);
  const lat = clampedLat * DEG_TO_RAD;
  const lon = normLon * DEG_TO_RAD;

  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  const east: Vec3d = {
    x: -sinLon,
    y: 0,
    z: -cosLon,
  };

  const north: Vec3d = {
    x: -sinLat * cosLon,
    y: cosLat,
    z: sinLat * sinLon,
  };

  const up: Vec3d = {
    x: cosLat * cosLon,
    y: sinLat,
    z: -cosLat * sinLon,
  };

  const r = BODY_SPECS[body].meanRadiusM + altM;
  const origin: Vec3d = {
    x: up.x * r,
    y: up.y * r,
    z: up.z * r,
  };

  return {
    body,
    geodetic: { body, latDeg: clampedLat, lonDeg: normLon, altM },
    origin,
    east,
    north,
    up,
  };
}

/** Transforms local ENU canonical-meter offsets (e, n, u) into body-centered ECEF. */
export function localEnuToEcef(frame: LocalEnuFrame, eastM: number, northM: number, upM: number): Vec3d {
  return {
    x: frame.origin.x + frame.east.x * eastM + frame.north.x * northM + frame.up.x * upM,
    y: frame.origin.y + frame.east.y * eastM + frame.north.y * northM + frame.up.y * upM,
    z: frame.origin.z + frame.east.z * eastM + frame.north.z * northM + frame.up.z * upM,
  };
}

/** Projects a body-centered ECEF position into local ENU canonical-meter offsets. */
export function ecefToLocalEnu(frame: LocalEnuFrame, ecef: Vec3d): { eastM: number; northM: number; upM: number } {
  const dx = ecef.x - frame.origin.x;
  const dy = ecef.y - frame.origin.y;
  const dz = ecef.z - frame.origin.z;
  return {
    eastM: dx * frame.east.x + dy * frame.east.y + dz * frame.east.z,
    northM: dx * frame.north.x + dy * frame.north.y + dz * frame.north.z,
    upM: dx * frame.up.x + dy * frame.up.y + dz * frame.up.z,
  };
}

/**
 * Converts local voxel coordinates (lx, ly, lz in local 1m voxel units relative to settlement anchor)
 * into exact canonical 1:1000 planetary ECEF coordinates.
 * Convention: +lx = East, -lz = North, +ly = Up (standard Three.js XZ ground plane).
 */
export function localVoxelToPlanetaryEcef(
  frame: LocalEnuFrame,
  localVoxelX: number,
  localVoxelY: number,
  localVoxelZ: number,
  anchorLocalX = 0,
  anchorLocalY = 0,
  anchorLocalZ = 0
): Vec3d {
  const eastM = (localVoxelX - anchorLocalX) * CANONICAL_VOXEL_SIZE_M;
  const northM = -(localVoxelZ - anchorLocalZ) * CANONICAL_VOXEL_SIZE_M;
  const upM = (localVoxelY - anchorLocalY) * CANONICAL_VOXEL_SIZE_M;
  return localEnuToEcef(frame, eastM, northM, upM);
}

/**
 * Returns local spherical gravity acceleration vector (m/s²) pointing toward body center.
 * Earth = 9.80665 m/s², Moon = 1.62 m/s² (~1/6 Earth).
 */
export function getSurfaceGravityVector(
  bodyCenteredEcef: Vec3d,
  body: CelestialBodyId = 'earth'
): Vec3d {
  const r = Math.hypot(bodyCenteredEcef.x, bodyCenteredEcef.y, bodyCenteredEcef.z);
  const g = BODY_SPECS[body].surfaceGravityMs2;
  if (r < 1e-12) return { x: 0, y: -g, z: 0 };
  const inv = -g / r;
  return {
    x: bodyCenteredEcef.x * inv,
    y: bodyCenteredEcef.y * inv,
    z: bodyCenteredEcef.z * inv,
  };
}

/**
 * Computes great-circle surface distance in canonical 1:1000 meters using Haversine formula.
 */
export function greatCircleDistanceM(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
  body: CelestialBodyId = 'earth'
): number {
  const lat1 = clampLatDeg(lat1Deg) * DEG_TO_RAD;
  const lat2 = clampLatDeg(lat2Deg) * DEG_TO_RAD;
  const dLat = (clampLatDeg(lat2Deg) - clampLatDeg(lat1Deg)) * DEG_TO_RAD;
  const dLon = deltaLonDeg(lon1Deg, lon2Deg) * DEG_TO_RAD;

  const sinDLat = Math.sin(dLat * 0.5);
  const sinDLon = Math.sin(dLon * 0.5);
  const a = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  const c = 2 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));
  return BODY_SPECS[body].meanRadiusM * c;
}

// ============================================================================
// EARTH <-> MOON ORBITAL FRAME TRANSFORMS (Exact 384,400 m Separation)
// ============================================================================

/**
 * Simplified circular inclined sidereal orbital model for the Moon at exact 1:1000 separation.
 * - Mean center-to-center distance: 384,400 m (384.4 km, uncompressed)
 * - Sidereal period: 27.321661 simulated days
 * - Orbital inclination relative to Earth equatorial plane: 5.145°
 */
export function computeMoonOrbitalState(simDayFloat: number): MoonOrbitalState {
  const phaseRad = ((simDayFloat / MOON_SIDEREAL_ORBIT_DAYS) * Math.PI * 2) % (Math.PI * 2);
  const incRad = MOON_ORBIT_INCLINATION_DEG * DEG_TO_RAD;

  const cosP = Math.cos(phaseRad);
  const sinP = Math.sin(phaseRad);
  const x = EARTH_MOON_MEAN_DISTANCE_M * cosP;
  const y = EARTH_MOON_MEAN_DISTANCE_M * sinP * Math.sin(incRad);
  const z = -EARTH_MOON_MEAN_DISTANCE_M * sinP * Math.cos(incRad);

  return {
    simDay: simDayFloat,
    centerEcef: { x, y, z },
    distanceM: Math.hypot(x, y, z),
    phaseRad,
    modelDescription: 'Circular inclined sidereal orbit (R=384,400m, T=27.321661d, i=5.145°)',
  };
}

/** Transforms a Moon-centered ECEF coordinate into Earth-centered planetary ECEF. */
export function moonLocalEcefToEarthEcef(moonLocal: Vec3d, simDayFloat: number): Vec3d {
  const orbit = computeMoonOrbitalState(simDayFloat);
  return {
    x: orbit.centerEcef.x + moonLocal.x,
    y: orbit.centerEcef.y + moonLocal.y,
    z: orbit.centerEcef.z + moonLocal.z,
  };
}

/** Transforms an Earth-centered planetary ECEF coordinate into Moon-centered ECEF. */
export function earthEcefToMoonLocalEcef(earthPos: Vec3d, simDayFloat: number): Vec3d {
  const orbit = computeMoonOrbitalState(simDayFloat);
  return {
    x: earthPos.x - orbit.centerEcef.x,
    y: earthPos.y - orbit.centerEcef.y,
    z: earthPos.z - orbit.centerEcef.z,
  };
}

// ============================================================================
// FLOATING ORIGIN FOR FLOAT32 RENDERING PRECISION
// ============================================================================

/**
 * Maintains a double-precision floating origin so Three.js Float32 buffers and matrices
 * never experience precision jitter or z-fighting across 384,400 m (Moon) down to 0.0017 m (human).
 */
export class FloatingOrigin {
  private origin: Vec3d = { x: 0, y: 0, z: 0 };
  public recenterCount = 0;

  public getOrigin(): Vec3d {
    return { ...this.origin };
  }

  public setOrigin(pos: Vec3d): void {
    this.origin.x = pos.x;
    this.origin.y = pos.y;
    this.origin.z = pos.z;
    this.recenterCount++;
  }

  /**
   * Recenters the floating origin if the camera/anchor has moved beyond thresholdM,
   * keeping all near-camera Float32 coordinates bounded within small magnitudes.
   */
  public recenterIfNeeded(cameraWorldPos: Vec3d, thresholdM = 500): boolean {
    const dx = cameraWorldPos.x - this.origin.x;
    const dy = cameraWorldPos.y - this.origin.y;
    const dz = cameraWorldPos.z - this.origin.z;
    if (dx * dx + dy * dy + dz * dz >= thresholdM * thresholdM) {
      this.setOrigin(cameraWorldPos);
      return true;
    }
    return false;
  }

  /** Subtracts double-precision origin before producing Float32-safe render coordinates. */
  public worldToRender(worldPos: Vec3d): Vec3d {
    return {
      x: worldPos.x - this.origin.x,
      y: worldPos.y - this.origin.y,
      z: worldPos.z - this.origin.z,
    };
  }

  /** Reconstructs exact double-precision planetary coordinates from render-space coordinates. */
  public renderToWorld(renderPos: Vec3d): Vec3d {
    return {
      x: renderPos.x + this.origin.x,
      y: renderPos.y + this.origin.y,
      z: renderPos.z + this.origin.z,
    };
  }

  /**
   * Estimates Float32 ULP quantization error (meters) at a given distance from the active floating origin.
   * IEEE-754 float32 has 23 mantissa bits (~1.19e-7 relative precision).
   */
  public static estimateFloat32ErrorM(distanceFromOriginM: number): number {
    return Math.abs(distanceFromOriginM) * 1.1920929e-7;
  }
}

/** Formats canonical geodetic coordinates nicely for UI/diagnostics (e.g. "35.68°N, 139.69°E"). */
export function formatGeodeticCoord(latDeg: number, lonDeg: number): string {
  const latHemi = latDeg >= 0 ? 'N' : 'S';
  const lonHemi = lonDeg >= 0 ? 'E' : 'W';
  return `${Math.abs(latDeg).toFixed(2)}°${latHemi}, ${Math.abs(lonDeg).toFixed(2)}°${lonHemi}`;
}
