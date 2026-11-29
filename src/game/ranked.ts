import {
  createDefaultRoster,
  type ClubTag,
  type KitColors,
  type PlayStyle,
  type SquadMember,
  type TeamRoster,
} from './squad';
import type { Difficulty } from './types';

export type RankTierId =
  | 'AFICIONADO'
  | 'PRO'
  | 'CLASE_MUNDIAL'
  | 'LEGENDARIO'
  | 'CAMPEON_FC';

export interface RankTierDef {
  id: RankTierId;
  name: string;
  minCups: number;
  maxCups: number | null;
  hasDivisions: boolean;
  rewardPm: number;
  difficulty: Difficulty;
  rivalBaseOvr: number;
  accentColor: string;
  badgeBg: string;
  subtitle: string;
}

export interface RankInfo {
  tier: RankTierDef;
  division: 'III' | 'II' | 'I' | 'ÉLITE';
  fullLabel: string;
  cups: number;
  tierMinCups: number;
  nextGoalCups: number | null;
  progressPct: number;
  cupsToNext: number;
}

export interface RankedOpponent {
  id: string;
  name: string;
  shortName: string;
  kit: KitColors;
  overall: number;
  cups: number;
  rankLabel: string;
  difficulty: Difficulty;
}

export interface RankedMatchRecord {
  id: string;
  timestamp: number;
  rivalName: string;
  rivalOverall: number;
  userGoals: number;
  rivalGoals: number;
  cupDelta: number;
  cupsAfter: number;
  rankLabelAfter: string;
}

export interface RankedState {
  season: number;
  cups: number;
  peakCups: number;
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  goalsFor: number;
  goalsAgainst: number;
  claimedTierRewards: RankTierId[];
  history: RankedMatchRecord[];
}

export interface DivisionLadderEntry {
  id: string;
  name: string;
  overall: number;
  cups: number;
  rankLabel: string;
  isUser: boolean;
  kit: KitColors;
}

export const RANK_TIERS: RankTierDef[] = [
  {
    id: 'AFICIONADO',
    name: 'Aficionado',
    minCups: 0,
    maxCups: 399,
    hasDivisions: true,
    rewardPm: 0,
    difficulty: 'FACIL',
    rivalBaseOvr: 80,
    accentColor: '#d97706',
    badgeBg: '#451a03',
    subtitle: 'Primeros pasos en Division Rivals',
  },
  {
    id: 'PRO',
    name: 'Pro',
    minCups: 400,
    maxCups: 899,
    hasDivisions: true,
    rewardPm: 180,
    difficulty: 'NORMAL',
    rivalBaseOvr: 83,
    accentColor: '#38bdf8',
    badgeBg: '#0c4a6e',
    subtitle: 'Ritmo competitivo y rivales tácticos',
  },
  {
    id: 'CLASE_MUNDIAL',
    name: 'Clase Mundial',
    minCups: 900,
    maxCups: 1499,
    hasDivisions: true,
    rewardPm: 320,
    difficulty: 'NORMAL',
    rivalBaseOvr: 86,
    accentColor: '#10b981',
    badgeBg: '#064e3b',
    subtitle: 'Alta exigencia y presión constante',
  },
  {
    id: 'LEGENDARIO',
    name: 'Legendario',
    minCups: 1500,
    maxCups: 2199,
    hasDivisions: true,
    rewardPm: 520,
    difficulty: 'DIFICIL',
    rivalBaseOvr: 89,
    accentColor: '#f43f5e',
    badgeBg: '#4c0519',
    subtitle: 'Solo clubes de élite superan esta zona',
  },
  {
    id: 'CAMPEON_FC',
    name: 'Campeón FC',
    minCups: 2200,
    maxCups: null,
    hasDivisions: false,
    rewardPm: 900,
    difficulty: 'DIFICIL',
    rivalBaseOvr: 92,
    accentColor: '#facc15',
    badgeBg: '#422006',
    subtitle: 'Cima mundial · Prestigio máximo',
  },
];

const RANKED_STORAGE_KEY = 'estadio_pro_ranked_v1';

const RANKED_CLUB_POOL: Array<{
  id: string;
  name: string;
  shortName: string;
  kit: KitColors;
  minTierIdx: number;
  players: string[];
}> = [
  {
    id: 'RK_VERTICE',
    name: 'Atlético Vértice',
    shortName: 'AVE',
    kit: { primary: '#0284c7', secondary: '#f8fafc' },
    minTierIdx: 0,
    players: ['Santi', 'Rafa', 'Javi', 'Iker', 'Toni', 'Pol', 'Ale', 'Fran', 'Biel'],
  },
  {
    id: 'RK_METROPOLI',
    name: 'Sporting Metrópoli',
    shortName: 'SME',
    kit: { primary: '#16a34a', secondary: '#fef08a' },
    minTierIdx: 0,
    players: ['Dani', 'Kike', 'Óscar', 'Gabi', 'Pau', 'Joel', 'Hugo', 'Nacho', 'Unai'],
  },
  {
    id: 'RK_RAYO',
    name: 'Rayo Dorado FC',
    shortName: 'RDF',
    kit: { primary: '#ca8a04', secondary: '#0f172a' },
    minTierIdx: 1,
    players: ['Fede', 'Mateo', 'Rubén', 'Brais', 'Yago', 'Izan', 'Aitor', 'Eric', 'Mikel'],
  },
  {
    id: 'RK_IMPERIO',
    name: 'Real Imperio',
    shortName: 'RIM',
    kit: { primary: '#7c3aed', secondary: '#f8fafc' },
    minTierIdx: 1,
    players: ['César', 'Vidal', 'Saúl', 'Rodri', 'Dante', 'Koke', 'Xavi', 'Iago', 'Lucho'],
  },
  {
    id: 'RK_GALACTICA',
    name: 'Furia Galáctica',
    shortName: 'FGA',
    kit: { primary: '#e11d48', secondary: '#f8fafc' },
    minTierIdx: 2,
    players: ['Tiago', 'Vítor', 'Ramos', 'Nuno', 'Beto', 'Diogo', 'Fábio', 'André', 'Rui'],
  },
  {
    id: 'RK_APEX',
    name: 'Apex Legendarios',
    shortName: 'APX',
    kit: { primary: '#dc2626', secondary: '#fde047' },
    minTierIdx: 3,
    players: ['Kylian', 'Vini', 'Jude', 'Lamine', 'Pedri', 'Theo', 'Saliba', 'Cortés', 'Koundé'],
  },
  {
    id: 'RK_ELITE_FC',
    name: 'Élite Mundial FC',
    shortName: 'EFC',
    kit: { primary: '#0f172a', secondary: '#facc15' },
    minTierIdx: 3,
    players: ['Zidane', 'R9', 'Maldini', 'Xabi', 'Iniesta', 'Cafú', 'Gullit', 'Casillas', 'Puyol'],
  },
];

export function createInitialRankedState(): RankedState {
  return {
    season: 1,
    cups: 120,
    peakCups: 120,
    wins: 0,
    losses: 0,
    streak: 0,
    bestStreak: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    claimedTierRewards: ['AFICIONADO'],
    history: [],
  };
}

export function loadRankedState(): RankedState {
  const fallback = createInitialRankedState();
  try {
    const raw = window.localStorage.getItem(RANKED_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<RankedState>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    const cups = Math.max(0, Number(parsed.cups) || 0);
    return {
      season: Math.max(1, Number(parsed.season) || 1),
      cups,
      peakCups: Math.max(cups, Number(parsed.peakCups) || cups),
      wins: Math.max(0, Number(parsed.wins) || 0),
      losses: Math.max(0, Number(parsed.losses) || 0),
      streak: Math.max(0, Number(parsed.streak) || 0),
      bestStreak: Math.max(0, Number(parsed.bestStreak) || 0),
      goalsFor: Math.max(0, Number(parsed.goalsFor) || 0),
      goalsAgainst: Math.max(0, Number(parsed.goalsAgainst) || 0),
      claimedTierRewards: Array.isArray(parsed.claimedTierRewards)
        ? parsed.claimedTierRewards
        : ['AFICIONADO'],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, 12) : [],
    };
  } catch {
    return fallback;
  }
}

export function saveRankedState(state: RankedState): void {
  try {
    window.localStorage.setItem(RANKED_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage restrictions
  }
}

export function getRankInfo(cupsInput: number): RankInfo {
  const cups = Math.max(0, Math.round(cupsInput));
  const tier =
    RANK_TIERS.find((t) => cups >= t.minCups && (t.maxCups === null || cups <= t.maxCups)) ??
    RANK_TIERS[RANK_TIERS.length - 1];

  if (!tier.hasDivisions || tier.maxCups === null) {
    return {
      tier,
      division: 'ÉLITE',
      fullLabel: tier.name,
      cups,
      tierMinCups: tier.minCups,
      nextGoalCups: null,
      progressPct: 100,
      cupsToNext: 0,
    };
  }

  const span = tier.maxCups + 1 - tier.minCups;
  const third = Math.floor(span / 3);
  const rel = cups - tier.minCups;

  let division: 'III' | 'II' | 'I' = 'III';
  let divStart = tier.minCups;
  let divEnd = tier.minCups + third;

  if (rel >= third * 2) {
    division = 'I';
    divStart = tier.minCups + third * 2;
    divEnd = tier.maxCups + 1;
  } else if (rel >= third) {
    division = 'II';
    divStart = tier.minCups + third;
    divEnd = tier.minCups + third * 2;
  }

  const progressPct = Math.max(
    0,
    Math.min(100, Math.round(((cups - divStart) / Math.max(1, divEnd - divStart)) * 100)),
  );

  return {
    tier,
    division,
    fullLabel: `${tier.name} ${division}`,
    cups,
    tierMinCups: tier.minCups,
    nextGoalCups: divEnd,
    progressPct,
    cupsToNext: Math.max(0, divEnd - cups),
  };
}

export function generateRankedOpponent(
  cups: number,
  homeRoster: TeamRoster,
  seedOffset = 0,
): RankedOpponent {
  const rank = getRankInfo(cups);
  const tierIdx = RANK_TIERS.findIndex((t) => t.id === rank.tier.id);
  const eligible = RANKED_CLUB_POOL.filter((c) => c.minTierIdx <= tierIdx);
  const pickIdx = (Math.floor(cups / 35) + seedOffset) % eligible.length;
  const chosen = eligible[Math.max(0, pickIdx)] ?? RANKED_CLUB_POOL[0];

  const userAvg =
    homeRoster.starters.reduce((sum, s) => sum + s.rating, 0) /
    Math.max(1, homeRoster.starters.length);
  const rivalCups = Math.max(40, cups + ((seedOffset % 3) - 1) * 35);
  const rivalRank = getRankInfo(rivalCups);
  const overall = Math.max(
    78,
    Math.min(95, Math.round(rank.tier.rivalBaseOvr * 0.65 + userAvg * 0.35)),
  );

  // Aficionado III/II -> FACIL, Aficionado I..Clase Mundial -> NORMAL, Legendario+ -> DIFICIL
  const difficulty: Difficulty =
    rank.tier.id === 'AFICIONADO' && rank.division !== 'I'
      ? 'FACIL'
      : rank.tier.id === 'LEGENDARIO' || rank.tier.id === 'CAMPEON_FC'
        ? 'DIFICIL'
        : rank.tier.id === 'CLASE_MUNDIAL' && rank.division === 'I'
          ? 'DIFICIL'
          : 'NORMAL';

  return {
    id: chosen.id,
    name: chosen.name,
    shortName: chosen.shortName,
    kit: chosen.kit,
    overall,
    cups: rivalCups,
    rankLabel: rivalRank.fullLabel,
    difficulty,
  };
}

export function buildRankedRivalRoster(opponent: RankedOpponent): TeamRoster {
  const base = createDefaultRoster('AWAY');
  const poolEntry = RANKED_CLUB_POOL.find((c) => c.id === opponent.id) ?? RANKED_CLUB_POOL[0];
  const delta = Math.max(-4, Math.min(10, opponent.overall - 84));
  const styles: PlayStyle[] = ['VELOZ', 'TECNICO', 'CREATIVO', 'FISICO'];
  const clubs: ClubTag[] = ['ESTELAR', 'REAL', 'ATLETICO'];

  const tweak = (m: SquadMember, idx: number): SquadMember => {
    const rating = Math.max(76, Math.min(96, m.rating + delta));
    const paceMult = Math.round((m.paceMult + delta * 0.011) * 1000) / 1000;
    return {
      ...m,
      id: `${opponent.id}_${m.id}`,
      name: poolEntry.players[idx] || m.name,
      rating,
      paceMult,
      style: styles[idx % styles.length],
      clubTag: clubs[idx % clubs.length],
    };
  };

  return {
    teamName: opponent.name,
    primaryColor: opponent.kit.primary,
    secondaryColor: opponent.kit.secondary,
    upgradePoints: 0,
    starters: base.starters.map((m, i) => tweak(m, i)),
    bench: base.bench.map((m, i) => tweak(m, i + 5)),
    subsUsed: 0,
    maxSubs: 4,
  };
}

export function recordRankedMatchResult(
  prev: RankedState,
  opponent: RankedOpponent,
  userGoals: number,
  rivalGoals: number,
): {
  nextState: RankedState;
  cupDelta: number;
  previousRank: RankInfo;
  newRank: RankInfo;
  promoted: boolean;
  demoted: boolean;
  milestonePmReward: number;
  unlockedTierName: string | null;
} {
  const previousRank = getRankInfo(prev.cups);
  const won = userGoals > rivalGoals;
  const gd = Math.abs(userGoals - rivalGoals);
  const tierIdx = RANK_TIERS.findIndex((t) => t.id === previousRank.tier.id);

  let cupDelta: number;
  if (won) {
    const baseGain = 30;
    const marginBonus = Math.min(9, gd * 3);
    const cleanSheet = rivalGoals === 0 ? 4 : 0;
    const streakBonus = Math.min(12, prev.streak * 3);
    cupDelta = baseGain + marginBonus + cleanSheet + streakBonus;
  } else {
    const baseLoss = -(10 + tierIdx * 3);
    const closeBonus = gd <= 1 ? 3 : 0;
    cupDelta = Math.min(-4, baseLoss + closeBonus);
  }

  const nextCups = Math.max(0, prev.cups + cupDelta);
  const actualDelta = nextCups - prev.cups;
  const newRank = getRankInfo(nextCups);

  const prevTierIdx = RANK_TIERS.findIndex((t) => t.id === previousRank.tier.id);
  const newTierIdx = RANK_TIERS.findIndex((t) => t.id === newRank.tier.id);
  const promoted =
    newTierIdx > prevTierIdx ||
    (newTierIdx === prevTierIdx && newRank.fullLabel !== previousRank.fullLabel && actualDelta > 0);
  const demoted =
    newTierIdx < prevTierIdx ||
    (newTierIdx === prevTierIdx && newRank.fullLabel !== previousRank.fullLabel && actualDelta < 0);

  let milestonePmReward = 0;
  let unlockedTierName: string | null = null;
  const claimed = [...prev.claimedTierRewards];

  for (let i = 0; i <= newTierIdx; i++) {
    const t = RANK_TIERS[i];
    if (!claimed.includes(t.id)) {
      claimed.push(t.id);
      milestonePmReward += t.rewardPm;
      unlockedTierName = t.name;
    }
  }

  const nextStreak = won ? prev.streak + 1 : 0;
  const record: RankedMatchRecord = {
    id: `RK_${Date.now()}`,
    timestamp: Date.now(),
    rivalName: opponent.name,
    rivalOverall: opponent.overall,
    userGoals,
    rivalGoals,
    cupDelta: actualDelta,
    cupsAfter: nextCups,
    rankLabelAfter: newRank.fullLabel,
  };

  const nextState: RankedState = {
    ...prev,
    cups: nextCups,
    peakCups: Math.max(prev.peakCups, nextCups),
    wins: prev.wins + (won ? 1 : 0),
    losses: prev.losses + (won ? 0 : 1),
    streak: nextStreak,
    bestStreak: Math.max(prev.bestStreak, nextStreak),
    goalsFor: prev.goalsFor + userGoals,
    goalsAgainst: prev.goalsAgainst + rivalGoals,
    claimedTierRewards: claimed,
    history: [record, ...prev.history].slice(0, 12),
  };

  saveRankedState(nextState);
  return {
    nextState,
    cupDelta: actualDelta,
    previousRank,
    newRank,
    promoted,
    demoted,
    milestonePmReward,
    unlockedTierName,
  };
}

export function buildDivisionLeaderboard(
  cups: number,
  homeRoster: TeamRoster,
): DivisionLadderEntry[] {
  const userOvr = Math.round(
    homeRoster.starters.reduce((sum, s) => sum + s.rating, 0) /
      Math.max(1, homeRoster.starters.length),
  );
  const userEntry: DivisionLadderEntry = {
    id: 'USER',
    name: homeRoster.teamName || 'Mi Club',
    overall: userOvr,
    cups,
    rankLabel: getRankInfo(cups).fullLabel,
    isUser: true,
    kit: {
      primary: homeRoster.primaryColor || '#1d6ff2',
      secondary: homeRoster.secondaryColor || '#ffffff',
    },
  };

  const offsets = [145, 85, 38, -28, -75, -130];
  const entries: DivisionLadderEntry[] = [userEntry];
  for (let i = 0; i < offsets.length; i++) {
    const club = RANKED_CLUB_POOL[i % RANKED_CLUB_POOL.length];
    const clubCups = Math.max(0, cups + offsets[i]);
    const rank = getRankInfo(clubCups);
    entries.push({
      id: club.id,
      name: club.name,
      overall: Math.max(78, Math.min(94, rank.tier.rivalBaseOvr + (i % 2))),
      cups: clubCups,
      rankLabel: rank.fullLabel,
      isUser: false,
      kit: club.kit,
    });
  }

  return entries.sort((a, b) => b.cups - a.cups);
}
