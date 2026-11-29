import type { PlayerRole, TeamId } from './types';

export type CardRarity = 'BRONCE' | 'PLATA' | 'ORO' | 'ICONO';
export type PlayStyle = 'FISICO' | 'TECNICO' | 'VELOZ' | 'CREATIVO';
export type ClubTag = 'REAL' | 'ATLETICO' | 'ESTELAR';

export interface SquadMember {
  id: string;
  name: string;
  number: number;
  role: PlayerRole;
  positionLabel: string;
  rating: number;
  paceMult: number;
  rarity?: CardRarity;
  level?: number;
  style?: PlayStyle;
  clubTag?: ClubTag;
}

export interface TeamRoster {
  teamName: string;
  primaryColor?: string;
  secondaryColor?: string;
  upgradePoints?: number;
  starters: SquadMember[]; // always 5 in formation order: GK, DEF, MID_L, MID_R, FWD
  bench: SquadMember[]; // 4 substitutes
  subsUsed: number;
  maxSubs: number;
}

export interface KitColors {
  primary: string;
  secondary: string;
}

export interface ChemistryReport {
  score: number; // 0..100
  paceMult: number;
  passMult: number;
  label: string;
  slotMatches: boolean[];
  linkCount: number;
}

export const DEFAULT_TEAM_KIT_COLORS: Record<TeamId, KitColors> = {
  HOME: { primary: '#1d6ff2', secondary: '#ffffff' },
  AWAY: { primary: '#e11d48', secondary: '#f8fafc' },
};

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeHexColor(value: string | undefined, fallback: string): string {
  if (typeof value === 'string' && HEX_COLOR_RE.test(value.trim())) {
    return value.trim().toLowerCase();
  }
  return fallback;
}

export function getTeamKitColors(roster: TeamRoster | undefined, team: TeamId): KitColors {
  const defaults = DEFAULT_TEAM_KIT_COLORS[team];
  return {
    primary: sanitizeHexColor(roster?.primaryColor, defaults.primary),
    secondary: sanitizeHexColor(roster?.secondaryColor, defaults.secondary),
  };
}

export function getContrastTextColor(hex: string): '#0f172a' | '#ffffff' {
  const clean = sanitizeHexColor(hex, '#1d6ff2').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0f172a' : '#ffffff';
}

export function getMemberRarity(member: SquadMember): CardRarity {
  if (member.rarity) return member.rarity;
  if (member.rating >= 88) return 'ICONO';
  if (member.rating >= 84) return 'ORO';
  if (member.rating >= 80) return 'PLATA';
  return 'BRONCE';
}

export function getMemberLevel(member: SquadMember): number {
  return Math.max(1, Math.min(5, member.level ?? 1));
}

export function getMemberUpgradeCost(member: SquadMember): number {
  const level = getMemberLevel(member);
  return 100 + (level - 1) * 75;
}

export const STYLE_LABELS: Record<PlayStyle, string> = {
  FISICO: 'Físico',
  TECNICO: 'Técnico',
  VELOZ: 'Veloz',
  CREATIVO: 'Creativo',
};

export const CLUB_LABELS: Record<ClubTag, string> = {
  REAL: 'Real',
  ATLETICO: 'Atlético',
  ESTELAR: 'Estelar',
};

export const ROLE_LABELS: Record<PlayerRole, string> = {
  GK: 'POR',
  DEF: 'DEF',
  MID_L: 'MI',
  MID_R: 'MD',
  FWD: 'DEL',
};

const DEFAULT_HOME_STARTERS: SquadMember[] = [
  { id: 'H_1', name: 'Marcos', number: 1, role: 'GK', positionLabel: 'POR', rating: 84, paceMult: 1.0, rarity: 'ORO', level: 1, style: 'FISICO', clubTag: 'REAL' },
  { id: 'H_4', name: 'Darío', number: 4, role: 'DEF', positionLabel: 'DEF', rating: 82, paceMult: 0.98, rarity: 'PLATA', level: 1, style: 'FISICO', clubTag: 'REAL' },
  { id: 'H_8', name: 'Mateo', number: 8, role: 'MID_L', positionLabel: 'MI', rating: 85, paceMult: 1.03, rarity: 'ORO', level: 1, style: 'CREATIVO', clubTag: 'ESTELAR' },
  { id: 'H_10', name: 'Lucas', number: 10, role: 'MID_R', positionLabel: 'MD', rating: 86, paceMult: 1.04, rarity: 'ORO', level: 1, style: 'TECNICO', clubTag: 'REAL' },
  { id: 'H_9', name: 'Álvaro', number: 9, role: 'FWD', positionLabel: 'DEL', rating: 87, paceMult: 1.06, rarity: 'ORO', level: 1, style: 'VELOZ', clubTag: 'ESTELAR' },
];

const DEFAULT_HOME_BENCH: SquadMember[] = [
  { id: 'H_12', name: 'Hugo', number: 12, role: 'GK', positionLabel: 'POR', rating: 80, paceMult: 0.99, rarity: 'PLATA', level: 1, style: 'TECNICO', clubTag: 'ATLETICO' },
  { id: 'H_7', name: 'Nico', number: 7, role: 'MID_L', positionLabel: 'EXT', rating: 84, paceMult: 1.08, rarity: 'ORO', level: 1, style: 'VELOZ', clubTag: 'REAL' },
  { id: 'H_11', name: 'Adrián', number: 11, role: 'FWD', positionLabel: 'DEL', rating: 85, paceMult: 1.07, rarity: 'ORO', level: 1, style: 'TECNICO', clubTag: 'ATLETICO' },
  { id: 'H_20', name: 'Sergio', number: 20, role: 'DEF', positionLabel: 'DEF', rating: 81, paceMult: 1.01, rarity: 'PLATA', level: 1, style: 'FISICO', clubTag: 'ESTELAR' },
];

const DEFAULT_AWAY_STARTERS: SquadMember[] = [
  { id: 'A_1', name: 'Diego', number: 1, role: 'GK', positionLabel: 'POR', rating: 84, paceMult: 1.0, rarity: 'ORO', level: 1, style: 'FISICO', clubTag: 'ATLETICO' },
  { id: 'A_4', name: 'Bruno', number: 4, role: 'DEF', positionLabel: 'DEF', rating: 82, paceMult: 0.98, rarity: 'PLATA', level: 1, style: 'FISICO', clubTag: 'ATLETICO' },
  { id: 'A_8', name: 'Enzo', number: 8, role: 'MID_L', positionLabel: 'MI', rating: 85, paceMult: 1.03, rarity: 'ORO', level: 1, style: 'CREATIVO', clubTag: 'ESTELAR' },
  { id: 'A_10', name: 'Thiago', number: 10, role: 'MID_R', positionLabel: 'MD', rating: 86, paceMult: 1.04, rarity: 'ORO', level: 1, style: 'TECNICO', clubTag: 'ATLETICO' },
  { id: 'A_9', name: 'Gael', number: 9, role: 'FWD', positionLabel: 'DEL', rating: 87, paceMult: 1.06, rarity: 'ORO', level: 1, style: 'VELOZ', clubTag: 'ESTELAR' },
];

const DEFAULT_AWAY_BENCH: SquadMember[] = [
  { id: 'A_12', name: 'Iván', number: 12, role: 'GK', positionLabel: 'POR', rating: 80, paceMult: 0.99, rarity: 'PLATA', level: 1, style: 'TECNICO', clubTag: 'REAL' },
  { id: 'A_7', name: 'Leo', number: 7, role: 'MID_R', positionLabel: 'EXT', rating: 84, paceMult: 1.08, rarity: 'ORO', level: 1, style: 'VELOZ', clubTag: 'ATLETICO' },
  { id: 'A_11', name: 'Sami', number: 11, role: 'FWD', positionLabel: 'DEL', rating: 85, paceMult: 1.07, rarity: 'ORO', level: 1, style: 'CREATIVO', clubTag: 'REAL' },
  { id: 'A_20', name: 'Raúl', number: 20, role: 'DEF', positionLabel: 'DEF', rating: 81, paceMult: 1.01, rarity: 'PLATA', level: 1, style: 'FISICO', clubTag: 'ESTELAR' },
];

export function createDefaultRoster(team: TeamId): TeamRoster {
  const starters = (team === 'HOME' ? DEFAULT_HOME_STARTERS : DEFAULT_AWAY_STARTERS).map((m) => ({ ...m }));
  const bench = (team === 'HOME' ? DEFAULT_HOME_BENCH : DEFAULT_AWAY_BENCH).map((m) => ({ ...m }));
  const defaults = DEFAULT_TEAM_KIT_COLORS[team];
  return {
    teamName: team === 'HOME' ? 'Equipo Azul' : 'Equipo Rojo',
    primaryColor: defaults.primary,
    secondaryColor: defaults.secondary,
    upgradePoints: 450,
    starters,
    bench,
    subsUsed: 0,
    maxSubs: 4,
  };
}

export function cloneRoster(roster: TeamRoster): TeamRoster {
  return {
    teamName: roster.teamName,
    primaryColor: typeof roster.primaryColor === 'string' && HEX_COLOR_RE.test(roster.primaryColor.trim())
      ? roster.primaryColor.trim().toLowerCase()
      : undefined,
    secondaryColor: typeof roster.secondaryColor === 'string' && HEX_COLOR_RE.test(roster.secondaryColor.trim())
      ? roster.secondaryColor.trim().toLowerCase()
      : undefined,
    upgradePoints: typeof roster.upgradePoints === 'number' ? Math.max(0, Math.round(roster.upgradePoints)) : 450,
    starters: roster.starters.map((m) => ({ ...m })),
    bench: roster.bench.map((m) => ({ ...m })),
    subsUsed: roster.subsUsed,
    maxSubs: roster.maxSubs,
  };
}

const ROSTER_STORAGE_KEYS: Record<TeamId, string> = {
  HOME: 'estadio_pro_home_roster_v1',
  AWAY: 'estadio_pro_away_roster_v1',
};

export function loadSavedRoster(team: TeamId): TeamRoster {
  const fallback = createDefaultRoster(team);
  try {
    const raw = window.localStorage.getItem(ROSTER_STORAGE_KEYS[team]);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<TeamRoster>;
    if (
      !parsed ||
      !Array.isArray(parsed.starters) ||
      parsed.starters.length !== 5 ||
      !Array.isArray(parsed.bench)
    ) {
      return fallback;
    }
    return cloneRoster({
      teamName: typeof parsed.teamName === 'string' && parsed.teamName.trim() ? parsed.teamName.trim().slice(0, 20) : fallback.teamName,
      primaryColor: parsed.primaryColor,
      secondaryColor: parsed.secondaryColor,
      upgradePoints: typeof parsed.upgradePoints === 'number' ? parsed.upgradePoints : fallback.upgradePoints,
      starters: parsed.starters,
      bench: parsed.bench.length > 0 ? parsed.bench : fallback.bench,
      subsUsed: 0,
      maxSubs: typeof parsed.maxSubs === 'number' ? parsed.maxSubs : 4,
    });
  } catch {
    return fallback;
  }
}

export function saveLocalRoster(team: TeamId, roster: TeamRoster): void {
  try {
    window.localStorage.setItem(ROSTER_STORAGE_KEYS[team], JSON.stringify(cloneRoster(roster)));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function upgradeMemberInRoster(roster: TeamRoster, memberId: string): TeamRoster | null {
  const next = cloneRoster(roster);
  const points = next.upgradePoints ?? 450;
  const target =
    next.starters.find((m) => m.id === memberId) ?? next.bench.find((m) => m.id === memberId);
  if (!target) return null;

  const level = getMemberLevel(target);
  if (level >= 5) return null;

  const cost = getMemberUpgradeCost(target);
  if (points < cost) return null;

  next.upgradePoints = points - cost;
  target.level = level + 1;
  target.rating = Math.min(99, target.rating + 2);
  target.paceMult = Math.round((target.paceMult + 0.025) * 1000) / 1000;
  if (target.rating >= 88) target.rarity = 'ICONO';
  else if (target.rating >= 84) target.rarity = 'ORO';
  else if (target.rating >= 80) target.rarity = 'PLATA';
  else target.rarity = 'BRONCE';

  return next;
}

const EXPECTED_SLOT_ROLES: PlayerRole[] = ['GK', 'DEF', 'MID_L', 'MID_R', 'FWD'];
const FORMATION_LINKS: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [1, 3],
  [2, 3],
  [2, 4],
  [3, 4],
];

function isComplementaryStyle(a: PlayStyle | undefined, b: PlayStyle | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  return (
    (a === 'CREATIVO' && (b === 'VELOZ' || b === 'TECNICO')) ||
    (b === 'CREATIVO' && (a === 'VELOZ' || a === 'TECNICO')) ||
    (a === 'FISICO' && (b === 'TECNICO' || b === 'CREATIVO')) ||
    (b === 'FISICO' && (a === 'TECNICO' || a === 'CREATIVO'))
  );
}

export function computeTeamChemistry(roster: TeamRoster): ChemistryReport {
  const slotMatches: boolean[] = [];
  let score = 10; // Base tactical understanding

  for (let i = 0; i < 5; i++) {
    const m = roster.starters[i];
    if (!m) {
      slotMatches.push(false);
      continue;
    }
    const expected = EXPECTED_SLOT_ROLES[i];
    const isMidPair =
      (expected === 'MID_L' || expected === 'MID_R') &&
      (m.positionLabel === 'MI' || m.positionLabel === 'MD' || m.positionLabel === 'EXT');
    const natural =
      (expected === 'GK' && m.positionLabel === 'POR') ||
      (expected === 'DEF' && m.positionLabel === 'DEF') ||
      isMidPair ||
      (expected === 'FWD' && m.positionLabel === 'DEL');
    slotMatches.push(natural);
    score += natural ? 11 : 4;
  }

  let linkCount = 0;
  for (let i = 0; i < FORMATION_LINKS.length; i++) {
    const [aIdx, bIdx] = FORMATION_LINKS[i];
    const a = roster.starters[aIdx];
    const b = roster.starters[bIdx];
    if (!a || !b) continue;
    const sameClub = a.clubTag && b.clubTag && a.clubTag === b.clubTag;
    const compStyle = isComplementaryStyle(a.style, b.style);
    if (sameClub || compStyle) {
      linkCount += 1;
      score += sameClub && compStyle ? 6 : 4;
    }
  }

  // Upgrade level & leadership synergy
  const avgLevel =
    roster.starters.reduce((sum, m) => sum + getMemberLevel(m), 0) /
    Math.max(1, roster.starters.length);
  score += Math.round((avgLevel - 1) * 4);

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const paceMult = 0.96 + (clamped / 100) * 0.08; // 0.96 .. 1.04
  const passMult = 0.94 + (clamped / 100) * 0.12; // 0.94 .. 1.06
  const label = clamped >= 85 ? 'Química Máxima' : clamped >= 65 ? 'Sólida' : 'En Desarrollo';

  return {
    score: clamped,
    paceMult,
    passMult,
    label,
    slotMatches,
    linkCount,
  };
}

export function applySubstitutionToRoster(
  roster: TeamRoster,
  starterId: string,
  benchId: string,
  countAsMatchSub: boolean,
): { next: TeamRoster; incoming: SquadMember; outgoing: SquadMember } | null {
  if (countAsMatchSub && roster.subsUsed >= roster.maxSubs) return null;

  const sIdx = roster.starters.findIndex((m) => m.id === starterId);
  const bIdx = roster.bench.findIndex((m) => m.id === benchId);
  if (sIdx < 0 || bIdx < 0) return null;

  const next = cloneRoster(roster);
  const outgoing = next.starters[sIdx];
  const incoming = next.bench[bIdx];

  // Incoming takes the pitch tactical role slot; outgoing preserves its preferred label
  const slotRole = outgoing.role;
  const incomingForPitch: SquadMember = {
    ...incoming,
    role: slotRole,
    positionLabel: slotRole === 'GK' ? 'POR' : incoming.positionLabel,
  };
  const outgoingToBench: SquadMember = {
    ...outgoing,
    positionLabel: ROLE_LABELS[outgoing.role],
  };

  next.starters[sIdx] = incomingForPitch;
  next.bench[bIdx] = outgoingToBench;
  if (countAsMatchSub) {
    next.subsUsed += 1;
  }

  return { next, incoming: incomingForPitch, outgoing: outgoingToBench };
}
