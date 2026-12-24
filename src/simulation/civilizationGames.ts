/**
 * THE GRAND CIVILIZATION GAMES — Annual Six-Clan Championship System.
 *
 * Every simulated year (late Summer, Day 165 of each 360-day year):
 * - Host clan rotates cleanly across all 6 founding clans ((year - 1) % 6).
 * - Each clan autonomously selects 1 real living athlete (fairness cooldown avoids auto-repeating).
 * - Five real simulated, watchable events determine championship standings:
 *   1. Strength (Heavy Boulder & Timber Haul)
 *   2. Speed (Multi-Terrain Obstacle Sprint)
 *   3. Invention & Creative Problem-Solving (Physical Engineering Challenge)
 *   4. The Great Maze (Deterministic Navigable Maze solved cell-by-cell)
 *   5. The Great Survival Challenge (Rotating Biome Wilderness Survival)
 * - Exact placement points: 1st=6, 2nd=5, 3rd=4, 4th=3, 5th=2, 6th=1 (max 30 regular pts).
 * - Championship Tiebreaker — Armed Combat Death Match: triggered ONLY when 2+ clans tie for 1st.
 *   Uses actual strength, stamina, health, conditioning, and forged equipment; death is permanent.
 * - Tracks clan prestige, athlete career records, legendary competitors, training grounds,
 *   and emergent cooperative progress toward a permanent International Stadium.
 */

import type { Inhabitant } from './inhabitants';
import { advancePersonalAmbition, recordPersonalLifeEvent } from './inhabitants';
import type { Clan } from './society';
import type { HistoryLog } from './history';
import { DAYS_PER_YEAR } from './history';

export const GAMES_START_DAY_OF_YEAR = 165; // Month 6, Day 15 (late Summer festival)
export const GAMES_COUNTDOWN_NOTICE_DAYS = 25;
export const PLACEMENT_POINTS: readonly number[] = [6, 5, 4, 3, 2, 1];
export const MAX_REGULAR_GAMES_POINTS = 30; // 5 events × 6 pts

export type GamesEventKind = 'strength' | 'speed' | 'invention' | 'maze' | 'survival';

export type GamesLivePhase =
  | 'idle'
  | 'pre_games_countdown'
  | 'opening_ceremony'
  | 'event_1_strength'
  | 'event_2_speed'
  | 'event_3_invention'
  | 'event_4_maze'
  | 'event_5_survival'
  | 'tiebreaker_combat'
  | 'championship_ceremony'
  | 'complete';

export type GamesSpectatorCameraMode =
  | 'broadcast'
  | 'athlete'
  | 'free'
  | 'overhead';

export interface GamesAthleteEntry {
  clanId: string;
  clanName: string;
  clanColorHex: string;
  agentId: string;
  agentName: string;
  ageYears: number;
  strength: number;
  stamina: number;
  conditioning: number;
  reasoning: number;
  inventiveness: number;
  navigation: number;
  building: number;
  trainingScore: number;
  equipmentTier: number; // 0=stone, 1=bronze, 2=iron, 3=steel, 4=alien alloy
  equipmentLabel: string;
  // Live 3D arena position & animated progress during active Games
  liveX: number;
  liveY: number;
  liveZ: number;
  liveProgress: number; // 0..1 within current event
  liveMetricText: string;
  eliminatedInTiebreaker?: boolean;
}

export interface GamesEventParticipantResult {
  clanId: string;
  clanName: string;
  agentId: string;
  agentName: string;
  placement: number; // 1..6
  pointsAwarded: number; // 6..1
  rawScore: number;
  metricLabel: string;
  detail: string;
  prototypeName?: string;
  mazeMistakes?: number;
  survivalTasksCompleted?: number;
}

export interface GamesEventResult {
  eventKind: GamesEventKind;
  eventTitle: string;
  themeLabel: string;
  results: GamesEventParticipantResult[];
  winnerClanId: string;
  winnerAgentName: string;
}

export interface GamesTiebreakerRound {
  round: number;
  attackerName: string;
  defenderName: string;
  damage: number;
  defenderHealthAfter: number;
  note: string;
}

export interface GamesTiebreakerResult {
  tiedClanIds: string[];
  combatants: Array<{
    clanId: string;
    clanName: string;
    agentId: string;
    agentName: string;
    weaponLabel: string;
    armorLabel: string;
    startingHealth: number;
    endingHealth: number;
    survived: boolean;
  }>;
  rounds: GamesTiebreakerRound[];
  winnerClanId: string;
  winnerClanName: string;
  winnerAgentId: string;
  winnerAgentName: string;
  fallenAgentIds: string[];
  summary: string;
}

export interface GamesMazeGrid {
  size: number;
  walls: number[]; // 1 = wall, 0 = open corridor (row-major size*size)
  startCell: { r: number; c: number };
  goalCell: { r: number; c: number };
  athletePaths: Record<string, Array<{ r: number; c: number }>>;
}

export interface GamesEditionRecord {
  year: number;
  dayStarted: number;
  dayCompleted: number;
  hostClanId: string;
  hostClanName: string;
  hostColorHex: string;
  arenaLocation: { x: number; y: number; z: number };
  heldInInternationalStadium: boolean;
  resolvedOffline: boolean;
  athletes: GamesAthleteEntry[];
  events: GamesEventResult[];
  totalsByClan: Record<string, number>;
  standings: Array<{
    rank: number;
    clanId: string;
    clanName: string;
    clanColorHex: string;
    athleteName: string;
    points: number;
    eventWins: number;
  }>;
  tiebreaker: GamesTiebreakerResult | null;
  championClanId: string;
  championClanName: string;
  championAthleteId: string;
  championAthleteName: string;
  championPoints: number;
  ufoRewardTriggered: boolean;
  highlights: string[];
}

export interface AthleteCareerRecord {
  agentId: string;
  agentName: string;
  clanId: string;
  clanName: string;
  appearances: number;
  eventWins: number;
  championships: number;
  totalPoints: number;
  bestEventLabel: string;
  legendary: boolean;
}

export interface ActiveGamesLiveState {
  year: number;
  dayStarted: number;
  hostClanId: string;
  hostClanName: string;
  hostColorHex: string;
  arenaCenter: { x: number; y: number; z: number };
  heldInInternationalStadium: boolean;
  phase: GamesLivePhase;
  phaseElapsedSec: number;
  phaseDurationSec: number;
  athletes: GamesAthleteEntry[];
  completedEvents: GamesEventResult[];
  totalsByClan: Record<string, number>;
  maze: GamesMazeGrid;
  survivalBiome: string;
  inventionChallenge: string;
  tiebreaker: GamesTiebreakerResult | null;
  commentary: Array<{ id: string; text: string; tone: 'info' | 'highlight' | 'combat' | 'champion' }>;
  crowdExcitement: number; // 0..1
  spectatorModeActive: boolean;
  cameraMode: GamesSpectatorCameraMode;
  followedAthleteId: string | null;
}

export interface SerializedCivilizationGamesState {
  completedYears: number[];
  pastEditions: GamesEditionRecord[];
  clanPrestige: Record<string, number>;
  clanChampionships: Record<string, number>;
  clanCurrentStreak: Record<string, number>;
  clanTrainingLevel: Record<string, number>;
  athleteCareers: Record<string, AthleteCareerRecord>;
  lastYearAthleteByClan: Record<string, string>;
  internationalStadiumProgress: number; // 0..100 emergent cooperative progress
  internationalStadiumBuilt: boolean;
  internationalStadiumLocation: { x: number; y: number; z: number } | null;
  eventRecords: Partial<Record<GamesEventKind, { holderName: string; clanName: string; year: number; value: number; label: string }>>;
}

const INVENTION_CHALLENGES = [
  'Counterweight Heavy-Stone Hoist',
  'Cantilever Timber River Span',
  'Multi-Layer Sand & Charcoal Water Purifier',
  'Wind-Driven Mechanical Grain Mill',
  'Insulated Geodesic Storm Shelter',
  'Precision Lever & Pulley Cargo Crane',
];

const SURVIVAL_BIOMES = [
  'Temperate Old-Growth Forest',
  'Alpine Mountain Ridge',
  'Arid Sunstone Desert',
  'Frozen Boreal Tundra',
  'Stormy Coastal Island',
  'Highland River Canyon',
];

function seededHash(seed: number): number {
  let x = (seed ^ 0x6d2b79f5) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 1 | x);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
}

function generateDeterministicMaze(size: number, seed: number): GamesMazeGrid {
  const oddSize = size % 2 === 0 ? size + 1 : size;
  const walls = new Array<number>(oddSize * oddSize).fill(1);
  const idx = (r: number, c: number) => r * oddSize + c;
  let rngStep = 1;
  const rand = () => seededHash(seed + rngStep++ * 9973);

  const visited = new Set<number>();
  const stack: Array<{ r: number; c: number }> = [{ r: 1, c: 1 }];
  walls[idx(1, 1)] = 0;
  visited.add(idx(1, 1));

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const dirs = [
      { dr: -2, dc: 0 },
      { dr: 2, dc: 0 },
      { dr: 0, dc: -2 },
      { dr: 0, dc: 2 },
    ];
    // Deterministic Fisher-Yates shuffle
    for (let i = dirs.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = dirs[i];
      dirs[i] = dirs[j];
      dirs[j] = tmp;
    }
    let carved = false;
    for (const d of dirs) {
      const nr = cur.r + d.dr;
      const nc = cur.c + d.dc;
      if (nr > 0 && nr < oddSize - 1 && nc > 0 && nc < oddSize - 1 && !visited.has(idx(nr, nc))) {
        walls[idx(cur.r + d.dr / 2, cur.c + d.dc / 2)] = 0;
        walls[idx(nr, nc)] = 0;
        visited.add(idx(nr, nc));
        stack.push({ r: nr, c: nc });
        carved = true;
        break;
      }
    }
    if (!carved) stack.pop();
  }

  // Open 2 extra cross-passages so athletes have meaningful route choices
  for (let extra = 0; extra < 3; extra++) {
    const rr = 2 + Math.floor(rand() * (oddSize - 4));
    const cc = 2 + Math.floor(rand() * (oddSize - 4));
    if ((rr + cc) % 2 === 1) walls[idx(rr, cc)] = 0;
  }

  const startCell = { r: 1, c: 1 };
  const goalCell = { r: oddSize - 2, c: oddSize - 2 };
  walls[idx(goalCell.r, goalCell.c)] = 0;

  return { size: oddSize, walls, startCell, goalCell, athletePaths: {} };
}

/**
 * Physically navigates the maze cell-by-cell with realistic athlete sight, navigation skill,
 * and occasional dead-end exploration (deterministic per athlete & year).
 */
function simulateAthleteMazeRun(
  maze: GamesMazeGrid,
  athlete: GamesAthleteEntry,
  yearSeed: number
): { path: Array<{ r: number; c: number }>; mistakes: number; timeSec: number } {
  const { size, walls, startCell, goalCell } = maze;
  const idx = (r: number, c: number) => r * size + c;

  // Shortest-path distance map via BFS from goal so smarter navigators make fewer wrong turns
  const distToGoal = new Int16Array(size * size).fill(999);
  const q: Array<{ r: number; c: number }> = [goalCell];
  distToGoal[idx(goalCell.r, goalCell.c)] = 0;
  let head = 0;
  while (head < q.length) {
    const cur = q[head++];
    const curD = distToGoal[idx(cur.r, cur.c)];
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size && walls[idx(nr, nc)] === 0) {
        if (distToGoal[idx(nr, nc)] > curD + 1) {
          distToGoal[idx(nr, nc)] = curD + 1;
          q.push({ r: nr, c: nc });
        }
      }
    }
  }

  const path: Array<{ r: number; c: number }> = [{ ...startCell }];
  const visitedCount = new Map<number, number>();
  visitedCount.set(idx(startCell.r, startCell.c), 1);

  let cur = { ...startCell };
  let mistakes = 0;
  const navSkill = Math.min(1, (athlete.navigation * 0.22 + athlete.reasoning * 0.35 + athlete.trainingScore * 0.15) / 1.4);
  let stepSeed = yearSeed + athlete.agentId.split('').reduce((s, ch) => s + ch.charCodeAt(0) * 31, 0);

  for (let step = 0; step < size * size * 3; step++) {
    if (cur.r === goalCell.r && cur.c === goalCell.c) break;
    const neighbors: Array<{ r: number; c: number; d: number; visits: number }> = [];
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = cur.r + dr;
      const nc = cur.c + dc;
      if (nr >= 0 && nr < size && nc >= 0 && nc < size && walls[idx(nr, nc)] === 0) {
        neighbors.push({
          r: nr,
          c: nc,
          d: distToGoal[idx(nr, nc)],
          visits: visitedCount.get(idx(nr, nc)) ?? 0,
        });
      }
    }
    if (neighbors.length === 0) break;
    neighbors.sort((a, b) => a.visits - b.visits || a.d - b.d);

    let chosen = neighbors[0];
    // Lower navigation skill occasionally explores a suboptimal corridor before backtracking
    const rRoll = seededHash(stepSeed++);
    if (neighbors.length > 1 && rRoll > 0.42 + navSkill * 0.48) {
      chosen = neighbors[1];
      if (chosen.d > distToGoal[idx(cur.r, cur.c)]) mistakes++;
    } else if (chosen.d > distToGoal[idx(cur.r, cur.c)]) {
      mistakes++;
    }
    cur = { r: chosen.r, c: chosen.c };
    path.push(cur);
    visitedCount.set(idx(cur.r, cur.c), (visitedCount.get(idx(cur.r, cur.c)) ?? 0) + 1);
  }

  const moveSpeedCellsPerSec = 1.15 + athlete.conditioning * 0.65 + (athlete.stamina / 100) * 0.35;
  const timeSec = Number((path.length / Math.max(0.8, moveSpeedCellsPerSec) + mistakes * 1.4).toFixed(1));
  return { path, mistakes, timeSec };
}

export class CivilizationGamesSystem {
  public completedYears: number[] = [];
  public pastEditions: GamesEditionRecord[] = [];
  public clanPrestige: Record<string, number> = {};
  public clanChampionships: Record<string, number> = {};
  public clanCurrentStreak: Record<string, number> = {};
  public clanTrainingLevel: Record<string, number> = {};
  public athleteCareers: Record<string, AthleteCareerRecord> = {};
  public lastYearAthleteByClan: Record<string, string> = {};
  public internationalStadiumProgress = 0;
  public internationalStadiumBuilt = false;
  public internationalStadiumLocation: { x: number; y: number; z: number } | null = null;
  public eventRecords: Partial<
    Record<GamesEventKind, { holderName: string; clanName: string; year: number; value: number; label: string }>
  > = {};

  /** Active live watchable Games session (null when between annual Games) */
  public liveSession: ActiveGamesLiveState | null = null;
  public revision = 0;

  /**
   * Returns the host clan for a given simulated year via clean 6-year rotation.
   */
  public getHostClanForYear(year: number, clans: Clan[]): Clan | null {
    if (clans.length === 0) return null;
    const idx = ((Math.max(1, Math.floor(year)) - 1) % clans.length + clans.length) % clans.length;
    return clans[idx] ?? clans[0];
  }

  /**
   * Days remaining until the next annual Grand Civilization Games.
   */
  public getDaysUntilNextGames(dayCount: number): { daysRemaining: number; nextYear: number; isCountdownWindow: boolean } {
    const year = Math.floor((Math.max(1, dayCount) - 1) / DAYS_PER_YEAR) + 1;
    const dayOfYear = ((Math.max(1, dayCount) - 1) % DAYS_PER_YEAR) + 1;
    const alreadyDoneThisYear = this.completedYears.includes(year);
    if (!alreadyDoneThisYear && dayOfYear <= GAMES_START_DAY_OF_YEAR) {
      const rem = GAMES_START_DAY_OF_YEAR - dayOfYear;
      return { daysRemaining: rem, nextYear: year, isCountdownWindow: rem <= GAMES_COUNTDOWN_NOTICE_DAYS };
    }
    const nextYear = year + 1;
    const rem = DAYS_PER_YEAR - dayOfYear + GAMES_START_DAY_OF_YEAR;
    return { daysRemaining: rem, nextYear, isCountdownWindow: rem <= GAMES_COUNTDOWN_NOTICE_DAYS };
  }

  public hasCompletedYear(year: number): boolean {
    return this.completedYears.includes(year);
  }

  /**
   * Advances sporting culture, clan training grounds, and emergent cooperative progress
   * toward an international stadium whenever multiple clans maintain friendly relations & builders.
   */
  public stepSportingCulture(params: {
    clans: Clan[];
    inhabitants: Inhabitant[];
    hasTrainingGround: (clanId: string) => boolean;
    hasStadiumProject: () => boolean;
    day: number;
    dtDays: number;
  }): void {
    const { clans, inhabitants, hasTrainingGround, hasStadiumProject, dtDays } = params;
    let cooperativeClans = 0;
    for (const clan of clans) {
      const curTrain = this.clanTrainingLevel[clan.id] ?? 0.2;
      const facilityBoost = hasTrainingGround(clan.id) ? 0.015 : 0.004;
      this.clanTrainingLevel[clan.id] = Number(Math.min(1.0, curTrain + facilityBoost * dtDays).toFixed(3));
      if (this.clanPrestige[clan.id] === undefined) this.clanPrestige[clan.id] = 10;

      const discovered = clan.discoveredClanIds?.length ?? 0;
      if (discovered >= 3) cooperativeClans++;
    }

    // Emergent International Stadium cooperation (never forced — requires >=4 clans in contact & multiple Games)
    if (!this.internationalStadiumBuilt && cooperativeClans >= 4 && this.pastEditions.length >= 3) {
      const rate = hasStadiumProject() ? 0.45 : 0.08;
      this.internationalStadiumProgress = Number(
        Math.min(100, this.internationalStadiumProgress + rate * dtDays).toFixed(2)
      );
      if (this.internationalStadiumProgress >= 100 && clans.length > 0) {
        this.internationalStadiumBuilt = true;
        const avgX = Math.round(clans.reduce((s, c) => s + c.territoryCenter.x, 0) / clans.length);
        const avgZ = Math.round(clans.reduce((s, c) => s + c.territoryCenter.z, 0) / clans.length);
        this.internationalStadiumLocation = { x: avgX, y: 17, z: avgZ };
      }
    }
    void inhabitants;
  }

  /**
   * Autonomously selects 1 real living athlete per clan using physical, mental, creative,
   * experience, training, personality willingness, and anti-repeat rotation fairness.
   */
  public selectClanAthletes(params: {
    clans: Clan[];
    inhabitants: Inhabitant[];
    year: number;
    getClanTechTier?: (clanId: string) => { tier: number; label: string };
  }): GamesAthleteEntry[] {
    const { clans, inhabitants, year, getClanTechTier } = params;
    const entries: GamesAthleteEntry[] = [];

    for (const clan of clans) {
      const living = inhabitants.filter((a) => a.alive && a.clanId === clan.id);
      if (living.length === 0) continue;
      const eligible = living.filter((a) => a.ageYears >= 15 && a.ageYears <= 62);
      const pool = eligible.length > 0 ? eligible : living;
      const lastRepId = this.lastYearAthleteByClan[clan.id];
      const clanTrain = this.clanTrainingLevel[clan.id] ?? 0.25;

      const scored = pool.map((a) => {
        const strength = a.body.strength ?? 35;
        const stamina = a.stamina ?? 80;
        const cond = a.biologicalDevelopment?.conditioningScore ?? 0.45;
        const reasoning = a.mentalDevelopment?.reasoning ?? 0.9;
        const inventiveness = a.personality.inventiveness ?? a.personality.curiosity ?? 0.5;
        const nav = a.skills.navigation ?? 1.0;
        const build = a.skills.building ?? 1.0;
        const willingness = 0.55 + a.personality.boldness * 0.35 + (a.personality.ambition ?? 0.5) * 0.25;
        const career = this.athleteCareers[a.id];
        const experienceBonus = career ? Math.min(18, career.appearances * 3.5 + career.eventWins * 2.5) : 0;
        const healthFactor = Math.max(0.2, a.health / 100);
        // Fairness cooldown so the exact same person is not blindly selected every single year when peers exist
        const repeatPenalty = pool.length > 1 && a.id === lastRepId ? 0.72 : 1.0;
        const yearVariation = 0.94 + seededHash(year * 131 + a.id.length * 17 + a.name.charCodeAt(0)) * 0.12;

        const score =
          (strength * 0.65 +
            stamina * 0.3 +
            cond * 48 +
            reasoning * 22 +
            inventiveness * 24 +
            nav * 10 +
            build * 8 +
            clanTrain * 18 +
            experienceBonus) *
          willingness *
          healthFactor *
          repeatPenalty *
          yearVariation;
        return { agent: a, score };
      });

      scored.sort((a, b) => b.score - a.score);
      const picked = scored[0].agent;
      const tech = getClanTechTier?.(clan.id) ?? { tier: 0, label: 'Crafted Timber & Stone Gear' };

      entries.push({
        clanId: clan.id,
        clanName: clan.name,
        clanColorHex: clan.primaryHex,
        agentId: picked.id,
        agentName: picked.name,
        ageYears: Number(picked.ageYears.toFixed(1)),
        strength: Number((picked.body.strength ?? 35).toFixed(1)),
        stamina: Number((picked.stamina ?? 80).toFixed(1)),
        conditioning: Number((picked.biologicalDevelopment?.conditioningScore ?? 0.45).toFixed(2)),
        reasoning: Number((picked.mentalDevelopment?.reasoning ?? 0.9).toFixed(2)),
        inventiveness: Number((picked.personality.inventiveness ?? picked.personality.curiosity ?? 0.5).toFixed(2)),
        navigation: Number((picked.skills.navigation ?? 1.0).toFixed(2)),
        building: Number((picked.skills.building ?? 1.0).toFixed(2)),
        trainingScore: Number((clanTrain + (this.athleteCareers[picked.id]?.appearances ?? 0) * 0.08).toFixed(2)),
        equipmentTier: tech.tier,
        equipmentLabel: tech.label,
        liveX: clan.territoryCenter.x,
        liveY: 17,
        liveZ: clan.territoryCenter.z,
        liveProgress: 0,
        liveMetricText: 'Ready at starting line',
      });
    }

    return entries;
  }

  /**
   * Starts a live, watchable Grand Civilization Games broadcast at the host clan's grounds.
   * Returns null if this year's Games have already completed or are already running.
   */
  public startLiveGames(params: {
    year: number;
    dayCount: number;
    tick: number;
    clans: Clan[];
    inhabitants: Inhabitant[];
    getGroundY?: (x: number, z: number) => number;
    getClanTechTier?: (clanId: string) => { tier: number; label: string };
    history?: HistoryLog;
    enterSpectatorImmediately?: boolean;
  }): ActiveGamesLiveState | null {
    const { year, dayCount, tick, clans, inhabitants, getGroundY, getClanTechTier, history, enterSpectatorImmediately = false } = params;
    if (this.hasCompletedYear(year)) return null;
    if (this.liveSession && this.liveSession.year === year) return this.liveSession;

    const host = this.getHostClanForYear(year, clans);
    if (!host) return null;
    const athletes = this.selectClanAthletes({ clans, inhabitants, year, getClanTechTier });
    if (athletes.length === 0) return null;

    const heldInStadium = Boolean(this.internationalStadiumBuilt && this.internationalStadiumLocation);
    const centerX = heldInStadium ? this.internationalStadiumLocation!.x : Math.round(host.territoryCenter.x);
    const centerZ = heldInStadium ? this.internationalStadiumLocation!.z : Math.round(host.territoryCenter.z);
    const centerY = getGroundY ? Math.round(getGroundY(centerX, centerZ)) : 17;

    // Position athletes in a ceremonial semicircle facing the pavilion
    athletes.forEach((ath, i) => {
      const ang = (i / Math.max(1, athletes.length)) * Math.PI * 2;
      ath.liveX = centerX + Math.cos(ang) * 7;
      ath.liveZ = centerZ + Math.sin(ang) * 7;
      ath.liveY = getGroundY ? getGroundY(ath.liveX, ath.liveZ) : centerY;
      ath.liveProgress = 0;
      ath.liveMetricText = 'Entering Opening Ceremony';
    });

    const mazeSize = 9 + ((year % 3) * 2); // 9, 11, or 13 varying every year
    const maze = generateDeterministicMaze(mazeSize, year * 7919 + 41);
    for (const ath of athletes) {
      maze.athletePaths[ath.agentId] = simulateAthleteMazeRun(maze, ath, year * 911).path;
    }
    const survivalBiome = SURVIVAL_BIOMES[(year - 1) % SURVIVAL_BIOMES.length];
    const inventionChallenge = INVENTION_CHALLENGES[(year - 1) % INVENTION_CHALLENGES.length];

    const totalsByClan: Record<string, number> = {};
    for (const a of athletes) totalsByClan[a.clanId] = 0;

    this.liveSession = {
      year,
      dayStarted: dayCount,
      hostClanId: host.id,
      hostClanName: host.name,
      hostColorHex: host.primaryHex,
      arenaCenter: { x: centerX, y: centerY, z: centerZ },
      heldInInternationalStadium: heldInStadium,
      phase: 'opening_ceremony',
      phaseElapsedSec: 0,
      phaseDurationSec: 5.5,
      athletes,
      completedEvents: [],
      totalsByClan,
      maze,
      survivalBiome,
      inventionChallenge,
      tiebreaker: null,
      commentary: [
        {
          id: `gcomm_${year}_open`,
          text: `Year ${year} Grand Civilization Games open in ${heldInStadium ? 'the International Stadium' : `${host.name} territory`}! Six clan champions march beneath their banners.`,
          tone: 'highlight',
        },
      ],
      crowdExcitement: 0.72,
      spectatorModeActive: enterSpectatorImmediately,
      cameraMode: 'broadcast',
      followedAthleteId: athletes[0]?.agentId ?? null,
    };

    history?.record({
      tick,
      day: dayCount,
      category: 'games',
      title: `Year ${year} Grand Civilization Games Opened`,
      description: `Hosted by ${host.name}. Competing athletes: ${athletes.map((a) => `${a.agentName} (${a.clanName})`).join(', ')}.`,
      involvedAgentIds: athletes.map((a) => a.agentId),
      clanId: host.id,
      location: { x: centerX, y: centerY, z: centerZ },
      landmark: true,
    });

    this.revision++;
    return this.liveSession;
  }

  /**
   * Advances the live watchable Games session in real spectator seconds, updating 3D athlete
   * positions, live event metrics, commentary, and transitioning cleanly across all 5 events
   * (+ Armed Combat tiebreaker only if tied for 1st) into the championship ceremony.
   * Returns the completed `GamesEditionRecord` on the exact frame the Games finish.
   */
  public stepLiveSession(params: {
    realDtSec: number;
    dayCount: number;
    tick: number;
    inhabitants: Inhabitant[];
    clans: Clan[];
    getClanKnowledgeCount?: (clanId: string) => number;
    getGroundY?: (x: number, z: number) => number;
    history: HistoryLog;
  }): GamesEditionRecord | null {
    const session = this.liveSession;
    if (!session || session.phase === 'complete' || session.phase === 'idle') return null;

    const dt = Math.min(0.25, Math.max(0.01, params.realDtSec));
    session.phaseElapsedSec += dt;
    const t = Math.min(1, session.phaseElapsedSec / Math.max(0.5, session.phaseDurationSec));
    const cx = session.arenaCenter.x;
    const cz = session.arenaCenter.z;
    const gy = (x: number, z: number) => (params.getGroundY ? params.getGroundY(x, z) : session.arenaCenter.y);

    // Animate live 3D athlete motion specific to the active event
    if (session.phase === 'opening_ceremony') {
      session.athletes.forEach((ath, i) => {
        const ang = (i / Math.max(1, session.athletes.length)) * Math.PI * 2 + t * 0.6;
        ath.liveX = cx + Math.cos(ang) * (7.5 - t * 1.5);
        ath.liveZ = cz + Math.sin(ang) * (7.5 - t * 1.5);
        ath.liveY = gy(ath.liveX, ath.liveZ);
        ath.liveProgress = t;
        ath.liveMetricText = `Representing ${ath.clanName}`;
      });
    } else if (session.phase === 'event_1_strength') {
      session.athletes.forEach((ath, i) => {
        const perf = Math.min(1.15, (ath.strength * 0.014 + ath.conditioning * 0.45 + ath.trainingScore * 0.2));
        const prog = Math.min(1, t * (0.72 + perf * 0.35));
        const laneZ = cz - 7.5 + i * 3.0;
        ath.liveX = cx - 9 + prog * 18;
        ath.liveZ = laneZ;
        ath.liveY = gy(ath.liveX, ath.liveZ);
        ath.liveProgress = prog;
        ath.liveMetricText = `Hauling ${(80 + ath.strength * 2.4).toFixed(0)} kg · ${(prog * 20).toFixed(1)}m`;
      });
    } else if (session.phase === 'event_2_speed') {
      session.athletes.forEach((ath, i) => {
        const speedNorm = 0.72 + (ath.conditioning * 0.32 + (ath.stamina / 100) * 0.22 + ath.navigation * 0.06);
        const prog = Math.min(1, t * speedNorm);
        const angle = -Math.PI / 2 + prog * Math.PI * 2;
        const radius = 9.5 + i * 0.75;
        ath.liveX = cx + Math.cos(angle) * radius;
        ath.liveZ = cz + Math.sin(angle) * radius;
        ath.liveY = gy(ath.liveX, ath.liveZ);
        ath.liveProgress = prog;
        ath.liveMetricText = `Sprint ${(prog * 120).toFixed(0)}m / 120m`;
      });
    } else if (session.phase === 'event_3_invention') {
      session.athletes.forEach((ath, i) => {
        const ang = (i / Math.max(1, session.athletes.length)) * Math.PI * 2;
        ath.liveX = cx + Math.cos(ang) * 8.5;
        ath.liveZ = cz + Math.sin(ang) * 8.5;
        ath.liveY = gy(ath.liveX, ath.liveZ);
        ath.liveProgress = t;
        const pct = Math.min(100, Math.round(t * (75 + ath.inventiveness * 25)));
        ath.liveMetricText = `Prototyping ${session.inventionChallenge.split(' ')[0]} (${pct}%)`;
      });
    } else if (session.phase === 'event_4_maze') {
      const mSize = session.maze.size;
      const cellScale = 1.6;
      const half = (mSize * cellScale) * 0.5;
      session.athletes.forEach((ath) => {
        let p = session.maze.athletePaths[ath.agentId];
        if (!p) {
          const sim = simulateAthleteMazeRun(session.maze, ath, session.year * 911);
          p = sim.path;
          session.maze.athletePaths[ath.agentId] = p;
        }
        const idxFloat = t * Math.max(0, p.length - 1);
        const idx0 = Math.min(p.length - 1, Math.floor(idxFloat));
        const idx1 = Math.min(p.length - 1, idx0 + 1);
        const frac = idxFloat - idx0;
        const c0 = p[idx0];
        const c1 = p[idx1];
        ath.liveX = cx - half + (c0.c + (c1.c - c0.c) * frac + 0.5) * cellScale;
        ath.liveZ = cz - half + (c0.r + (c1.r - c0.r) * frac + 0.5) * cellScale;
        ath.liveY = gy(ath.liveX, ath.liveZ);
        ath.liveProgress = idx0 / Math.max(1, p.length - 1);
        ath.liveMetricText = `Maze step ${idx0 + 1}/${p.length}`;
      });
    } else if (session.phase === 'event_5_survival') {
      session.athletes.forEach((ath, i) => {
        const ang = (i / Math.max(1, session.athletes.length)) * Math.PI * 2;
        const campX = cx + Math.cos(ang) * 11;
        const campZ = cz + Math.sin(ang) * 11;
        ath.liveX = campX + Math.cos(t * 6 + i) * 1.4;
        ath.liveZ = campZ + Math.sin(t * 6 + i) * 1.4;
        ath.liveY = gy(ath.liveX, ath.liveZ);
        ath.liveProgress = t;
        const stageLabels = ['Finding Water', 'Foraging Food', 'Lighting Fire', 'Building Shelter', 'Enduring Night'];
        const stageIdx = Math.min(4, Math.floor(t * 5));
        ath.liveMetricText = `${session.survivalBiome.split(' ')[0]}: ${stageLabels[stageIdx]}`;
      });
    } else if (session.phase === 'tiebreaker_combat' && session.tiebreaker) {
      const activeIds = new Set(session.tiebreaker.combatants.map((c) => c.agentId));
      let idx = 0;
      session.athletes.forEach((ath) => {
        if (!activeIds.has(ath.agentId)) return;
        const ang = (idx++ / Math.max(1, activeIds.size)) * Math.PI * 2 + t * 2.2;
        const r = Math.max(1.8, 5.2 - t * 2.6);
        ath.liveX = cx + Math.cos(ang) * r;
        ath.liveZ = cz + Math.sin(ang) * r;
        ath.liveY = gy(ath.liveX, ath.liveZ);
        ath.liveProgress = t;
        ath.liveMetricText = 'Championship Tiebreaker Duel';
      });
    }

    if (session.phaseElapsedSec < session.phaseDurationSec) {
      return null;
    }

    // Phase transition — score completed event & advance
    session.phaseElapsedSec = 0;
    const knowledgeFn = params.getClanKnowledgeCount ?? (() => 6);

    if (session.phase === 'opening_ceremony') {
      session.phase = 'event_1_strength';
      session.phaseDurationSec = 7.0;
      this.pushCommentary(session, 'Event 1 — Strength: Athletes approach the heavy quarry stones and timber sleds!', 'info');
    } else if (session.phase === 'event_1_strength') {
      const ev = this.scoreStrengthEvent(session.athletes, session.year);
      this.recordEventIntoLiveSession(session, ev);
      session.phase = 'event_2_speed';
      session.phaseDurationSec = 7.0;
      this.pushCommentary(session, `Strength Winner: ${ev.winnerAgentName}! Next up: Event 2 — Speed Course.`, 'highlight');
    } else if (session.phase === 'event_2_speed') {
      const ev = this.scoreSpeedEvent(session.athletes, session.year);
      this.recordEventIntoLiveSession(session, ev);
      session.phase = 'event_3_invention';
      session.phaseDurationSec = 7.5;
      this.pushCommentary(session, `Speed Winner: ${ev.winnerAgentName}! Next up: Event 3 — Invention (${session.inventionChallenge}).`, 'highlight');
    } else if (session.phase === 'event_3_invention') {
      const ev = this.scoreInventionEvent(session.athletes, session.year, session.inventionChallenge, knowledgeFn);
      this.recordEventIntoLiveSession(session, ev);
      session.phase = 'event_4_maze';
      session.phaseDurationSec = 8.5;
      this.pushCommentary(session, `Invention Winner: ${ev.winnerAgentName}! Entering Event 4 — The Great Maze (${session.maze.size}×${session.maze.size}).`, 'highlight');
    } else if (session.phase === 'event_4_maze') {
      const ev = this.scoreMazeEvent(session.athletes, session.maze, session.year);
      this.recordEventIntoLiveSession(session, ev);
      session.phase = 'event_5_survival';
      session.phaseDurationSec = 8.0;
      this.pushCommentary(session, `Maze Champion: ${ev.winnerAgentName}! Final scored event: Event 5 — Great Survival Challenge (${session.survivalBiome}).`, 'highlight');
    } else if (session.phase === 'event_5_survival') {
      const ev = this.scoreSurvivalEvent(session.athletes, session.year, session.survivalBiome);
      this.recordEventIntoLiveSession(session, ev);

      // Check for championship tie at the top!
      const tiedTop = this.findTopTiedClans(session.totalsByClan);
      if (tiedTop.length > 1) {
        const tieRes = this.resolveArmedCombatTiebreaker({
          tiedClanIds: tiedTop,
          athletes: session.athletes,
          inhabitants: params.inhabitants,
          year: session.year,
          dayCount: params.dayCount,
          tick: params.tick,
          history: params.history,
        });
        session.tiebreaker = tieRes;
        session.phase = 'tiebreaker_combat';
        session.phaseDurationSec = 7.5;
        session.crowdExcitement = 1.0;
        this.pushCommentary(
          session,
          `CHAMPIONSHIP TIE! ${tiedTop.length} clans tied for 1st — Armed Combat Tiebreaker engaged!`,
          'combat'
        );
      } else {
        session.phase = 'championship_ceremony';
        session.phaseDurationSec = 5.5;
        session.crowdExcitement = 0.96;
        const leaderClanId = tiedTop[0] ?? session.athletes[0].clanId;
        const champAth = session.athletes.find((a) => a.clanId === leaderClanId);
        this.pushCommentary(
          session,
          `${champAth?.clanName ?? 'Champion'} wins the Year ${session.year} Grand Civilization Games with ${session.totalsByClan[leaderClanId] ?? 0}/30 points!`,
          'champion'
        );
      }
    } else if (session.phase === 'tiebreaker_combat') {
      session.phase = 'championship_ceremony';
      session.phaseDurationSec = 5.5;
      if (session.tiebreaker) {
        this.pushCommentary(
          session,
          `TIEBREAKER DECIDED: ${session.tiebreaker.winnerAgentName} (${session.tiebreaker.winnerClanName}) claims the Year ${session.year} Championship!`,
          'champion'
        );
      }
    } else if (session.phase === 'championship_ceremony') {
      const edition = this.finalizeEdition({
        session,
        dayCompleted: params.dayCount,
        tick: params.tick,
        inhabitants: params.inhabitants,
        clans: params.clans,
        resolvedOffline: false,
        history: params.history,
      });
      session.phase = 'complete';
      this.revision++;
      return edition;
    }

    this.revision++;
    return null;
  }

  /**
   * Resolves a full annual Grand Civilization Games edition immediately (used for offline
   * catch-up or headless deterministic testing). Runs the exact same deterministic physics,
   * maze, survival, invention, scoring, and tiebreaker rules without fabricating replays.
   */
  public resolveEditionImmediately(params: {
    year: number;
    dayCount: number;
    tick: number;
    clans: Clan[];
    inhabitants: Inhabitant[];
    resolvedOffline: boolean;
    getClanKnowledgeCount?: (clanId: string) => number;
    getClanTechTier?: (clanId: string) => { tier: number; label: string };
    getGroundY?: (x: number, z: number) => number;
    history: HistoryLog;
    forceTieClanIds?: string[]; // Optional deterministic test hook for tiebreaker unit tests
  }): GamesEditionRecord | null {
    if (this.hasCompletedYear(params.year)) return null;
    const host = this.getHostClanForYear(params.year, params.clans);
    if (!host) return null;
    const athletes = this.selectClanAthletes({
      clans: params.clans,
      inhabitants: params.inhabitants,
      year: params.year,
      getClanTechTier: params.getClanTechTier,
    });
    if (athletes.length === 0) return null;

    const heldInStadium = Boolean(this.internationalStadiumBuilt && this.internationalStadiumLocation);
    const cx = heldInStadium ? this.internationalStadiumLocation!.x : Math.round(host.territoryCenter.x);
    const cz = heldInStadium ? this.internationalStadiumLocation!.z : Math.round(host.territoryCenter.z);
    const cy = params.getGroundY ? Math.round(params.getGroundY(cx, cz)) : 17;

    const mazeSize = 9 + ((params.year % 3) * 2);
    const maze = generateDeterministicMaze(mazeSize, params.year * 7919 + 41);
    const survivalBiome = SURVIVAL_BIOMES[(params.year - 1) % SURVIVAL_BIOMES.length];
    const inventionChallenge = INVENTION_CHALLENGES[(params.year - 1) % INVENTION_CHALLENGES.length];
    const knowledgeFn = params.getClanKnowledgeCount ?? (() => 6);

    const totalsByClan: Record<string, number> = {};
    for (const a of athletes) totalsByClan[a.clanId] = 0;

    const session: ActiveGamesLiveState = {
      year: params.year,
      dayStarted: params.dayCount,
      hostClanId: host.id,
      hostClanName: host.name,
      hostColorHex: host.primaryHex,
      arenaCenter: { x: cx, y: cy, z: cz },
      heldInInternationalStadium: heldInStadium,
      phase: 'complete',
      phaseElapsedSec: 0,
      phaseDurationSec: 1,
      athletes,
      completedEvents: [],
      totalsByClan,
      maze,
      survivalBiome,
      inventionChallenge,
      tiebreaker: null,
      commentary: [],
      crowdExcitement: 0.9,
      spectatorModeActive: false,
      cameraMode: 'broadcast',
      followedAthleteId: null,
    };

    const events = [
      this.scoreStrengthEvent(athletes, params.year),
      this.scoreSpeedEvent(athletes, params.year),
      this.scoreInventionEvent(athletes, params.year, inventionChallenge, knowledgeFn),
      this.scoreMazeEvent(athletes, maze, params.year),
      this.scoreSurvivalEvent(athletes, params.year, survivalBiome),
    ];
    for (const ev of events) {
      this.recordEventIntoLiveSession(session, ev);
    }

    if (params.forceTieClanIds && params.forceTieClanIds.length >= 2) {
      const maxScore = Math.max(...Object.values(session.totalsByClan));
      for (const cid of params.forceTieClanIds) {
        if (session.totalsByClan[cid] !== undefined) {
          session.totalsByClan[cid] = maxScore;
        }
      }
    }

    const tiedTop = this.findTopTiedClans(session.totalsByClan);
    if (tiedTop.length > 1) {
      session.tiebreaker = this.resolveArmedCombatTiebreaker({
        tiedClanIds: tiedTop,
        athletes,
        inhabitants: params.inhabitants,
        year: params.year,
        dayCount: params.dayCount,
        tick: params.tick,
        history: params.history,
      });
    }

    return this.finalizeEdition({
      session,
      dayCompleted: params.dayCount,
      tick: params.tick,
      inhabitants: params.inhabitants,
      clans: params.clans,
      resolvedOffline: params.resolvedOffline,
      history: params.history,
    });
  }

  public setSpectatorCameraMode(mode: GamesSpectatorCameraMode, followedAthleteId?: string | null): void {
    if (!this.liveSession) return;
    this.liveSession.cameraMode = mode;
    if (followedAthleteId !== undefined) {
      this.liveSession.followedAthleteId = followedAthleteId;
    }
    this.revision++;
  }

  public setSpectatorModeActive(active: boolean): void {
    if (!this.liveSession) return;
    this.liveSession.spectatorModeActive = active;
    this.revision++;
  }

  public dismissCompletedLiveSession(): void {
    if (this.liveSession?.phase === 'complete') {
      this.liveSession = null;
      this.revision++;
    }
  }

  // --- Deterministic Physics & Skill Event Scorers ---

  private scoreStrengthEvent(athletes: GamesAthleteEntry[], year: number): GamesEventResult {
    const scored = athletes.map((a) => {
      const maxLiftKg = a.strength * 2.35 + a.conditioning * 36 + a.trainingScore * 16 + (a.stamina / 100) * 14;
      const haulDistM = 14 + a.conditioning * 10 + (a.stamina / 100) * 4 + seededHash(year * 17 + a.agentId.charCodeAt(0)) * 2.5;
      const workKgM = Number((maxLiftKg * haulDistM).toFixed(1));
      return {
        athlete: a,
        rawScore: workKgM,
        metricLabel: `${Math.round(maxLiftKg)} kg × ${haulDistM.toFixed(1)}m (${Math.round(workKgM)} kg·m)`,
        detail: `Lifted and hauled ${Math.round(maxLiftKg)} kg quarry block across ${haulDistM.toFixed(1)}m.`,
      };
    });
    return this.rankAndBuildEvent('strength', 'Event 1 — Strength', 'Quarry Boulder Haul & Lift', scored, year, true);
  }

  private scoreSpeedEvent(athletes: GamesAthleteEntry[], year: number): GamesEventResult {
    const scored = athletes.map((a) => {
      const avgSpeedMs =
        4.4 +
        a.conditioning * 2.3 +
        (a.stamina / 100) * 1.15 +
        a.navigation * 0.25 +
        a.trainingScore * 0.45 +
        seededHash(year * 31 + a.agentId.length * 13 + a.agentName.charCodeAt(0)) * 0.35;
      const timeSec = Number((120 / Math.max(2.5, avgSpeedMs)).toFixed(2));
      return {
        athlete: a,
        rawScore: Number((1000 / timeSec).toFixed(2)), // higher rawScore = faster
        metricLabel: `${timeSec.toFixed(2)}s (${avgSpeedMs.toFixed(2)} m/s)`,
        detail: `Completed 120m obstacle course in ${timeSec.toFixed(2)} seconds.`,
      };
    });
    return this.rankAndBuildEvent('speed', 'Event 2 — Speed', '120m Obstacle Terrain Sprint', scored, year, true);
  }

  private scoreInventionEvent(
    athletes: GamesAthleteEntry[],
    year: number,
    challenge: string,
    getClanKnowledgeCount: (clanId: string) => number
  ): GamesEventResult {
    const prefixes = ['Balanced', 'Modular', 'Reinforced', 'Pivot', 'Harmonic', 'Precision'];
    const scored = athletes.map((a, idx) => {
      const knowBonus = Math.min(24, getClanKnowledgeCount(a.clanId) * 1.35);
      const effectiveness = Math.min(
        100,
        Number(
          (
            32 +
            a.reasoning * 19 +
            a.inventiveness * 24 +
            a.building * 5.2 +
            a.trainingScore * 8 +
            knowBonus * 0.45 +
            a.equipmentTier * 2.5 +
            seededHash(year * 53 + idx * 19 + a.agentName.charCodeAt(0)) * 5.5
          ).toFixed(1)
        )
      );
      const protoName = `${prefixes[(year + idx) % prefixes.length]} ${challenge}`;
      return {
        athlete: a,
        rawScore: effectiveness,
        metricLabel: `${effectiveness.toFixed(1)}/100 Utility`,
        detail: `Built "${protoName}" — judged ${effectiveness.toFixed(1)}/100 on structural integrity & usefulness.`,
        prototypeName: protoName,
      };
    });
    return this.rankAndBuildEvent('invention', 'Event 3 — Invention & Problem-Solving', challenge, scored, year, true);
  }

  private scoreMazeEvent(athletes: GamesAthleteEntry[], maze: GamesMazeGrid, year: number): GamesEventResult {
    const scored = athletes.map((a) => {
      const sim = simulateAthleteMazeRun(maze, a, year * 911);
      maze.athletePaths[a.agentId] = sim.path;
      const score = Number((1000 / Math.max(5, sim.timeSec)).toFixed(2));
      return {
        athlete: a,
        rawScore: score,
        metricLabel: `${sim.timeSec.toFixed(1)}s (${sim.mistakes} wrong turns)`,
        detail: `Navigated ${maze.size}×${maze.size} maze in ${sim.path.length} steps (${sim.mistakes} dead-end turns).`,
        mazeMistakes: sim.mistakes,
      };
    });
    return this.rankAndBuildEvent('maze', 'Event 4 — The Great Maze', `${maze.size}×${maze.size} Shifting Labyrinth`, scored, year, true);
  }

  private scoreSurvivalEvent(athletes: GamesAthleteEntry[], year: number, biome: string): GamesEventResult {
    const scored = athletes.map((a, idx) => {
      const waterScore = Math.min(20, 9 + a.navigation * 3.2 + a.reasoning * 4.5);
      const foodScore = Math.min(20, 8 + a.conditioning * 9 + a.trainingScore * 4);
      const fireScore = Math.min(20, 8 + a.inventiveness * 10 + a.equipmentTier * 1.5);
      const shelterScore = Math.min(20, 7 + a.building * 4.2 + a.strength * 0.14);
      const vitalityScore = Math.min(20, (a.stamina / 100) * 14 + a.conditioning * 7);
      const envVariance = seededHash(year * 97 + idx * 41) * 4.5;
      const total = Number(Math.min(100, waterScore + foodScore + fireScore + shelterScore + vitalityScore + envVariance).toFixed(1));
      const tasksCompleted = Math.min(5, Math.max(2, Math.floor(total / 19)));
      return {
        athlete: a,
        rawScore: total,
        metricLabel: `${total.toFixed(1)}/100 (${tasksCompleted}/5 tasks)`,
        detail: `Endured ${biome}: completed ${tasksCompleted}/5 survival objectives (water, food, fire, shelter, vitality).`,
        survivalTasksCompleted: tasksCompleted,
      };
    });
    return this.rankAndBuildEvent('survival', 'Event 5 — Great Survival Challenge', biome, scored, year, true);
  }

  private rankAndBuildEvent(
    eventKind: GamesEventKind,
    eventTitle: string,
    themeLabel: string,
    entries: Array<{
      athlete: GamesAthleteEntry;
      rawScore: number;
      metricLabel: string;
      detail: string;
      prototypeName?: string;
      mazeMistakes?: number;
      survivalTasksCompleted?: number;
    }>,
    year: number,
    higherIsBetter: boolean
  ): GamesEventResult {
    const sorted = [...entries].sort((a, b) =>
      higherIsBetter ? b.rawScore - a.rawScore : a.rawScore - b.rawScore
    );
    const results: GamesEventParticipantResult[] = sorted.map((e, idx) => {
      const placement = idx + 1;
      const pts = PLACEMENT_POINTS[idx] ?? 1;
      return {
        clanId: e.athlete.clanId,
        clanName: e.athlete.clanName,
        agentId: e.athlete.agentId,
        agentName: e.athlete.agentName,
        placement,
        pointsAwarded: pts,
        rawScore: e.rawScore,
        metricLabel: e.metricLabel,
        detail: e.detail,
        prototypeName: e.prototypeName,
        mazeMistakes: e.mazeMistakes,
        survivalTasksCompleted: e.survivalTasksCompleted,
      };
    });

    const winner = results[0];
    if (winner) {
      const prevRec = this.eventRecords[eventKind];
      if (!prevRec || winner.rawScore > prevRec.value) {
        this.eventRecords[eventKind] = {
          holderName: winner.agentName,
          clanName: winner.clanName,
          year,
          value: winner.rawScore,
          label: winner.metricLabel,
        };
      }
    }

    return {
      eventKind,
      eventTitle,
      themeLabel,
      results,
      winnerClanId: winner?.clanId ?? '',
      winnerAgentName: winner?.agentName ?? '',
    };
  }

  private recordEventIntoLiveSession(session: ActiveGamesLiveState, ev: GamesEventResult): void {
    session.completedEvents.push(ev);
    for (const r of ev.results) {
      session.totalsByClan[r.clanId] = (session.totalsByClan[r.clanId] ?? 0) + r.pointsAwarded;
    }
  }

  private findTopTiedClans(totalsByClan: Record<string, number>): string[] {
    const entries = Object.entries(totalsByClan);
    if (entries.length === 0) return [];
    const maxPts = Math.max(...entries.map(([, pts]) => pts));
    return entries.filter(([, pts]) => pts === maxPts).map(([cid]) => cid);
  }

  /**
   * Championship Tiebreaker — Armed Combat Death Match (ONLY when 2+ clans tie for 1st).
   * Deterministic physical simulation using actual strength, stamina, conditioning, equipment tier,
   * and health. Defeated combatants die permanently and are recorded in world history.
   */
  private resolveArmedCombatTiebreaker(params: {
    tiedClanIds: string[];
    athletes: GamesAthleteEntry[];
    inhabitants: Inhabitant[];
    year: number;
    dayCount: number;
    tick: number;
    history: HistoryLog;
  }): GamesTiebreakerResult {
    const { tiedClanIds, athletes, inhabitants, year, dayCount, tick, history } = params;
    const weapons = ['Stone Spear', 'Bronze Halberd', 'Forged Iron Blade', 'Tempered Steel Pike', 'Alien-Alloy Glaive'];
    const armors = ['Hardened Hide Vest', 'Bronze Scale Cuirass', 'Iron Plate Guard', 'Steel Lamellar Armor', 'Alien Composite Plate'];

    const fighters = tiedClanIds
      .map((cid) => athletes.find((a) => a.clanId === cid))
      .filter((a): a is GamesAthleteEntry => Boolean(a))
      .map((a) => {
        const realAgent = inhabitants.find((p) => p.id === a.agentId);
        const startHp = Math.max(40, Math.round(realAgent?.health ?? 95));
        const tierIdx = Math.max(0, Math.min(weapons.length - 1, a.equipmentTier));
        return {
          athlete: a,
          realAgent,
          weaponLabel: weapons[tierIdx],
          armorLabel: armors[tierIdx],
          startingHealth: startHp,
          hp: startHp,
          staminaLeft: Math.max(30, a.stamina),
          alive: true,
        };
      });

    const rounds: GamesTiebreakerRound[] = [];
    let rngIdx = 1;
    for (let r = 1; r <= 24; r++) {
      const alive = fighters.filter((f) => f.alive);
      if (alive.length <= 1) break;
      // Order turns by conditioning + stamina
      alive.sort((a, b) => (b.athlete.conditioning * 50 + b.staminaLeft) - (a.athlete.conditioning * 50 + a.staminaLeft));

      for (const attacker of alive) {
        if (!attacker.alive) continue;
        const targets = fighters.filter((f) => f.alive && f.athlete.clanId !== attacker.athlete.clanId);
        if (targets.length === 0) break;
        const defender = targets[0];

        const attackPower =
          10 +
          attacker.athlete.strength * 0.24 +
          attacker.athlete.equipmentTier * 4.5 +
          attacker.athlete.conditioning * 8 +
          seededHash(year * 409 + r * 37 + rngIdx++) * 6;
        const defenseMitigation =
          defender.athlete.equipmentTier * 2.8 +
          defender.athlete.conditioning * 6 +
          (defender.staminaLeft / 100) * 3;
        const damage = Math.max(4, Math.round(attackPower - defenseMitigation));
        defender.hp = Math.max(0, defender.hp - damage);
        attacker.staminaLeft = Math.max(10, attacker.staminaLeft - 5);

        const fell = defender.hp <= 0;
        if (fell) {
          defender.alive = false;
          defender.athlete.eliminatedInTiebreaker = true;
          if (defender.realAgent && defender.realAgent.alive) {
            defender.realAgent.health = 0;
            defender.realAgent.alive = false;
            defender.realAgent.deathDay = dayCount;
            defender.realAgent.deathCause = `Fell in Year ${year} Grand Civilization Games Championship Tiebreaker Combat`;
            recordPersonalLifeEvent(
              defender.realAgent,
              dayCount,
              `Fell honorably in the Year ${year} Championship Tiebreaker duel against ${attacker.athlete.agentName}.`
            );
            history.record({
              tick,
              day: dayCount,
              category: 'death',
              title: `${defender.athlete.agentName} Fell in Championship Tiebreaker`,
              description: `${defender.athlete.agentName} (${defender.athlete.clanName}) fell in the Year ${year} Grand Civilization Games armed combat tiebreaker against ${attacker.athlete.agentName} (${attacker.athlete.clanName}).`,
              involvedAgentIds: [defender.athlete.agentId, attacker.athlete.agentId],
              clanId: defender.athlete.clanId,
              landmark: true,
            });
          }
        }
        rounds.push({
          round: r,
          attackerName: attacker.athlete.agentName,
          defenderName: defender.athlete.agentName,
          damage,
          defenderHealthAfter: defender.hp,
          note: fell
            ? `${attacker.athlete.agentName} landed a decisive strike (${damage} dmg) with ${attacker.weaponLabel}; ${defender.athlete.agentName} fell.`
            : `${attacker.athlete.agentName} struck ${defender.athlete.agentName} for ${damage} dmg (${defender.hp} HP remaining).`,
        });
      }
    }

    const survivor = fighters.find((f) => f.alive) ?? fighters.sort((a, b) => b.hp - a.hp)[0];
    if (survivor?.realAgent && survivor.realAgent.alive) {
      // Winner retains real combat injuries (never magically healed to 100)
      survivor.realAgent.health = Math.max(18, Math.min(survivor.realAgent.health, survivor.hp));
    }
    const fallenIds = fighters.filter((f) => !f.alive).map((f) => f.athlete.agentId);

    const summary = `Year ${year} Championship Tiebreaker: ${survivor.athlete.agentName} (${survivor.athlete.clanName}) prevailed over ${fighters.length - 1} rival champion(s) in ${rounds.length} combat exchanges.`;
    history.record({
      tick,
      day: dayCount,
      category: 'games',
      title: `Year ${year} Armed Combat Tiebreaker Won by ${survivor.athlete.clanName}`,
      description: summary,
      involvedAgentIds: fighters.map((f) => f.athlete.agentId),
      clanId: survivor.athlete.clanId,
      landmark: true,
    });

    return {
      tiedClanIds: [...tiedClanIds],
      combatants: fighters.map((f) => ({
        clanId: f.athlete.clanId,
        clanName: f.athlete.clanName,
        agentId: f.athlete.agentId,
        agentName: f.athlete.agentName,
        weaponLabel: f.weaponLabel,
        armorLabel: f.armorLabel,
        startingHealth: f.startingHealth,
        endingHealth: f.hp,
        survived: f.alive,
      })),
      rounds,
      winnerClanId: survivor.athlete.clanId,
      winnerClanName: survivor.athlete.clanName,
      winnerAgentId: survivor.athlete.agentId,
      winnerAgentName: survivor.athlete.agentName,
      fallenAgentIds: fallenIds,
      summary,
    };
  }

  private finalizeEdition(params: {
    session: ActiveGamesLiveState;
    dayCompleted: number;
    tick: number;
    inhabitants: Inhabitant[];
    clans: Clan[];
    resolvedOffline: boolean;
    history: HistoryLog;
  }): GamesEditionRecord {
    const { session, dayCompleted, tick, inhabitants, clans, resolvedOffline, history } = params;

    const eventWinsByClan: Record<string, number> = {};
    for (const ev of session.completedEvents) {
      eventWinsByClan[ev.winnerClanId] = (eventWinsByClan[ev.winnerClanId] ?? 0) + 1;
    }

    const standings = session.athletes
      .map((a) => ({
        rank: 1,
        clanId: a.clanId,
        clanName: a.clanName,
        clanColorHex: a.clanColorHex,
        athleteName: a.agentName,
        points: session.totalsByClan[a.clanId] ?? 0,
        eventWins: eventWinsByClan[a.clanId] ?? 0,
      }))
      .sort((a, b) => {
        if (session.tiebreaker) {
          if (a.clanId === session.tiebreaker.winnerClanId) return -1;
          if (b.clanId === session.tiebreaker.winnerClanId) return 1;
        }
        return b.points - a.points || b.eventWins - a.eventWins;
      });
    standings.forEach((s, i) => {
      s.rank = i + 1;
    });

    const champStanding = standings[0];
    const champAthlete = session.athletes.find((a) => a.clanId === champStanding.clanId) ?? session.athletes[0];

    // Update Clan Prestige, Championship Streaks, Athlete Careers & Reputation
    for (const st of standings) {
      const prestigeGain = Math.max(2, (7 - st.rank) * 5 + st.eventWins * 3 + (st.rank === 1 ? 15 : 0));
      this.clanPrestige[st.clanId] = (this.clanPrestige[st.clanId] ?? 10) + prestigeGain;
      if (st.rank === 1) {
        this.clanChampionships[st.clanId] = (this.clanChampionships[st.clanId] ?? 0) + 1;
        this.clanCurrentStreak[st.clanId] = (this.clanCurrentStreak[st.clanId] ?? 0) + 1;
      } else {
        this.clanCurrentStreak[st.clanId] = 0;
      }
      const clanObj = clans.find((c) => c.id === st.clanId);
      if (clanObj) {
        (clanObj as any).prestige = this.clanPrestige[st.clanId];
      }
    }

    for (const ath of session.athletes) {
      this.lastYearAthleteByClan[ath.clanId] = ath.agentId;
      const evWins = eventWinsByClan[ath.clanId] ?? 0;
      const isChamp = ath.clanId === champStanding.clanId;
      const pts = session.totalsByClan[ath.clanId] ?? 0;

      const prev = this.athleteCareers[ath.agentId];
      const appearances = (prev?.appearances ?? 0) + 1;
      const totalEventWins = (prev?.eventWins ?? 0) + evWins;
      const totalChamps = (prev?.championships ?? 0) + (isChamp ? 1 : 0);
      const totalPoints = (prev?.totalPoints ?? 0) + pts;
      const legendary = totalChamps >= 2 || totalEventWins >= 5 || totalPoints >= 65;

      this.athleteCareers[ath.agentId] = {
        agentId: ath.agentId,
        agentName: ath.agentName,
        clanId: ath.clanId,
        clanName: ath.clanName,
        appearances,
        eventWins: totalEventWins,
        championships: totalChamps,
        totalPoints,
        bestEventLabel: isChamp ? `Year ${session.year} Overall Champion` : `${pts}/30 pts in Year ${session.year}`,
        legendary,
      };

      const realAgent = inhabitants.find((p) => p.id === ath.agentId);
      if (realAgent && realAgent.alive) {
        realAgent.reputation = Math.min(999, (realAgent.reputation ?? 18) + (isChamp ? 45 : 10 + evWins * 8));
        advancePersonalAmbition(
          realAgent,
          isChamp ? 40 : 12 + evWins * 6,
          dayCompleted,
          isChamp ? `Won the Year ${session.year} Grand Civilization Games!` : undefined
        );
        recordPersonalLifeEvent(
          realAgent,
          dayCompleted,
          isChamp
            ? `Crowned Year ${session.year} Grand Civilization Games Champion (${pts}/30 pts) for ${ath.clanName}!`
            : `Represented ${ath.clanName} in the Year ${session.year} Grand Civilization Games (${pts}/30 pts).`
        );
      }
    }

    const highlights = [
      `Host: ${session.heldInInternationalStadium ? 'International Stadium' : session.hostClanName}`,
      ...session.completedEvents.map((e) => `${e.eventTitle}: won by ${e.winnerAgentName}`),
      ...(session.tiebreaker ? [session.tiebreaker.summary] : []),
      `Champion: ${champStanding.clanName} (${champAthlete.agentName}, ${champStanding.points}/30 pts)`,
    ];

    const record: GamesEditionRecord = {
      year: session.year,
      dayStarted: session.dayStarted,
      dayCompleted,
      hostClanId: session.hostClanId,
      hostClanName: session.hostClanName,
      hostColorHex: session.hostColorHex,
      arenaLocation: { ...session.arenaCenter },
      heldInInternationalStadium: session.heldInInternationalStadium,
      resolvedOffline,
      athletes: session.athletes.map((a) => ({ ...a })),
      events: session.completedEvents,
      totalsByClan: { ...session.totalsByClan },
      standings,
      tiebreaker: session.tiebreaker,
      championClanId: champStanding.clanId,
      championClanName: champStanding.clanName,
      championAthleteId: champAthlete.agentId,
      championAthleteName: champAthlete.agentName,
      championPoints: champStanding.points,
      ufoRewardTriggered: false,
      highlights,
    };

    if (!this.completedYears.includes(session.year)) {
      this.completedYears.push(session.year);
    }
    this.pastEditions.push(record);
    if (this.pastEditions.length > 60) {
      this.pastEditions.splice(0, this.pastEditions.length - 60);
    }

    history.record({
      tick,
      day: dayCompleted,
      category: 'games',
      title: `${champStanding.clanName} Wins Year ${session.year} Grand Civilization Games`,
      description: `${champAthlete.agentName} led ${champStanding.clanName} to victory with ${champStanding.points}/30 points${
        session.tiebreaker ? ' (via Armed Combat Tiebreaker)' : ''
      }. Hosted by ${session.hostClanName}.`,
      involvedAgentIds: [champAthlete.agentId],
      clanId: champStanding.clanId,
      location: { ...session.arenaCenter },
      landmark: true,
    });

    this.revision++;
    return record;
  }

  private pushCommentary(
    session: ActiveGamesLiveState,
    text: string,
    tone: 'info' | 'highlight' | 'combat' | 'champion'
  ): void {
    session.commentary.unshift({
      id: `gcomm_${session.year}_${session.commentary.length}_${Date.now()}`,
      text,
      tone,
    });
    if (session.commentary.length > 16) session.commentary.length = 16;
  }

  public getLeaderboardSummary(clans: Clan[]) {
    return clans
      .map((c) => ({
        clanId: c.id,
        clanName: c.name,
        primaryHex: c.primaryHex,
        prestige: this.clanPrestige[c.id] ?? 10,
        championships: this.clanChampionships[c.id] ?? 0,
        streak: this.clanCurrentStreak[c.id] ?? 0,
        trainingLevel: Math.round((this.clanTrainingLevel[c.id] ?? 0.2) * 100),
      }))
      .sort((a, b) => b.championships - a.championships || b.prestige - a.prestige);
  }

  public exportState(): SerializedCivilizationGamesState {
    return {
      completedYears: [...this.completedYears],
      pastEditions: JSON.parse(JSON.stringify(this.pastEditions)),
      clanPrestige: { ...this.clanPrestige },
      clanChampionships: { ...this.clanChampionships },
      clanCurrentStreak: { ...this.clanCurrentStreak },
      clanTrainingLevel: { ...this.clanTrainingLevel },
      athleteCareers: JSON.parse(JSON.stringify(this.athleteCareers)),
      lastYearAthleteByClan: { ...this.lastYearAthleteByClan },
      internationalStadiumProgress: this.internationalStadiumProgress,
      internationalStadiumBuilt: this.internationalStadiumBuilt,
      internationalStadiumLocation: this.internationalStadiumLocation
        ? { ...this.internationalStadiumLocation }
        : null,
      eventRecords: JSON.parse(JSON.stringify(this.eventRecords)),
    };
  }

  public importState(data: SerializedCivilizationGamesState | null | undefined): void {
    this.liveSession = null;
    if (!data) {
      this.completedYears = [];
      this.pastEditions = [];
      this.clanPrestige = {};
      this.clanChampionships = {};
      this.clanCurrentStreak = {};
      this.clanTrainingLevel = {};
      this.athleteCareers = {};
      this.lastYearAthleteByClan = {};
      this.internationalStadiumProgress = 0;
      this.internationalStadiumBuilt = false;
      this.internationalStadiumLocation = null;
      this.eventRecords = {};
      this.revision++;
      return;
    }
    this.completedYears = Array.isArray(data.completedYears) ? [...data.completedYears] : [];
    this.pastEditions = Array.isArray(data.pastEditions) ? JSON.parse(JSON.stringify(data.pastEditions)) : [];
    this.clanPrestige = { ...(data.clanPrestige ?? {}) };
    this.clanChampionships = { ...(data.clanChampionships ?? {}) };
    this.clanCurrentStreak = { ...(data.clanCurrentStreak ?? {}) };
    this.clanTrainingLevel = { ...(data.clanTrainingLevel ?? {}) };
    this.athleteCareers = data.athleteCareers ? JSON.parse(JSON.stringify(data.athleteCareers)) : {};
    this.lastYearAthleteByClan = { ...(data.lastYearAthleteByClan ?? {}) };
    this.internationalStadiumProgress = Number(data.internationalStadiumProgress ?? 0);
    this.internationalStadiumBuilt = Boolean(data.internationalStadiumBuilt);
    this.internationalStadiumLocation = data.internationalStadiumLocation
      ? { ...data.internationalStadiumLocation }
      : null;
    this.eventRecords = data.eventRecords ? JSON.parse(JSON.stringify(data.eventRecords)) : {};
    this.revision++;
  }
}
