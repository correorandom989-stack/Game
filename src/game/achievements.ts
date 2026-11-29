export type AchievementTier = 'BRONCE' | 'PLATA' | 'ORO' | 'ELITE';
export type AchievementCategory = 'PARTIDOS' | 'GOLES' | 'CLUB';

export type AchievementId =
  | 'first_goal'
  | 'hat_trick'
  | 'clean_sheet'
  | 'first_win'
  | 'veteran_winner'
  | 'sniper_10'
  | 'hard_win'
  | 'keeper_wall'
  | 'tiki_taka'
  | 'team_chemist'
  | 'card_collector'
  | 'replay_director';

export interface AchievementDef {
  id: AchievementId;
  title: string;
  description: string;
  category: AchievementCategory;
  tier: AchievementTier;
  target: number;
  rewardPm: number;
}

export interface AchievementStats {
  totalGoals: number;
  totalWins: number;
  totalSaves: number;
  bestChemistry: number;
  maxCardLevel: number;
  cleanSheets: number;
  hatTricks: number;
  hardWins: number;
  tikiTakaMatches: number;
  replaysWatched: number;
}

export interface AchievementProgressState {
  stats: AchievementStats;
  unlockedAt: Partial<Record<AchievementId, number>>;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_goal',
    title: 'Primer Gol',
    description: 'Marca tu primer gol en un partido oficial.',
    category: 'GOLES',
    tier: 'BRONCE',
    target: 1,
    rewardPm: 100,
  },
  {
    id: 'first_win',
    title: 'Victoria Inaugural',
    description: 'Consigue tu primera victoria en tiempo reglamentario o gol de oro.',
    category: 'PARTIDOS',
    tier: 'BRONCE',
    target: 1,
    rewardPm: 120,
  },
  {
    id: 'clean_sheet',
    title: 'Portería a cero',
    description: 'Completa un partido entero sin encajar ni un solo gol.',
    category: 'PARTIDOS',
    tier: 'PLATA',
    target: 1,
    rewardPm: 180,
  },
  {
    id: 'hat_trick',
    title: 'Triplete Estelar',
    description: 'Anota 3 o más goles con tu equipo en un mismo partido.',
    category: 'GOLES',
    tier: 'ORO',
    target: 1,
    rewardPm: 250,
  },
  {
    id: 'keeper_wall',
    title: 'Guante de Oro',
    description: 'Acumula 5 paradas decisivas de tu portero.',
    category: 'PARTIDOS',
    tier: 'PLATA',
    target: 5,
    rewardPm: 160,
  },
  {
    id: 'tiki_taka',
    title: 'Maestro del Pase',
    description: 'Completa 15+ pases y supera el 55% de posesión en un partido.',
    category: 'GOLES',
    tier: 'PLATA',
    target: 1,
    rewardPm: 150,
  },
  {
    id: 'sniper_10',
    title: 'Pichichi del Estadio',
    description: 'Alcanza los 10 goles acumulados entre todos tus partidos.',
    category: 'GOLES',
    tier: 'ORO',
    target: 10,
    rewardPm: 300,
  },
  {
    id: 'veteran_winner',
    title: 'Campeón de Liga',
    description: 'Acumula 5 victorias en partidos oficiales.',
    category: 'PARTIDOS',
    tier: 'ELITE',
    target: 5,
    rewardPm: 400,
  },
  {
    id: 'hard_win',
    title: 'Conquistador Élite',
    description: 'Derrota a la IA en dificultad Difícil.',
    category: 'PARTIDOS',
    tier: 'ELITE',
    target: 1,
    rewardPm: 350,
  },
  {
    id: 'team_chemist',
    title: 'Química Perfecta',
    description: 'Alcanza 85 o más puntos de química con tu quinteto titular.',
    category: 'CLUB',
    tier: 'PLATA',
    target: 85,
    rewardPm: 150,
  },
  {
    id: 'card_collector',
    title: 'Entrenador de Élite',
    description: 'Mejora cualquier carta de jugador hasta el nivel 3 o superior.',
    category: 'CLUB',
    tier: 'ORO',
    target: 3,
    rewardPm: 220,
  },
  {
    id: 'replay_director',
    title: 'Director de Cine',
    description: 'Reproduce o comparte una repetición 3D destacada.',
    category: 'CLUB',
    tier: 'BRONCE',
    target: 1,
    rewardPm: 100,
  },
];

const STORAGE_KEY = 'estadio_pro_achievements_v1';

export function createInitialAchievementState(): AchievementProgressState {
  return {
    stats: {
      totalGoals: 0,
      totalWins: 0,
      totalSaves: 0,
      bestChemistry: 0,
      maxCardLevel: 1,
      cleanSheets: 0,
      hatTricks: 0,
      hardWins: 0,
      tikiTakaMatches: 0,
      replaysWatched: 0,
    },
    unlockedAt: {},
  };
}

export function loadAchievementState(): AchievementProgressState {
  const base = createInitialAchievementState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<AchievementProgressState>;
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      stats: {
        totalGoals: Math.max(0, Number(parsed.stats?.totalGoals) || 0),
        totalWins: Math.max(0, Number(parsed.stats?.totalWins) || 0),
        totalSaves: Math.max(0, Number(parsed.stats?.totalSaves) || 0),
        bestChemistry: Math.max(0, Number(parsed.stats?.bestChemistry) || 0),
        maxCardLevel: Math.max(1, Number(parsed.stats?.maxCardLevel) || 1),
        cleanSheets: Math.max(0, Number(parsed.stats?.cleanSheets) || 0),
        hatTricks: Math.max(0, Number(parsed.stats?.hatTricks) || 0),
        hardWins: Math.max(0, Number(parsed.stats?.hardWins) || 0),
        tikiTakaMatches: Math.max(0, Number(parsed.stats?.tikiTakaMatches) || 0),
        replaysWatched: Math.max(0, Number(parsed.stats?.replaysWatched) || 0),
      },
      unlockedAt:
        parsed.unlockedAt && typeof parsed.unlockedAt === 'object' ? { ...parsed.unlockedAt } : {},
    };
  } catch {
    return base;
  }
}

export function saveAchievementState(state: AchievementProgressState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function getAchievementMetricValue(
  id: AchievementId,
  stats: AchievementStats,
): number {
  switch (id) {
    case 'first_goal':
    case 'sniper_10':
      return stats.totalGoals;
    case 'first_win':
    case 'veteran_winner':
      return stats.totalWins;
    case 'clean_sheet':
      return stats.cleanSheets;
    case 'hat_trick':
      return stats.hatTricks;
    case 'keeper_wall':
      return stats.totalSaves;
    case 'tiki_taka':
      return stats.tikiTakaMatches;
    case 'hard_win':
      return stats.hardWins;
    case 'team_chemist':
      return stats.bestChemistry;
    case 'card_collector':
      return stats.maxCardLevel;
    case 'replay_director':
      return stats.replaysWatched;
  }
}

export function evaluateAchievements(
  prev: AchievementProgressState,
  updater: (stats: AchievementStats) => AchievementStats,
): {
  nextState: AchievementProgressState;
  newlyUnlocked: AchievementDef[];
  totalPmBonus: number;
} {
  const nextStats = updater({ ...prev.stats });
  const nextUnlocked: Partial<Record<AchievementId, number>> = { ...prev.unlockedAt };
  const newlyUnlocked: AchievementDef[] = [];
  let totalPmBonus = 0;
  const now = Date.now();

  for (const def of ACHIEVEMENTS) {
    if (nextUnlocked[def.id]) continue;
    const currentVal = getAchievementMetricValue(def.id, nextStats);
    if (currentVal >= def.target) {
      nextUnlocked[def.id] = now;
      newlyUnlocked.push(def);
      totalPmBonus += def.rewardPm;
    }
  }

  const nextState: AchievementProgressState = {
    stats: nextStats,
    unlockedAt: nextUnlocked,
  };
  saveAchievementState(nextState);

  return { nextState, newlyUnlocked, totalPmBonus };
}
