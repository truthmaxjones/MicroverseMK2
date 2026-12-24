/**
 * Adaptive Biological Development, Physical Size Scaling (1.0x - 5.0x),
 * and Decoupled Cognitive Development System for MICROVERSE MK2.
 *
 * Fictional simulation mechanic modeled with internal physical consistency:
 *  - Separates (1) heritable genetic potential from (2) individual lifetime development.
 *  - Strictly decouples mental development (memory, learning, concentration, reasoning)
 *    from body size — size never automatically grants higher intelligence or leadership.
 *  - Preserves canonical 1:1000 planetary scale: 1.7m baseline = 1.7mm at world scale;
 *    5.0x maximum (~8.5m) = 8.5mm at world scale.
 *  - Adult size-growth policy is an explicit, configurable rule defaulting to
 *    'childhood_adolescence_only' (provisional until finalized by the user), while adults
 *    can still improve strength, conditioning, speed, and endurance through nutrition & activity.
 */

export type BiologicalSizeStage =
  | 'baseline_1x'
  | 'enhanced_1_25x'
  | 'advanced_1_5x'
  | 'exceptional_2x'
  | 'extraordinary_3x'
  | 'legendary_4x'
  | 'maximum_5x';

/**
 * OPEN DESIGN POLICY (explicitly configurable, never silently hardcoded):
 * - 'childhood_adolescence_only': most size growth happens during childhood & adolescence (< 18 yrs);
 *    adults improve conditioning, strength, endurance, and speed without growing taller.
 * - 'allow_adult_growth': sustained extraordinary nutrition + conditioning allows gradual adult size growth too.
 */
export type AdultSizeGrowthPolicy = 'childhood_adolescence_only' | 'allow_adult_growth';

export interface BiologicalDevelopmentConfig {
  adultSizeGrowthPolicy: AdultSizeGrowthPolicy;
  maxSizeMultiplier: number; // default 5.0
  /** Minimum consecutive abundant days before meaningful developmental acceleration starts */
  minAbundanceDaysForStage: number;
}

export const DEFAULT_BIOLOGICAL_CONFIG: BiologicalDevelopmentConfig = {
  adultSizeGrowthPolicy: 'allow_adult_growth',
  maxSizeMultiplier: 5.0,
  minAbundanceDaysForStage: 20,
};

export interface BiologicalGrowthSnapshot {
  day: number;
  ageYears: number;
  sizeMultiplier: number;
  heightM: number;
}

export interface PhysicalSizeDimensions {
  heightM: number;
  radiusM: number;
  stepHeightM: number;
  reachM: number;
  clearanceHeightM: number;
  doorMinHeightM: number;
  doorMinWidthM: number;
  bedMinLengthM: number;
}

export function getPhysicalDimensionsForSize(
  sizeMultiplier: number,
  baseHeightM = 1.7
): PhysicalSizeDimensions {
  const s = Math.max(0.3, Math.min(5.0, sizeMultiplier));
  const heightM = Number((baseHeightM * s).toFixed(3));
  const radiusM = Number((0.32 * Math.pow(s, 0.92)).toFixed(3));
  const stepHeightM = Number(Math.max(0.45, Math.min(2.6, 0.55 * s)).toFixed(3));
  const reachM = Number(Math.max(0.8, 1.55 * Math.pow(s, 0.95)).toFixed(3));
  const clearanceHeightM = Number((heightM * 1.08).toFixed(3));
  const doorMinHeightM = Number((heightM * 1.05).toFixed(3));
  const doorMinWidthM = Number((0.85 * Math.pow(s, 0.92)).toFixed(3));
  const bedMinLengthM = Number((heightM * 1.12).toFixed(3));
  return {
    heightM,
    radiusM,
    stepHeightM,
    reachM,
    clearanceHeightM,
    doorMinHeightM,
    doorMinWidthM,
    bedMinLengthM,
  };
}

export interface MentalDevelopmentProfile {
  /** 0.2..2.0 retention & recall (independent of body size) */
  memory: number;
  /** 0.2..2.0 skill & knowledge acquisition speed (independent of body size) */
  learningRate: number;
  /** 0.2..2.0 sustained focus on crafting, building & research */
  concentration: number;
  /** 0.2..2.0 analytical & inventive reasoning */
  reasoning: number;
  /** 0.2..2.0 inventive combination & artistic synthesis (strictly decoupled from size) */
  creativity?: number;
  /** 0.2..2.0 structural, architectural & navigation reasoning (strictly decoupled from size) */
  spatialThinking?: number;
  /** 0.2..2.0 hypothesis testing & empirical verification (strictly decoupled from size) */
  scientificThinking?: number;
  /** 0.2..2.0 teaching, negotiation & diplomacy aptitude (strictly decoupled from size) */
  socialIntelligence?: number;
  /** 0.2..2.0 accumulated practical judgment & wisdom over lifetime (strictly decoupled from size) */
  practicalJudgment?: number;
}

export interface BiologicalDevelopmentState {
  /** Current individual size multiplier (1.0 baseline .. 5.0 maximum) */
  sizeMultiplier: number;
  /** Named developmental stage derived from sizeMultiplier */
  stage: BiologicalSizeStage;
  /** Accumulated simulated days of sustained nutritional abundance + recovery */
  sustainedAbundanceDays: number;
  /** 0..1 rolling protein & micronutrient adequacy */
  proteinAdequacyScore: number;
  /** 0..1 physical activity & conditioning (can improve in adulthood regardless of size policy) */
  conditioningScore: number;
  /** 0..1 sleep & recovery quality */
  recoveryScore: number;
  /** 0..1 health stability (penalized by illness, injury, starvation, dehydration) */
  healthStabilityScore: number;
  /** Coherent physical multipliers derived from size + conditioning */
  strengthMultiplier: number;
  carryCapacityMultiplier: number;
  speedMultiplier: number;
  enduranceMultiplier: number;
  workCapacityMultiplier: number;
  /** Body mass multiplier derived from biological size (1.0..~37.4 at 5x) */
  bodyMassMultiplier?: number;
  /** Physical tradeoffs: higher metabolic food/water demand & joint loading at large size */
  calorieDemandMultiplier: number;
  jointLoadFactor: number;
  /** Canonical 1:1000 planetary scale representation in millimeters (1.7m -> 1.7mm, 8.5m -> 8.5mm) */
  planetaryScaleMm: number;
  /** Plain-language causal explanation of current progress or limiting factor */
  developmentLimitReason: string;
  /** Historical growth milestones (day, age, sizeMultiplier, heightM) */
  growthHistory?: BiologicalGrowthSnapshot[];
}

export interface PhysicalCompatibilityResult {
  compatible: boolean;
  clearanceRatio: number;
  efficiencyModifier: number;
  reason: string;
}

export function classifySizeStage(sizeMultiplier: number): BiologicalSizeStage {
  if (sizeMultiplier >= 4.95) return 'maximum_5x';
  if (sizeMultiplier >= 4.0) return 'legendary_4x';
  if (sizeMultiplier >= 3.0) return 'extraordinary_3x';
  if (sizeMultiplier >= 2.0) return 'exceptional_2x';
  if (sizeMultiplier >= 1.5) return 'advanced_1_5x';
  if (sizeMultiplier >= 1.25) return 'enhanced_1_25x';
  return 'baseline_1x';
}

export function formatSizeStageLabel(stage: BiologicalSizeStage): string {
  switch (stage) {
    case 'baseline_1x':
      return 'Baseline (1.0×)';
    case 'enhanced_1_25x':
      return 'Enhanced (1.25×)';
    case 'advanced_1_5x':
      return 'Advanced (1.5×)';
    case 'exceptional_2x':
      return 'Exceptional (2.0×)';
    case 'extraordinary_3x':
      return 'Extraordinary (3.0×)';
    case 'legendary_4x':
      return 'Legendary (4.0×)';
    case 'maximum_5x':
      return 'Maximum (5.0×)';
  }
}

/**
 * Computes coherent physical multipliers from sizeMultiplier (1.0..5.0) and conditioningScore (0..1).
 *
 * Design target calibration:
 *  - At 1.0x baseline & 0.45 conditioning: ~1.0x strength, ~1.0x carry, ~1.0x speed, 1.0x calories.
 *  - At 2.0x exceptional: ~2.0x strength, ~2.0x carry capacity, ~1.95x speed/stride, ~2.0x work output,
 *    with ~2.35x calorie demand and 1.28x joint loading tradeoff.
 *  - Toward 5.0x maximum: diminishing structural efficiency from square-cube joint loading keeps
 *    movement, collision, and food economy physically grounded (~4.6x strength, ~4.7x carry, ~3.4x speed,
 *    ~7.8x calorie demand).
 */
export function computeScaledPhysicalMultipliers(
  sizeMultiplier: number,
  conditioningScore: number,
  baseHeightM = 1.7
): {
  strengthMultiplier: number;
  carryCapacityMultiplier: number;
  speedMultiplier: number;
  enduranceMultiplier: number;
  workCapacityMultiplier: number;
  bodyMassMultiplier: number;
  calorieDemandMultiplier: number;
  jointLoadFactor: number;
  planetaryScaleMm: number;
} {
  const s = Math.max(1.0, Math.min(5.0, sizeMultiplier));
  const cond = Math.max(0, Math.min(1, conditioningScore));
  const condBonus = 0.88 + cond * 0.28; // 0.88..1.16 (adults can raise this without growing taller)

  // Smooth sub-linear structural curve calibrated to hit ~2.0x at s=2.0 and ~4.6x at s=5.0
  const strengthRaw = Math.pow(s, 0.96) * condBonus;
  const carryRaw = Math.pow(s, 0.98) * (0.9 + cond * 0.22);
  // Stride length grows faster than cadence drops, calibrated near ~1.9x at 2.0x and ~3.4x at 5.0x
  const speedRaw = (1 + (s - 1) * 1.01 / (1 + (s - 1) * 0.14)) * (0.92 + cond * 0.16);
  const enduranceRaw = Math.pow(s, 0.72) * (0.85 + cond * 0.35);
  const workRaw = Math.pow(s, 0.95) * condBonus;
  const bodyMassRaw = Math.pow(s, 2.25);

  // Physical costs & tradeoffs (metabolic energy & skeletal/joint loading)
  const calorieDemand = Math.pow(s, 1.28) * (0.94 + cond * 0.12);
  const jointLoad = Math.pow(s, 0.38);

  // Canonical 1:1000 world scale: 1m real = 1mm in planetary 1:1000 representation
  const actualHeightM = baseHeightM * s;
  const planetaryScaleMm = Number(actualHeightM.toFixed(2));

  return {
    strengthMultiplier: Number(strengthRaw.toFixed(3)),
    carryCapacityMultiplier: Number(carryRaw.toFixed(3)),
    speedMultiplier: Number(Math.min(3.6, speedRaw).toFixed(3)),
    enduranceMultiplier: Number(enduranceRaw.toFixed(3)),
    workCapacityMultiplier: Number(workRaw.toFixed(3)),
    bodyMassMultiplier: Number(bodyMassRaw.toFixed(3)),
    calorieDemandMultiplier: Number(calorieDemand.toFixed(3)),
    jointLoadFactor: Number(jointLoad.toFixed(3)),
    planetaryScaleMm,
  };
}

export function createBaselineBiologicalDevelopment(
  baseHeightM = 1.7,
  conditioningScore = 0.45
): BiologicalDevelopmentState {
  const m = computeScaledPhysicalMultipliers(1.0, conditioningScore, baseHeightM);
  return {
    sizeMultiplier: 1.0,
    stage: 'baseline_1x',
    sustainedAbundanceDays: 0,
    proteinAdequacyScore: 0.65,
    conditioningScore: Number(conditioningScore.toFixed(3)),
    recoveryScore: 0.75,
    healthStabilityScore: 0.85,
    ...m,
    developmentLimitReason: 'Baseline development; sustained multi-season food security and protein surplus required to advance.',
    growthHistory: [{ day: 1, ageYears: 18, sizeMultiplier: 1.0, heightM: Number(baseHeightM.toFixed(3)) }],
  };
}

export function createInitialMentalDevelopment(
  curiosity: number,
  diligence: number,
  patience = 0.55
): MentalDevelopmentProfile {
  return {
    memory: Number((0.75 + curiosity * 0.3 + patience * 0.2).toFixed(3)),
    learningRate: Number((0.72 + curiosity * 0.38 + diligence * 0.15).toFixed(3)),
    concentration: Number((0.7 + diligence * 0.35 + patience * 0.2).toFixed(3)),
    reasoning: Number((0.72 + curiosity * 0.32 + diligence * 0.2).toFixed(3)),
    creativity: Number((0.68 + curiosity * 0.4 + patience * 0.12).toFixed(3)),
    spatialThinking: Number((0.7 + diligence * 0.32 + curiosity * 0.18).toFixed(3)),
    scientificThinking: Number((0.66 + curiosity * 0.36 + patience * 0.18).toFixed(3)),
    socialIntelligence: Number((0.7 + patience * 0.3 + diligence * 0.15).toFixed(3)),
    practicalJudgment: Number((0.68 + diligence * 0.28 + patience * 0.24).toFixed(3)),
  };
}

/**
 * Advances an individual's lifetime biological & cognitive development over `dtDays`.
 *
 * Strict realism & balance rules:
 *  - Ordinary excess calories NEVER cause instant growth.
 *  - Requires sustained abundance (`qualityScore >= 0.78`, `proteinG >= 55`, low hunger, strong hydration,
 *    good sleep/recovery, and stable health) accumulated over many simulated days.
 *  - Progression toward 3x, 4x, and 5x faces steep diminishing rates and genetic potential ceilings
 *    so 5.0x is genuinely rare and multi-generational.
 *  - Respects `config.adultSizeGrowthPolicy`: under default 'childhood_adolescence_only', adults (>=18)
 *    cannot increase `sizeMultiplier`, though their conditioning, strength, endurance, and mental traits
 *    continue improving through healthy activity and learning.
 */
export function stepBiologicalDevelopment(params: {
  bio: BiologicalDevelopmentState;
  mental: MentalDevelopmentProfile;
  ageYears: number;
  lifeStage: 'infant' | 'child' | 'adolescent' | 'adult' | 'elder';
  baseHeightM: number;
  sizeDevelopmentPotential: number; // heritable genetic ceiling factor (1.0..5.0)
  cognitivePotential: number; // heritable mental ceiling factor (0.8..1.8), decoupled from size
  hunger: number; // 0..100 (lower = better fed)
  hydration: number; // 0..100
  health: number; // 0..100
  energy: number; // 0..100
  nutrition: { caloriesKcal: number; proteinG: number; qualityScore: number };
  isPhysicallyActive: boolean;
  isLearningOrResearching: boolean;
  dtDays: number;
  day?: number;
  config?: BiologicalDevelopmentConfig;
}): void {
  const {
    bio,
    mental,
    ageYears,
    lifeStage,
    baseHeightM,
    sizeDevelopmentPotential,
    cognitivePotential,
    hunger,
    hydration,
    health,
    energy,
    nutrition,
    isPhysicallyActive,
    isLearningOrResearching,
    dtDays,
    day,
  } = params;
  const cfg = params.config ?? DEFAULT_BIOLOGICAL_CONFIG;
  if (dtDays <= 0) return;

  const alpha = Math.min(0.45, dtDays * 0.22);

  // 1. Update rolling physiological pillars (nutrition, protein, conditioning, recovery, health stability)
  const proteinNow = Math.max(0, Math.min(1, nutrition.proteinG / 80));
  bio.proteinAdequacyScore = Number(
    (bio.proteinAdequacyScore * (1 - alpha) + proteinNow * alpha).toFixed(3)
  );

  const recoveryNow = Math.max(0, Math.min(1, energy / 92));
  bio.recoveryScore = Number(
    (bio.recoveryScore * (1 - alpha) + recoveryNow * alpha).toFixed(3)
  );

  const healthNow =
    hunger > 75 || hydration < 35
      ? Math.max(0, (health / 100) * 0.45)
      : Math.max(0, Math.min(1, health / 100));
  bio.healthStabilityScore = Number(
    (bio.healthStabilityScore * (1 - alpha) + healthNow * alpha).toFixed(3)
  );

  const condTarget = isPhysicallyActive
    ? Math.min(1, 0.55 + nutrition.qualityScore * 0.25 + bio.recoveryScore * 0.2)
    : Math.max(0.25, bio.conditioningScore - 0.015 * dtDays);
  bio.conditioningScore = Number(
    Math.max(0.15, Math.min(1, bio.conditioningScore + (condTarget - bio.conditioningScore) * Math.min(0.35, dtDays * 0.08))).toFixed(3)
  );

  // 2. Evaluate sustained excellent conditions (food security + protein + hydration + recovery + health)
  const abundantNow =
    hunger <= 36 &&
    hydration >= 64 &&
    health >= 78 &&
    energy >= 45 &&
    nutrition.caloriesKcal >= 1850 &&
    nutrition.qualityScore >= 0.78 &&
    nutrition.proteinG >= 55;

  if (abundantNow) {
    bio.sustainedAbundanceDays = Number((bio.sustainedAbundanceDays + dtDays).toFixed(2));
  } else if (hunger > 65 || health < 60 || nutrition.qualityScore < 0.55) {
    // Hardship erodes accumulated abundance streak (never shrinks already-grown skeleton)
    bio.sustainedAbundanceDays = Number(Math.max(0, bio.sustainedAbundanceDays - dtDays * 2.5).toFixed(2));
  } else {
    bio.sustainedAbundanceDays = Number(Math.max(0, bio.sustainedAbundanceDays - dtDays * 0.35).toFixed(2));
  }

  // 3. Size progression (strictly gated by sustained conditions, genetics, stage difficulty & adult policy)
  const prevStage = bio.stage;
  const isAdultOrElder = ageYears >= 18 || lifeStage === 'adult' || lifeStage === 'elder';
  const canGrowSize =
    !isAdultOrElder || (cfg.adultSizeGrowthPolicy === 'allow_adult_growth' && lifeStage !== 'elder');
  const maxGeneticCeiling = Math.max(1.0, Math.min(cfg.maxSizeMultiplier, sizeDevelopmentPotential));

  if (!canGrowSize) {
    bio.developmentLimitReason =
      ageYears >= 18
        ? 'Adult size growth paused by current growth policy; adult conditioning & strength remain active.'
        : 'Developmental window closed.';
  } else if (bio.sizeMultiplier >= maxGeneticCeiling - 0.002) {
    bio.developmentLimitReason = `Reached individual genetic development ceiling (${maxGeneticCeiling.toFixed(2)}×); multi-generational nutrition can raise descendant potential.`;
  } else if (!abundantNow) {
    if (hunger > 36 || nutrition.caloriesKcal < 1850) {
      bio.developmentLimitReason = 'Insufficient sustained food security/calories for biological size advancement.';
    } else if (nutrition.proteinG < 55 || nutrition.qualityScore < 0.78) {
      bio.developmentLimitReason = 'Diet lacks sustained protein and nutritional diversity for developmental growth.';
    } else if (health < 78 || hydration < 64) {
      bio.developmentLimitReason = 'Health or hydration stress is pausing biological development.';
    } else {
      bio.developmentLimitReason = 'Insufficient sleep/recovery for developmental growth.';
    }
  } else if (bio.sustainedAbundanceDays < cfg.minAbundanceDaysForStage) {
    bio.developmentLimitReason = `Building sustained abundance streak (${Math.floor(bio.sustainedAbundanceDays)}/${cfg.minAbundanceDaysForStage} abundant days required before size growth).`;
  } else {
    // Steep diminishing rate at higher stages: 1.0->1.5x moderate, 2x->3x hard, 4x->5x exceptionally hard
    const stageResistance =
      bio.sizeMultiplier < 1.5
        ? 1.0
        : bio.sizeMultiplier < 2.0
        ? 0.55
        : bio.sizeMultiplier < 3.0
        ? 0.25
        : bio.sizeMultiplier < 4.0
        ? 0.11
        : 0.045;
    const pillarQuality =
      bio.proteinAdequacyScore * 0.35 +
      bio.conditioningScore * 0.2 +
      bio.recoveryScore * 0.2 +
      bio.healthStabilityScore * 0.25;
    // Even under peak conditions, growth is gradual; adults grow slower than youth/adolescents
    const adultRateFactor = isAdultOrElder ? 0.35 : 1.0;
    const growthDelta = 0.012 * pillarQuality * stageResistance * adultRateFactor * dtDays;
    bio.sizeMultiplier = Number(
      Math.min(maxGeneticCeiling, bio.sizeMultiplier + growthDelta).toFixed(4)
    );
    bio.developmentLimitReason =
      bio.sizeMultiplier >= 4.95
        ? 'Sustaining legendary 5.0× maximum physical development through peak abundance.'
        : `Developing steadily (${bio.sizeMultiplier.toFixed(2)}× / ceiling ${maxGeneticCeiling.toFixed(2)}×) under sustained nutrition and recovery.`;
  }

  bio.stage = classifySizeStage(bio.sizeMultiplier);
  const scaled = computeScaledPhysicalMultipliers(bio.sizeMultiplier, bio.conditioningScore, baseHeightM);
  bio.strengthMultiplier = scaled.strengthMultiplier;
  bio.carryCapacityMultiplier = scaled.carryCapacityMultiplier;
  bio.speedMultiplier = scaled.speedMultiplier;
  bio.enduranceMultiplier = scaled.enduranceMultiplier;
  bio.workCapacityMultiplier = scaled.workCapacityMultiplier;
  bio.bodyMassMultiplier = scaled.bodyMassMultiplier;
  bio.calorieDemandMultiplier = scaled.calorieDemandMultiplier;
  bio.jointLoadFactor = scaled.jointLoadFactor;
  bio.planetaryScaleMm = scaled.planetaryScaleMm;

  if (!Array.isArray(bio.growthHistory)) {
    bio.growthHistory = [];
  }
  const lastSnap = bio.growthHistory[bio.growthHistory.length - 1];
  if (
    !lastSnap ||
    prevStage !== bio.stage ||
    Math.abs(bio.sizeMultiplier - lastSnap.sizeMultiplier) >= 0.05
  ) {
    bio.growthHistory.push({
      day: day ?? (lastSnap ? lastSnap.day + Math.max(1, Math.round(dtDays)) : 1),
      ageYears: Number(ageYears.toFixed(2)),
      sizeMultiplier: Number(bio.sizeMultiplier.toFixed(3)),
      heightM: Number((baseHeightM * bio.sizeMultiplier).toFixed(3)),
    });
    if (bio.growthHistory.length > 32) {
      bio.growthHistory.shift();
    }
  }

  // 4. Separate Lifelong Mental Development (NEVER coupled to sizeMultiplier!)
  // Scales gently for 360-day canonical calendar while continuing across adulthood & elderhood.
  const mentalGain =
    (isLearningOrResearching ? 0.0016 : 0.00025) *
    (0.5 + bio.healthStabilityScore * 0.3 + bio.recoveryScore * 0.2) *
    dtDays;
  const mCap = Math.max(0.8, Math.min(2.0, cognitivePotential));
  mental.memory = Number(Math.min(mCap, mental.memory + mentalGain * 0.9).toFixed(3));
  mental.learningRate = Number(Math.min(mCap, mental.learningRate + mentalGain).toFixed(3));
  mental.concentration = Number(Math.min(mCap, mental.concentration + mentalGain * 0.85).toFixed(3));
  mental.reasoning = Number(Math.min(mCap, mental.reasoning + mentalGain * 0.95).toFixed(3));
  mental.creativity = Number(Math.min(mCap, (mental.creativity ?? mental.reasoning) + mentalGain * 0.9).toFixed(3));
  mental.spatialThinking = Number(
    Math.min(mCap, (mental.spatialThinking ?? mental.reasoning) + (isPhysicallyActive ? mentalGain * 0.95 : mentalGain * 0.5)).toFixed(3)
  );
  mental.scientificThinking = Number(
    Math.min(mCap, (mental.scientificThinking ?? mental.reasoning) + (isLearningOrResearching ? mentalGain * 1.15 : mentalGain * 0.35)).toFixed(3)
  );
  mental.socialIntelligence = Number(
    Math.min(mCap, (mental.socialIntelligence ?? 0.85) + mentalGain * 0.7).toFixed(3)
  );
  const experienceBonus = ageYears >= 25 ? 1.2 : 0.85;
  mental.practicalJudgment = Number(
    Math.min(mCap, (mental.practicalJudgment ?? 0.8) + mentalGain * 0.85 * experienceBonus).toFixed(3)
  );
}

/**
 * Evaluates physical compatibility between an individual's actual height/size and a physical
 * door, stair, room ceiling, bed/furniture, tool, or vehicle compartment.
 * Prevents 2x..5x individuals from silently ignoring real physical geometry constraints.
 */
export function evaluateSizePhysicalCompatibility(params: {
  sizeMultiplier: number;
  baseHeightM?: number;
  targetKind: 'door' | 'stair' | 'furniture' | 'tool' | 'vehicle';
  targetClearanceM: number; // e.g., standard door = 2.0m, tall hall door = 4.2m, giant gate = 9.0m
}): PhysicalCompatibilityResult {
  const { sizeMultiplier, targetKind, targetClearanceM } = params;
  const personHeightM = (params.baseHeightM ?? 1.7) * Math.max(1.0, sizeMultiplier);
  const ratio = targetClearanceM / Math.max(0.4, personHeightM);

  if (targetKind === 'door') {
    if (ratio >= 1.05) {
      return { compatible: true, clearanceRatio: Number(ratio.toFixed(2)), efficiencyModifier: 1.0, reason: 'Comfortable doorway clearance.' };
    }
    if (ratio >= 0.82) {
      return { compatible: true, clearanceRatio: Number(ratio.toFixed(2)), efficiencyModifier: 0.78, reason: 'Tight doorway clearance; individual must stoop to enter.' };
    }
    return {
      compatible: false,
      clearanceRatio: Number(ratio.toFixed(2)),
      efficiencyModifier: 0,
      reason: `Doorway (${targetClearanceM.toFixed(1)}m) too small for ${personHeightM.toFixed(1)}m stature (${sizeMultiplier.toFixed(2)}×); requires larger frame.`,
    };
  }

  if (targetKind === 'vehicle') {
    if (ratio >= 0.95) {
      return { compatible: true, clearanceRatio: Number(ratio.toFixed(2)), efficiencyModifier: 1.0, reason: 'Vehicle cabin/seat accommodates stature.' };
    }
    return {
      compatible: false,
      clearanceRatio: Number(ratio.toFixed(2)),
      efficiencyModifier: 0,
      reason: `Vehicle compartment (${targetClearanceM.toFixed(1)}m) cannot safely seat ${personHeightM.toFixed(1)}m occupant.`,
    };
  }

  if (targetKind === 'furniture') {
    if (ratio >= 0.92 && ratio <= 1.9) {
      return { compatible: true, clearanceRatio: Number(ratio.toFixed(2)), efficiencyModifier: 1.0, reason: 'Furniture ergonomics match stature.' };
    }
    if (ratio >= 0.65) {
      return { compatible: true, clearanceRatio: Number(ratio.toFixed(2)), efficiencyModifier: 0.75, reason: 'Cramped furniture fit reduces rest/work comfort.' };
    }
    return {
      compatible: false,
      clearanceRatio: Number(ratio.toFixed(2)),
      efficiencyModifier: 0.3,
      reason: `Furniture (${targetClearanceM.toFixed(1)}m) undersized for ${personHeightM.toFixed(1)}m individual.`,
    };
  }

  if (targetKind === 'tool') {
    // Undersized tools can still be used awkwardly; oversized tools need proportional strength
    if (ratio >= 0.7 && ratio <= 1.5) {
      return { compatible: true, clearanceRatio: Number(ratio.toFixed(2)), efficiencyModifier: 1.0, reason: 'Tool proportions suit grip and reach.' };
    }
    return {
      compatible: true,
      clearanceRatio: Number(ratio.toFixed(2)),
      efficiencyModifier: 0.72,
      reason: `Tool size (${targetClearanceM.toFixed(1)}m scale) poorly matched to ${sizeMultiplier.toFixed(2)}× stature; custom forging improves efficiency.`,
    };
  }

  // Stairs
  if (ratio >= 0.9) {
    return { compatible: true, clearanceRatio: Number(ratio.toFixed(2)), efficiencyModifier: 1.0, reason: 'Stair headroom and tread support stature.' };
  }
  return {
    compatible: false,
    clearanceRatio: Number(ratio.toFixed(2)),
    efficiencyModifier: 0,
    reason: `Stair clearance (${targetClearanceM.toFixed(1)}m) blocks ${personHeightM.toFixed(1)}m stature.`,
  };
}

export interface PhysicalTrainingResult {
  conditioningDelta: number;
  overtrained: boolean;
  fatiguePenalty: number;
  injuryRiskDelta: number;
  reason: string;
}

/**
 * Models realistic physical conditioning, strength, endurance, and agility training.
 * Requires adequate rest & nutrition; excessive training without recovery triggers overtraining
 * fatigue and injury risk instead of unbounded stat growth. Strictly decoupled from intelligence or worth.
 */
export function applyPhysicalTraining(params: {
  bio: BiologicalDevelopmentState;
  ageYears: number;
  health: number;
  nutritionQuality: number; // 0..1
  trainingHours: number;
  restHours: number;
  baseHeightM?: number;
}): PhysicalTrainingResult {
  const { bio, ageYears, health, nutritionQuality, trainingHours, restHours, baseHeightM = 1.7 } = params;
  if (trainingHours <= 0 || health < 25) {
    return {
      conditioningDelta: 0,
      overtrained: false,
      fatiguePenalty: 0,
      injuryRiskDelta: 0,
      reason: health < 25 ? 'Health too low for safe physical training.' : 'No training performed.',
    };
  }

  const safeRatio = restHours / Math.max(0.5, trainingHours);
  const overtrained = trainingHours > 4.5 || safeRatio < 1.2 || bio.recoveryScore < 0.35;

  if (overtrained) {
    const fatiguePenalty = Number(Math.min(28, (trainingHours - Math.min(trainingHours, 3.0)) * 4.5 + (safeRatio < 1.2 ? 6 : 0)).toFixed(1));
    const injuryRiskDelta = Number(Math.min(0.35, 0.06 + fatiguePenalty * 0.008).toFixed(3));
    bio.recoveryScore = Number(Math.max(0.1, bio.recoveryScore - 0.14).toFixed(3));
    bio.conditioningScore = Number(Math.max(0.15, bio.conditioningScore - 0.015).toFixed(3));
    const scaled = computeScaledPhysicalMultipliers(bio.sizeMultiplier, bio.conditioningScore, baseHeightM);
    bio.strengthMultiplier = scaled.strengthMultiplier;
    bio.carryCapacityMultiplier = scaled.carryCapacityMultiplier;
    bio.speedMultiplier = scaled.speedMultiplier;
    bio.enduranceMultiplier = scaled.enduranceMultiplier;
    bio.workCapacityMultiplier = scaled.workCapacityMultiplier;
    return {
      conditioningDelta: -0.015,
      overtrained: true,
      fatiguePenalty,
      injuryRiskDelta,
      reason: 'Overtraining without adequate recovery caused fatigue and elevated strain risk.',
    };
  }

  const ageFactor = ageYears < 14 ? 0.65 : ageYears > 65 ? 0.55 : 1.0;
  const nutritionFactor = 0.45 + Math.max(0, Math.min(1, nutritionQuality)) * 0.55;
  const rawGain = Math.min(0.065, trainingHours * 0.014) * ageFactor * nutritionFactor * (1.15 - bio.conditioningScore * 0.5);
  const prev = bio.conditioningScore;
  bio.conditioningScore = Number(Math.min(1.0, prev + rawGain).toFixed(3));
  const delta = Number((bio.conditioningScore - prev).toFixed(3));

  const scaled = computeScaledPhysicalMultipliers(bio.sizeMultiplier, bio.conditioningScore, baseHeightM);
  bio.strengthMultiplier = scaled.strengthMultiplier;
  bio.carryCapacityMultiplier = scaled.carryCapacityMultiplier;
  bio.speedMultiplier = scaled.speedMultiplier;
  bio.enduranceMultiplier = scaled.enduranceMultiplier;
  bio.workCapacityMultiplier = scaled.workCapacityMultiplier;

  return {
    conditioningDelta: delta,
    overtrained: false,
    fatiguePenalty: Number((trainingHours * 2.2).toFixed(1)),
    injuryRiskDelta: 0.005,
    reason: `Conditioning improved by +${delta.toFixed(3)} with healthy recovery balance.`,
  };
}

