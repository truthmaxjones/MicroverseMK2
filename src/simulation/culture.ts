/**
 * Emergent Clan Culture & Plain-Language Clan Intelligence System (Phase F).
 *
 * - Cultures are NOT cosmetic stereotypes: every clan's emerging food traditions,
 *   craft specialties, architecture preference, social values, and attitude toward outsiders
 *   are derived causally from actual member personalities, local biome, recipes cooked,
 *   tools crafted, farms tended, animals/fish harvested, and inter-clan history.
 * - Generates plain-language priority explanations ("why this clan is doing what it is doing")
 *   directly from live simulation metrics for the Clan Intelligence Dashboard.
 */

import { MaterialId } from './materials';
import { getItemCount, getTotalEdibleCount, type Stockpile } from './inventory';
import type { Clan, Household } from './society';
import type { Inhabitant } from './inhabitants';
import type { HousingSystem } from './housing';
import type { KnowledgeSystem } from './knowledge';
import type { FireSystem } from './fire';
import type { FaunaSystem } from './fauna';
import type { AgricultureSystem } from './agriculture';
import type { CraftingAndToolsSystem } from './crafting';

export interface ClanCulturalProfile {
  clanId: string;
  clanName: string;
  dominantValues: string[];
  craftSpecialty: string;
  culinaryTradition: string;
  architectureStyle: string;
  outsiderStance: 'welcoming' | 'cautious' | 'mercantile' | 'independent';
  notableTraditions: string[];
  signatureRecipes: string[];
  personalityAverages: {
    curiosity: number;
    inventiveness: number;
    diligence: number;
    sociability: number;
    caution: number;
    generosity: number;
  };
  lastUpdatedDay: number;
}

export interface ClanPriorityExplanation {
  priority: 'critical' | 'high' | 'normal' | 'opportunity';
  topic: string;
  headline: string;
  reason: string;
}

export interface SerializedCultureState {
  profiles: Record<string, ClanCulturalProfile>;
}

export class CultureSystem {
  public profiles: Map<string, ClanCulturalProfile> = new Map();

  public updateCultures(params: {
    dayCount: number;
    clans: Clan[];
    inhabitants: Inhabitant[];
    housing: HousingSystem;
    knowledge: KnowledgeSystem;
    fire: FireSystem;
    fauna: FaunaSystem;
    agriculture: AgricultureSystem;
    crafting: CraftingAndToolsSystem;
  }): void {
    const { dayCount, clans, inhabitants, housing, knowledge, fire, fauna, agriculture, crafting } = params;

    const membersByClan = new Map<string, Inhabitant[]>();
    for (let i = 0; i < inhabitants.length; i++) {
      const a = inhabitants[i];
      if (!a.alive || !a.clanId) continue;
      let bucket = membersByClan.get(a.clanId);
      if (!bucket) {
        bucket = [];
        membersByClan.set(a.clanId, bucket);
      }
      bucket.push(a);
    }

    for (const clan of clans) {
      const members = membersByClan.get(clan.id) ?? [];
      const count = Math.max(1, members.length);

      let sumCur = 0;
      let sumInv = 0;
      let sumDil = 0;
      let sumSoc = 0;
      let sumCau = 0;
      let sumGen = 0;
      for (let i = 0; i < members.length; i++) {
        const p = members[i].personality;
        sumCur += p.curiosity;
        sumInv += p.inventiveness ?? p.curiosity;
        sumDil += p.diligence;
        sumSoc += p.sociability;
        sumCau += p.caution;
        sumGen += p.generosity ?? p.sociability * 0.9;
      }
      const avg = {
        curiosity: Number((sumCur / count).toFixed(2)),
        inventiveness: Number((sumInv / count).toFixed(2)),
        diligence: Number((sumDil / count).toFixed(2)),
        sociability: Number((sumSoc / count).toFixed(2)),
        caution: Number((sumCau / count).toFixed(2)),
        generosity: Number((sumGen / count).toFixed(2)),
      };

      const clanPlots = agriculture.plots.filter((p) => p.clanId === clan.id);
      const clanTools = crafting.getClanTools(clan.id, false);
      const clanWorkstations = crafting.getClanWorkstations(clan.id);
      const clanLivestock = fauna.animals.filter((a) => a.alive && a.domesticated && a.clanId === clan.id);
      const clanKnowledge = knowledge.getClanKnowledge(clan.id);
      const clanRecipes = fire.discoveredRecipes
        ? fire.discoveredRecipes.filter((r) => r.clanId === clan.id)
        : [];
      const hhSet = new Set(clan.householdIds);
      const clanHomes = housing.properties.filter(
        (p) => p.completed && p.type !== 'market_stall' && Boolean(p.ownerHouseholdId && hhSet.has(p.ownerHouseholdId))
      );

      // Derive dominant values causally from personality + actual practices
      const values: string[] = [];
      if (avg.inventiveness >= 0.62 || clanKnowledge.length >= 5) values.push('Empirical Inquiry');
      if (avg.diligence >= 0.65 || clanHomes.length >= 2) values.push('Craft & Industry');
      if (avg.generosity >= 0.62 || avg.sociability >= 0.68) values.push('Mutual Aid & Hospitality');
      if (avg.caution >= 0.62) values.push('Stewardship & Preparedness');
      if (clanPlots.length >= 2) values.push('Agrarian Patience');
      if (clanLivestock.length >= 2) values.push('Pastoral Care');
      if (values.length === 0) values.push('Resourceful Self-Reliance');

      // Craft specialty derived from actual tools & workstations built
      let craftSpecialty = 'Early Stone & Timber Work';
      const hasKiln = clanWorkstations.some((w) => w.kind === 'kiln');
      const hasBench = clanWorkstations.some((w) => w.kind === 'workbench');
      const hasNets = clanTools.some((t) => t.type === 'fishing_net');
      const hasPots = clanTools.some((t) => t.type === 'clay_pot');
      if (hasKiln && clanKnowledge.includes('metallurgy_smelting')) {
        craftSpecialty = 'Kiln Firing & Copper Metallurgy';
      } else if (hasKiln || hasPots) {
        craftSpecialty = 'Ceramic Pottery & Hearth Craft';
      } else if (hasNets) {
        craftSpecialty = 'Cordage & River Net-Making';
      } else if (hasBench && clanTools.length >= 3) {
        craftSpecialty = 'Workshop Joinery & Hafted Tools';
      } else if (clanKnowledge.includes('wool_weaving')) {
        craftSpecialty = 'Wool Spinning & Textile Weaving';
      }

      // Culinary tradition derived from actual cooked recipes & crop mix
      let culinaryTradition = 'Foraged Berries & Roots';
      const signatureRecipes = clanRecipes.slice(0, 4).map((r) => r.name);
      if (clanRecipes.length >= 2) {
        culinaryTradition = `Hearth Cuisine (${clanRecipes[0].method} & ${clanRecipes[1].method})`;
      } else if (clanRecipes.length === 1) {
        culinaryTradition = `${clanRecipes[0].name} Tradition`;
      } else if (clanPlots.some((p) => p.crop === 'grain')) {
        culinaryTradition = 'Grain & Hearth Porridge';
      } else if (clanLivestock.length > 0) {
        culinaryTradition = 'Pastoral Dairy & Poultry Fare';
      } else if (clanKnowledge.includes('fishing_lore')) {
        culinaryTradition = 'Riverside Fish & Wild Greens';
      }

      // Architecture style derived from biome & built homes
      let architectureStyle = 'Timber-Framed Camp Shelters';
      if (clanKnowledge.includes('luxury_architecture')) {
        architectureStyle = 'Courtyard Stone & Timber Halls';
      } else if (clanKnowledge.includes('masonry_sanitation')) {
        architectureStyle = 'Dressed Stone & Basin Cottages';
      } else if (clanHomes.length >= 2) {
        architectureStyle = 'Multi-Room Family Timber Homes';
      } else if (clan.biome?.toLowerCase().includes('highland') || clan.biome?.toLowerCase().includes('arid')) {
        architectureStyle = 'Dry-Stone Foundation Shelters';
      }

      // Outsider stance derived from actual diplomacy + sociability
      const relations = Object.values(clan.relations ?? {});
      const tradeTotal = relations.reduce((s, r) => s + (r.tradeCount ?? 0), 0);
      const alliedCount = relations.filter((r) => r.status === 'allied' || r.status === 'friendly').length;
      const outsiderStance: ClanCulturalProfile['outsiderStance'] =
        tradeTotal >= 3
          ? 'mercantile'
          : alliedCount >= 1 || avg.sociability >= 0.68
          ? 'welcoming'
          : avg.caution >= 0.66
          ? 'cautious'
          : 'independent';

      // Notable traditions earned from concrete milestones
      const traditions: string[] = [];
      if (fire.hearths.some((h) => h.clanId === clan.id)) traditions.push('Evening Hearth Gathering');
      if (clanPlots.length >= 1) traditions.push('Seasonal Sowing & Seed Saving');
      if (clanLivestock.length >= 2) traditions.push('Dawn Flock & Herd Tending');
      if (clanTools.length >= 2) traditions.push('Apprentice Toolmaking');
      if (clanKnowledge.length >= 4) traditions.push('Elder Knowledge Transmission');
      if (tradeTotal >= 1) traditions.push('Inter-Clan Market Exchange');
      if (traditions.length === 0) traditions.push('Founding Camp Watch');

      this.profiles.set(clan.id, {
        clanId: clan.id,
        clanName: clan.name,
        dominantValues: values.slice(0, 4),
        craftSpecialty,
        culinaryTradition,
        architectureStyle,
        outsiderStance,
        notableTraditions: traditions.slice(0, 5),
        signatureRecipes,
        personalityAverages: avg,
        lastUpdatedDay: dayCount,
      });
    }
  }

  public getProfile(clanId: string): ClanCulturalProfile | null {
    return this.profiles.get(clanId) ?? null;
  }

  /**
   * Produces plain-language explanations of what a clan is prioritizing right now and why,
   * grounded strictly in live simulation state (never canned flavor text).
   */
  public generateClanPriorityExplanations(params: {
    clan: Clan;
    inhabitants: Inhabitant[];
    households: Household[];
    stockpile: Stockpile | null;
    housing: HousingSystem;
    knowledge: KnowledgeSystem;
    fire: FireSystem;
    fauna: FaunaSystem;
    agriculture: AgricultureSystem;
    crafting: CraftingAndToolsSystem;
    season: string;
  }): ClanPriorityExplanation[] {
    const {
      clan,
      inhabitants,
      households,
      stockpile,
      housing,
      knowledge,
      fire,
      fauna,
      agriculture,
      crafting,
      season,
    } = params;

    const out: ClanPriorityExplanation[] = [];
    const members = inhabitants.filter((a) => a.alive && a.clanId === clan.id);
    const clanHH = households.filter((h) => h.clanId === clan.id);

    const food =
      (stockpile ? getTotalEdibleCount(stockpile.inventory) : 0) +
      clanHH.reduce((s, h) => s + getTotalEdibleCount(h.inventory), 0) +
      members.reduce((s, m) => s + getTotalEdibleCount(m.inventory), 0);
    const hungry = members.filter((m) => m.hunger > 45).length;
    const fuel = stockpile
      ? getItemCount(stockpile.inventory, MaterialId.FIREWOOD) +
        getItemCount(stockpile.inventory, MaterialId.BRANCHES) +
        getItemCount(stockpile.inventory, MaterialId.CHARCOAL)
      : 0;
    const clanHomes = housing.properties.filter(
      (p) => p.type !== 'market_stall' && Boolean(p.ownerHouseholdId && clan.householdIds.includes(p.ownerHouseholdId))
    );
    const completedHomes = clanHomes.filter((p) => p.completed);
    const incompleteHomes = clanHomes.filter((p) => !p.completed);
    const clanHearths = fire.hearths.filter((h) => h.clanId === clan.id);
    const clanPlots = agriculture.plots.filter((p) => p.clanId === clan.id);
    const clanTools = crafting.getClanTools(clan.id, false);
    const clanLivestock = fauna.animals.filter((a) => a.alive && a.domesticated && a.clanId === clan.id);
    const clanFishShoals = fauna.getShoalsNear(clan.territoryCenter.x, clan.territoryCenter.z, 40);

    // 1. Food urgency
    const foodTarget = Math.max(8, members.length * 4);
    if (food < foodTarget || hungry > 0) {
      out.push({
        priority: food < Math.max(4, members.length * 2) ? 'critical' : 'high',
        topic: 'Food Security',
        headline: hungry > 0 ? `${hungry} resident(s) need meals; replenishing food` : `Building ${season} pantry reserves`,
        reason: `${clan.name} holds ${food} edible units for ${members.length} resident(s) across ${clanPlots.length} farm plot(s) and ${clanFishShoals.length} nearby fish shoal(s).`,
      });
    }

    // 2. Shelter / Housing
    if (completedHomes.length === 0 || incompleteHomes.length > 0) {
      out.push({
        priority: completedHomes.length === 0 ? 'high' : 'normal',
        topic: 'Housing & Shelter',
        headline:
          incompleteHomes.length > 0
            ? `Finishing ${incompleteHomes[0].name}`
            : `Raising first permanent family dwelling`,
        reason: `${clan.name} has ${completedHomes.length} finished home(s) and ${incompleteHomes.length} active construction site(s) for ${clanHH.length} household(s).`,
      });
    }

    // 3. Fire & Cooking
    if (clanHearths.length === 0 || fuel < 5) {
      out.push({
        priority: season === 'Winter' || season === 'Autumn' ? 'high' : 'normal',
        topic: 'Hearth & Warmth',
        headline: clanHearths.length === 0 ? 'Pursuing controlled hearth fire' : 'Splitting timber into firewood',
        reason:
          clanHearths.length === 0
            ? `No stone hearth built yet (${knowledge.hasClan(clan.id, 'fire_making') ? 'fire-making known, gathering stone & fuel' : 'observing embers & running fire trials'}).`
            : `${clanHearths.length} hearth(s) active with ${fuel} fuel units in store during ${season}.`,
      });
    }

    // 4. Physical Tools & Workshops
    if (clanTools.length < Math.max(2, Math.ceil(members.length / 2))) {
      out.push({
        priority: 'opportunity',
        topic: 'Tools & Craft',
        headline: 'Knapping stone tools & setting up workshops',
        reason: `Only ${clanTools.length} active physical tool(s) available; crafting axes, hoes, pots, or fishing nets multiplies labor output.`,
      });
    }

    // 5. Knowledge & Compositional Invention
    const activePrototypes = knowledge.prototypes
      ? knowledge.prototypes.filter((p) => p.clanId === clan.id && p.status !== 'adopted')
      : [];
    if (activePrototypes.length > 0) {
      out.push({
        priority: 'opportunity',
        topic: 'Invention & Prototyping',
        headline: `Testing prototype: ${activePrototypes[0].name}`,
        reason: `Combining ${activePrototypes[0].componentKnowledgeIds.join(' + ')} (${activePrototypes[0].trialsCount} trial(s) so far).`,
      });
    } else if (clanPlots.length > 0 || clanLivestock.length > 0) {
      out.push({
        priority: 'normal',
        topic: 'Farms & Husbandry',
        headline: `Tending ${clanPlots.length} farm(s) and ${clanLivestock.length} livestock`,
        reason: `Sustained cultivation and animal care are steadily expanding clan food diversity and manure compost.`,
      });
    }

    return out.slice(0, 5);
  }

  public getSummary() {
    const profiles = Array.from(this.profiles.values());
    return {
      totalProfiles: profiles.length,
      profiles,
    };
  }

  public exportState(): SerializedCultureState {
    const obj: Record<string, ClanCulturalProfile> = {};
    for (const [k, v] of this.profiles.entries()) {
      obj[k] = JSON.parse(JSON.stringify(v));
    }
    return { profiles: obj };
  }

  public importState(data?: SerializedCultureState | null): void {
    this.profiles.clear();
    if (!data?.profiles) return;
    for (const [k, v] of Object.entries(data.profiles)) {
      this.profiles.set(k, JSON.parse(JSON.stringify(v)));
    }
  }
}
