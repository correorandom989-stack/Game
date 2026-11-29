import {
  DIFFICULTY_TUNING,
  GK_BASE_SPEED,
  GOAL_HALF_W,
  PITCH_HALF_L,
  PITCH_HALF_W,
  PLAYER_ACCEL,
  PLAYER_BASE_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULT,
  TACKLE_COOLDOWN,
  TACKLE_DURATION,
} from './constants';
import type { BallState, Difficulty, PlayerState, TeamId } from './types';

export interface AiCallbacks {
  onPass: (player: PlayerState, dirX: number, dirZ: number, power: number) => void;
  onShoot: (player: PlayerState, dirX: number, dirZ: number, power: number, loft: number) => void;
  onTackle: (player: PlayerState) => void;
}

function steerPlayer(
  p: PlayerState,
  targetX: number,
  targetZ: number,
  maxSpeed: number,
  dt: number,
  faceX?: number,
  faceZ?: number,
): void {
  const dx = targetX - p.x;
  const dz = targetZ - p.z;
  const dist = Math.hypot(dx, dz);

  if (dist > 0.22) {
    const nx = dx / dist;
    const nz = dz / dist;
    const desiredSpeed = dist < 1.6 ? maxSpeed * (dist / 1.6) : maxSpeed;
    p.vx += (nx * desiredSpeed - p.vx) * Math.min(1, PLAYER_ACCEL * 0.22 * dt);
    p.vz += (nz * desiredSpeed - p.vz) * Math.min(1, PLAYER_ACCEL * 0.22 * dt);
  }

  // Smooth facing toward either explicit look target or velocity
  let desiredAngle = p.facing;
  if (faceX !== undefined && faceZ !== undefined) {
    const fx = faceX - p.x;
    const fz = faceZ - p.z;
    if (fx * fx + fz * fz > 0.04) desiredAngle = Math.atan2(fz, fx);
  } else if (p.vx * p.vx + p.vz * p.vz > 0.4) {
    desiredAngle = Math.atan2(p.vz, p.vx);
  }

  let diff = desiredAngle - p.facing;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  p.facing += diff * Math.min(1, 12 * dt);
}

function findClosestOutfieldToBall(players: PlayerState[], team: TeamId, ball: BallState): PlayerState | null {
  let best: PlayerState | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.sentOff || p.team !== team || p.role === 'GK') continue;
    const dSq = (p.x - ball.x) ** 2 + (p.z - ball.z) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
    }
  }
  return best;
}

export interface AiTacticalOptions {
  homeTactic?: 'DEFENSIVA' | 'EQUILIBRADA' | 'OFENSIVA';
  awayTactic?: 'DEFENSIVA' | 'EQUILIBRADA' | 'OFENSIVA';
  homePressActive?: boolean;
  awayPressActive?: boolean;
}

function findSecondClosestOutfield(
  players: PlayerState[],
  team: TeamId,
  ball: BallState,
  excludeId: string | undefined,
): PlayerState | null {
  let best: PlayerState | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.sentOff || p.team !== team || p.role === 'GK' || p.id === excludeId) continue;
    const dSq = (p.x - ball.x) ** 2 + (p.z - ball.z) ** 2;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = p;
    }
  }
  return best;
}

export function updateTeamAI(
  dt: number,
  players: PlayerState[],
  ball: BallState,
  activeHomePlayerId: string,
  difficulty: Difficulty,
  callbacks: AiCallbacks,
  activeAwayPlayerId?: string | null,
  tactics?: AiTacticalOptions,
): void {
  const tuning = DIFFICULTY_TUNING[difficulty];
  const homePresser = findClosestOutfieldToBall(players, 'HOME', ball);
  const awayPresser = findClosestOutfieldToBall(players, 'AWAY', ball);
  const homeSecondPresser = tactics?.homePressActive
    ? findSecondClosestOutfield(players, 'HOME', ball, activeHomePlayerId)
    : null;
  const awaySecondPresser = tactics?.awayPressActive
    ? findSecondClosestOutfield(players, 'AWAY', ball, activeAwayPlayerId || undefined)
    : null;

  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (p.sentOff || p.id === activeHomePlayerId || (activeAwayPlayerId && p.id === activeAwayPlayerId)) {
      continue; // Human controls this player
    }
    if (p.stunTimer > 0 || p.tackleTimer > 0) continue;

    const isHome = p.team === 'HOME';
    const attackDir = isHome ? 1 : -1;
    const ownGoalX = isHome ? -PITCH_HALF_L : PITCH_HALF_L;
    const oppGoalX = isHome ? PITCH_HALF_L : -PITCH_HALF_L;
    const speedScale = (isHome ? 0.94 : tuning.speedMult) * (p.paceMult || 1);

    // 1. Goalkeeper Logic (safe line tracking, diving save, forward/wide clearances)
    if (p.role === 'GK') {
      const lineX = ownGoalX + attackDir * 1.65;
      const distToBall = Math.hypot(ball.x - p.x, ball.z - p.z);
      const ballInBox = Math.abs(ball.x - ownGoalX) < 12.5 && Math.abs(ball.z) < GOAL_HALF_W + 4.5;
      const ballThreatening =
        ball.vx * attackDir < -4.5 &&
        Math.abs(ball.x - ownGoalX) < 24 &&
        Math.abs(ball.z) < GOAL_HALF_W + 5;

      let targetX = lineX;
      let targetZ = Math.max(-GOAL_HALF_W + 0.85, Math.min(GOAL_HALF_W - 0.85, ball.z * 0.72));

      // Predict where ball will cross goal line if shot is incoming
      if (ballThreatening && Math.abs(ball.vx) > 0.5) {
        const tCross = (lineX - ball.x) / ball.vx;
        if (tCross > 0 && tCross < 1.2) {
          const predZ = ball.z + ball.vz * tCross;
          targetZ = Math.max(-GOAL_HALF_W + 0.5, Math.min(GOAL_HALF_W - 0.5, predZ));
          // Trigger diving lunge if ball is fast and slightly wide of GK
          if (Math.abs(predZ - p.z) > 1.3 && Math.abs(predZ - p.z) < 4.2 && p.diveTimer <= 0 && tCross < 0.42) {
            p.diveSide = predZ > p.z ? 1 : -1;
            p.diveTimer = 0.45;
            p.vz += p.diveSide * 7.5 * (isHome ? 0.95 : tuning.gkReach);
          }
        }
      } else if (ballInBox && Math.hypot(ball.vx, ball.vz) < 7.5) {
        // Step out to claim loose ball in box
        targetX = ball.x - attackDir * 0.4;
        targetZ = ball.z;
      }

      p.isSprinting = ballThreatening || ballInBox;
      const gkSpeed = GK_BASE_SPEED * (isHome ? 0.96 : tuning.gkReach) * (p.isSprinting ? 1.18 : 1);
      steerPlayer(p, targetX, targetZ, gkSpeed, dt, ball.x, ball.z);

      // Clear ball forward & wide — NEVER toward own goal!
      if ((ball.ownerId === p.id || (distToBall < PLAYER_RADIUS + 0.85 && ball.y < 2.0)) && p.kickCooldown <= 0) {
        const wideSign = p.z >= 0 ? 1 : -1;
        const clearDirX = attackDir * 0.86;
        const clearDirZ = wideSign * 0.51;
        callbacks.onShoot(p, clearDirX, clearDirZ, 0.72, 0.36);
      }
      continue;
    }

    // 2. Outfield Player AI
    const distToBall = Math.hypot(ball.x - p.x, ball.z - p.z);
    const isPresser =
      (isHome ? homePresser : awayPresser)?.id === p.id ||
      (isHome ? homeSecondPresser : awaySecondPresser)?.id === p.id;
    const teamHasBall = ball.lastTouchTeam === p.team;
    const oppGoalDist = Math.hypot(oppGoalX - p.x, 0 - p.z);

    // Check if AI has ball control
    const aiHasBall = ball.ownerId === p.id || (!ball.ownerId && distToBall < PLAYER_RADIUS + 0.85 && ball.y < 1.5 && p.kickCooldown <= 0);
    if (aiHasBall) {
      // Decide: Shoot vs Pass vs Dribble
      const inShootingZone = oppGoalDist < 26 && (p.x - oppGoalX) * attackDir > -26;
      if (inShootingZone) {
        const aimZ = (p.z > 0 ? -1 : 1) * (GOAL_HALF_W * 0.55) + (Math.random() - 0.5) * (1 - tuning.shotAccuracy) * 4.5;
        const sx = oppGoalX - p.x;
        const sz = aimZ - p.z;
        const sLen = Math.hypot(sx, sz) || 1;
        const power = 0.72 + Math.random() * 0.25;
        callbacks.onShoot(p, sx / sLen, sz / sLen, power, 0.28 + Math.random() * 0.22);
        continue;
      }

      // Check for open forward teammate to pass to
      let bestMate: PlayerState | null = null;
      let bestScore = -Infinity;
      for (let m = 0; m < players.length; m++) {
        const mate = players[m];
        if (mate.sentOff || mate.team !== p.team || mate.id === p.id || mate.role === 'GK') continue;
        const advance = (mate.x - p.x) * attackDir;
        const d = Math.hypot(mate.x - p.x, mate.z - p.z);
        if (advance > 4 && d > 6 && d < 32) {
          const score = advance - d * 0.25;
          if (score > bestScore) {
            bestScore = score;
            bestMate = mate;
          }
        }
      }

      if (bestMate && Math.random() < (isHome ? 0.08 : 0.05 * tuning.reaction)) {
        const leadX = bestMate.x + bestMate.vx * 0.35;
        const leadZ = bestMate.z + bestMate.vz * 0.35;
        const px = leadX - p.x;
        const pz = leadZ - p.z;
        const pLen = Math.hypot(px, pz) || 1;
        callbacks.onPass(p, px / pLen, pz / pLen, Math.min(1, pLen / 24));
        continue;
      }

      // Otherwise dribble toward opponent goal with subtle lateral weave away from nearest defender
      let avoidZ = 0;
      for (let o = 0; o < players.length; o++) {
        const opp = players[o];
        if (opp.team === p.team) continue;
        const dx = opp.x - p.x;
        const dz = opp.z - p.z;
        if (dx * attackDir > 0 && dx * attackDir < 6.5 && Math.abs(dz) < 3.5) {
          avoidZ = dz >= 0 ? -6 : 6;
          break;
        }
      }
      const injuryScale = p.injuryLevel === 'GRAVE' ? 0.76 : p.injuryLevel === 'LEVE' ? 0.86 : 1;
      const targetX = oppGoalX - attackDir * 8;
      const targetZ = Math.max(-PITCH_HALF_W + 4, Math.min(PITCH_HALF_W - 4, p.z * 0.45 + avoidZ));
      p.isSprinting = p.injuryLevel !== 'GRAVE' && p.stamina > 30;
      const spd = PLAYER_BASE_SPEED * speedScale * injuryScale * (p.isSprinting ? 1.18 : 1);
      steerPlayer(p, targetX, targetZ, spd, dt);
      continue;
    }

    const injuryScale = p.injuryLevel === 'GRAVE' ? 0.76 : p.injuryLevel === 'LEVE' ? 0.86 : 1;

    // Off-ball movement: Presser chases ball, others hold dynamic tactical formation
    if (isPresser) {
      // Intercept slightly ahead of ball velocity
      const chaseX = ball.x + ball.vx * 0.16;
      const chaseZ = ball.z + ball.vz * 0.16;
      p.isSprinting = p.injuryLevel !== 'GRAVE' && distToBall > 4 && p.stamina > 25;
      const spd = PLAYER_BASE_SPEED * speedScale * injuryScale * (p.isSprinting ? PLAYER_SPRINT_MULT * 0.92 : 1);
      steerPlayer(p, chaseX, chaseZ, spd, dt, ball.x, ball.z);

      // Away AI tactical tackle attempt when close to ball carrier (more cautious if already booked)
      const cautionMult = p.yellowCards > 0 ? 0.45 : 1;
      if (
        !isHome &&
        !teamHasBall &&
        distToBall < 2.9 &&
        distToBall > 1.1 &&
        p.tackleCooldown <= 0 &&
        ball.y < 1.2 &&
        Math.random() < tuning.tackleAggression * cautionMult * dt * 2.2
      ) {
        p.facing = Math.atan2(ball.z - p.z, ball.x - p.x);
        p.tackleTimer = TACKLE_DURATION;
        p.tackleCooldown = TACKLE_COOLDOWN * 1.4;
        p.tackleHitBall = false;
        callbacks.onTackle(p);
      }
    } else {
      // Dynamic formation shift based on ball position, possession & selected tactic
      const teamTactic = isHome ? tactics?.homeTactic : tactics?.awayTactic;
      const tacticBias = teamTactic === 'OFENSIVA' ? 6.5 : teamTactic === 'DEFENSIVA' ? -6.5 : 0;
      const shiftX = ball.x * 0.48 + (teamHasBall ? attackDir * 8.5 : -attackDir * 5.5) + attackDir * tacticBias;
      const shiftZ = ball.z * 0.35;
      let anchorX = p.homeX + shiftX;
      let anchorZ = p.homeZ + shiftZ;

      // Keep forwards/midfielders in sensible pitch corridor
      anchorX = Math.max(-PITCH_HALF_L + 6, Math.min(PITCH_HALF_L - 6, anchorX));
      anchorZ = Math.max(-PITCH_HALF_W + 4.5, Math.min(PITCH_HALF_W - 4.5, anchorZ));

      const distToAnchor = Math.hypot(anchorX - p.x, anchorZ - p.z);
      p.isSprinting = p.injuryLevel !== 'GRAVE' && distToAnchor > 10 && p.stamina > 45;
      const spd = PLAYER_BASE_SPEED * speedScale * injuryScale * (p.isSprinting ? 1.12 : 0.92);
      steerPlayer(p, anchorX, anchorZ, spd, dt, ball.x, ball.z);
    }
  }
}
