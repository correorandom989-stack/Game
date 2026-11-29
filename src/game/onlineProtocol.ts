import type { TeamRoster } from './squad';
import type {
  ActiveCelebration,
  ActiveWeather,
  CardType,
  CelebrationMode,
  Difficulty,
  FoulBannerInfo,
  GamePhase,
  InjuryLevel,
  PlayerMatchStats,
  PlayerRole,
  PossessionSample,
  ShotRecord,
  TacticMode,
  TeamId,
  WeatherMode,
} from './types';

export interface OnlineRoomSummary {
  code: string;
  hostName: string;
  guestName: string | null;
  status: 'WAITING' | 'PLAYING' | 'FINISHED';
  durationSeconds: number;
  weatherMode: WeatherMode;
  celebrationMode: CelebrationMode;
}

export interface OnlineRoomLobby {
  code: string;
  myTeam: TeamId;
  hostName: string;
  guestName: string | null;
  hostReady: boolean;
  guestReady: boolean;
  status: 'WAITING' | 'PLAYING' | 'FINISHED';
  difficulty: Difficulty;
  durationSeconds: number;
  weatherMode: WeatherMode;
  celebrationMode: CelebrationMode;
  homeRoster: TeamRoster;
  awayRoster: TeamRoster;
}

export interface NetPlayerFrame {
  id: string;
  team: TeamId;
  role: PlayerRole;
  number: number;
  name: string;
  paceMult: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  stamina: number;
  isSprinting: boolean;
  tackleTimer: number;
  dribbleTimer: number;
  dribbleDir: number;
  kickAnimTimer: number;
  diveSide: number;
  diveTimer: number;
  stunTimer: number;
  yellowCards: number;
  sentOff: boolean;
  injuryLevel: InjuryLevel;
}

export interface ServerMatchFrame {
  phase: GamePhase;
  timeRemaining: number;
  isGoldenGoal: boolean;
  phaseTimer: number;
  goalAnimElapsed: number;
  homeScore: number;
  awayScore: number;
  homeShots: number;
  awayShots: number;
  homeShotsOnTarget: number;
  awayShotsOnTarget: number;
  homeFouls: number;
  awayFouls: number;
  homeYellowCards: number;
  awayYellowCards: number;
  homeRedCards: number;
  awayRedCards: number;
  homeInjuries: number;
  awayInjuries: number;
  homePasses: number;
  awayPasses: number;
  homeSaves: number;
  awaySaves: number;
  homePossessionPct: number;
  lastScorerTeam: TeamId | null;
  lastScorerNumber: number | null;
  lastScorerName: string | null;
  lastScorerId: string | null;
  activeHomeId: string;
  activeAwayId: string;
  freeKickTakerId: string | null;
  fouledVictimId: string | null;
  foulBanner: FoulBannerInfo | null;
  weatherMode: WeatherMode;
  activeWeather: ActiveWeather;
  celebrationMode: CelebrationMode;
  activeCelebration: ActiveCelebration;
  homeTactic: TacticMode;
  awayTactic: TacticMode;
  homePressActive: boolean;
  awayPressActive: boolean;
  ball: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    ownerId: string | null;
    lastTouchTeam: TeamId | null;
  };
  referee: {
    x: number;
    z: number;
    vx: number;
    vz: number;
    facing: number;
    cardTimer: number;
    cardType: CardType;
  };
  players: NetPlayerFrame[];
  homeRoster: TeamRoster;
  awayRoster: TeamRoster;
  playerStats: PlayerMatchStats[];
  shotMap: ShotRecord[];
  possessionTimeline: PossessionSample[];
}

export type ServerMatchEvent =
  | { type: 'WHISTLE'; kind: 'SHORT' | 'DOUBLE' | 'LONG' }
  | { type: 'PASS' }
  | { type: 'KICK'; power: number; x: number; y: number; z: number }
  | { type: 'POST'; x: number; y: number; z: number; shooterName?: string; team?: TeamId }
  | { type: 'CLOSE_SHOT'; team: TeamId; shooterName?: string; shooterNumber?: number }
  | { type: 'TACKLE'; x: number; z: number }
  | { type: 'TACKLE_HIT'; x: number; z: number }
  | { type: 'DRIBBLE'; x: number; z: number }
  | { type: 'SAVE'; x: number; y: number; z: number; gkName?: string; team?: TeamId }
  | {
      type: 'GOAL';
      team: TeamId;
      scorerName?: string;
      scorerNumber?: number;
      homeScore?: number;
      awayScore?: number;
    }
  | {
      type: 'FOUL';
      x: number;
      z: number;
      card: CardType;
      hasInjury: boolean;
      foulingTeam: TeamId;
      playerNumber: number;
      playerName?: string;
      isPenalty?: boolean;
      fromBehind?: boolean;
    }
  | { type: 'SUB'; team: TeamId; incomingName: string; incomingNumber: number; outgoingName: string }
  | { type: 'FULL_TIME'; homeScore: number; awayScore: number };

export type OnlineActionType =
  | 'PASS_SWITCH'
  | 'THROUGH_PASS'
  | 'SHOOT_START'
  | 'SHOOT_RELEASE'
  | 'CHIP_SHOT'
  | 'DRIBBLE'
  | 'PRESS_TOGGLE'
  | 'TACTIC_CYCLE';

export type ClientWsMessage =
  | {
      type: 'room:create';
      playerName: string;
      roster: TeamRoster;
      durationSeconds: number;
      weatherMode: WeatherMode;
      celebrationMode: CelebrationMode;
      difficulty: Difficulty;
    }
  | {
      type: 'room:join';
      code: string;
      playerName: string;
      roster: TeamRoster;
    }
  | { type: 'room:leave' }
  | { type: 'room:ready'; ready: boolean }
  | { type: 'room:update_roster'; roster: TeamRoster }
  | { type: 'room:start' }
  | { type: 'room:rematch' }
  | { type: 'match:input'; ix: number; iz: number; sprint: boolean }
  | { type: 'match:action'; action: OnlineActionType }
  | { type: 'match:sub'; starterId: string; benchId: string };

export type ServerWsMessage =
  | { type: 'room:joined'; lobby: OnlineRoomLobby }
  | { type: 'room:update'; lobby: OnlineRoomLobby }
  | { type: 'room:left'; reason?: string }
  | { type: 'room:error'; message: string }
  | { type: 'match:frame'; frame: ServerMatchFrame }
  | { type: 'match:event'; event: ServerMatchEvent };
