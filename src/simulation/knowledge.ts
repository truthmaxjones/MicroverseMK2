/**
 * Layered Knowledge, Experimentation, Teaching & Discovery System (Part J).
 *
 * Knowledge ownership is explicitly tracked across 5 layers:
 *   1. Individual (personal mastery & experimental insights)
 *   2. Household / Family (shared through daily life & parent-child teaching)
 *   3. Community (local settlement spread via demonstration & cooperation)
 *   4. Clan (institutionalized clan lore)
 *   5. Inter-Clan / Humanity (exchanged after First Contact & trade)
 *
 * Knowledge never teleports instantaneously to all humans; individuals discover via
 * observation, practice, or structured experimentation (which may succeed, partially
 * illuminate, or fail) and transmit knowledge to others through teaching.
 */

import { MaterialId } from './materials';
import type { Inhabitant } from './inhabitants';
import type { Clan, Household } from './society';
import type { HistoryLog } from './history';
import { createPRNG, hashSeedString } from './noise';

export type KnowledgeId =
  | 'foraging_lore'
  | 'stone_knapping'
  | 'timber_framing'
  | 'ember_preservation'
  | 'fire_making'
  | 'hearth_cooking'
  | 'fire_safety'
  | 'seed_cultivation'
  | 'composting'
  | 'irrigation'
  | 'orchard_grafting'
  | 'animal_observation'
  | 'animal_domestication'
  | 'wool_weaving'
  | 'food_preservation'
  | 'charcoal_burning'
  | 'record_keeping'
  | 'masonry_sanitation'
  | 'luxury_architecture';

export type KnowledgeDomain =
  | 'survival'
  | 'fire'
  | 'agriculture'
  | 'husbandry'
  | 'construction'
  | 'society';

export interface KnowledgeDef {
  id: KnowledgeId;
  name: string;
  domain: KnowledgeDomain;
  prerequisites: KnowledgeId[];
  requiredMaterials: MaterialId[];
  difficulty: number; // 0.1..1.0
  questionPrompt: string;
  description: string;
  applications: string[];
}

export const KNOWLEDGE_CATALOG: Record<KnowledgeId, KnowledgeDef> = {
  foraging_lore: {
    id: 'foraging_lore',
    name: 'Seasonal Foraging Lore',
    domain: 'survival',
    prerequisites: [],
    requiredMaterials: [MaterialId.BERRIES],
    difficulty: 0.18,
    questionPrompt: 'Which wild plants and berries are safest and most nourishing across seasons?',
    description: 'Recognizing edible wild plants, roots, and fruiting cycles.',
    applications: ['Improved foraging efficiency', 'Seed recognition'],
  },
  stone_knapping: {
    id: 'stone_knapping',
    name: 'Stone Tool Knapping',
    domain: 'construction',
    prerequisites: [],
    requiredMaterials: [MaterialId.RAW_STONE],
    difficulty: 0.22,
    questionPrompt: 'How can raw stone be fractured into reliable cutting and splitting edges?',
    description: 'Shaping fractured stone into wedges, scrapers, and durable hand tools.',
    applications: ['Faster timber splitting', 'Masonry shaping', 'Spark production'],
  },
  timber_framing: {
    id: 'timber_framing',
    name: 'Timber Framing & Joinery',
    domain: 'construction',
    prerequisites: ['stone_knapping'],
    requiredMaterials: [MaterialId.WOOD],
    difficulty: 0.30,
    questionPrompt: 'How can felled logs be joined into sturdy weatherproof rooms?',
    description: 'Notched log walls, load-bearing beams, and partitioned family rooms.',
    applications: ['Permanent cottages', 'Multi-room family homes', 'Animal enclosures'],
  },
  ember_preservation: {
    id: 'ember_preservation',
    name: 'Ember Preservation',
    domain: 'fire',
    prerequisites: [],
    requiredMaterials: [MaterialId.BRANCHES],
    difficulty: 0.24,
    questionPrompt: 'How can glowing embers from natural fire be kept alive safely?',
    description: 'Banking dry kindling and tinder to keep embers burning across hours.',
    applications: ['Carrying live fire to camp', 'Maintaining campfires'],
  },
  fire_making: {
    id: 'fire_making',
    name: 'Controlled Fire Making',
    domain: 'fire',
    prerequisites: ['ember_preservation'],
    requiredMaterials: [MaterialId.BRANCHES, MaterialId.RAW_STONE],
    difficulty: 0.36,
    questionPrompt: 'Can dry wood friction or struck stone spark a new fire on demand?',
    description: 'Deliberately igniting dry tinder using bow-drill friction or flint sparks.',
    applications: ['Independent hearth ignition', 'Winter warmth survival'],
  },
  hearth_cooking: {
    id: 'hearth_cooking',
    name: 'Hearth Cooking',
    domain: 'fire',
    prerequisites: ['fire_making'],
    requiredMaterials: [MaterialId.FIREWOOD],
    difficulty: 0.32,
    questionPrompt: 'Does roasting meat, grain, and roots over coals make food safer and richer?',
    description: 'Using controlled hearth heat to cook raw meat, vegetables, and grain.',
    applications: ['Cooked Meat & Cooked Meals', 'Reduced food spoilage', 'Higher family health'],
  },
  fire_safety: {
    id: 'fire_safety',
    name: 'Stone Hearths & Firebreaks',
    domain: 'fire',
    prerequisites: ['fire_making', 'stone_knapping'],
    requiredMaterials: [MaterialId.RAW_STONE, MaterialId.WATER],
    difficulty: 0.42,
    questionPrompt: 'How can hearths be ringed and cleared so embers never burn wooden homes?',
    description: 'Stone hearth containment, ash clearance, and water/earth firebreaks.',
    applications: ['Safe indoor/camp hearths', 'Active fire extinguishing'],
  },
  seed_cultivation: {
    id: 'seed_cultivation',
    name: 'Seed Cultivation & Tilling',
    domain: 'agriculture',
    prerequisites: ['foraging_lore'],
    requiredMaterials: [MaterialId.SEEDS],
    difficulty: 0.30,
    questionPrompt: 'If wild seeds are planted in loosened moist soil, will they yield steady harvests?',
    description: 'Deliberate tilling, sowing, weeding, and seed saving for reliable crops.',
    applications: ['Vegetable & Grain farm plots', 'Predictable clan food security'],
  },
  composting: {
    id: 'composting',
    name: 'Manure & Leaf Composting',
    domain: 'agriculture',
    prerequisites: ['seed_cultivation'],
    requiredMaterials: [MaterialId.LEAVES],
    difficulty: 0.38,
    questionPrompt: 'Does mixing organic leaves, ash, and manure restore depleted farm soil?',
    description: 'Amending cultivated beds with decayed foliage, ash, and livestock manure.',
    applications: ['Restores soil fertility', 'Higher crop yields'],
  },
  irrigation: {
    id: 'irrigation',
    name: 'Channel Irrigation',
    domain: 'agriculture',
    prerequisites: ['seed_cultivation', 'timber_framing'],
    requiredMaterials: [MaterialId.RAW_STONE, MaterialId.WOOD],
    difficulty: 0.54,
    questionPrompt: 'Can water be guided from rivers to keep farm plots moist during dry spells?',
    description: 'Simple earthen and timber water channels protecting crops from drought.',
    applications: ['Drought-resistant farms', 'Water supply for advanced homes'],
  },
  orchard_grafting: {
    id: 'orchard_grafting',
    name: 'Orchard Tending',
    domain: 'agriculture',
    prerequisites: ['seed_cultivation', 'composting'],
    requiredMaterials: [MaterialId.SEEDS, MaterialId.BERRIES],
    difficulty: 0.48,
    questionPrompt: 'Can fruit-bearing trees be tended together in sheltered clan orchards?',
    description: 'Cultivating perennial fruit trees for dependable autumn fruit harvests.',
    applications: ['Seasonal fruit orchards', 'Diverse household diet'],
  },
  animal_observation: {
    id: 'animal_observation',
    name: 'Wildlife Tracking & Habits',
    domain: 'husbandry',
    prerequisites: [],
    requiredMaterials: [],
    difficulty: 0.20,
    questionPrompt: 'Where do local birds, grazers, and predators feed, nest, and migrate?',
    description: 'Understanding local wild animal behavior, danger cues, and grazing grounds.',
    applications: ['Safer foraging', 'Candidate species recognition'],
  },
  animal_domestication: {
    id: 'animal_domestication',
    name: 'Animal Domestication & Husbandry',
    domain: 'husbandry',
    prerequisites: ['animal_observation', 'timber_framing'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.SEEDS],
    difficulty: 0.46,
    questionPrompt: 'Can calm wild fowl or grazers be fed, sheltered, and bred alongside camp?',
    description: 'Selective feeding, enclosure building, and multi-generation livestock care.',
    applications: ['Domesticated poultry & herds', 'Eggs, milk, manure, and meat'],
  },
  wool_weaving: {
    id: 'wool_weaving',
    name: 'Fleece Shearing & Weaving',
    domain: 'husbandry',
    prerequisites: ['animal_domestication'],
    requiredMaterials: [MaterialId.WOOL],
    difficulty: 0.50,
    questionPrompt: 'Can sheared sheep wool be spun into warm insulating cloth and bedding?',
    description: 'Shearing livestock without harm and weaving fibers for winter warmth.',
    applications: ['Warm household furnishings', 'High-value wool trade'],
  },
  food_preservation: {
    id: 'food_preservation',
    name: 'Smoking & Dry Food Storage',
    domain: 'fire',
    prerequisites: ['hearth_cooking'],
    requiredMaterials: [MaterialId.FIREWOOD],
    difficulty: 0.46,
    questionPrompt: 'Does slow drying and smoking food extend winter survival stores?',
    description: 'Preserving meat, grain, and fruit in dry storage pantries.',
    applications: ['50% slower pantry spoilage', 'Winter famine prevention'],
  },
  charcoal_burning: {
    id: 'charcoal_burning',
    name: 'Earth-Mound Charcoal Making',
    domain: 'fire',
    prerequisites: ['fire_safety'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.SOIL],
    difficulty: 0.58,
    questionPrompt: 'Does slow low-oxygen wood charring create a hotter, cleaner fuel?',
    description: 'Controlled pyrolysis of hardwood logs into energy-dense charcoal.',
    applications: ['High-heat hearth & kiln fuel', 'Foundation for pottery/metallurgy'],
  },
  record_keeping: {
    id: 'record_keeping',
    name: 'Tally Marks & Record Keeping',
    domain: 'society',
    prerequisites: ['timber_framing'],
    requiredMaterials: [MaterialId.WOOD, MaterialId.CLAY],
    difficulty: 0.62,
    questionPrompt: 'Can carved tallies and clay tokens preserve clan lore and ownership?',
    description: 'Durable symbolic records of lineage, stockpiles, property, and discoveries.',
    applications: ['Study/teaching rooms', 'Faster knowledge transmission', 'Formal deeds'],
  },
  masonry_sanitation: {
    id: 'masonry_sanitation',
    name: 'Stone Masonry & Bathing Drainage',
    domain: 'construction',
    prerequisites: ['stone_knapping', 'irrigation', 'timber_framing'],
    requiredMaterials: [MaterialId.RAW_STONE, MaterialId.CLAY],
    difficulty: 0.72,
    questionPrompt: 'Can lined stone basins and drains bring clean washing areas to family homes?',
    description: 'Waterproof stone drainage, washrooms, and hygienic settlement layouts.',
    applications: ['Household wash/sanitation rooms', 'Higher health & comfort'],
  },
  luxury_architecture: {
    id: 'luxury_architecture',
    name: 'Courtyard & Ornamental Architecture',
    domain: 'construction',
    prerequisites: ['masonry_sanitation', 'record_keeping', 'orchard_grafting'],
    requiredMaterials: [MaterialId.RAW_STONE, MaterialId.WOOD, MaterialId.QUARTZ],
    difficulty: 0.88,
    questionPrompt: 'How can prosperous households build landscaped courtyards and water basins?',
    description: 'Advanced ornamental masonry, landscaped gardens, and stone recreational pools.',
    applications: ['Prosperous family courtyards & ornamental pools (requires surplus wealth)'],
  },
};

export const ALL_KNOWLEDGE_IDS = Object.keys(KNOWLEDGE_CATALOG) as KnowledgeId[];

export interface ExperimentRecord {
  id: string;
  day: number;
  tick: number;
  agentId: string;
  agentName: string;
  clanId: string | null;
  targetKnowledgeId: KnowledgeId;
  question: string;
  materialsUsed: MaterialId[];
  outcome: 'discovered' | 'partial_insight' | 'failed';
  insightGain: number;
  summary: string;
}

export interface DiscoveryDossier {
  knowledgeId: KnowledgeId;
  name: string;
  discoveredDay: number;
  discoveredTick: number;
  discovererId: string;
  discovererName: string;
  clanId: string | null;
  householdId: string | null;
  location: { x: number; y: number; z: number };
  question: string;
  materialsUsed: MaterialId[];
  processSummary: string;
  learnerIds: string[];
  spreadLayers: Array<'individual' | 'household' | 'community' | 'clan' | 'inter_clan'>;
}

export interface SerializedKnowledgeState {
  individual: Record<string, KnowledgeId[]>;
  household: Record<string, KnowledgeId[]>;
  community: Record<string, KnowledgeId[]>;
  clan: Record<string, KnowledgeId[]>;
  interClanShared: KnowledgeId[];
  insightProgress: Record<string, Record<string, number>>; // agentId -> knowledgeId -> 0..1
  experiments: ExperimentRecord[];
  dossiers: DiscoveryDossier[];
  teachCountByAgent: Record<string, number>;
  discoveryCountByAgent: Record<string, number>;
  nextExpSeq: number;
  rngState: number;
}

export class KnowledgeSystem {
  /** Layer 1: Personal mastery per inhabitant */
  public individual: Map<string, Set<KnowledgeId>> = new Map();
  /** Layer 2: Household-held shared knowledge */
  public household: Map<string, Set<KnowledgeId>> = new Map();
  /** Layer 3: Community/settlement knowledge (keyed by clan settlement id) */
  public community: Map<string, Set<KnowledgeId>> = new Map();
  /** Layer 4: Institutional clan knowledge */
  public clan: Map<string, Set<KnowledgeId>> = new Map();
  /** Layer 5: Inter-clan exchanged humanity knowledge */
  public interClanShared: Set<KnowledgeId> = new Set();

  /** Partial insight 0..1 gained from observations and failed experiments */
  public insightProgress: Map<string, Map<KnowledgeId, number>> = new Map();
  public experiments: ExperimentRecord[] = [];
  public dossiers: DiscoveryDossier[] = [];
  public teachCountByAgent: Map<string, number> = new Map();
  public discoveryCountByAgent: Map<string, number> = new Map();

  private nextExpSeq = 1;
  private rngState: number;
  private prng: () => number;

  constructor(seed: string) {
    this.rngState = hashSeedString(seed + '_knowledge');
    this.prng = createPRNG(this.rngState);
  }

  private rand(): number {
    this.rngState = (this.rngState + 1) >>> 0;
    return this.prng();
  }

  /**
   * Seeds realistic diverse starting intuition for the 12 founders:
   * Notice NO founder starts with fire_making, hearth_cooking, domestication, or advanced masonry!
   * Different individuals start with modest foraging, tracking, or basic stone intuition.
   */
  public initializeFounders(inhabitants: Inhabitant[]): void {
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (!a.alive) continue;
      // Basic universal foraging intuition; half also know simple wildlife tracking or basic stone intuition
      this.grantIndividual(a.id, 'foraging_lore', a.householdId, a.clanId);
      if (i % 2 === 0) {
        this.grantIndividual(a.id, 'animal_observation', a.householdId, a.clanId);
      } else {
        this.addInsight(a.id, 'stone_knapping', 0.35);
      }
      if (a.personality.curiosity > 0.65) {
        this.addInsight(a.id, 'ember_preservation', 0.25);
      }
    }
  }

  public hasIndividual(agentId: string, id: KnowledgeId): boolean {
    return this.individual.get(agentId)?.has(id) ?? false;
  }

  public agentKnows(agentId: string, id: KnowledgeId): boolean {
    return this.hasIndividual(agentId, id);
  }

  public hasHousehold(householdId: string | null, id: KnowledgeId): boolean {
    if (!householdId) return false;
    return this.household.get(householdId)?.has(id) ?? false;
  }

  public hasClan(clanId: string | null, id: KnowledgeId): boolean {
    if (!clanId) return false;
    return (this.clan.get(clanId)?.has(id) ?? false) || (this.community.get(clanId)?.has(id) ?? false);
  }

  public clanKnows(clanId: string | null, id: KnowledgeId): boolean {
    return this.hasClan(clanId, id);
  }

  public getAgentKnowledge(agentId: string): KnowledgeId[] {
    return Array.from(this.individual.get(agentId) ?? []);
  }

  public getIndividualKnowledge(agentId: string): KnowledgeId[] {
    return this.getAgentKnowledge(agentId);
  }

  public pickExperimentTopic(agentId: string, clanId?: string | null): KnowledgeDef | null {
    const known = this.individual.get(agentId) ?? new Set<KnowledgeId>();
    const candidates: KnowledgeDef[] = [];
    for (const def of Object.values(KNOWLEDGE_CATALOG)) {
      if (known.has(def.id)) continue;
      if (clanId && this.hasClan(clanId, def.id)) continue;
      if (def.prerequisites.every((p) => known.has(p) || (clanId ? this.hasClan(clanId, p) : false))) {
        candidates.push(def);
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.difficulty - b.difficulty);
    return candidates[0];
  }

  public getClanKnowledge(clanId: string): KnowledgeId[] {
    const out = new Set<KnowledgeId>();
    for (const k of this.community.get(clanId) ?? []) out.add(k);
    for (const k of this.clan.get(clanId) ?? []) out.add(k);
    return Array.from(out);
  }

  public getInsight(agentId: string, id: KnowledgeId): number {
    return this.insightProgress.get(agentId)?.get(id) ?? 0;
  }

  public addInsight(agentId: string, id: KnowledgeId, delta: number): number {
    if (this.hasIndividual(agentId, id)) return 1;
    let m = this.insightProgress.get(agentId);
    if (!m) {
      m = new Map();
      this.insightProgress.set(agentId, m);
    }
    const next = Math.min(0.99, Math.max(0, (m.get(id) ?? 0) + delta));
    m.set(id, Number(next.toFixed(3)));
    return next;
  }

  public grantIndividual(
    agentId: string,
    id: KnowledgeId,
    householdId?: string | null,
    clanId?: string | null
  ): boolean {
    let set = this.individual.get(agentId);
    if (!set) {
      set = new Set();
      this.individual.set(agentId, set);
    }
    if (set.has(id)) return false;
    set.add(id);
    this.insightProgress.get(agentId)?.delete(id);

    // Promote into household layer if household exists
    if (householdId) {
      let hhSet = this.household.get(householdId);
      if (!hhSet) {
        hhSet = new Set();
        this.household.set(householdId, hhSet);
      }
      hhSet.add(id);
    }
    // Promote into community layer once >= 1 adult holds it in a small founding clan
    if (clanId) {
      let commSet = this.community.get(clanId);
      if (!commSet) {
        commSet = new Set();
        this.community.set(clanId, commSet);
      }
      if (commSet.has(id)) {
        // Already in community — second learner institutionalizes it into clan layer
        let clanSet = this.clan.get(clanId);
        if (!clanSet) {
          clanSet = new Set();
          this.clan.set(clanId, clanSet);
        }
        clanSet.add(id);
      } else {
        commSet.add(id);
      }
    }
    return true;
  }

  /** Returns all causally eligible next discoveries for an inhabitant given their prerequisites. */
  public getEligibleExperiments(agent: Inhabitant): KnowledgeDef[] {
    const known = this.individual.get(agent.id) ?? new Set<KnowledgeId>();
    const eligible: KnowledgeDef[] = [];
    for (const def of Object.values(KNOWLEDGE_CATALOG)) {
      if (known.has(def.id)) continue;
      const prereqsMet = def.prerequisites.every(
        (p) => known.has(p) || this.hasHousehold(agent.householdId, p) || this.hasClan(agent.clanId, p)
      );
      if (!prereqsMet) continue;
      eligible.push(def);
    }
    return eligible;
  }

  /**
   * Executes a grounded experiment by an individual.
   * Outcomes can be: 'discovered', 'partial_insight', or 'failed'.
   * Failed experiments still yield modest insight (preventing infinite blind loops) without guaranteeing success.
   */
  public runExperiment(params: {
    agent: Inhabitant;
    targetId: KnowledgeId;
    availableMaterials: Set<MaterialId>;
    day: number;
    tick: number;
    history?: HistoryLog;
  }): ExperimentRecord {
    const { agent, targetId, availableMaterials, day, tick, history } = params;
    const def = KNOWLEDGE_CATALOG[targetId];
    const hasMats =
      def.requiredMaterials.length === 0 ||
      def.requiredMaterials.some((m) => availableMaterials.has(m));
    const currentInsight = this.getInsight(agent.id, targetId);

    const skillFactor =
      (agent.skills.foraging +
        agent.skills.woodcutting +
        agent.skills.building +
        agent.skills.forestry) /
      16;
    const successChance = Math.min(
      0.92,
      Math.max(
        0.12,
        0.28 +
          agent.personality.curiosity * 0.25 +
          currentInsight * 0.55 +
          skillFactor * 0.2 +
          (hasMats ? 0.14 : -0.18) -
          def.difficulty * 0.35
      )
    );

    const roll = this.rand();
    let outcome: ExperimentRecord['outcome'];
    let insightGain = 0;
    let summary = '';

    if (roll < successChance) {
      outcome = 'discovered';
      insightGain = Number((1 - currentInsight).toFixed(2));
      this.grantIndividual(agent.id, targetId, agent.householdId, agent.clanId);
      this.discoveryCountByAgent.set(agent.id, (this.discoveryCountByAgent.get(agent.id) ?? 0) + 1);
      summary = `${agent.name} succeeded in testing "${def.name}" and mastered its practical principles.`;

      // Record dossier & Chronicle discovery if first-of-kind or first in clan
      const existingDossier = this.dossiers.find((d) => d.knowledgeId === targetId);
      if (!existingDossier) {
        this.dossiers.push({
          knowledgeId: targetId,
          name: def.name,
          discoveredDay: day,
          discoveredTick: tick,
          discovererId: agent.id,
          discovererName: agent.name,
          clanId: agent.clanId,
          householdId: agent.householdId,
          location: { x: Math.round(agent.x), y: Math.round(agent.y), z: Math.round(agent.z) },
          question: def.questionPrompt,
          materialsUsed: [...def.requiredMaterials],
          processSummary: `Iterative hands-on trial driven by curiosity and local clan needs (prior insight ${Math.round(currentInsight * 100)}%).`,
          learnerIds: [agent.id],
          spreadLayers: ['individual', ...(agent.householdId ? (['household'] as const) : [])],
        });
      } else if (!existingDossier.learnerIds.includes(agent.id)) {
        existingDossier.learnerIds.push(agent.id);
      }

      history?.recordDiscovery({
        tick,
        day,
        key: `know_${targetId}`,
        name: def.name,
        category: def.domain,
        inventorId: agent.id,
        inventorName: agent.name,
        householdId: agent.householdId ?? undefined,
        clanId: agent.clanId ?? undefined,
        materialsUsed: def.requiredMaterials,
        applications: def.applications,
        description: def.description,
        impact: def.applications.join('; '),
        location: { x: Math.round(agent.x), y: Math.round(agent.y), z: Math.round(agent.z) },
      });
    } else if (roll < successChance + 0.42) {
      outcome = 'partial_insight';
      insightGain = Number((0.22 + agent.personality.curiosity * 0.14).toFixed(2));
      this.addInsight(agent.id, targetId, insightGain);
      summary = `${agent.name} gained partial insight (+${Math.round(insightGain * 100)}%) into ${def.name} through trial.`;
    } else {
      outcome = 'failed';
      insightGain = 0.08;
      this.addInsight(agent.id, targetId, insightGain);
      summary = `${agent.name}'s trial of ${def.name} failed, revealing what does not work (+8% insight).`;
    }

    const rec: ExperimentRecord = {
      id: `exp_${this.nextExpSeq++}`,
      day,
      tick,
      agentId: agent.id,
      agentName: agent.name,
      clanId: agent.clanId,
      targetKnowledgeId: targetId,
      question: def.questionPrompt,
      materialsUsed: [...def.requiredMaterials],
      outcome,
      insightGain,
      summary,
    };
    this.experiments.unshift(rec);
    if (this.experiments.length > 160) this.experiments.pop();
    return rec;
  }

  /**
   * Transmits one piece of knowledge from a knowledgeable teacher to a learner
   * (family member, child, or clan peer). Updates household, community, clan, and inter-clan layers honestly.
   */
  public teachKnowledge(params: {
    teacher: Inhabitant;
    learner: Inhabitant;
    knowledgeId?: KnowledgeId;
    day: number;
    tick: number;
  }): { taught: boolean; knowledgeId: KnowledgeId | null; promotedLayer: string | null } {
    const { teacher, learner } = params;
    const teacherSet = this.individual.get(teacher.id);
    if (!teacherSet || teacherSet.size === 0) {
      return { taught: false, knowledgeId: null, promotedLayer: null };
    }
    const learnerSet = this.individual.get(learner.id) ?? new Set<KnowledgeId>();
    let target: KnowledgeId | null = params.knowledgeId ?? null;
    if (!target || !teacherSet.has(target) || learnerSet.has(target)) {
      // Pick first knowledge teacher holds that learner lacks
      for (const k of teacherSet) {
        if (!learnerSet.has(k)) {
          target = k;
          break;
        }
      }
    }
    if (!target) return { taught: false, knowledgeId: null, promotedLayer: null };

    const newlyLearned = this.grantIndividual(learner.id, target, learner.householdId, learner.clanId);
    if (!newlyLearned) return { taught: false, knowledgeId: null, promotedLayer: null };

    this.teachCountByAgent.set(teacher.id, (this.teachCountByAgent.get(teacher.id) ?? 0) + 1);

    let promotedLayer: string | null = 'individual';
    const dossier = this.dossiers.find((d) => d.knowledgeId === target);
    if (dossier) {
      if (!dossier.learnerIds.includes(learner.id)) dossier.learnerIds.push(learner.id);
      if (learner.householdId && !dossier.spreadLayers.includes('household')) {
        dossier.spreadLayers.push('household');
        promotedLayer = 'household';
      }
      if (learner.clanId && this.clan.get(learner.clanId)?.has(target) && !dossier.spreadLayers.includes('clan')) {
        dossier.spreadLayers.push('clan');
        promotedLayer = 'clan';
      }
      if (teacher.clanId && learner.clanId && teacher.clanId !== learner.clanId) {
        this.interClanShared.add(target);
        if (!dossier.spreadLayers.includes('inter_clan')) dossier.spreadLayers.push('inter_clan');
        promotedLayer = 'inter_clan';
      }
    } else if (teacher.clanId && learner.clanId && teacher.clanId !== learner.clanId) {
      this.interClanShared.add(target);
      promotedLayer = 'inter_clan';
    }

    return { taught: true, knowledgeId: target, promotedLayer };
  }

  /** Exchanges clan knowledge organically between two clans that have established friendly contact. */
  public stepInterClanExchange(clans: Clan[], inhabitants: Inhabitant[]): void {
    for (const c of clans) {
      for (const otherId of c.discoveredClanIds ?? []) {
        const rel = c.relations[otherId];
        if (!rel || (rel.status !== 'friendly' && rel.status !== 'allied' && rel.tradeCount < 1)) continue;
        const myKnown = this.clan.get(c.id);
        if (!myKnown) continue;
        for (const k of myKnown) {
          if (!this.hasClan(otherId, k) && this.rand() < 0.08) {
            const recipient = inhabitants.find((a) => a.alive && a.clanId === otherId && a.lifeStage === 'adult');
            if (recipient) {
              this.grantIndividual(recipient.id, k, recipient.householdId, otherId);
              this.interClanShared.add(k);
              const d = this.dossiers.find((x) => x.knowledgeId === k);
              if (d && !d.spreadLayers.includes('inter_clan')) d.spreadLayers.push('inter_clan');
            }
          }
        }
      }
    }
  }

  public getSummary(clans: Clan[], inhabitants: Inhabitant[]) {
    let topTeacherId: string | null = null;
    let topTeachCount = 0;
    for (const [id, cnt] of this.teachCountByAgent.entries()) {
      if (cnt > topTeachCount) {
        topTeachCount = cnt;
        topTeacherId = id;
      }
    }
    let topDiscovererId: string | null = null;
    let topDiscoveryCount = 0;
    for (const [id, cnt] of this.discoveryCountByAgent.entries()) {
      if (cnt > topDiscoveryCount) {
        topDiscoveryCount = cnt;
        topDiscovererId = id;
      }
    }
    const byId = (id: string | null) => (id ? inhabitants.find((a) => a.id === id)?.name ?? id : null);
    return {
      totalDossiers: this.dossiers.length,
      totalExperiments: this.experiments.length,
      interClanSharedCount: this.interClanShared.size,
      topTeacher: topTeacherId ? { id: topTeacherId, name: byId(topTeacherId)!, count: topTeachCount } : null,
      topDiscoverer: topDiscovererId
        ? { id: topDiscovererId, name: byId(topDiscovererId)!, count: topDiscoveryCount }
        : null,
      clanKnowledgeCounts: clans.map((c) => ({
        clanId: c.id,
        clanName: c.name,
        known: this.getClanKnowledge(c.id),
      })),
    };
  }

  public exportState(): SerializedKnowledgeState {
    const mapToObj = (m: Map<string, Set<KnowledgeId>>) => {
      const out: Record<string, KnowledgeId[]> = {};
      for (const [k, v] of m.entries()) out[k] = Array.from(v);
      return out;
    };
    const insightObj: Record<string, Record<string, number>> = {};
    for (const [aid, im] of this.insightProgress.entries()) {
      insightObj[aid] = {};
      for (const [kid, val] of im.entries()) insightObj[aid][kid] = val;
    }
    return {
      individual: mapToObj(this.individual),
      household: mapToObj(this.household),
      community: mapToObj(this.community),
      clan: mapToObj(this.clan),
      interClanShared: Array.from(this.interClanShared),
      insightProgress: insightObj,
      experiments: JSON.parse(JSON.stringify(this.experiments)),
      dossiers: JSON.parse(JSON.stringify(this.dossiers)),
      teachCountByAgent: Object.fromEntries(this.teachCountByAgent.entries()),
      discoveryCountByAgent: Object.fromEntries(this.discoveryCountByAgent.entries()),
      nextExpSeq: this.nextExpSeq,
      rngState: this.rngState,
    };
  }

  public importState(data?: SerializedKnowledgeState | null, fallbackInhabitants?: Inhabitant[]): void {
    this.individual.clear();
    this.household.clear();
    this.community.clear();
    this.clan.clear();
    this.interClanShared.clear();
    this.insightProgress.clear();
    this.teachCountByAgent.clear();
    this.discoveryCountByAgent.clear();

    if (!data) {
      this.experiments = [];
      this.dossiers = [];
      this.nextExpSeq = 1;
      if (fallbackInhabitants) this.initializeFounders(fallbackInhabitants);
      return;
    }

    const loadMap = (src: Record<string, KnowledgeId[]> | undefined, dst: Map<string, Set<KnowledgeId>>) => {
      if (!src) return;
      for (const [k, arr] of Object.entries(src)) {
        if (Array.isArray(arr)) dst.set(k, new Set(arr));
      }
    };
    loadMap(data.individual, this.individual);
    loadMap(data.household, this.household);
    loadMap(data.community, this.community);
    loadMap(data.clan, this.clan);
    for (const k of data.interClanShared ?? []) this.interClanShared.add(k);
    for (const [aid, rec] of Object.entries(data.insightProgress ?? {})) {
      const m = new Map<KnowledgeId, number>();
      for (const [kid, val] of Object.entries(rec)) m.set(kid as KnowledgeId, Number(val));
      this.insightProgress.set(aid, m);
    }
    this.experiments = Array.isArray(data.experiments) ? JSON.parse(JSON.stringify(data.experiments)) : [];
    this.dossiers = Array.isArray(data.dossiers) ? JSON.parse(JSON.stringify(data.dossiers)) : [];
    for (const [k, v] of Object.entries(data.teachCountByAgent ?? {})) this.teachCountByAgent.set(k, Number(v));
    for (const [k, v] of Object.entries(data.discoveryCountByAgent ?? {})) this.discoveryCountByAgent.set(k, Number(v));
    this.nextExpSeq = Number(data.nextExpSeq ?? 1);
    this.rngState = Number(data.rngState ?? this.rngState);
    this.prng = createPRNG(this.rngState);
  }
}
