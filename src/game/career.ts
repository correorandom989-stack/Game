import {
  cloneRoster,
  computeTeamChemistry,
  createDefaultRoster,
  getMemberLevel,
  getTeamKitColors,
  upgradeMemberInRoster,
  type ClubTag,
  type KitColors,
  type PlayStyle,
  type SquadMember,
  type TeamRoster,
} from './squad';
import type { Difficulty } from './types';

export interface CareerClub {
  id: string;
  name: string;
  shortName: string;
  kit: KitColors;
  overall: number;
  difficulty: Difficulty;
  isUser?: boolean;
}

export interface CareerFixture {
  id: string;
  matchday: number; // 1..5
  homeClubId: string;
  awayClubId: string;
  played: boolean;
  homeGoals: number | null;
  awayGoals: number | null;
}

export interface CareerStandingRow {
  clubId: string;
  name: string;
  shortName: string;
  kit: KitColors;
  isUser: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: number;
  points: number;
}

export interface CareerSeasonArchive {
  season: number;
  championClubId: string;
  championName: string;
  userRank: number;
  userPoints: number;
}

export interface CareerState {
  season: number;
  budget: number; // in thousands (€k), e.g. 250 = €250k
  trophies: number;
  careerWins: number;
  careerDraws: number;
  careerLosses: number;
  careerGoalsFor: number;
  careerGoalsAgainst: number;
  currentMatchday: number; // 1..5, or 6 when season finished
  fixtures: CareerFixture[];
  history: CareerSeasonArchive[];
}

export const USER_CLUB_ID = 'USER_CLUB';

export const RIVAL_CLUBS: CareerClub[] = [
  {
    id: 'REAL_NORTE',
    name: 'Real Norte',
    shortName: 'RNO',
    kit: { primary: '#0284c7', secondary: '#f8fafc' },
    overall: 81,
    difficulty: 'FACIL',
  },
  {
    id: 'ATLETICO_SUR',
    name: 'Atlético Sur',
    shortName: 'ATS',
    kit: { primary: '#ea580c', secondary: '#0f172a' },
    overall: 83,
    difficulty: 'NORMAL',
  },
  {
    id: 'DEPORTIVO_COSTA',
    name: 'Deportivo Costa',
    shortName: 'DCO',
    kit: { primary: '#059669', secondary: '#ecfdf5' },
    overall: 84,
    difficulty: 'NORMAL',
  },
  {
    id: 'UNION_CAPITAL',
    name: 'Unión Capital',
    shortName: 'UCA',
    kit: { primary: '#7c3aed', secondary: '#f8fafc' },
    overall: 86,
    difficulty: 'DIFICIL',
  },
  {
    id: 'TITANES_FC',
    name: 'Titanes FC',
    shortName: 'TIT',
    kit: { primary: '#e11d48', secondary: '#fde047' },
    overall: 88,
    difficulty: 'DIFICIL',
  },
];

const RIVAL_SQUAD_NAMES: Record<string, string[]> = {
  REAL_NORTE: ['Iker', 'Vega', 'Sanz', 'Mario', 'Rubén', 'Pau', 'Javi', 'Biel', 'Joel'],
  ATLETICO_SUR: ['César', 'Óscar', 'Gabi', 'Rafa', 'Tono', 'Fede', 'Nacho', 'Ale', 'Kiko'],
  DEPORTIVO_COSTA: ['Brais', 'Yago', 'Nando', 'Lucho', 'Xavi', 'Iago', 'Mikel', 'Pol', 'Uri'],
  UNION_CAPITAL: ['Dante', 'Koke', 'Vidal', 'Álex', 'Saúl', 'Rodri', 'Izan', 'Aitor', 'Eric'],
  TITANES_FC: ['Vítor', 'Ramos', 'Nuno', 'Tiago', 'Beto', 'Diogo', 'Fábio', 'André', 'Rui'],
};

const CAREER_STORAGE_KEY = 'estadio_pro_career_v1';

export function buildCareerClubs(homeRoster: TeamRoster, season: number): CareerClub[] {
  const starterAvg =
    homeRoster.starters.reduce((sum, p) => sum + p.rating, 0) /
    Math.max(1, homeRoster.starters.length);
  const seasonBoost = Math.min(4, Math.max(0, season - 1));
  const userClub: CareerClub = {
    id: USER_CLUB_ID,
    name: homeRoster.teamName || 'Mi Club',
    shortName: (homeRoster.teamName || 'MI').slice(0, 3).toUpperCase(),
    kit: getTeamKitColors(homeRoster, 'HOME'),
    overall: Math.round(starterAvg),
    difficulty: 'NORMAL',
    isUser: true,
  };
  return [
    userClub,
    ...RIVAL_CLUBS.map((c) => ({
      ...c,
      overall: Math.min(93, c.overall + seasonBoost),
    })),
  ];
}

export function buildRivalRoster(club: CareerClub, season: number): TeamRoster {
  const base = createDefaultRoster('AWAY');
  const names = RIVAL_SQUAD_NAMES[club.id] ?? [];
  const delta = Math.max(-3, Math.min(8, club.overall - 84 + Math.min(3, season - 1)));
  const styles: PlayStyle[] = ['FISICO', 'TECNICO', 'VELOZ', 'CREATIVO'];
  const clubs: ClubTag[] = ['REAL', 'ATLETICO', 'ESTELAR'];

  const tweakMember = (m: SquadMember, idx: number): SquadMember => {
    const rating = Math.max(75, Math.min(95, m.rating + delta));
    const paceMult = Math.round((m.paceMult + delta * 0.01) * 1000) / 1000;
    return {
      ...m,
      id: `${club.id}_${m.id}`,
      name: names[idx] || m.name,
      rating,
      paceMult,
      style: styles[(idx + season) % styles.length],
      clubTag: clubs[idx % clubs.length],
    };
  };

  return {
    teamName: club.name,
    primaryColor: club.kit.primary,
    secondaryColor: club.kit.secondary,
    upgradePoints: 0,
    starters: base.starters.map((m, i) => tweakMember(m, i)),
    bench: base.bench.map((m, i) => tweakMember(m, i + 5)),
    subsUsed: 0,
    maxSubs: 4,
  };
}

/**
 * Generates a balanced 5-matchday round-robin schedule for 6 clubs using circle rotation.
 */
export function generateSeasonFixtures(season: number): CareerFixture[] {
  const clubIds = [
    USER_CLUB_ID,
    ...RIVAL_CLUBS.map((c) => c.id),
  ];
  // Rotate starting order slightly each season so pairings feel fresh
  const fixed = clubIds[0];
  const rotating = clubIds.slice(1);
  const offset = (season - 1) % rotating.length;
  const order = [fixed, ...rotating.slice(offset), ...rotating.slice(0, offset)];

  const fixtures: CareerFixture[] = [];
  const n = order.length; // 6
  const rounds = n - 1; // 5
  const arr = [...order];

  for (let r = 0; r < rounds; r++) {
    const matchday = r + 1;
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      const swap = (r + i) % 2 === 1;
      fixtures.push({
        id: `S${season}-J${matchday}-${i}`,
        matchday,
        homeClubId: swap ? b : a,
        awayClubId: swap ? a : b,
        played: false,
        homeGoals: null,
        awayGoals: null,
      });
    }
    // Circle rotation keeping index 0 fixed
    const last = arr.pop()!;
    arr.splice(1, 0, last);
  }

  return fixtures;
}

export function createInitialCareerState(): CareerState {
  return {
    season: 1,
    budget: 240,
    trophies: 0,
    careerWins: 0,
    careerDraws: 0,
    careerLosses: 0,
    careerGoalsFor: 0,
    careerGoalsAgainst: 0,
    currentMatchday: 1,
    fixtures: generateSeasonFixtures(1),
    history: [],
  };
}

export function loadCareerState(): CareerState {
  const fallback = createInitialCareerState();
  try {
    const raw = window.localStorage.getItem(CAREER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<CareerState>;
    if (!parsed || !Array.isArray(parsed.fixtures) || parsed.fixtures.length === 0) {
      return fallback;
    }
    return {
      season: Math.max(1, Number(parsed.season) || 1),
      budget: Math.max(0, Number(parsed.budget) || 0),
      trophies: Math.max(0, Number(parsed.trophies) || 0),
      careerWins: Math.max(0, Number(parsed.careerWins) || 0),
      careerDraws: Math.max(0, Number(parsed.careerDraws) || 0),
      careerLosses: Math.max(0, Number(parsed.careerLosses) || 0),
      careerGoalsFor: Math.max(0, Number(parsed.careerGoalsFor) || 0),
      careerGoalsAgainst: Math.max(0, Number(parsed.careerGoalsAgainst) || 0),
      currentMatchday: Math.max(1, Math.min(6, Number(parsed.currentMatchday) || 1)),
      fixtures: parsed.fixtures,
      history: Array.isArray(parsed.history) ? parsed.history.slice(-10) : [],
    };
  } catch {
    return fallback;
  }
}

export function saveCareerState(state: CareerState): void {
  try {
    window.localStorage.setItem(CAREER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / iframe restrictions
  }
}

export function computeCareerStandings(
  state: CareerState,
  clubs: CareerClub[],
): CareerStandingRow[] {
  const map = new Map<string, CareerStandingRow>();
  for (const club of clubs) {
    map.set(club.id, {
      clubId: club.id,
      name: club.name,
      shortName: club.shortName,
      kit: club.kit,
      isUser: Boolean(club.isUser),
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      ga: 0,
      gd: 0,
      points: 0,
    });
  }

  for (const fx of state.fixtures) {
    if (!fx.played || fx.homeGoals === null || fx.awayGoals === null) continue;
    const home = map.get(fx.homeClubId);
    const away = map.get(fx.awayClubId);
    if (!home || !away) continue;

    home.played += 1;
    away.played += 1;
    home.gf += fx.homeGoals;
    home.ga += fx.awayGoals;
    away.gf += fx.awayGoals;
    away.ga += fx.homeGoals;

    if (fx.homeGoals > fx.awayGoals) {
      home.won += 1;
      home.points += 3;
      away.lost += 1;
    } else if (fx.awayGoals > fx.homeGoals) {
      away.won += 1;
      away.points += 3;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.points += 1;
      away.points += 1;
    }
  }

  const rows = Array.from(map.values()).map((r) => ({
    ...r,
    gd: r.gf - r.ga,
  }));

  rows.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.gd !== a.gd) return b.gd - a.gd;
    if (b.gf !== a.gf) return b.gf - a.gf;
    if (a.isUser !== b.isUser) return a.isUser ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return rows;
}

export function getNextUserFixture(state: CareerState): CareerFixture | null {
  return (
    state.fixtures.find(
      (fx) =>
        !fx.played &&
        (fx.homeClubId === USER_CLUB_ID || fx.awayClubId === USER_CLUB_ID),
    ) ?? null
  );
}

function simulateAiGoals(ratingDiff: number): number {
  const base = 1.25 + ratingDiff * 0.08;
  const roll = Math.random() + Math.random() * 0.8;
  return Math.max(0, Math.min(5, Math.round(base + (roll - 0.9) * 1.45)));
}

export function recordCareerMatchdayResult(
  prevState: CareerState,
  fixtureId: string,
  userGoals: number,
  rivalGoals: number,
  clubs: CareerClub[],
): {
  nextState: CareerState;
  budgetEarned: number;
  seasonCompleted: boolean;
  userRank: number;
  wonTitle: boolean;
} {
  const target = prevState.fixtures.find((f) => f.id === fixtureId);
  if (!target || target.played) {
    const standings = computeCareerStandings(prevState, clubs);
    const rank = Math.max(1, standings.findIndex((r) => r.isUser) + 1);
    return {
      nextState: prevState,
      budgetEarned: 0,
      seasonCompleted: prevState.currentMatchday > 5,
      userRank: rank,
      wonTitle: false,
    };
  }

  const matchday = target.matchday;
  const clubMap = new Map(clubs.map((c) => [c.id, c]));

  const updatedFixtures = prevState.fixtures.map((fx) => {
    if (fx.id === fixtureId) {
      const userIsHome = fx.homeClubId === USER_CLUB_ID;
      return {
        ...fx,
        played: true,
        homeGoals: userIsHome ? userGoals : rivalGoals,
        awayGoals: userIsHome ? rivalGoals : userGoals,
      };
    }
    if (fx.matchday === matchday && !fx.played) {
      const hOvr = clubMap.get(fx.homeClubId)?.overall ?? 84;
      const aOvr = clubMap.get(fx.awayClubId)?.overall ?? 84;
      return {
        ...fx,
        played: true,
        homeGoals: simulateAiGoals(hOvr - aOvr + 0.5),
        awayGoals: simulateAiGoals(aOvr - hOvr),
      };
    }
    return fx;
  });

  const won = userGoals > rivalGoals;
  const drew = userGoals === rivalGoals;
  const cleanSheetBonus = rivalGoals === 0 ? 35 : 0;
  let budgetEarned = 65 + (won ? 95 : drew ? 40 : 0) + userGoals * 15 + cleanSheetBonus;

  const allPlayed = updatedFixtures.every((f) => f.played);
  const draftState: CareerState = {
    ...prevState,
    budget: prevState.budget + budgetEarned,
    careerWins: prevState.careerWins + (won ? 1 : 0),
    careerDraws: prevState.careerDraws + (drew ? 1 : 0),
    careerLosses: prevState.careerLosses + (!won && !drew ? 1 : 0),
    careerGoalsFor: prevState.careerGoalsFor + userGoals,
    careerGoalsAgainst: prevState.careerGoalsAgainst + rivalGoals,
    currentMatchday: allPlayed ? 6 : matchday + 1,
    fixtures: updatedFixtures,
  };

  const standings = computeCareerStandings(draftState, clubs);
  const userRank = Math.max(1, standings.findIndex((r) => r.isUser) + 1);
  let wonTitle = false;

  if (allPlayed) {
    const champion = standings[0];
    wonTitle = Boolean(champion?.isUser);
    const seasonBonus = wonTitle ? 280 : userRank <= 3 ? 130 : 50;
    budgetEarned += seasonBonus;
    draftState.budget += seasonBonus;
    if (wonTitle) {
      draftState.trophies += 1;
    }
    draftState.history = [
      ...draftState.history,
      {
        season: draftState.season,
        championClubId: champion?.clubId ?? USER_CLUB_ID,
        championName: champion?.name ?? 'Campeón',
        userRank,
        userPoints: standings.find((r) => r.isUser)?.points ?? 0,
      },
    ].slice(-10);
  }

  saveCareerState(draftState);
  return {
    nextState: draftState,
    budgetEarned,
    seasonCompleted: allPlayed,
    userRank,
    wonTitle,
  };
}

export function startNextCareerSeason(prev: CareerState): CareerState {
  const nextSeason = prev.season + 1;
  const next: CareerState = {
    ...prev,
    season: nextSeason,
    currentMatchday: 1,
    fixtures: generateSeasonFixtures(nextSeason),
  };
  saveCareerState(next);
  return next;
}

export function resetCareerCampaign(): CareerState {
  const fresh = createInitialCareerState();
  saveCareerState(fresh);
  return fresh;
}

export function upgradeLowestStarterWithCareerBudget(
  roster: TeamRoster,
): { nextRoster: TeamRoster; upgradedName: string; newRating: number } | null {
  const upgradable = [...roster.starters, ...roster.bench].filter(
    (m) => getMemberLevel(m) < 5,
  );
  if (upgradable.length === 0) return null;
  upgradable.sort((a, b) => a.rating - b.rating);
  const chosen = upgradable[0];

  const temp = cloneRoster(roster);
  const savedPoints = temp.upgradePoints ?? 450;
  temp.upgradePoints = 99999;
  const upgraded = upgradeMemberInRoster(temp, chosen.id);
  if (!upgraded) return null;
  upgraded.upgradePoints = savedPoints;
  const updatedMember =
    upgraded.starters.find((m) => m.id === chosen.id) ??
    upgraded.bench.find((m) => m.id === chosen.id);
  return {
    nextRoster: upgraded,
    upgradedName: chosen.name,
    newRating: updatedMember?.rating ?? chosen.rating + 2,
  };
}

export function simulateUserCareerMatchday(
  prevState: CareerState,
  fixture: CareerFixture,
  homeRoster: TeamRoster,
  rivalClub: CareerClub,
): {
  nextState: CareerState;
  userGoals: number;
  rivalGoals: number;
  budgetEarned: number;
  seasonCompleted: boolean;
  userRank: number;
  wonTitle: boolean;
} {
  const clubs = buildCareerClubs(homeRoster, prevState.season);
  const userClub = clubs.find((c) => c.isUser)!;
  const chemBonus = (computeTeamChemistry(homeRoster).score - 70) * 0.04;
  const homeAdv = fixture.homeClubId === USER_CLUB_ID ? 0.5 : -0.35;
  const diff = userClub.overall - rivalClub.overall + chemBonus + homeAdv;
  const userGoals = simulateAiGoals(diff);
  const rivalGoals = simulateAiGoals(-diff);
  const res = recordCareerMatchdayResult(
    prevState,
    fixture.id,
    userGoals,
    rivalGoals,
    clubs,
  );
  return {
    ...res,
    userGoals,
    rivalGoals,
  };
}
