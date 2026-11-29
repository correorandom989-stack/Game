import {
  ARENA_CORNER_RADIUS,
  BALL_AIR_DRAG,
  BALL_BOUNCE_RESTITUTION,
  BALL_CARRY_OFFSET,
  BALL_POST_RESTITUTION,
  BALL_RADIUS,
  BALL_TURF_DRAG,
  BALL_WALL_RESTITUTION,
  DRIBBLE_SPEED,
  GOAL_DEPTH,
  GOAL_HALF_W,
  GOAL_HEIGHT,
  GRAVITY,
  PITCH_HALF_L,
  PITCH_HALF_W,
  PLAYER_DRAG,
  PLAYER_RADIUS,
  POST_RADIUS,
  TACKLE_SPEED,
} from './constants';
import type { BallState, PitchSurface, PlayerState, TeamId } from './types';

export interface PhysicsEvents {
  onGoal: (scoringTeam: TeamId) => void;
  onPostHit: (x: number, y: number, z: number, speed: number) => void;
  onCloseShot?: (shootingTeam: TeamId, shooterId: string | null) => void;
  onDribbleTouch: (player: PlayerState, impactSpeed: number) => void;
  onTackleHit: (x: number, z: number) => void;
  onFoul: (tackler: PlayerState, victim: PlayerState, fromBehind: boolean) => void;
  onKeeperSave: (gk: PlayerState, x: number, y: number, z: number) => void;
  onOutOfBounds?: (
    kind: 'SIDELINE' | 'ENDLINE',
    x: number,
    z: number,
    lastTouchTeam: TeamId | null,
  ) => void;
}

export interface WeatherPhysics {
  wetness: number; // 0 = dry, 1 = soaked wet pitch
  windX: number;
  windZ: number;
  pitchSurface?: PitchSurface;
}

export const SURFACE_PHYSICS: Record<
  PitchSurface,
  {
    bounceMult: number;
    dragDelta: number;
    roughnessBias: number;
  }
> = {
  GRASS: { bounceMult: 1.0, dragDelta: 0, roughnessBias: 0 },
  TURF: { bounceMult: 1.07, dragDelta: 0.0014, roughnessBias: -0.04 },
  STREET: { bounceMult: 1.16, dragDelta: 0.0026, roughnessBias: -0.1 },
};

interface Segment3D {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
}

const GOAL_SEGMENTS: Segment3D[] = [
  // Left Goal (-X)
  { ax: -PITCH_HALF_L, ay: 0, az: -GOAL_HALF_W, bx: -PITCH_HALF_L, by: GOAL_HEIGHT, bz: -GOAL_HALF_W },
  { ax: -PITCH_HALF_L, ay: 0, az: GOAL_HALF_W, bx: -PITCH_HALF_L, by: GOAL_HEIGHT, bz: GOAL_HALF_W },
  { ax: -PITCH_HALF_L, ay: GOAL_HEIGHT, az: -GOAL_HALF_W, bx: -PITCH_HALF_L, by: GOAL_HEIGHT, bz: GOAL_HALF_W },
  // Right Goal (+X)
  { ax: PITCH_HALF_L, ay: 0, az: -GOAL_HALF_W, bx: PITCH_HALF_L, by: GOAL_HEIGHT, bz: -GOAL_HALF_W },
  { ax: PITCH_HALF_L, ay: 0, az: GOAL_HALF_W, bx: PITCH_HALF_L, by: GOAL_HEIGHT, bz: GOAL_HALF_W },
  { ax: PITCH_HALF_L, ay: GOAL_HEIGHT, az: -GOAL_HALF_W, bx: PITCH_HALF_L, by: GOAL_HEIGHT, bz: GOAL_HALF_W },
];

function collideBallWithSegment(ball: BallState, seg: Segment3D): number {
  const abx = seg.bx - seg.ax;
  const aby = seg.by - seg.ay;
  const abz = seg.bz - seg.az;
  const apx = ball.x - seg.ax;
  const apy = ball.y - seg.ay;
  const apz = ball.z - seg.az;

  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t = abLenSq > 1e-6 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / abLenSq)) : 0;

  const cx = seg.ax + abx * t;
  const cy = seg.ay + aby * t;
  const cz = seg.az + abz * t;

  const dx = ball.x - cx;
  const dy = ball.y - cy;
  const dz = ball.z - cz;
  const distSq = dx * dx + dy * dy + dz * dz;
  const minDist = BALL_RADIUS + POST_RADIUS;

  if (distSq < minDist * minDist && distSq > 1e-9) {
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const ny = dy / dist;
    const nz = dz / dist;

    // Push ball outside post/crossbar
    const overlap = minDist - dist;
    ball.x += nx * overlap;
    ball.y += ny * overlap;
    ball.z += nz * overlap;

    const vn = ball.vx * nx + ball.vy * ny + ball.vz * nz;
    if (vn < 0) {
      ball.vx -= (1 + BALL_POST_RESTITUTION) * vn * nx;
      ball.vy -= (1 + BALL_POST_RESTITUTION) * vn * ny;
      ball.vz -= (1 + BALL_POST_RESTITUTION) * vn * nz;
      return Math.abs(vn);
    }
  }
  return 0;
}

function clampEntityToArena(
  entity: { x: number; z: number; vx: number; vz: number },
  radius: number,
  restitution: number,
  allowGoalMouth: boolean,
  entityY = 0,
): {
  nearMiss: 'LEFT_NEAR' | 'RIGHT_NEAR' | null;
  outOfBounds: { kind: 'SIDELINE' | 'ENDLINE'; x: number; z: number } | null;
} {
  const maxX = PITCH_HALF_L - radius;
  const maxZ = PITCH_HALF_W - radius;
  const cornerStartX = PITCH_HALF_L - ARENA_CORNER_RADIUS;
  const cornerStartZ = PITCH_HALF_W - ARENA_CORNER_RADIUS;
  let outOfBounds: { kind: 'SIDELINE' | 'ENDLINE'; x: number; z: number } | null = null;

  // Check rounded corners first
  if (Math.abs(entity.x) > cornerStartX && Math.abs(entity.z) > cornerStartZ) {
    const sx = entity.x >= 0 ? 1 : -1;
    const sz = entity.z >= 0 ? 1 : -1;
    const cx = sx * cornerStartX;
    const cz = sz * cornerStartZ;
    const dx = entity.x - cx;
    const dz = entity.z - cz;
    const maxR = ARENA_CORNER_RADIUS - radius;
    const distSq = dx * dx + dz * dz;
    if (distSq > maxR * maxR && distSq > 1e-8) {
      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      if (allowGoalMouth) {
        outOfBounds = {
          kind: Math.abs(nx) >= Math.abs(nz) ? 'ENDLINE' : 'SIDELINE',
          x: entity.x,
          z: entity.z,
        };
      }
      entity.x = cx + nx * maxR;
      entity.z = cz + nz * maxR;
      const vn = entity.vx * nx + entity.vz * nz;
      if (vn > 0) {
        entity.vx -= (1 + restitution) * vn * nx;
        entity.vz -= (1 + restitution) * vn * nz;
      }
    }
    return { nearMiss: null, outOfBounds };
  }

  // Z sidelines
  if (entity.z > maxZ) {
    if (allowGoalMouth) {
      outOfBounds = { kind: 'SIDELINE', x: entity.x, z: entity.z };
    }
    entity.z = maxZ;
    if (entity.vz > 0) entity.vz = -entity.vz * restitution;
  } else if (entity.z < -maxZ) {
    if (allowGoalMouth) {
      outOfBounds = { kind: 'SIDELINE', x: entity.x, z: entity.z };
    }
    entity.z = -maxZ;
    if (entity.vz < 0) entity.vz = -entity.vz * restitution;
  }

  // X endlines (skip only if inside open goal mouth)
  const inGoalMouth =
    allowGoalMouth &&
    Math.abs(entity.z) < GOAL_HALF_W - POST_RADIUS * 0.5 &&
    entityY < GOAL_HEIGHT - POST_RADIUS * 0.35;

  let nearMiss: 'LEFT_NEAR' | 'RIGHT_NEAR' | null = null;
  if (!inGoalMouth) {
    if (entity.x > maxX) {
      if (allowGoalMouth) {
        outOfBounds = { kind: 'ENDLINE', x: entity.x, z: entity.z };
      }
      if (
        allowGoalMouth &&
        entity.vx > 9.5 &&
        Math.abs(entity.z) < GOAL_HALF_W + 4.2 &&
        entityY < GOAL_HEIGHT + 2.6
      ) {
        nearMiss = 'RIGHT_NEAR';
      }
      entity.x = maxX;
      if (entity.vx > 0) entity.vx = -entity.vx * restitution;
    } else if (entity.x < -maxX) {
      if (allowGoalMouth) {
        outOfBounds = { kind: 'ENDLINE', x: entity.x, z: entity.z };
      }
      if (
        allowGoalMouth &&
        entity.vx < -9.5 &&
        Math.abs(entity.z) < GOAL_HALF_W + 4.2 &&
        entityY < GOAL_HEIGHT + 2.6
      ) {
        nearMiss = 'LEFT_NEAR';
      }
      entity.x = -maxX;
      if (entity.vx < 0) entity.vx = -entity.vx * restitution;
    }
  }
  return { nearMiss, outOfBounds };
}

export function stepPhysics(
  dt: number,
  ball: BallState,
  players: PlayerState[],
  isGoalCelebration: boolean,
  goalSide: TeamId | null,
  events: PhysicsEvents,
  weather: WeatherPhysics = { wetness: 0, windX: 0, windZ: 0 },
): void {
  // 1. Update player timers & movement
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.sentOff) {
      p.vx = 0;
      p.vz = 0;
      continue;
    }
    if (p.kickCooldown > 0) p.kickCooldown = Math.max(0, p.kickCooldown - dt);
    if (p.kickAnimTimer > 0) p.kickAnimTimer = Math.max(0, p.kickAnimTimer - dt);
    if (p.tackleCooldown > 0) p.tackleCooldown = Math.max(0, p.tackleCooldown - dt);
    if (p.dribbleCooldown > 0) p.dribbleCooldown = Math.max(0, p.dribbleCooldown - dt);
    if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
    if (p.diveTimer > 0) p.diveTimer = Math.max(0, p.diveTimer - dt);
    if (p.injuryTimer > 0) {
      p.injuryTimer = Math.max(0, p.injuryTimer - dt);
      if (p.injuryTimer <= 0) {
        p.injuryLevel = 'NONE';
      }
    }

    if (p.tackleTimer > 0) {
      p.tackleTimer = Math.max(0, p.tackleTimer - dt);
      const decay = 0.92 + 0.08 * (p.tackleTimer / 0.3);
      p.vx = Math.cos(p.facing) * TACKLE_SPEED * decay;
      p.vz = Math.sin(p.facing) * TACKLE_SPEED * decay;
    } else if (p.dribbleTimer > 0) {
      p.dribbleTimer = Math.max(0, p.dribbleTimer - dt);
      p.vx = Math.cos(p.facing) * DRIBBLE_SPEED;
      p.vz = Math.sin(p.facing) * DRIBBLE_SPEED;
    } else {
      const dragFactor = Math.exp(-PLAYER_DRAG * dt);
      p.vx *= dragFactor;
      p.vz *= dragFactor;
    }

    p.x += p.vx * dt;
    p.z += p.vz * dt;

    // Stamina regen when not sprinting (capped when injured)
    const maxStamina = p.injuryLevel === 'GRAVE' ? 58 : p.injuryLevel === 'LEVE' ? 76 : 100;
    if (!p.isSprinting) {
      p.stamina = Math.min(maxStamina, p.stamina + 20 * dt);
    } else {
      p.stamina = Math.max(0, p.stamina - 28 * dt);
    }

    clampEntityToArena(p, PLAYER_RADIUS, 0.1, false, 0);
  }

  // 2. Pairwise player separation (prevents clumping/overlapping)
  const minPlayerSep = PLAYER_RADIUS * 2.02;
  const minPlayerSepSq = minPlayerSep * minPlayerSep;
  for (let i = 0; i < players.length; i++) {
    const a = players[i];
    if (a.sentOff) continue;
    for (let j = i + 1; j < players.length; j++) {
      const b = players[j];
      if (b.sentOff) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minPlayerSepSq) {
        const dist = dSq > 1e-6 ? Math.sqrt(dSq) : 0.01;
        const nx = dSq > 1e-6 ? dx / dist : 1;
        const nz = dSq > 1e-6 ? dz / dist : 0;
        const push = (minPlayerSep - dist) * 0.5;
        a.x -= nx * push;
        a.z -= nz * push;
        b.x += nx * push;
        b.z += nz * push;
      }
    }
  }

  // 3. Ball kinematics (carried on foot vs free flight)
  if (isGoalCelebration) {
    ball.ownerId = null;
  }

  let owner: PlayerState | undefined;
  if (!isGoalCelebration && ball.ownerId) {
    owner = players.find((p) => p.id === ball.ownerId);
    if (!owner || owner.stunTimer > 0 || owner.tackleTimer > 0 || owner.kickCooldown > 0) {
      ball.ownerId = null;
      owner = undefined;
    }
  }

  if (owner) {
    // Check if an opposing defender steals, tackles, or fouls the ball carrier
    for (let i = 0; i < players.length; i++) {
      const other = players[i];
      if (other.sentOff || other.team === owner.team || other.stunTimer > 0) continue;

      const distToBall = Math.hypot(ball.x - other.x, ball.z - other.z);
      const distToOwner = Math.hypot(owner.x - other.x, owner.z - other.z);

      if (other.tackleTimer > 0 && !other.tackleHitBall) {
        const dotFacing =
          Math.cos(other.facing) * Math.cos(owner.facing) +
          Math.sin(other.facing) * Math.sin(owner.facing);
        const fromBehind = dotFacing > 0.35;
        const hitBodyFirst = distToOwner < PLAYER_RADIUS * 2.25 && distToOwner < distToBall - 0.12;
        const trippedSkillMove = owner.dribbleTimer > 0 && distToOwner < PLAYER_RADIUS * 2.3;
        if (hitBodyFirst || trippedSkillMove || (fromBehind && distToOwner < PLAYER_RADIUS * 2.35)) {
          other.tackleHitBall = true;
          other.tackleTimer = 0;
          other.stunTimer = 0.38;
          owner.stunTimer = 0.72;
          ball.ownerId = null;
          events.onFoul(other, owner, fromBehind);
          return;
        }
        if (distToOwner < PLAYER_RADIUS * 2.55 || distToBall < PLAYER_RADIUS + BALL_RADIUS + 0.45) {
          other.tackleHitBall = true;
          const fx = Math.cos(other.facing);
          const fz = Math.sin(other.facing);
          ball.ownerId = null;
          owner.stunTimer = 0.44;
          owner.kickCooldown = 0.35;
          ball.vx = fx * 18.0 + other.vx * 0.25;
          ball.vz = fz * 18.0 + other.vz * 0.25;
          ball.vy = 2.0;
          ball.lastTouchTeam = other.team;
          ball.lastTouchPlayerId = other.id;
          other.kickCooldown = 0.22;
          events.onTackleHit(ball.x, ball.z);
          owner = undefined;
          break;
        }
      } else if (
        owner.dribbleTimer <= 0 &&
        other.kickCooldown <= 0 &&
        distToBall < PLAYER_RADIUS + BALL_RADIUS * 0.9
      ) {
        // Clean body dispossession onto challenger's foot
        owner.kickCooldown = 0.32;
        ball.ownerId = other.id;
        ball.lastTouchTeam = other.team;
        ball.lastTouchPlayerId = other.id;
        owner = other;
        events.onDribbleTouch(other, 6.0);
        break;
      }
    }
  }

  if (owner) {
    // Ball stays glued cleanly at the carrier's leading foot
    ball.x = owner.x + Math.cos(owner.facing) * BALL_CARRY_OFFSET;
    ball.z = owner.z + Math.sin(owner.facing) * BALL_CARRY_OFFSET;
    ball.y = BALL_RADIUS;
    ball.vx = owner.vx;
    ball.vz = owner.vz;
    ball.vy = 0;
    ball.spinY = 0;
  } else {
    ball.vy -= GRAVITY * dt;
    // Subtle Magnus curve from Y-spin
    if (Math.abs(ball.spinY) > 0.05) {
      ball.vx += -ball.vz * ball.spinY * 0.28 * dt;
      ball.vz += ball.vx * ball.spinY * 0.28 * dt;
      ball.spinY *= Math.exp(-1.4 * dt);
    }

    // Wind drift when ball is airborne in stormy weather
    if (ball.y > BALL_RADIUS + 0.35 && (weather.windX !== 0 || weather.windZ !== 0)) {
      ball.vx += weather.windX * dt;
      ball.vz += weather.windZ * dt;
    }

    const airDrag = Math.pow(BALL_AIR_DRAG, dt * 120);
    ball.vx *= airDrag;
    ball.vy *= airDrag;
    ball.vz *= airDrag;

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.z += ball.vz * dt;

    // Ground collision & rolling friction (surface + wetness affect bounce restitution and ball roll)
    if (ball.y <= BALL_RADIUS) {
      const surfaceSpec = SURFACE_PHYSICS[weather.pitchSurface ?? 'GRASS'];
      ball.y = BALL_RADIUS;
      if (ball.vy < -1.1) {
        const bounceRest = Math.min(
          0.88,
          BALL_BOUNCE_RESTITUTION * surfaceSpec.bounceMult * (1 - weather.wetness * 0.12),
        );
        ball.vy = -ball.vy * bounceRest;
      } else {
        ball.vy = 0;
      }
      const effectiveTurfDrag = Math.min(
        0.9985,
        BALL_TURF_DRAG + surfaceSpec.dragDelta + weather.wetness * 0.0024,
      );
      const turfDrag = Math.pow(effectiveTurfDrag, dt * 120);
      ball.vx *= turfDrag;
      ball.vz *= turfDrag;
    }

    // Soft roof cap so ball never leaves stadium view
    if (ball.y > 18) {
      ball.y = 18;
      if (ball.vy > 0) ball.vy *= -0.35;
    }
  }

  // 4. Ball vs Goalposts & Crossbars
  for (let i = 0; i < GOAL_SEGMENTS.length; i++) {
    const impact = collideBallWithSegment(ball, GOAL_SEGMENTS[i]);
    if (impact > 3.0) {
      ball.ownerId = null;
      events.onPostHit(ball.x, ball.y, ball.z, impact);
    }
  }

  // 5. Goal Containment (during celebration) OR Arena Bounds + Goal Crossing Check
  if (isGoalCelebration && goalSide) {
    // Keep ball cleanly inside the scored goal's net box
    const sign = goalSide === 'HOME' ? 1 : -1;
    const minNetX = sign === 1 ? PITCH_HALF_L + BALL_RADIUS : -(PITCH_HALF_L + GOAL_DEPTH - BALL_RADIUS);
    const maxNetX = sign === 1 ? PITCH_HALF_L + GOAL_DEPTH - BALL_RADIUS : -(PITCH_HALF_L + BALL_RADIUS);

    if (ball.x < minNetX) {
      ball.x = minNetX;
      if (ball.vx < 0) ball.vx = -ball.vx * 0.25;
    } else if (ball.x > maxNetX) {
      ball.x = maxNetX;
      if (ball.vx > 0) ball.vx = -ball.vx * 0.25;
    }

    const maxNetZ = GOAL_HALF_W - BALL_RADIUS;
    if (ball.z > maxNetZ) {
      ball.z = maxNetZ;
      if (ball.vz > 0) ball.vz = -ball.vz * 0.3;
    } else if (ball.z < -maxNetZ) {
      ball.z = -maxNetZ;
      if (ball.vz < 0) ball.vz = -ball.vz * 0.3;
    }

    if (ball.y > GOAL_HEIGHT - BALL_RADIUS) {
      ball.y = GOAL_HEIGHT - BALL_RADIUS;
      if (ball.vy > 0) ball.vy = -ball.vy * 0.3;
    }
    return;
  }

  const { nearMiss, outOfBounds } = clampEntityToArena(
    ball,
    BALL_RADIUS,
    BALL_WALL_RESTITUTION,
    true,
    ball.y,
  );
  if (nearMiss === 'RIGHT_NEAR' && ball.lastTouchTeam === 'HOME') {
    events.onCloseShot?.('HOME', ball.lastTouchPlayerId);
  } else if (nearMiss === 'LEFT_NEAR' && ball.lastTouchTeam === 'AWAY') {
    events.onCloseShot?.('AWAY', ball.lastTouchPlayerId);
  }
  if (outOfBounds && events.onOutOfBounds && !ball.ownerId) {
    events.onOutOfBounds(outOfBounds.kind, outOfBounds.x, outOfBounds.z, ball.lastTouchTeam);
    return;
  }

  // Check Goal Line Crossing
  if (
    Math.abs(ball.z) < GOAL_HALF_W - POST_RADIUS * 0.45 &&
    ball.y < GOAL_HEIGHT - POST_RADIUS * 0.35
  ) {
    if (ball.x > PITCH_HALF_L + BALL_RADIUS * 0.55) {
      events.onGoal('HOME');
      return;
    }
    if (ball.x < -(PITCH_HALF_L + BALL_RADIUS * 0.55)) {
      events.onGoal('AWAY');
      return;
    }
  }

  // 6. Player vs Loose Ball Touch (automatically glues ball to foot on control)
  if (!ball.ownerId) {
    const touchDist = PLAYER_RADIUS + BALL_RADIUS + 0.14;
    for (let i = 0; i < players.length; i++) {
      const p = players[i];
      if (p.sentOff || p.stunTimer > 0) continue;

      const dx = ball.x - p.x;
      const dz = ball.z - p.z;
      const distSq = dx * dx + dz * dz;

      if (distSq < touchDist * touchDist && ball.y < 1.85) {
        const dist = distSq > 1e-6 ? Math.sqrt(distSq) : 0.01;
        const nx = distSq > 1e-6 ? dx / dist : Math.cos(p.facing);
        const nz = distSq > 1e-6 ? dz / dist : Math.sin(p.facing);
        const prevTouchTeam = ball.lastTouchTeam;

        ball.lastTouchTeam = p.team;
        ball.lastTouchPlayerId = p.id;

        if (p.tackleTimer > 0) {
          // Strong tackle knock
          p.tackleHitBall = true;
          const fx = Math.cos(p.facing);
          const fz = Math.sin(p.facing);
          ball.x = p.x + nx * (touchDist + 0.05);
          ball.z = p.z + nz * (touchDist + 0.05);
          ball.vx = fx * 19.0 + p.vx * 0.3;
          ball.vz = fz * 19.0 + p.vz * 0.3;
          ball.vy = Math.max(ball.vy, 2.2);
          p.kickCooldown = 0.22;

          for (let k = 0; k < players.length; k++) {
            const other = players[k];
            if (!other.sentOff && other.team !== p.team) {
              const ox = other.x - p.x;
              const oz = other.z - p.z;
              if (ox * ox + oz * oz < 2.35 * 2.35) {
                other.stunTimer = 0.45;
                other.vx += fx * 4.5;
                other.vz += fz * 4.5;
              }
            }
          }
          events.onTackleHit(ball.x, ball.z);
          break;
        } else if (p.kickCooldown <= 0) {
          const relImpact = Math.hypot(ball.vx - p.vx, ball.vz - p.vz);

          if (p.role === 'GK' && prevTouchTeam !== p.team && relImpact > 11.5) {
            events.onKeeperSave(p, ball.x, ball.y, ball.z);
          }

          // Extreme rocket shot (> 23 m/s) deflects slightly if above waist; otherwise ball sticks cleanly to the foot!
          if (relImpact > 23 && ball.y > 0.9) {
            ball.x = p.x + nx * (touchDist + 0.05);
            ball.z = p.z + nz * (touchDist + 0.05);
            ball.vx = nx * relImpact * 0.45 + p.vx * 0.65;
            ball.vz = nz * relImpact * 0.45 + p.vz * 0.65;
            ball.vy = Math.max(ball.vy * 0.4, 1.0);
            p.kickCooldown = 0.12;
          } else {
            // Stick ball right onto the player's foot!
            ball.ownerId = p.id;
            ball.x = p.x + Math.cos(p.facing) * BALL_CARRY_OFFSET;
            ball.z = p.z + Math.sin(p.facing) * BALL_CARRY_OFFSET;
            ball.y = BALL_RADIUS;
            ball.vx = p.vx;
            ball.vz = p.vz;
            ball.vy = 0;
          }

          if (relImpact > 3.5) {
            events.onDribbleTouch(p, relImpact);
          }
          break;
        }
      }
    }
  }

  // 6b. Off-ball / Mistimed Tackle Foul Detection
  const foulDistSq = (PLAYER_RADIUS * 2.18) ** 2;
  const ballClearSq = (PLAYER_RADIUS + BALL_RADIUS + 0.55) ** 2;
  for (let i = 0; i < players.length; i++) {
    const tackler = players[i];
    if (tackler.sentOff || tackler.tackleTimer <= 0 || tackler.tackleHitBall) continue;

    const bdx = ball.x - tackler.x;
    const bdz = ball.z - tackler.z;
    if (bdx * bdx + bdz * bdz <= ballClearSq) continue;

    for (let j = 0; j < players.length; j++) {
      const target = players[j];
      if (target.sentOff || target.team === tackler.team || target.stunTimer > 0) continue;
      const dx = target.x - tackler.x;
      const dz = target.z - tackler.z;
      if (dx * dx + dz * dz < foulDistSq) {
        const dotFacing =
          Math.cos(tackler.facing) * Math.cos(target.facing) +
          Math.sin(tackler.facing) * Math.sin(target.facing);
        const fromBehind = dotFacing > 0.35;
        tackler.tackleHitBall = true;
        tackler.tackleTimer = 0;
        tackler.stunTimer = 0.38;
        target.stunTimer = 0.72;
        const fx = Math.cos(tackler.facing);
        const fz = Math.sin(tackler.facing);
        target.vx += fx * 5.2;
        target.vz += fz * 5.2;
        events.onFoul(tackler, target, fromBehind);
        break;
      }
    }
  }

  // 7. NaN Safety Guard
  if (!Number.isFinite(ball.x) || !Number.isFinite(ball.y) || !Number.isFinite(ball.z)) {
    ball.x = 0;
    ball.y = BALL_RADIUS;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
  }
}
