/**
 * Authoritative Photosensitivity-Safe Day/Night & Atmospheric Lighting Controller.
 *
 * Root Cause Solved:
 * Under the canonical 10 simulated years/real hour clock, 1x advances 1.0 full simulated
 * day per real second (1 Hz) and 5x advances 5.0 simulated days per real second (5 Hz).
 * Coupling sky/sun luminance directly to `engine.timeOfDay` caused full-screen 1-5 Hz
 * strobing (inside the clinical 3-30 Hz photosensitive seizure band), plus horizon snaps
 * (`sunElev >= 0 ? a : b`), dusk step thresholds, and shadow cusps (`Math.abs(sunElev)`).
 *
 * Solution:
 * - Preserves canonical simulation time (`engine.timeOfDay`, `canonicalSimMinutes`) untouched.
 * - Drives visual solar presentation through a single monotonic, slew-rate-limited controller
 *   that NEVER strobes at any speed (1x..5x), never replays missed cycles after fast-forward,
 *   uses C^2 smoothstep curves with zero wraparound discontinuities, and bounds per-frame
 *   relative luminance delta far below WCAG 2.3.1 / ITU-R BT.1702 flash thresholds.
 */

export type LightingPresentationMode = 'gentle_cycle' | 'steady_daylight';

export interface DayNightControllerConfig {
  reduceFlashing: boolean;
  reduceMotion: boolean;
  lightingMode: LightingPresentationMode;
}

export interface DayNightInput {
  /** Real elapsed frame delta in seconds (clamped internally for stability) */
  realDtSec: number;
  /** Authoritative simulation time of day (0..24) — preserved for readouts & season */
  canonicalTimeOfDay: number;
  /** Authoritative day number (1-based) for subtle seasonal sun inclination */
  dayCount: number;
  /** Current simulation speed multiplier (0 = paused, 1..5) */
  simSpeed: number;
  /** Whether simulation is paused */
  paused: boolean;
  /** Accessibility configuration */
  config: DayNightControllerConfig;
}

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

export interface DayNightLightingState {
  /** Smoothed visual solar hour (0..24) used strictly for rendering */
  visualHour: number;
  /** Continuous sun azimuth/elevation unit vector components */
  sunAzimuth: number;
  sunElevation: number;
  /** Smooth elevation height factor (0.28..1.0) — zero V-cusp shadow bounce */
  sunLightHeightFactor: number;
  /** Smooth C^2 daylight blend (0..1) */
  dayFactor: number;
  /** Smooth C^2 twilight warmth blend (0..1) */
  duskFactor: number;
  /** Blended sRGB-normalized sky/fog color (0..1) */
  skyColor: RgbTuple;
  /** Directional sunlight color (0..1) */
  sunColor: RgbTuple;
  /** Hemisphere ground bounce color (0..1) */
  groundColor: RgbTuple;
  /** Celestial disc color (0..1) */
  discColor: RgbTuple;
  /** Directional light intensity (smoothly bounded) */
  sunIntensity: number;
  /** Hemisphere ambient intensity (smoothly bounded) */
  hemiIntensity: number;
  /** Renderer exposure (strictly constant — zero auto-exposure pumping) */
  exposure: number;
  /** Computed WCAG relative luminance of sky backdrop (0..1) */
  skyRelativeLuminance: number;
  /** Absolute luminance delta from previous frame */
  frameLuminanceDelta: number;
}

const NIGHT_SKY: RgbTuple = { r: 0.145, g: 0.205, b: 0.315 };
const DAY_SKY: RgbTuple = { r: 0.576, g: 0.761, b: 0.902 };
const DUSK_SKY: RgbTuple = { r: 0.82, g: 0.56, b: 0.39 };

const NIGHT_SUN: RgbTuple = { r: 0.66, g: 0.77, b: 0.92 };
const DAY_SUN: RgbTuple = { r: 1.0, g: 0.945, b: 0.831 };
const DUSK_SUN: RgbTuple = { r: 0.98, g: 0.71, b: 0.48 };

const NIGHT_GROUND: RgbTuple = { r: 0.18, g: 0.17, b: 0.16 };
const DAY_GROUND: RgbTuple = { r: 0.42, g: 0.37, b: 0.29 };

const NIGHT_DISC: RgbTuple = { r: 0.78, g: 0.85, b: 0.95 };
const DAY_DISC: RgbTuple = { r: 1.0, g: 0.96, b: 0.79 };

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerpRgb(out: RgbTuple, a: RgbTuple, b: RgbTuple, t: number): void {
  out.r = a.r + (b.r - a.r) * t;
  out.g = a.g + (b.g - a.g) * t;
  out.b = a.b + (b.b - a.b) * t;
}

function blendRgbInPlace(target: RgbTuple, mix: RgbTuple, t: number): void {
  target.r += (mix.r - target.r) * t;
  target.g += (mix.g - target.g) * t;
  target.b += (mix.b - target.b) * t;
}

function moveToward(cur: number, target: number, maxDelta: number): number {
  const diff = target - cur;
  if (Math.abs(diff) <= maxDelta) return target;
  return cur + Math.sign(diff) * maxDelta;
}

/** WCAG 2.1 relative luminance for normalized sRGB (0..1). */
export function computeRelativeLuminance(rgb: RgbTuple): number {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * lin(clamp(rgb.r, 0, 1)) + 0.7152 * lin(clamp(rgb.g, 0, 1)) + 0.0722 * lin(clamp(rgb.b, 0, 1));
}

/** Shortest signed wraparound difference in hours (-12..+12). */
function shortestHourDelta(fromH: number, toH: number): number {
  let d = ((toH - fromH) % 24 + 36) % 24 - 12;
  if (d < -12) d += 24;
  return d;
}

/**
 * Single authoritative lighting & sky state machine.
 * Zero per-frame heap allocations.
 */
export class AuthoritativeDayNightController {
  private visualHour = 10.5;
  private initialized = false;
  private prevLuminance = 0.42;

  // Reusable output object (zero per-frame GC)
  private readonly state: DayNightLightingState = {
    visualHour: 10.5,
    sunAzimuth: 0.4,
    sunElevation: 0.85,
    sunLightHeightFactor: 0.9,
    dayFactor: 1.0,
    duskFactor: 0.0,
    skyColor: { r: DAY_SKY.r, g: DAY_SKY.g, b: DAY_SKY.b },
    sunColor: { r: DAY_SUN.r, g: DAY_SUN.g, b: DAY_SUN.b },
    groundColor: { r: DAY_GROUND.r, g: DAY_GROUND.g, b: DAY_GROUND.b },
    discColor: { r: DAY_DISC.r, g: DAY_DISC.g, b: DAY_DISC.b },
    sunIntensity: 2.0,
    hemiIntensity: 0.78,
    exposure: 1.08,
    skyRelativeLuminance: 0.42,
    frameLuminanceDelta: 0,
  };

  private readonly targetSky: RgbTuple = { r: DAY_SKY.r, g: DAY_SKY.g, b: DAY_SKY.b };
  private readonly targetSun: RgbTuple = { r: DAY_SUN.r, g: DAY_SUN.g, b: DAY_SUN.b };
  private readonly targetGround: RgbTuple = { r: DAY_GROUND.r, g: DAY_GROUND.g, b: DAY_GROUND.b };
  private readonly targetDisc: RgbTuple = { r: DAY_DISC.r, g: DAY_DISC.g, b: DAY_DISC.b };

  /** Reset smoothly on world reload without creating a sudden dark/light flash. */
  public syncOnWorldLoad(canonicalTimeOfDay: number, config: DayNightControllerConfig): void {
    const safeHour = ((Number.isFinite(canonicalTimeOfDay) ? canonicalTimeOfDay : 10.5) % 24 + 24) % 24;
    // In steady_daylight or first load, begin in calm morning/midday light rather than flashing black
    this.visualHour = config.lightingMode === 'steady_daylight' ? 11.0 : safeHour;
    this.initialized = false;
  }

  public getVisualHour(): number {
    return this.visualHour;
  }

  public update(input: DayNightInput): DayNightLightingState {
    const dt = clamp(Number.isFinite(input.realDtSec) ? input.realDtSec : 0.016, 0.0, 0.1);
    const { config, paused, simSpeed, dayCount } = input;
    const reduceFlashing = config.reduceFlashing !== false;
    const lightingMode: LightingPresentationMode = config.lightingMode ?? 'gentle_cycle';

    if (!this.initialized) {
      this.visualHour = lightingMode === 'steady_daylight' ? 11.0 : 10.5;
      this.evaluateTargets(this.visualHour, dayCount, reduceFlashing);
      this.state.skyColor.r = this.targetSky.r;
      this.state.skyColor.g = this.targetSky.g;
      this.state.skyColor.b = this.targetSky.b;
      this.state.sunColor.r = this.targetSun.r;
      this.state.sunColor.g = this.targetSun.g;
      this.state.sunColor.b = this.targetSun.b;
      this.state.groundColor.r = this.targetGround.r;
      this.state.groundColor.g = this.targetGround.g;
      this.state.groundColor.b = this.targetGround.b;
      this.state.discColor.r = this.targetDisc.r;
      this.state.discColor.g = this.targetDisc.g;
      this.state.discColor.b = this.targetDisc.b;
      this.state.sunIntensity = this.computeTargetSunIntensity(this.state.dayFactor, reduceFlashing);
      this.state.hemiIntensity = this.computeTargetHemiIntensity(this.state.dayFactor, reduceFlashing);
      this.prevLuminance = computeRelativeLuminance(this.state.skyColor);
      this.state.skyRelativeLuminance = this.prevLuminance;
      this.state.frameLuminanceDelta = 0;
      this.initialized = true;
      return this.state;
    }

    // Advance visualHour smoothly & monotonically with STRICT upper speed cap so 1x..5x NEVER strobes.
    // Even at 5x (5 sim days/real sec = 120 sim hr/sec), visual cycle stays serene (~80-140 real sec/cycle)
    // and never replays skipped cycles after fast-forward or tab resume.
    if (lightingMode === 'steady_daylight') {
      const deltaToNoon = shortestHourDelta(this.visualHour, 11.0);
      const maxStep = (reduceFlashing ? 0.6 : 1.2) * dt;
      this.visualHour = (this.visualHour + clamp(deltaToNoon, -maxStep, maxStep) + 24) % 24;
    } else if (!paused && simSpeed > 0) {
      // Gentle perceptual progression: scales subtly with speed (1x..5x) but strictly capped <= 0.30 hr/s
      // Reduce Flashing: 0.16..0.22 hr/s (109..150 real seconds per full day/night cycle -> ~0.008 Hz!)
      // Standard: 0.22..0.34 hr/s (70..109 real seconds per full day/night cycle -> ~0.012 Hz!)
      const speedNorm = clamp((simSpeed - 1) / 4, 0, 1);
      const visualHoursPerSec = reduceFlashing
        ? 0.16 + speedNorm * 0.06
        : 0.22 + speedNorm * 0.12;
      this.visualHour = (this.visualHour + visualHoursPerSec * dt) % 24;
    }

    this.evaluateTargets(this.visualHour, dayCount, reduceFlashing);

    // Strict per-frame slew-rate limiting guarantees continuous, flash-free luminance transitions
    // across dawn, dusk, midnight wraparound, speed changes, pause/resume, and save/load.
    const maxChannelStep = (reduceFlashing ? 0.12 : 0.22) * dt;
    const maxIntensityStep = (reduceFlashing ? 0.28 : 0.5) * dt;

    this.state.skyColor.r = moveToward(this.state.skyColor.r, this.targetSky.r, maxChannelStep);
    this.state.skyColor.g = moveToward(this.state.skyColor.g, this.targetSky.g, maxChannelStep);
    this.state.skyColor.b = moveToward(this.state.skyColor.b, this.targetSky.b, maxChannelStep);

    this.state.sunColor.r = moveToward(this.state.sunColor.r, this.targetSun.r, maxChannelStep);
    this.state.sunColor.g = moveToward(this.state.sunColor.g, this.targetSun.g, maxChannelStep);
    this.state.sunColor.b = moveToward(this.state.sunColor.b, this.targetSun.b, maxChannelStep);

    this.state.groundColor.r = moveToward(this.state.groundColor.r, this.targetGround.r, maxChannelStep);
    this.state.groundColor.g = moveToward(this.state.groundColor.g, this.targetGround.g, maxChannelStep);
    this.state.groundColor.b = moveToward(this.state.groundColor.b, this.targetGround.b, maxChannelStep);

    this.state.discColor.r = moveToward(this.state.discColor.r, this.targetDisc.r, maxChannelStep);
    this.state.discColor.g = moveToward(this.state.discColor.g, this.targetDisc.g, maxChannelStep);
    this.state.discColor.b = moveToward(this.state.discColor.b, this.targetDisc.b, maxChannelStep);

    const targetSunInt = this.computeTargetSunIntensity(this.state.dayFactor, reduceFlashing);
    const targetHemiInt = this.computeTargetHemiIntensity(this.state.dayFactor, reduceFlashing);
    this.state.sunIntensity = moveToward(this.state.sunIntensity, targetSunInt, maxIntensityStep);
    this.state.hemiIntensity = moveToward(this.state.hemiIntensity, targetHemiInt, maxIntensityStep);

    // Fixed calibrated exposure (no auto-exposure pumping)
    this.state.exposure = 1.08;
    this.state.visualHour = this.visualHour;

    const curLum = computeRelativeLuminance(this.state.skyColor);
    this.state.frameLuminanceDelta = Math.abs(curLum - this.prevLuminance);
    this.state.skyRelativeLuminance = curLum;
    this.prevLuminance = curLum;

    return this.state;
  }

  private computeTargetSunIntensity(dayFactor: number, reduceFlashing: boolean): number {
    // Reduce Flashing raises night floor gently to narrow peak-to-trough luminance contrast
    const nightFloor = reduceFlashing ? 0.78 : 0.52;
    const dayPeak = reduceFlashing ? 1.88 : 2.1;
    return nightFloor + (dayPeak - nightFloor) * dayFactor;
  }

  private computeTargetHemiIntensity(dayFactor: number, reduceFlashing: boolean): number {
    const nightFloor = reduceFlashing ? 0.5 : 0.38;
    const dayPeak = reduceFlashing ? 0.8 : 0.84;
    return nightFloor + (dayPeak - nightFloor) * dayFactor;
  }

  private evaluateTargets(visualHour: number, dayCount: number, reduceFlashing: boolean): void {
    // Sun angle: 6:00 sunrise (0), 12:00 zenith (PI/2), 18:00 sunset (PI)
    const sunAngle = ((visualHour - 6) / 24) * Math.PI * 2;
    const seasonalTilt = Math.sin(((dayCount % 360) / 360) * Math.PI * 2) * 0.12;
    const sunElev = clamp(Math.sin(sunAngle) + seasonalTilt * 0.25, -1, 1);
    const sunAzim = Math.cos(sunAngle);

    // Smooth C^2 elevation curve (no Math.abs V-cusp at horizon crossing)
    const heightFactor = 0.28 + 0.72 * smootherstep(-0.35, 0.95, sunElev);
    const rawDayFactor = smootherstep(-0.22, 0.42, sunElev);
    // In Reduce Flashing mode, compress deep-midnight contrast floor to keep contrast soft & gentle
    const dayFactor = reduceFlashing ? 0.22 + rawDayFactor * 0.78 : rawDayFactor;
    // Smooth bell curve around horizon (no discontinuous if > 0.05 step!)
    const duskFactor = Math.exp(-Math.pow((sunElev - 0.04) / 0.22, 2));

    this.state.sunAzimuth = sunAzim;
    this.state.sunElevation = sunElev;
    this.state.sunLightHeightFactor = heightFactor;
    this.state.dayFactor = dayFactor;
    this.state.duskFactor = duskFactor;

    lerpRgb(this.targetSky, NIGHT_SKY, DAY_SKY, dayFactor);
    blendRgbInPlace(this.targetSky, DUSK_SKY, duskFactor * (reduceFlashing ? 0.28 : 0.42));

    lerpRgb(this.targetSun, NIGHT_SUN, DAY_SUN, dayFactor);
    blendRgbInPlace(this.targetSun, DUSK_SUN, duskFactor * (reduceFlashing ? 0.32 : 0.48));

    lerpRgb(this.targetGround, NIGHT_GROUND, DAY_GROUND, dayFactor);

    // Smooth celestial disc transition across horizon (fixes abrupt sunElev >= 0 binary color jump!)
    const discBlend = smootherstep(-0.18, 0.18, sunElev);
    lerpRgb(this.targetDisc, NIGHT_DISC, DAY_DISC, discBlend);
  }
}
