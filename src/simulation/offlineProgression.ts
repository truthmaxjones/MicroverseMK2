/**
 * OPTIONAL OFFLINE PROGRESSION & CATCH-UP REPORT SYSTEM.
 *
 * When enabled in player settings, advances the civilization cleanly while the app is closed
 * using bounded multi-day causal/statistical epochs rather than frame-by-frame ticks:
 * - Honors configurable maximum catch-up duration (default 24h, configurable 1h..168h).
 * - Uses the exact same authoritative speed scale (1x=1, 2x=2, 3x=4, 4x=8, 5x=12 sim yr/real hr).
 * - Accounts for aging, mortality, births, family growth, food/wood/stone production & consumption,
 *   crop harvests, livestock growth, construction projects, knowledge & inventions, economy/trade,
 *   wish cycles (with Manual / Auto / Safeguards modes), annual Grand Civilization Games,
 *   and Legendary UFO Landings — with ZERO duplicate events, wishes, games, or rewards.
 */

export interface OfflineCatchUpReport {
  generatedAtIso: string;
  realElapsedSec: number;
  clampedRealSec: number;
  wasCappedByLimit: boolean;
  simSpeedUsed: number;
  simulatedDaysElapsed: number;
  simulatedYearsElapsed: number;
  startYear: number;
  endYear: number;
  populationStart: number;
  populationEnd: number;
  births: number;
  deaths: number;
  newBuildingsAndProjects: number;
  inventionsAndDiscoveries: number;
  economicSupplyDelta: number;
  wishesGenerated: number;
  wishesAutoGranted: number;
  wishesPendingReview: number;
  gamesSummaries: Array<{
    year: number;
    hostClanName: string;
    championClanName: string;
    championAthleteName: string;
    championPoints: number;
    hadTiebreaker: boolean;
  }>;
  ufoLandings: Array<{
    year: number;
    winnerClanName: string;
    rewardSummary: string;
  }>;
  clanRelationsHighlights: string[];
  majorEvents: string[];
  emergencies: string[];
}

export const OFFLINE_CATCHUP_DURATION_OPTIONS: Array<{ hours: number; label: string }> = [
  { hours: 1, label: '1 hour' },
  { hours: 6, label: '6 hours' },
  { hours: 12, label: '12 hours' },
  { hours: 24, label: '24 hours' },
  { hours: 72, label: '3 days' },
  { hours: 168, label: '7 days' },
];
