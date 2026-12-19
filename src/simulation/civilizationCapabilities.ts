/**
 * Civilization Capability Levels, Open-Ended Emergent Advancement,
 * Medicine/Public Health & Multi-Dimensional Prosperity System (v11).
 *
 * Design principles:
 * - NOT a linear XP bar, forced unlock tree, or single fake prosperity score.
 * - Tracks 10 interconnected capability domains across 12 open-ended capability bands,
 *   per clan and civilization-wide, allowing genuinely uneven advancement across domains.
 * - Strictly separates concept -> theory -> prototype -> tested -> refined ->
 *   reliable_production -> scaled_adoption -> institutional (prototype !== mass-production).
 * - Supports open-ended emergent cross-domain capability synthesis beyond fixed recipes,
 *   requiring real knowledge provenance, materials, and repeatable operational verification.
 * - Includes realistic medicine, clinics, hospitals, sanitation, vaccines, and rehab
 *   without immortality or plot armor.
 */

import type { KnowledgeId, KnowledgeSystem } from './knowledge';
import type { HistoryLog } from './history';

export type CapabilityDomainId =
  | 'climbing_construction'
  | 'renewable_energy'
  | 'physical_performance'
  | 'automation_robotics'
  | 'intelligence_research'
  | 'medicine_biotech'
  | 'materials_manufacturing'
  | 'advanced_agriculture'
  | 'transportation_mobility'
  | 'urban_infrastructure';

export const ALL_CAPABILITY_DOMAINS: CapabilityDomainId[] = [
  'climbing_construction',
  'renewable_energy',
  'physical_performance',
  'automation_robotics',
  'intelligence_research',
  'medicine_biotech',
  'materials_manufacturing',
  'advanced_agriculture',
  'transportation_mobility',
  'urban_infrastructure',
];

export const CAPABILITY_DOMAIN_LABELS: Record<CapabilityDomainId, string> = {
  climbing_construction: 'Climbing, Access & Construction Engineering',
  renewable_energy: 'Renewable Energy & Power Engineering',
  physical_performance: 'Physical Development & Human Performance',
  automation_robotics: 'Automation, Robotics & Mechanical Helpers',
  intelligence_research: 'Intelligence, Education & Research',
  medicine_biotech: 'Medicine, Biotechnology & Public Health',
  materials_manufacturing: 'Materials Science & Manufacturing',
  advanced_agriculture: 'Advanced Agriculture & Food Preservation',
  transportation_mobility: 'Transportation, Exploration & Spaceflight',
  urban_infrastructure: 'Urban Engineering & Large-Scale Infrastructure',
};

export type CapabilityMaturityStage =
  | 'concept'
  | 'theory'
  | 'prototype'
  | 'tested'
  | 'refined'
  | 'reliable_production'
  | 'scaled_adoption'
  | 'institutional';

export const MATURITY_STAGE_ORDER: CapabilityMaturityStage[] = [
  'concept',
  'theory',
  'prototype',
  'tested',
  'refined',
  'reliable_production',
  'scaled_adoption',
  'institutional',
];

export const CAPABILITY_BAND_TITLES: Record<number, string> = {
  1: 'Band 1 — Primitive Survival',
  2: 'Band 2 — Craft & Toolmaking',
  3: 'Band 3 — Settled Agriculture & Architecture',
  4: 'Band 4 — Metallurgy & Organized Engineering',
  5: 'Band 5 — Mechanical & Water/Wind Power',
  6: 'Band 6 — Precision Engineering & Early Industry',
  7: 'Band 7 — Electrical & Chemical Systems',
  8: 'Band 8 — Computing, Telecommunications & Medicine',
  9: 'Band 9 — Automation, Robotics & Clean Energy',
  10: 'Band 10 — Aerospace, Orbital & Planetary Engineering',
  11: 'Band 11 — Lunar Presence & Deep-Space Foundations',
  12: 'Band 12 — Emergent Future Capabilities',
};

export interface DomainCapabilityState {
  domain: CapabilityDomainId;
  band: number; // 1..12+
  maturity: CapabilityMaturityStage;
  demonstratedMilestones: string[];
  activeFacilities: number;
  trainedPractitioners: number;
  verifiedOperations: number;
  lastAdvancedDay: number;
}

export interface EmergentCapabilityRecord {
  id: string;
  clanId: string;
  name: string;
  primaryDomain: CapabilityDomainId;
  secondaryDomains: CapabilityDomainId[];
  componentPrinciples: string[];
  requiredMaterials: Record<string, number>;
  maturity: CapabilityMaturityStage;
  verifiedOperationCount: number;
  failureCount: number;
  reliability: number; // 0..1
  discoveredDay: number;
  lastOperatedDay: number;
  provenanceNotes: string;
}

export type MedicalFacilityKind =
  | 'herbal_clinic'
  | 'clinic'
  | 'hospital'
  | 'vaccine_lab'
  | 'rehab_center';

export interface MedicalFacility {
  id: string;
  clanId: string;
  kind: MedicalFacilityKind;
  name: string;
  x: number;
  z: number;
  capacityBeds: number;
  staffCount: number;
  powerRequiredKw: number;
  powered: boolean;
  sanitationQuality: number; // 0..100
  supplyLevel: number; // 0..100
  condition: number; // 0..100
  patientsTreated: number;
  builtDay: number;
}

export type ResearchInstitutionKind =
  | 'archive_hall'
  | 'schoolhouse'
  | 'library'
  | 'research_lab'
  | 'university';

export interface ResearchInstitution {
  id: string;
  clanId: string;
  kind: ResearchInstitutionKind;
  name: string;
  x: number;
  z: number;
  domains: CapabilityDomainId[];
  scholarsCount: number;
  booksArchived: number;
  experimentsCompleted: number;
  condition: number;
  builtDay: number;
}

export interface ClanProsperityMetrics {
  clanId: string;
  health: number; // 0..100
  foodSecurity: number; // 0..100
  shelterQuality: number; // 0..100
  education: number; // 0..100
  waterSanitation: number; // 0..100
  economicOpportunity: number; // 0..100
  infrastructure: number; // 0..100
  culturalLife: number; // 0..100
  environmentalHealth: number; // 0..100
  updatedDay: number;
}

export interface CivilizationCapabilityReport {
  overallBand: number; // derived median/weighted indicator, never a fake single XP score
  highestBand: number;
  lowestBand: number;
  bandTitle: string;
  domainSummaries: Array<{
    domain: CapabilityDomainId;
    label: string;
    maxBand: number;
    highestMaturity: CapabilityMaturityStage;
    totalVerifiedOperations: number;
    totalActiveFacilities: number;
    totalTrainedPractitioners: number;
    leadingClanId: string | null;
  }>;
  emergentCapabilitiesCount: number;
  productionReadyEmergentCount: number;
  medicalFacilitiesCount: number;
  researchInstitutionsCount: number;
  clanBands: Record<string, Record<CapabilityDomainId, number>>;
  prosperityByClan: ClanProsperityMetrics[];
}

export interface SerializedCivilizationCapabilityState {
  clanDomains: Record<string, Record<CapabilityDomainId, DomainCapabilityState>>;
  emergentCapabilities: EmergentCapabilityRecord[];
  medicalFacilities: MedicalFacility[];
  researchInstitutions: ResearchInstitution[];
  prosperityByClan: Record<string, ClanProsperityMetrics>;
  nextEmergentId: number;
  nextFacilityId: number;
  nextInstitutionId: number;
}

export interface CapabilityStepInputs {
  day: number;
  clanIds: string[];
  clanPopulation: Record<string, number>;
  clanAvgHealth: Record<string, number>;
  clanFoodDays: Record<string, number>;
  clanShelterCoverage: Record<string, number>; // 0..100
  clanWaterSanitation: Record<string, number>; // 0..100
  clanPowerNetKw: Record<string, number>;
  clanStorageCount: Record<string, number>;
  clanCultureScore: Record<string, number>; // 0..100
  clanEnvScore: Record<string, number>; // 0..100
  clanTradeOpportunity: Record<string, number>; // 0..100
  domainEvidence: Record<
    string,
    Partial<
      Record<
        CapabilityDomainId,
        {
          facilities: number;
          practitioners: number;
          milestones: string[];
          operationsDelta?: number;
        }
      >
    >
  >;
}

const MEDICAL_SPECS: Record<
  MedicalFacilityKind,
  { beds: number; powerKw: number; sanitationBase: number; recoveryBoost: number; diseaseReduction: number }
> = {
  herbal_clinic: { beds: 4, powerKw: 0, sanitationBase: 58, recoveryBoost: 1.25, diseaseReduction: 0.12 },
  clinic: { beds: 10, powerKw: 2, sanitationBase: 76, recoveryBoost: 1.55, diseaseReduction: 0.25 },
  hospital: { beds: 36, powerKw: 18, sanitationBase: 92, recoveryBoost: 2.1, diseaseReduction: 0.45 },
  vaccine_lab: { beds: 6, powerKw: 14, sanitationBase: 95, recoveryBoost: 1.4, diseaseReduction: 0.55 },
  rehab_center: { beds: 16, powerKw: 6, sanitationBase: 86, recoveryBoost: 1.85, diseaseReduction: 0.2 },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createInitialClanDomains(): Record<CapabilityDomainId, DomainCapabilityState> {
  const result = {} as Record<CapabilityDomainId, DomainCapabilityState>;
  for (const domain of ALL_CAPABILITY_DOMAINS) {
    result[domain] = {
      domain,
      band: 1,
      maturity: 'concept',
      demonstratedMilestones: [],
      activeFacilities: 0,
      trainedPractitioners: 0,
      verifiedOperations: 0,
      lastAdvancedDay: 0,
    };
  }
  return result;
}

export class CivilizationCapabilitySystem {
  public clanDomains = new Map<string, Record<CapabilityDomainId, DomainCapabilityState>>();
  public emergentCapabilities: EmergentCapabilityRecord[] = [];
  public medicalFacilities: MedicalFacility[] = [];
  public researchInstitutions: ResearchInstitution[] = [];
  public prosperityByClan = new Map<string, ClanProsperityMetrics>();
  private nextEmergentId = 1;
  private nextFacilityId = 1;
  private nextInstitutionId = 1;

  public ensureClan(clanId: string): Record<CapabilityDomainId, DomainCapabilityState> {
    let existing = this.clanDomains.get(clanId);
    if (!existing) {
      existing = createInitialClanDomains();
      this.clanDomains.set(clanId, existing);
    }
    return existing;
  }

  public getDomainState(clanId: string, domain: CapabilityDomainId): DomainCapabilityState {
    return this.ensureClan(clanId)[domain];
  }

  /**
   * Record real operational evidence in a domain.
   * Band advancement requires demonstrated milestones + repeatable operations + practitioners/facilities,
   * never an arbitrary linear XP meter.
   */
  public recordDomainEvidence(params: {
    clanId: string;
    domain: CapabilityDomainId;
    milestone?: string;
    operationsIncrement?: number;
    activeFacilities?: number;
    trainedPractitioners?: number;
    day: number;
    tick?: number;
    history?: HistoryLog;
  }): DomainCapabilityState {
    const state = this.getDomainState(params.clanId, params.domain);
    const prevBand = state.band;

    if (params.milestone && !state.demonstratedMilestones.includes(params.milestone)) {
      state.demonstratedMilestones.push(params.milestone);
    }
    if (params.operationsIncrement && params.operationsIncrement > 0) {
      state.verifiedOperations += params.operationsIncrement;
    }
    if (params.activeFacilities !== undefined) {
      state.activeFacilities = Math.max(0, Math.floor(params.activeFacilities));
    }
    if (params.trainedPractitioners !== undefined) {
      state.trainedPractitioners = Math.max(0, Math.floor(params.trainedPractitioners));
    }

    // Derive maturity stage from demonstrated evidence & repeatability (prototype !== mass-production)
    const ops = state.verifiedOperations;
    const ms = state.demonstratedMilestones.length;
    const fac = state.activeFacilities;
    const prac = state.trainedPractitioners;

    if (ops >= 45 && fac >= 3 && prac >= 6 && ms >= 5) {
      state.maturity = 'institutional';
    } else if (ops >= 25 && fac >= 2 && prac >= 4 && ms >= 4) {
      state.maturity = 'scaled_adoption';
    } else if (ops >= 12 && fac >= 1 && prac >= 2 && ms >= 3) {
      state.maturity = 'reliable_production';
    } else if (ops >= 6 && ms >= 2) {
      state.maturity = 'refined';
    } else if (ops >= 3 && ms >= 1) {
      state.maturity = 'tested';
    } else if (ops >= 1 || fac >= 1 || ms >= 1) {
      state.maturity = 'prototype';
    } else if (prac >= 1) {
      state.maturity = 'theory';
    } else {
      state.maturity = 'concept';
    }

    // Derive band (1..12) from genuine breadth of milestones + repeatability + infrastructure
    const computedBand = clamp(
      1 +
        Math.min(6, Math.floor(ms * 0.9)) +
        (ops >= 4 ? 1 : 0) +
        (ops >= 15 && fac >= 1 ? 1 : 0) +
        (ops >= 35 && fac >= 2 && prac >= 4 ? 1 : 0) +
        (ops >= 70 && fac >= 4 && prac >= 8 ? 1 : 0) +
        (ms >= 9 && ops >= 100 && fac >= 5 ? 1 : 0),
      1,
      12,
    );

    if (computedBand > state.band) {
      state.band = computedBand;
      state.lastAdvancedDay = params.day;
      if (params.history && state.band > prevBand) {
        params.history.record({
          tick: params.tick ?? Math.floor(params.day * 20),
          day: params.day,
          category: 'discovery',
          title: `${CAPABILITY_DOMAIN_LABELS[params.domain]} reached ${CAPABILITY_BAND_TITLES[state.band] ?? `Band ${state.band}`}`,
          description: `${params.clanId} demonstrated repeatable ${params.domain.replace(/_/g, ' ')} capability (${state.verifiedOperations} verified operations, ${state.maturity.replace(/_/g, ' ')}).`,
          clanId: params.clanId,
          landmark: state.band >= 4,
        });
      }
    }

    return state;
  }

  /**
   * Open-ended emergent capability composition:
   * Allows clans to synthesize novel cross-domain combinations not authored as static recipes,
   * strictly gated by real known principles and material availability.
   * Always starts at 'prototype' (NEVER instant mass-production!).
   */
  public composeEmergentCapability(params: {
    clanId: string;
    name: string;
    primaryDomain: CapabilityDomainId;
    secondaryDomains: CapabilityDomainId[];
    componentPrinciples: string[];
    requiredMaterials: Record<string, number>;
    availableMaterials: Record<string, number>;
    knowledgeSystem?: KnowledgeSystem;
    clanKnownPrinciples?: Set<string>;
    day: number;
    tick?: number;
    history?: HistoryLog;
  }): { created: boolean; record?: EmergentCapabilityRecord; reason?: string } {
    if (params.componentPrinciples.length < 2) {
      return { created: false, reason: 'Emergent synthesis requires at least 2 distinct known principles.' };
    }

    // Verify clan actually holds the required knowledge principles if KnowledgeSystem or principle set is supplied
    if (params.knowledgeSystem || params.clanKnownPrinciples) {
      for (const principleId of params.componentPrinciples) {
        const knownBySet = params.clanKnownPrinciples?.has(principleId) ?? false;
        const knownBySystem = params.knowledgeSystem
          ? params.knowledgeSystem.hasClan(params.clanId, principleId as KnowledgeId)
          : false;
        if (!knownBySet && !knownBySystem) {
          return {
            created: false,
            reason: `Clan ${params.clanId} has not learned prerequisite principle '${principleId}'.`,
          };
        }
      }
    }

    // Verify real materials exist (no conjuring from thin air)
    for (const [mat, qty] of Object.entries(params.requiredMaterials)) {
      if (qty > 0 && (params.availableMaterials[mat] ?? 0) < qty) {
        return {
          created: false,
          reason: `Insufficient material '${mat}' (${params.availableMaterials[mat] ?? 0}/${qty}).`,
        };
      }
    }

    // Prevent exact duplicate emergent record for same clan
    const normalizedName = params.name.trim().toLowerCase();
    const duplicate = this.emergentCapabilities.find(
      (e) => e.clanId === params.clanId && e.name.trim().toLowerCase() === normalizedName,
    );
    if (duplicate) {
      return { created: false, record: duplicate, reason: 'Emergent capability already registered for clan.' };
    }

    const record: EmergentCapabilityRecord = {
      id: `emg_${this.nextEmergentId++}`,
      clanId: params.clanId,
      name: params.name.trim(),
      primaryDomain: params.primaryDomain,
      secondaryDomains: [...new Set(params.secondaryDomains.filter((d) => d !== params.primaryDomain))],
      componentPrinciples: [...new Set(params.componentPrinciples)],
      requiredMaterials: { ...params.requiredMaterials },
      maturity: 'prototype', // Prototype !== mass-production readiness
      verifiedOperationCount: 0,
      failureCount: 0,
      reliability: 0.35,
      discoveredDay: params.day,
      lastOperatedDay: params.day,
      provenanceNotes: `Synthesized from ${params.componentPrinciples.join(' + ')} on day ${Math.floor(params.day)}.`,
    };

    this.emergentCapabilities.push(record);
    this.recordDomainEvidence({
      clanId: params.clanId,
      domain: params.primaryDomain,
      milestone: `emergent:${record.id}`,
      operationsIncrement: 1,
      day: params.day,
      history: params.history,
    });

    if (params.history) {
      params.history.record({
        tick: params.tick ?? Math.floor(params.day * 20),
        day: params.day,
        category: 'discovery',
        title: `Emergent prototype synthesized: ${record.name}`,
        description: `${params.clanId} combined ${record.componentPrinciples.join(', ')} into a novel ${record.primaryDomain.replace(/_/g, ' ')} prototype (requires repeatable field testing before production scaling).`,
        clanId: params.clanId,
        landmark: true,
      });
    }

    return { created: true, record };
  }

  /**
   * Verify repeatable operation of an emergent capability.
   * Advances maturity step-by-step from prototype -> tested -> refined -> reliable_production -> scaled_adoption -> institutional.
   */
  public verifyCapabilityOperation(
    emergentId: string,
    succeeded: boolean,
    day: number,
    history?: HistoryLog,
  ): EmergentCapabilityRecord | null {
    const rec = this.emergentCapabilities.find((e) => e.id === emergentId);
    if (!rec) return null;

    rec.lastOperatedDay = day;
    if (succeeded) {
      rec.verifiedOperationCount += 1;
      rec.reliability = clamp(rec.reliability + 0.08, 0.1, 0.99);
    } else {
      rec.failureCount += 1;
      rec.reliability = clamp(rec.reliability - 0.1, 0.05, 0.99);
    }

    const prevMaturity = rec.maturity;
    const ops = rec.verifiedOperationCount;
    const rel = rec.reliability;

    if (ops >= 20 && rel >= 0.92) {
      rec.maturity = 'institutional';
    } else if (ops >= 12 && rel >= 0.85) {
      rec.maturity = 'scaled_adoption';
    } else if (ops >= 6 && rel >= 0.75) {
      rec.maturity = 'reliable_production';
    } else if (ops >= 3 && rel >= 0.58) {
      rec.maturity = 'refined';
    } else if (ops >= 1 && rel >= 0.42) {
      rec.maturity = 'tested';
    } else {
      rec.maturity = 'prototype';
    }

    this.recordDomainEvidence({
      clanId: rec.clanId,
      domain: rec.primaryDomain,
      operationsIncrement: succeeded ? 1 : 0,
      day,
      history,
    });

    if (
      history &&
      prevMaturity !== rec.maturity &&
      (rec.maturity === 'reliable_production' || rec.maturity === 'institutional')
    ) {
      history.record({
        tick: Math.floor(day * 20),
        day,
        category: 'discovery',
        title: `${rec.name} achieved ${rec.maturity.replace(/_/g, ' ')}`,
        description: `${rec.clanId} proved repeatable operation (${rec.verifiedOperationCount} verified runs, ${Math.round(rec.reliability * 100)}% reliability).`,
        clanId: rec.clanId,
        landmark: true,
      });
    }

    return rec;
  }

  public isProductionReady(emergentId: string): boolean {
    const rec = this.emergentCapabilities.find((e) => e.id === emergentId);
    if (!rec) return false;
    return (
      MATURITY_STAGE_ORDER.indexOf(rec.maturity) >=
      MATURITY_STAGE_ORDER.indexOf('reliable_production')
    );
  }

  public buildMedicalFacility(params: {
    clanId: string;
    kind: MedicalFacilityKind;
    name?: string;
    x: number;
    z: number;
    day: number;
    powered?: boolean;
    history?: HistoryLog;
  }): MedicalFacility {
    const spec = MEDICAL_SPECS[params.kind];
    const facility: MedicalFacility = {
      id: `med_${this.nextFacilityId++}`,
      clanId: params.clanId,
      kind: params.kind,
      name: params.name ?? `${params.kind.replace(/_/g, ' ')}`,
      x: params.x,
      z: params.z,
      capacityBeds: spec.beds,
      staffCount: 1,
      powerRequiredKw: spec.powerKw,
      powered: spec.powerKw === 0 ? true : Boolean(params.powered),
      sanitationQuality: spec.sanitationBase,
      supplyLevel: 85,
      condition: 100,
      patientsTreated: 0,
      builtDay: params.day,
    };
    this.medicalFacilities.push(facility);
    this.recordDomainEvidence({
      clanId: params.clanId,
      domain: 'medicine_biotech',
      milestone: `medical:${params.kind}`,
      operationsIncrement: 1,
      activeFacilities: this.medicalFacilities.filter((f) => f.clanId === params.clanId).length,
      day: params.day,
      history: params.history,
    });
    return facility;
  }

  /**
   * Realistic medical care calculation: improves recovery & reduces contagious illness risk,
   * strictly bounded (never grants immortality, resurrection, or invulnerability).
   */
  public getClanMedicalProfile(clanId: string): {
    recoveryMultiplier: number;
    diseaseRiskReduction: number;
    sanitationBonus: number;
    totalBeds: number;
  } {
    const active = this.medicalFacilities.filter(
      (f) => f.clanId === clanId && f.condition > 25 && (f.powerRequiredKw === 0 || f.powered),
    );
    if (active.length === 0) {
      return { recoveryMultiplier: 1.0, diseaseRiskReduction: 0, sanitationBonus: 0, totalBeds: 0 };
    }

    let bestRecovery = 1.0;
    let totalDiseaseReduction = 0;
    let totalBeds = 0;
    let sanitationSum = 0;

    for (const f of active) {
      const spec = MEDICAL_SPECS[f.kind];
      const effectiveness = clamp((f.condition / 100) * (f.supplyLevel / 100), 0.25, 1.0);
      bestRecovery = Math.max(bestRecovery, 1 + (spec.recoveryBoost - 1) * effectiveness);
      totalDiseaseReduction += spec.diseaseReduction * effectiveness;
      totalBeds += f.capacityBeds;
      sanitationSum += f.sanitationQuality * effectiveness;
    }

    return {
      recoveryMultiplier: clamp(bestRecovery, 1.0, 2.2),
      diseaseRiskReduction: clamp(totalDiseaseReduction, 0, 0.75), // never 100% immune
      sanitationBonus: clamp(sanitationSum / active.length / 4, 0, 24),
      totalBeds,
    };
  }

  public treatPatient(
    clanId: string,
    currentHealth: number,
    ageYears: number,
    day: number,
  ): { nextHealth: number; treated: boolean; facilityId?: string } {
    if (currentHealth <= 0) {
      // Zero resurrection — dead humans remain dead
      return { nextHealth: 0, treated: false };
    }
    const facility = this.medicalFacilities.find(
      (f) =>
        f.clanId === clanId &&
        f.condition > 25 &&
        f.supplyLevel > 5 &&
        (f.powerRequiredKw === 0 || f.powered),
    );
    if (!facility) {
      return { nextHealth: currentHealth, treated: false };
    }
    const spec = MEDICAL_SPECS[facility.kind];
    // Natural senescence reduces recovery ceiling in advanced age (no immortality)
    const ageFactor = ageYears > 70 ? clamp(1 - (ageYears - 70) * 0.02, 0.3, 1.0) : 1.0;
    const healDelta = clamp((spec.recoveryBoost - 0.7) * 6 * ageFactor, 1.0, 12.0);
    const nextHealth = clamp(currentHealth + healDelta, 0, ageYears > 85 ? 88 : 100);
    facility.patientsTreated += 1;
    facility.supplyLevel = clamp(facility.supplyLevel - 1.5, 0, 100);
    this.recordDomainEvidence({
      clanId,
      domain: 'medicine_biotech',
      operationsIncrement: 1,
      day,
    });
    return { nextHealth, treated: true, facilityId: facility.id };
  }

  public buildResearchInstitution(params: {
    clanId: string;
    kind: ResearchInstitutionKind;
    name?: string;
    x: number;
    z: number;
    domains: CapabilityDomainId[];
    day: number;
    history?: HistoryLog;
  }): ResearchInstitution {
    const inst: ResearchInstitution = {
      id: `inst_${this.nextInstitutionId++}`,
      clanId: params.clanId,
      kind: params.kind,
      name: params.name ?? `${params.kind.replace(/_/g, ' ')}`,
      x: params.x,
      z: params.z,
      domains: params.domains.length > 0 ? [...params.domains] : ['intelligence_research'],
      scholarsCount: 1,
      booksArchived: params.kind === 'library' || params.kind === 'archive_hall' ? 6 : 2,
      experimentsCompleted: 0,
      condition: 100,
      builtDay: params.day,
    };
    this.researchInstitutions.push(inst);
    this.recordDomainEvidence({
      clanId: params.clanId,
      domain: 'intelligence_research',
      milestone: `institution:${params.kind}`,
      operationsIncrement: 1,
      activeFacilities: this.researchInstitutions.filter((i) => i.clanId === params.clanId).length,
      day: params.day,
      history: params.history,
    });
    return inst;
  }

  public stepCapabilities(inputs: CapabilityStepInputs, history?: HistoryLog): void {
    for (const clanId of inputs.clanIds) {
      this.ensureClan(clanId);

      // Refresh medical facility power status and gradual restocking
      const netPower = inputs.clanPowerNetKw[clanId] ?? 0;
      for (const fac of this.medicalFacilities) {
        if (fac.clanId !== clanId) continue;
        fac.powered = fac.powerRequiredKw === 0 || netPower >= fac.powerRequiredKw * 0.4;
        fac.condition = clamp(fac.condition - 0.015, 20, 100);
        fac.supplyLevel = clamp(fac.supplyLevel + 0.35, 0, 100);
      }

      // Advance research institutions gradually when population is healthy
      for (const inst of this.researchInstitutions) {
        if (inst.clanId !== clanId) continue;
        if ((inputs.clanPopulation[clanId] ?? 0) > 0) {
          inst.experimentsCompleted += 0.05;
          inst.booksArchived += 0.02;
        }
      }

      // Apply domain evidence observed from the real simulation subsystems
      const evidenceForClan = inputs.domainEvidence[clanId];
      if (evidenceForClan) {
        for (const domain of ALL_CAPABILITY_DOMAINS) {
          const ev = evidenceForClan[domain];
          if (!ev) continue;
          for (const ms of ev.milestones) {
            this.recordDomainEvidence({
              clanId,
              domain,
              milestone: ms,
              activeFacilities: ev.facilities,
              trainedPractitioners: ev.practitioners,
              day: inputs.day,
              history,
            });
          }
          if (ev.operationsDelta && ev.operationsDelta > 0) {
            this.recordDomainEvidence({
              clanId,
              domain,
              operationsIncrement: ev.operationsDelta,
              activeFacilities: ev.facilities,
              trainedPractitioners: ev.practitioners,
              day: inputs.day,
              history,
            });
          } else {
            const state = this.getDomainState(clanId, domain);
            state.activeFacilities = Math.max(state.activeFacilities, ev.facilities);
            state.trainedPractitioners = Math.max(state.trainedPractitioners, ev.practitioners);
          }
        }
      }

      // Compute multi-dimensional prosperity (never collapsed into a single fake metric)
      const medProfile = this.getClanMedicalProfile(clanId);
      const instCount = this.researchInstitutions.filter((i) => i.clanId === clanId).length;
      const researchDomain = this.getDomainState(clanId, 'intelligence_research');
      const health = clamp(
        (inputs.clanAvgHealth[clanId] ?? 50) * 0.8 + medProfile.sanitationBonus * 0.85,
        0,
        100,
      );
      const foodDays = inputs.clanFoodDays[clanId] ?? 0;
      const foodSecurity = clamp(foodDays * 8.5, 0, 100);
      const shelterQuality = clamp(inputs.clanShelterCoverage[clanId] ?? 20, 0, 100);
      const education = clamp(
        10 + instCount * 18 + researchDomain.band * 6 + Math.min(20, researchDomain.trainedPractitioners * 3),
        0,
        100,
      );
      const waterSanitation = clamp(
        (inputs.clanWaterSanitation[clanId] ?? 35) + medProfile.sanitationBonus * 0.5,
        0,
        100,
      );
      const economicOpportunity = clamp(inputs.clanTradeOpportunity[clanId] ?? 25, 0, 100);
      const storageCount = inputs.clanStorageCount[clanId] ?? 0;
      const infrastructure = clamp(
        12 + storageCount * 7 + (netPower > 0 ? Math.min(35, Math.sqrt(netPower) * 4.5) : 0),
        0,
        100,
      );
      const culturalLife = clamp(inputs.clanCultureScore[clanId] ?? 30, 0, 100);
      const environmentalHealth = clamp(inputs.clanEnvScore[clanId] ?? 85, 0, 100);

      this.prosperityByClan.set(clanId, {
        clanId,
        health: Math.round(health),
        foodSecurity: Math.round(foodSecurity),
        shelterQuality: Math.round(shelterQuality),
        education: Math.round(education),
        waterSanitation: Math.round(waterSanitation),
        economicOpportunity: Math.round(economicOpportunity),
        infrastructure: Math.round(infrastructure),
        culturalLife: Math.round(culturalLife),
        environmentalHealth: Math.round(environmentalHealth),
        updatedDay: Math.floor(inputs.day),
      });
    }
  }

  public getReport(): CivilizationCapabilityReport {
    const clanBands: Record<string, Record<CapabilityDomainId, number>> = {};
    for (const [clanId, domains] of this.clanDomains.entries()) {
      const bandMap = {} as Record<CapabilityDomainId, number>;
      for (const d of ALL_CAPABILITY_DOMAINS) {
        bandMap[d] = domains[d].band;
      }
      clanBands[clanId] = bandMap;
    }

    const domainSummaries = ALL_CAPABILITY_DOMAINS.map((domain) => {
      let maxBand = 1;
      let highestMaturity: CapabilityMaturityStage = 'concept';
      let totalVerifiedOperations = 0;
      let totalActiveFacilities = 0;
      let totalTrainedPractitioners = 0;
      let leadingClanId: string | null = null;

      for (const [clanId, domains] of this.clanDomains.entries()) {
        const st = domains[domain];
        totalVerifiedOperations += st.verifiedOperations;
        totalActiveFacilities += st.activeFacilities;
        totalTrainedPractitioners += st.trainedPractitioners;
        if (st.band > maxBand || (st.band === maxBand && !leadingClanId && st.verifiedOperations > 0)) {
          maxBand = st.band;
          leadingClanId = clanId;
        }
        if (
          MATURITY_STAGE_ORDER.indexOf(st.maturity) >
          MATURITY_STAGE_ORDER.indexOf(highestMaturity)
        ) {
          highestMaturity = st.maturity;
        }
      }

      return {
        domain,
        label: CAPABILITY_DOMAIN_LABELS[domain],
        maxBand,
        highestMaturity,
        totalVerifiedOperations,
        totalActiveFacilities,
        totalTrainedPractitioners,
        leadingClanId,
      };
    });

    const maxBands = domainSummaries.map((d) => d.maxBand).sort((a, b) => a - b);
    const highestBand = maxBands.length > 0 ? maxBands[maxBands.length - 1] : 1;
    const lowestBand = maxBands.length > 0 ? maxBands[0] : 1;
    const medianBand = maxBands.length > 0 ? maxBands[Math.floor(maxBands.length / 2)] : 1;

    return {
      overallBand: medianBand,
      highestBand,
      lowestBand,
      bandTitle: CAPABILITY_BAND_TITLES[medianBand] ?? `Band ${medianBand}`,
      domainSummaries,
      emergentCapabilitiesCount: this.emergentCapabilities.length,
      productionReadyEmergentCount: this.emergentCapabilities.filter((e) =>
        this.isProductionReady(e.id),
      ).length,
      medicalFacilitiesCount: this.medicalFacilities.length,
      researchInstitutionsCount: this.researchInstitutions.length,
      clanBands,
      prosperityByClan: Array.from(this.prosperityByClan.values()),
    };
  }

  public exportState(): SerializedCivilizationCapabilityState {
    const clanDomains: Record<string, Record<CapabilityDomainId, DomainCapabilityState>> = {};
    for (const [clanId, domains] of this.clanDomains.entries()) {
      const copy = {} as Record<CapabilityDomainId, DomainCapabilityState>;
      for (const d of ALL_CAPABILITY_DOMAINS) {
        copy[d] = {
          ...domains[d],
          demonstratedMilestones: [...domains[d].demonstratedMilestones],
        };
      }
      clanDomains[clanId] = copy;
    }

    const prosperityByClan: Record<string, ClanProsperityMetrics> = {};
    for (const [clanId, p] of this.prosperityByClan.entries()) {
      prosperityByClan[clanId] = { ...p };
    }

    return {
      clanDomains,
      emergentCapabilities: this.emergentCapabilities.map((e) => ({
        ...e,
        secondaryDomains: [...e.secondaryDomains],
        componentPrinciples: [...e.componentPrinciples],
        requiredMaterials: { ...e.requiredMaterials },
      })),
      medicalFacilities: this.medicalFacilities.map((f) => ({ ...f })),
      researchInstitutions: this.researchInstitutions.map((i) => ({
        ...i,
        domains: [...i.domains],
      })),
      prosperityByClan,
      nextEmergentId: this.nextEmergentId,
      nextFacilityId: this.nextFacilityId,
      nextInstitutionId: this.nextInstitutionId,
    };
  }

  public importState(state?: SerializedCivilizationCapabilityState): void {
    this.clanDomains.clear();
    this.prosperityByClan.clear();
    this.emergentCapabilities = [];
    this.medicalFacilities = [];
    this.researchInstitutions = [];
    this.nextEmergentId = 1;
    this.nextFacilityId = 1;
    this.nextInstitutionId = 1;

    if (!state) return;

    if (state.clanDomains) {
      for (const [clanId, domains] of Object.entries(state.clanDomains)) {
        const restored = createInitialClanDomains();
        for (const d of ALL_CAPABILITY_DOMAINS) {
          if (domains[d]) {
            restored[d] = {
              ...domains[d],
              demonstratedMilestones: [...(domains[d].demonstratedMilestones ?? [])],
            };
          }
        }
        this.clanDomains.set(clanId, restored);
      }
    }

    if (Array.isArray(state.emergentCapabilities)) {
      this.emergentCapabilities = state.emergentCapabilities.map((e) => ({
        ...e,
        secondaryDomains: [...(e.secondaryDomains ?? [])],
        componentPrinciples: [...(e.componentPrinciples ?? [])],
        requiredMaterials: { ...(e.requiredMaterials ?? {}) },
      }));
    }

    if (Array.isArray(state.medicalFacilities)) {
      this.medicalFacilities = state.medicalFacilities.map((f) => ({ ...f }));
    }

    if (Array.isArray(state.researchInstitutions)) {
      this.researchInstitutions = state.researchInstitutions.map((i) => ({
        ...i,
        domains: [...(i.domains ?? [])],
      }));
    }

    if (state.prosperityByClan) {
      for (const [clanId, p] of Object.entries(state.prosperityByClan)) {
        this.prosperityByClan.set(clanId, { ...p });
      }
    }

    this.nextEmergentId = Math.max(1, state.nextEmergentId ?? this.emergentCapabilities.length + 1);
    this.nextFacilityId = Math.max(1, state.nextFacilityId ?? this.medicalFacilities.length + 1);
    this.nextInstitutionId = Math.max(
      1,
      state.nextInstitutionId ?? this.researchInstitutions.length + 1,
    );
  }
}
