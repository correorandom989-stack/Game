import type { Difficulty, PlayerRole, TeamId } from './types';

// Pitch playable dimensions (meters)
export const PITCH_HALF_L = 42; // X: -42 to +42 (84m long)
export const PITCH_HALF_W = 26; // Z: -26 to +26 (52m wide)
export const ARENA_CORNER_RADIUS = 5.5;

// Goal geometry
export const GOAL_HALF_W = 5.4; // 10.8m wide arcade mouth
export const GOAL_HEIGHT = 3.5; // 3.5m crossbar height
export const GOAL_DEPTH = 2.8; // 2.8m net depth
export const POST_RADIUS = 0.17;

// Ball & Player physical radii
export const BALL_RADIUS = 0.36;
export const PLAYER_RADIUS = 0.72;

// Physics constants
export const FIXED_DT = 1 / 120;
export const GRAVITY = 24.5; // Crisp arcade gravity so lofted shots feel punchy
export const BALL_BOUNCE_RESTITUTION = 0.66;
export const BALL_WALL_RESTITUTION = 0.78;
export const BALL_POST_RESTITUTION = 0.82;
export const BALL_TURF_DRAG = 0.9925; // per 120Hz step when grounded
export const BALL_AIR_DRAG = 0.9975;

// Player movement constants
export const PLAYER_BASE_SPEED = 11.4;
export const PLAYER_SPRINT_MULT = 1.38;
export const GK_BASE_SPEED = 10.2;
export const PLAYER_ACCEL = 42;
export const PLAYER_DRAG = 10.5;
export const TACKLE_SPEED = 20.5;
export const TACKLE_DURATION = 0.30;
export const TACKLE_COOLDOWN = 0.95;
export const DRIBBLE_SPEED = 16.4;
export const DRIBBLE_DURATION = 0.36;
export const DRIBBLE_COOLDOWN = 0.90;
export const BALL_CARRY_OFFSET = PLAYER_RADIUS + BALL_RADIUS + 0.14;

// Team colors
export const HOME_COLORS = {
  primary: 0x1d6ff2, // Vivid Royal Blue
  secondary: 0xffffff,
  shorts: 0x0f274a,
  socks: 0x1d6ff2,
  gkPrimary: 0xf59e0b, // Amber Gold GK
  gkSecondary: 0x1e293b,
};

export const AWAY_COLORS = {
  primary: 0xe11d48, // Crimson Red
  secondary: 0xf8fafc,
  shorts: 0x3f0c1b,
  socks: 0xe11d48,
  gkPrimary: 0x10b981, // Emerald GK
  gkSecondary: 0x064e3b,
};

export interface FormationSlot {
  role: PlayerRole;
  number: number;
  x: number;
  z: number;
}

// Home attacks +X (defends -X). Away mirrors this.
export const HOME_FORMATION: FormationSlot[] = [
  { role: 'GK', number: 1, x: -PITCH_HALF_L + 1.5, z: 0 },
  { role: 'DEF', number: 4, x: -24, z: 0 },
  { role: 'MID_L', number: 8, x: -12, z: -11.5 },
  { role: 'MID_R', number: 10, x: -12, z: 11.5 },
  { role: 'FWD', number: 9, x: -4.2, z: 0 },
];

export function getMirrorSlot(slot: FormationSlot, team: TeamId): { x: number; z: number } {
  if (team === 'HOME') {
    return { x: slot.x, z: slot.z };
  }
  return { x: -slot.x, z: -slot.z };
}

export const DIFFICULTY_TUNING: Record<
  Difficulty,
  {
    speedMult: number;
    reaction: number;
    passAccuracy: number;
    shotAccuracy: number;
    gkReach: number;
    tackleAggression: number;
  }
> = {
  FACIL: {
    speedMult: 0.78,
    reaction: 0.65,
    passAccuracy: 0.72,
    shotAccuracy: 0.68,
    gkReach: 0.78,
    tackleAggression: 0.35,
  },
  NORMAL: {
    speedMult: 0.94,
    reaction: 0.88,
    passAccuracy: 0.88,
    shotAccuracy: 0.84,
    gkReach: 0.94,
    tackleAggression: 0.62,
  },
  DIFICIL: {
    speedMult: 1.06,
    reaction: 1.05,
    passAccuracy: 0.96,
    shotAccuracy: 0.94,
    gkReach: 1.08,
    tackleAggression: 0.85,
  },
};
