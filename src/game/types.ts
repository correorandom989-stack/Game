import type * as THREE from 'three';
import type { HighlightReplay } from './replay';
import type { TeamRoster } from './squad';

export type GamePhase =
  | 'TITLE'
  | 'KICKOFF'
  | 'PLAYING'
  | 'GOAL'
  | 'FOUL'
  | 'SET_PIECE'
  | 'PAUSED'
  | 'FULL_TIME';
export type SetPieceType = 'NONE' | 'THROW_IN' | 'CORNER' | 'GOAL_KICK';
export type Difficulty = 'FACIL' | 'NORMAL' | 'DIFICIL';
export type PitchSurface = 'GRASS' | 'TURF' | 'STREET';
export type CameraMode = 'BROADCAST' | 'CHASE';
export type TeamId = 'HOME' | 'AWAY';
export type PlayerRole = 'GK' | 'DEF' | 'MID_L' | 'MID_R' | 'FWD';
export type TutorialStep = 'NONE' | 'TOUCH' | 'DRIBBLE' | 'PASS' | 'SHOOT' | 'DONE';
export type CardType = 'NONE' | 'YELLOW' | 'RED';
export type InjuryLevel = 'NONE' | 'LEVE' | 'GRAVE';
export type ActiveWeather = 'DESPEJADO' | 'LLUVIA' | 'TORMENTA' | 'NIEBLA';
export type WeatherMode = 'DINAMICO' | ActiveWeather;
export type ActiveCelebration = 'AVION' | 'DESLIZAMIENTO' | 'VOLTERETA' | 'SIUU' | 'BAILE';
export type CelebrationMode = 'ALEATORIA' | ActiveCelebration;
export type TacticMode = 'DEFENSIVA' | 'EQUILIBRADA' | 'OFENSIVA';
export type GameSpeedMode = 'NORMAL' | 'RAPIDA';

export interface ShotRecord {
  x: number;
  z: number;
  team: TeamId;
  playerId: string;
  playerNumber: number;
  playerName: string;
  onTarget: boolean;
  isGoal: boolean;
  matchSecond: number;
}

export interface PossessionSample {
  second: number;
  label: string;
  homePct: number;
}

export interface PlayerMatchStats {
  id: string;
  team: TeamId;
  role: PlayerRole;
  number: number;
  name: string;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  passes: number;
  tackles: number;
  saves: number;
  fouls: number;
  yellowCards: number;
  sentOff: boolean;
  injuryLevel: InjuryLevel;
  stamina: number;
  touches: number;
  rating: number;
}

export interface MatchConfig {
  difficulty: Difficulty;
  durationSeconds: number;
  allowDraws?: boolean;
  weatherMode?: WeatherMode;
  pitchSurface?: PitchSurface;
  celebrationMode?: CelebrationMode;
  tacticMode?: TacticMode;
  gameSpeed?: GameSpeedMode;
  cameraMode?: CameraMode;
  cinematicCamera?: boolean;
  homeRoster?: TeamRoster;
  awayRoster?: TeamRoster;
}

export interface PlayerMeshes {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  headGroup: THREE.Group;
  activeRing: THREE.Mesh;
  aimArrow: THREE.Mesh;
  chargeArc: THREE.Mesh;
  yellowMarker: THREE.Mesh;
  injuryMarker: THREE.Group;
  chestPlate: THREE.Mesh;
  jerseyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  sockMat: THREE.MeshStandardMaterial;
  nameSprite: THREE.Sprite;
  shadow: THREE.Mesh;
}

export interface RefereeMeshes {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  yellowCard: THREE.Mesh;
  redCard: THREE.Mesh;
  shadow: THREE.Mesh;
}

export interface LinesmanMeshes {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  rightArm: THREE.Group;
  shadow: THREE.Mesh;
}

export interface RefereeState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  facing: number;
  stridePhase: number;
  cardTimer: number;
  cardType: CardType;
  meshes: RefereeMeshes;
}

export interface LinesmanState {
  x: number;
  z: number;
  side: -1 | 1;
  stridePhase: number;
  flagTimer: number;
  meshes: LinesmanMeshes;
}

export interface PlayerState {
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
  facing: number; // angle in radians; 0 = +X, PI/2 = +Z
  homeX: number;
  homeZ: number;
  stamina: number; // 0..100
  isSprinting: boolean;
  tackleTimer: number; // >0 while lunging
  tackleCooldown: number;
  tackleHitBall: boolean;
  stunTimer: number; // >0 briefly after getting tackled or mistiming lunge
  kickCooldown: number;
  kickAnimTimer: number;
  dribbleTimer: number; // >0 while executing skill move (regate)
  dribbleCooldown: number;
  dribbleDir: number; // +1 or -1 spin direction
  stridePhase: number;
  diveSide: number; // GK diving animation (-1, 0, +1)
  diveTimer: number;
  yellowCards: number;
  sentOff: boolean;
  injuryLevel: InjuryLevel;
  injuryTimer: number;
  meshes: PlayerMeshes;
}

export interface BallState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spinX: number;
  spinY: number;
  spinZ: number;
  ownerId: string | null;
  lastTouchTeam: TeamId | null;
  lastTouchPlayerId: string | null;
  mesh: THREE.Mesh;
  shadow: THREE.Mesh;
}

export interface FoulBannerInfo {
  foulingTeam: TeamId;
  playerNumber: number;
  card: CardType;
  isPenalty: boolean;
  reason: 'TACKLE' | 'BEHIND' | 'BOX';
  injuredNumber: number | null;
  injuryKind: InjuryLevel;
}

export interface HudSnapshot {
  phase: GamePhase;
  tutorialStep: TutorialStep;
  homeScore: number;
  awayScore: number;
  timeRemaining: number;
  isGoldenGoal: boolean;
  lastScorerTeam: TeamId | null;
  lastScorerNumber: number | null;
  lastScorerName: string | null;
  activePlayerNumber: number;
  activePlayerName: string;
  activePlayerStamina: number;
  activePlayerYellowCards: number;
  activePlayerInjury: InjuryLevel;
  hasBallPossession: boolean;
  teamHasPossession: boolean;
  dribbleCooldownRatio: number; // 0 = ready, 0..1 = recharging
  shotCharge: number; // 0..1
  teamPressActive: boolean;
  tacticMode: TacticMode;
  gameSpeed: GameSpeedMode;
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
  foulBanner: FoulBannerInfo | null;
  weatherMode: WeatherMode;
  activeWeather: ActiveWeather;
  pitchSurface: PitchSurface;
  celebrationMode: CelebrationMode;
  activeCelebration: ActiveCelebration;
  homeRoster: TeamRoster;
  awayRoster: TeamRoster;
  playerStats: PlayerMatchStats[];
  shotMap: ShotRecord[];
  possessionTimeline: PossessionSample[];
  replays: HighlightReplay[];
  activeReplay: HighlightReplay | null;
  replayProgress: number;
  replaySlowMo: boolean;
  onlineTeam: TeamId | null;
  onlineRoomCode: string | null;
  cameraMode: CameraMode;
  cinematicCamera: boolean;
  cinematicActiveLabel: string | null;
  setPieceType: SetPieceType;
  setPieceTeam: TeamId;
  muted: boolean;
  commentaryEnabled: boolean;
  lastCommentaryText: string | null;
  difficulty: Difficulty;
  durationSeconds: number;
}
