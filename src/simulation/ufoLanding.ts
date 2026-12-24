/**
 * LEGENDARY UFO LANDING REWARD & ALIEN TECHNOLOGY INTEGRATION SYSTEM.
 *
 * Each annual Grand Civilization Games champion clan receives exactly ONE legendary UFO landing
 * at or near its settlement (idempotent per championship year — zero duplicate rewards across
 * reloads or offline progression).
 *
 * 8-Stage Cinematic Arrival (gentle, non-strobing visual progression):
 *  1. sky_lights          — Mysterious aurora-like lights appear overhead
 *  2. inhabitants_notice  — Nearby settlers pause and observe the sky
 *  3. ufo_visible         — Metallic saucer descends into view
 *  4. descending          — Controlled luminous descent with soft particle column
 *  5. landed              — Craft settles smoothly onto terrain near the winning clan
 *  6. site_established    — Persistent glowing landing ring & beacon established
 *  7. cache_accessible    — Alien reward cache opens and delivers real alien materials
 *  8. investigating       — Winning clan studies alien alloys, crystals, circuitry & artifacts
 *
 * Rewards accelerate scientific & industrial capability through real 7-stage research rather than
 * instantly unlocking every technology. Other clans may discover, trade, or compete for the site.
 */

import { MaterialId } from './materials';
import type { Clan } from './society';
import type { HistoryLog } from './history';

export type UfoArrivalStage =
  | 'sky_lights'
  | 'inhabitants_notice'
  | 'ufo_visible'
  | 'descending'
  | 'landed'
  | 'site_established'
  | 'cache_accessible'
  | 'investigating';

export type AlienStudyStage =
  | 'observation'
  | 'identification'
  | 'experimentation'
  | 'processing'
  | 'tool_adaptation'
  | 'teaching'
  | 'integration';

export const ALIEN_STUDY_STAGES: readonly AlienStudyStage[] = [
  'observation',
  'identification',
  'experimentation',
  'processing',
  'tool_adaptation',
  'teaching',
  'integration',
];

export interface UfoRewardItem {
  materialId: MaterialId;
  quantity: number;
  label: string;
}

export interface UfoLandingSite {
  id: string;
  year: number;
  dayLanded: number;
  winnerClanId: string;
  winnerClanName: string;
  winnerColorHex: string;
  location: { x: number; y: number; z: number };
  stage: UfoArrivalStage;
  /** Smooth 0..1 cinematic arrival progress (used by 3D renderer without flashing/strobing) */
  arrivalProgress: number;
  craftAltitudeM: number;
  rewardDelivered: boolean;
  rewards: UfoRewardItem[];
  studyProgressPct: number; // 0..100
  studyStage: AlienStudyStage;
  unlockedAlienBreakthroughs: string[];
  discoveredByClanIds: string[];
  sharedWithClanIds: string[];
  resolvedOffline: boolean;
}

export interface SerializedUfoLandingState {
  landedYears: number[];
  sites: UfoLandingSite[];
  nextSiteSeq: number;
}

const ALIEN_BREAKTHROUGHS: Array<{ threshold: number; id: string; title: string; effect: string }> = [
  {
    threshold: 20,
    id: 'alien_alloy_analysis',
    title: 'Extraterrestrial Alloy Crystallography',
    effect: '+18% structural & tool durability insight for studying clans',
  },
  {
    threshold: 45,
    id: 'resonant_crystal_power',
    title: 'Resonant Crystal Energy Coupling',
    effect: '+25% clean energy generation efficiency & battery storage insight',
  },
  {
    threshold: 70,
    id: 'alien_circuit_decoding',
    title: 'Photonic Micro-Circuit Architecture',
    effect: '+30% research & precision manufacturing speed',
  },
  {
    threshold: 95,
    id: 'xeno_biomedical_synthesis',
    title: 'Xenotech Biomedical & Propulsion Synthesis',
    effect: '+20% medical recovery insight & aerospace metallurgy foundation',
  },
];

export class UfoLandingSystem {
  public landedYears: number[] = [];
  public sites: UfoLandingSite[] = [];
  public activeCinematicSiteId: string | null = null;
  private nextSiteSeq = 1;
  public revision = 0;

  public hasLandedForYear(year: number): boolean {
    return this.landedYears.includes(year);
  }

  /**
   * Triggers the legendary UFO arrival for the annual winning clan (at most once per year).
   */
  public triggerChampionshipLanding(params: {
    year: number;
    dayCount: number;
    tick: number;
    winnerClan: Clan;
    getGroundY?: (x: number, z: number) => number;
    resolvedOffline?: boolean;
    deliverRewards?: (
      clanId: string,
      items: Array<{ materialId: MaterialId; quantity: number }>
    ) => { delivered: boolean; totalItemsAdded: number; escrowedCount?: number };
    history: HistoryLog;
  }): UfoLandingSite | null {
    const { year, dayCount, tick, winnerClan, getGroundY, resolvedOffline = false, deliverRewards, history } = params;
    if (this.hasLandedForYear(year)) return null;

    // Offset landing pad slightly outside central hearth so it never crushes existing homes
    const angle = ((year * 1.618) % 1) * Math.PI * 2;
    const lx = Math.round(winnerClan.territoryCenter.x + Math.cos(angle) * 16);
    const lz = Math.round(winnerClan.territoryCenter.z + Math.sin(angle) * 16);
    const ly = getGroundY ? Math.round(getGroundY(lx, lz)) : 17;

    // Scale reward bundle modestly by era/year without instantly unlocking the entire tech tree
    const rewards: UfoRewardItem[] = [
      { materialId: MaterialId.ALIEN_ALLOY, quantity: 6 + Math.min(6, year), label: 'Extraterrestrial Alloy' },
      { materialId: MaterialId.ENERGY_CRYSTAL, quantity: 4 + Math.min(4, Math.floor(year / 2)), label: 'Resonant Energy Crystal' },
      { materialId: MaterialId.QUANTUM_CIRCUITRY, quantity: 3 + Math.min(4, Math.floor(year / 2)), label: 'Advanced Alien Circuitry' },
      { materialId: MaterialId.XENO_ARTIFACT, quantity: 2, label: 'Mysterious Research Artifact' },
    ];

    const site: UfoLandingSite = {
      id: `ufo_yr${year}_${this.nextSiteSeq++}`,
      year,
      dayLanded: dayCount,
      winnerClanId: winnerClan.id,
      winnerClanName: winnerClan.name,
      winnerColorHex: winnerClan.primaryHex,
      location: { x: lx, y: ly, z: lz },
      stage: resolvedOffline ? 'investigating' : 'sky_lights',
      arrivalProgress: resolvedOffline ? 1.0 : 0.0,
      craftAltitudeM: resolvedOffline ? 0 : 72,
      rewardDelivered: false,
      rewards,
      studyProgressPct: resolvedOffline ? 12 : 0,
      studyStage: resolvedOffline ? 'identification' : 'observation',
      unlockedAlienBreakthroughs: [],
      discoveredByClanIds: [winnerClan.id],
      sharedWithClanIds: [],
      resolvedOffline,
    };

    if (resolvedOffline && deliverRewards) {
      deliverRewards(
        winnerClan.id,
        rewards.map((r) => ({ materialId: r.materialId, quantity: r.quantity }))
      );
      site.rewardDelivered = true;
    }

    this.landedYears.push(year);
    this.sites.push(site);
    if (!resolvedOffline) {
      this.activeCinematicSiteId = site.id;
    }

    history.record({
      tick,
      day: dayCount,
      category: 'ufo',
      title: `Legendary UFO Landing in ${winnerClan.name} Territory (Year ${year})`,
      description: `Following their Year ${year} Grand Civilization Games triumph, strange celestial lights heralded a metallic craft touching down near ${winnerClan.name}, leaving a mysterious cache of alien alloys, energy crystals, circuitry, and scientific artifacts.`,
      involvedAgentIds: winnerClan.leaderId ? [winnerClan.leaderId] : [],
      clanId: winnerClan.id,
      location: { x: lx, y: ly, z: lz },
      landmark: true,
    });

    this.revision++;
    return site;
  }

  /**
   * Smoothly advances an active cinematic UFO arrival through all 8 stages without strobing.
   */
  public stepCinematicArrival(params: {
    realDtSec: number;
    deliverRewards: (
      clanId: string,
      items: Array<{ materialId: MaterialId; quantity: number }>
    ) => { delivered: boolean; totalItemsAdded: number; escrowedCount?: number };
    dayCount: number;
    tick: number;
    history: HistoryLog;
  }): UfoLandingSite | null {
    if (!this.activeCinematicSiteId) return null;
    const site = this.sites.find((s) => s.id === this.activeCinematicSiteId);
    if (!site) {
      this.activeCinematicSiteId = null;
      return null;
    }

    const totalDurationSec = 16.0;
    const dt = Math.min(0.25, Math.max(0.01, params.realDtSec));
    site.arrivalProgress = Math.min(1, site.arrivalProgress + dt / totalDurationSec);
    const p = site.arrivalProgress;

    if (p < 0.14) {
      site.stage = 'sky_lights';
      site.craftAltitudeM = 75;
    } else if (p < 0.26) {
      site.stage = 'inhabitants_notice';
      site.craftAltitudeM = 68;
    } else if (p < 0.42) {
      site.stage = 'ufo_visible';
      site.craftAltitudeM = 68 - ((p - 0.26) / 0.16) * 20;
    } else if (p < 0.72) {
      site.stage = 'descending';
      // Smooth cubic ease-out landing descent
      const k = (p - 0.42) / 0.30;
      const eased = 1 - Math.pow(1 - k, 3);
      site.craftAltitudeM = Math.max(0, 48 * (1 - eased));
    } else if (p < 0.82) {
      site.stage = 'landed';
      site.craftAltitudeM = 0;
    } else if (p < 0.90) {
      site.stage = 'site_established';
      site.craftAltitudeM = 0;
    } else if (p < 0.98) {
      site.stage = 'cache_accessible';
      site.craftAltitudeM = 0;
      if (!site.rewardDelivered) {
        params.deliverRewards(
          site.winnerClanId,
          site.rewards.map((r) => ({ materialId: r.materialId, quantity: r.quantity }))
        );
        site.rewardDelivered = true;
        params.history.record({
          tick: params.tick,
          day: params.dayCount,
          category: 'ufo',
          title: `${site.winnerClanName} Secured Alien Reward Cache`,
          description: `Recovered ${site.rewards.map((r) => `${r.quantity} ${r.label}`).join(', ')} from the Year ${site.year} UFO landing site.`,
          involvedAgentIds: [],
          clanId: site.winnerClanId,
          location: { ...site.location },
          landmark: false,
        });
        this.revision++;
      }
    } else {
      site.stage = 'investigating';
      site.craftAltitudeM = 0;
      if (!site.rewardDelivered) {
        params.deliverRewards(
          site.winnerClanId,
          site.rewards.map((r) => ({ materialId: r.materialId, quantity: r.quantity }))
        );
        site.rewardDelivered = true;
      }
      this.activeCinematicSiteId = null;
      this.revision++;
    }

    return site;
  }

  /**
   * Advances ongoing alien material investigation, technological breakthroughs, and inter-clan discovery/sharing.
   */
  public stepAlienResearch(params: {
    dtDays: number;
    dayCount: number;
    tick: number;
    clans: Clan[];
    getClanResearchBonus?: (clanId: string) => number;
    onUnlockInsight?: (clanId: string, breakthroughId: string) => void;
    history: HistoryLog;
  }): void {
    const { dtDays, dayCount, tick, clans, getClanResearchBonus, onUnlockInsight, history } = params;
    for (const site of this.sites) {
      if (site.stage !== 'investigating') continue;
      const bonus = 1 + (getClanResearchBonus?.(site.winnerClanId) ?? 0) / 100;
      if (site.studyProgressPct < 100) {
        site.studyProgressPct = Number(Math.min(100, site.studyProgressPct + dtDays * 0.42 * bonus).toFixed(2));
        const stageIdx = Math.min(
          ALIEN_STUDY_STAGES.length - 1,
          Math.floor((site.studyProgressPct / 100) * ALIEN_STUDY_STAGES.length)
        );
        site.studyStage = ALIEN_STUDY_STAGES[stageIdx];

        for (const bt of ALIEN_BREAKTHROUGHS) {
          if (site.studyProgressPct >= bt.threshold && !site.unlockedAlienBreakthroughs.includes(bt.id)) {
            site.unlockedAlienBreakthroughs.push(bt.id);
            onUnlockInsight?.(site.winnerClanId, bt.id);
            history.record({
              tick,
              day: dayCount,
              category: 'discovery',
              title: `${site.winnerClanName}: ${bt.title}`,
              description: `Through sustained study of the Year ${site.year} UFO landing site, ${site.winnerClanName} unlocked ${bt.title} (${bt.effect}).`,
              involvedAgentIds: [],
              clanId: site.winnerClanId,
              location: { ...site.location },
              landmark: true,
            });
            this.revision++;
          }
        }
      }

      // Friendly neighboring clans who know the winning clan gradually learn of the landing site
      const ownerClan = clans.find((c) => c.id === site.winnerClanId);
      if (ownerClan && site.studyProgressPct >= 30) {
        for (const otherId of ownerClan.discoveredClanIds ?? []) {
          if (!site.discoveredByClanIds.includes(otherId)) {
            site.discoveredByClanIds.push(otherId);
          }
          const rel = ownerClan.relations?.[otherId];
          if (
            rel &&
            (rel.affinity >= 0.3 || rel.status === 'friendly' || rel.status === 'allied') &&
            site.studyProgressPct >= 60 &&
            !site.sharedWithClanIds.includes(otherId)
          ) {
            site.sharedWithClanIds.push(otherId);
          }
        }
      }
    }
  }

  /**
   * Aggregate research & energy acceleration multiplier granted to a clan from studied UFO sites.
   */
  public getClanAlienTechBonus(clanId: string): { researchBonusPct: number; energyBonusPct: number; unlockedCount: number } {
    let unlocked = 0;
    for (const s of this.sites) {
      if (s.winnerClanId === clanId) {
        unlocked += s.unlockedAlienBreakthroughs.length;
      } else if (s.sharedWithClanIds.includes(clanId)) {
        unlocked += Math.floor(s.unlockedAlienBreakthroughs.length * 0.5);
      }
    }
    return {
      researchBonusPct: Math.min(60, unlocked * 8),
      energyBonusPct: Math.min(50, unlocked * 6),
      unlockedCount: unlocked,
    };
  }

  public getActiveCinematicSite(): UfoLandingSite | null {
    if (!this.activeCinematicSiteId) return null;
    return this.sites.find((s) => s.id === this.activeCinematicSiteId) ?? null;
  }

  public exportState(): SerializedUfoLandingState {
    return {
      landedYears: [...this.landedYears],
      sites: JSON.parse(JSON.stringify(this.sites)),
      nextSiteSeq: this.nextSiteSeq,
    };
  }

  public importState(data: SerializedUfoLandingState | null | undefined): void {
    this.activeCinematicSiteId = null;
    if (!data) {
      this.landedYears = [];
      this.sites = [];
      this.nextSiteSeq = 1;
      this.revision++;
      return;
    }
    this.landedYears = Array.isArray(data.landedYears) ? [...data.landedYears] : [];
    this.sites = Array.isArray(data.sites) ? JSON.parse(JSON.stringify(data.sites)) : [];
    this.nextSiteSeq = Number(data.nextSiteSeq ?? this.sites.length + 1);
    this.revision++;
  }
}
