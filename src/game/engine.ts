import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { updateTeamAI } from './ai';
import { soundEngine } from './audio';
import { commentaryEngine } from './commentary';
import {
  BALL_RADIUS,
  DRIBBLE_COOLDOWN,
  DRIBBLE_DURATION,
  FIXED_DT,
  GOAL_HALF_W,
  HOME_FORMATION,
  PITCH_HALF_L,
  PITCH_HALF_W,
  PLAYER_ACCEL,
  PLAYER_BASE_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_MULT,
  TACKLE_COOLDOWN,
  TACKLE_DURATION,
  getMirrorSlot,
} from './constants';
import {
  createBallModel,
  createLinesmanModel,
  createPlayerModel,
  createRefereeModel,
  createStadiumEnvironment,
  updatePlayerIdentityMeshes,
  type StadiumAssets,
} from './models';
import type { OnlineActionType, ServerMatchEvent, ServerMatchFrame } from './onlineProtocol';
import { SURFACE_PHYSICS, stepPhysics } from './physics';
import type { HighlightReplay, ReplayFrame } from './replay';
import {
  applySubstitutionToRoster,
  cloneRoster,
  computeTeamChemistry,
  createDefaultRoster,
  getTeamKitColors,
  type TeamRoster,
} from './squad';
import { createContactShadowTexture, createPitchTexture } from './textures';
import type {
  ActiveCelebration,
  ActiveWeather,
  BallState,
  CameraMode,
  CardType,
  CelebrationMode,
  Difficulty,
  FoulBannerInfo,
  GamePhase,
  GameSpeedMode,
  HudSnapshot,
  InjuryLevel,
  LinesmanState,
  MatchConfig,
  PitchSurface,
  PlayerMatchStats,
  PlayerState,
  PossessionSample,
  RefereeState,
  SetPieceType,
  ShotRecord,
  TacticMode,
  TeamId,
  TutorialStep,
  WeatherMode,
} from './types';

// Pre-allocated math helpers (zero GC inside frame loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _quatA = new THREE.Quaternion();
const _mat4 = new THREE.Matrix4();
const _colorA = new THREE.Color();
const _colorB = new THREE.Color();

interface WeatherPreset {
  skyHex: number;
  fogNear: number;
  fogFar: number;
  hemiIntensity: number;
  keyIntensity: number;
  rimIntensity: number;
  wetness: number;
  pitchRoughness: number;
  pitchMetalness: number;
  rainIntensity: number;
  windX: number;
  windZ: number;
  beamOpacity: number;
}

const WEATHER_PRESETS: Record<ActiveWeather, WeatherPreset> = {
  DESPEJADO: {
    skyHex: 0x09131c,
    fogNear: 96,
    fogFar: 235,
    hemiIntensity: 0.86,
    keyIntensity: 2.18,
    rimIntensity: 0.65,
    wetness: 0.0,
    pitchRoughness: 0.88,
    pitchMetalness: 0.0,
    rainIntensity: 0.0,
    windX: 0,
    windZ: 0,
    beamOpacity: 0.045,
  },
  NIEBLA: {
    skyHex: 0x162432,
    fogNear: 30,
    fogFar: 118,
    hemiIntensity: 0.72,
    keyIntensity: 1.52,
    rimIntensity: 0.52,
    wetness: 0.22,
    pitchRoughness: 0.74,
    pitchMetalness: 0.03,
    rainIntensity: 0.0,
    windX: 0.4,
    windZ: -0.3,
    beamOpacity: 0.135,
  },
  LLUVIA: {
    skyHex: 0x07101a,
    fogNear: 50,
    fogFar: 158,
    hemiIntensity: 0.64,
    keyIntensity: 1.68,
    rimIntensity: 0.88,
    wetness: 0.84,
    pitchRoughness: 0.42,
    pitchMetalness: 0.10,
    rainIntensity: 0.68,
    windX: 2.1,
    windZ: 1.2,
    beamOpacity: 0.095,
  },
  TORMENTA: {
    skyHex: 0x040911,
    fogNear: 38,
    fogFar: 132,
    hemiIntensity: 0.50,
    keyIntensity: 1.40,
    rimIntensity: 0.96,
    wetness: 1.0,
    pitchRoughness: 0.30,
    pitchMetalness: 0.15,
    rainIntensity: 1.0,
    windX: 4.4,
    windZ: 2.6,
    beamOpacity: 0.115,
  },
};

const DYNAMIC_WEATHER_SEQUENCE: ActiveWeather[] = [
  'DESPEJADO',
  'NIEBLA',
  'LLUVIA',
  'TORMENTA',
  'LLUVIA',
  'DESPEJADO',
];
const CELEBRATION_TYPES: ActiveCelebration[] = [
  'AVION',
  'DESLIZAMIENTO',
  'VOLTERETA',
  'SIUU',
  'BAILE',
];
const GOAL_CELEBRATION_DURATION = 2.75;
const MAX_RAIN = 560;

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  gravity: number;
}

const MAX_PARTICLES = 150;

export class FootballEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private frameId = 0;
  private disposed = false;

  private clock = new THREE.Clock();
  private physicsAccum = 0;
  private hitstopTimer = 0;
  private shakeIntensity = 0;

  private stadium: StadiumAssets;
  private ball: BallState;
  private players: PlayerState[] = [];
  private referee!: RefereeState;
  private linesmen: LinesmanState[] = [];
  private disposables: Array<{ dispose: () => void }> = [];

  // Particle pool
  private particleMesh: THREE.InstancedMesh;
  private particles: ParticleSlot[] = [];
  private particleCursor = 0;

  // Match & Game state
  private phase: GamePhase = 'TITLE';
  private tutorialStep: TutorialStep = 'NONE';
  private tutorialPassTimer = 0;
  private difficulty: Difficulty = 'NORMAL';
  private durationSeconds = 120;
  private timeRemaining = 120;
  private isGoldenGoal = false;
  private homeScore = 0;
  private awayScore = 0;
  private homeShots = 0;
  private awayShots = 0;
  private homeShotsOnTarget = 0;
  private awayShotsOnTarget = 0;
  private homeFouls = 0;
  private awayFouls = 0;
  private homeYellowCards = 0;
  private awayYellowCards = 0;
  private homeRedCards = 0;
  private awayRedCards = 0;
  private homeInjuries = 0;
  private awayInjuries = 0;
  private homePasses = 0;
  private awayPasses = 0;
  private homeSaves = 0;
  private awaySaves = 0;
  private homePossessionTicks = 0;
  private totalPossessionTicks = 0;

  private phaseTimer = 0;
  private foulBanner: FoulBannerInfo | null = null;
  private foulBannerTimer = 0;
  private freeKickTakerId: string | null = null;
  private fouledVictimId: string | null = null;
  private foulSpotX = 0;
  private foulSpotZ = 0;
  private lastScorerTeam: TeamId | null = null;
  private lastScorerNumber: number | null = null;
  private lastScorerName: string | null = null;
  private lastScorerId: string | null = null;
  private celebrationMode: CelebrationMode = 'ALEATORIA';
  private activeCelebration: ActiveCelebration = 'AVION';
  private goalAnimElapsed = 0;
  private activePlayerId = 'HOME_9';
  private cameraMode: CameraMode = 'BROADCAST';
  private cinematicCamera = true;
  private cinematicTailTimer = 0;
  private cinematicElapsed = 0;
  private lastCinematicKind: 'FOUL' | 'THROW_IN' | 'CORNER' | null = null;
  private setPieceType: SetPieceType = 'NONE';
  private setPieceTeam: TeamId = 'HOME';
  private setPieceSpotX = 0;
  private setPieceSpotZ = 0;
  private setPieceTakerId: string | null = null;
  private setPieceGraceTimer = 0;
  private tacticMode: TacticMode = 'EQUILIBRADA';
  private gameSpeed: GameSpeedMode = 'NORMAL';
  private allowDraws = false;
  private teamPressTimer = 0;

  // Detailed Post-Match Telemetry (D3 Analytics)
  private matchElapsed = 0;
  private nextPossessionSampleSec = 10;
  private lastPassPlayerId: string | null = null;
  private lastPassTeam: TeamId | null = null;
  private lastPassTime = -99;
  private lastShotRecord: ShotRecord | null = null;
  private lastShotTime = -99;
  private shotMap: ShotRecord[] = [];
  private possessionTimeline: PossessionSample[] = [];
  private replayBuffer: ReplayFrame[] = [];
  private replaySampleTimer = 0;
  private replays: HighlightReplay[] = [];
  private activeReplay: HighlightReplay | null = null;
  private replayTime = 0;
  private replaySlowMo = true;
  private preReplaySnapshot: {
    phase: GamePhase;
    ball: { x: number; y: number; z: number; vx: number; vy: number; vz: number };
    players: Array<{
      id: string;
      x: number;
      z: number;
      vx: number;
      vz: number;
      facing: number;
      kickAnimTimer: number;
      dribbleTimer: number;
      tackleTimer: number;
      diveTimer: number;
    }>;
  } | null = null;
  private serverPlayerStats: PlayerMatchStats[] | null = null;
  private playerCounters = new Map<
    string,
    {
      goals: number;
      assists: number;
      shots: number;
      shotsOnTarget: number;
      passes: number;
      tackles: number;
      saves: number;
      fouls: number;
      touches: number;
    }
  >();

  // Squad rosters & Online Multiplayer state
  private homeRoster: TeamRoster = createDefaultRoster('HOME');
  private awayRoster: TeamRoster = createDefaultRoster('AWAY');
  private onlineTeam: TeamId | null = null;
  private onlineRoomCode: string | null = null;
  private onlineInputTimer = 0;
  private lastSentInput = { ix: 0, iz: 0, sprint: false };
  private onOnlineInput?: (ix: number, iz: number, sprint: boolean) => void;
  private onOnlineAction?: (action: OnlineActionType) => void;

  // Dynamic Weather & Stadium Atmosphere state
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private floodlightBeams: THREE.Mesh[] = [];
  private rainMesh!: THREE.InstancedMesh;
  private rainDrops: Array<{ x: number; y: number; z: number; speed: number }> = [];
  private weatherMode: WeatherMode = 'DINAMICO';
  private activeWeather: ActiveWeather = 'DESPEJADO';
  private pitchSurface: PitchSurface = 'GRASS';
  private maxAniso = 1;
  private pitchTextures: Partial<Record<PitchSurface, THREE.CanvasTexture>> = {};
  private dynamicWeatherIdx = 0;
  private weatherCycleTimer = 28;
  private currentWetness = 0;
  private currentRain = 0;
  private currentWindX = 0;
  private currentWindZ = 0;
  private lightningTimer = 8;
  private lightningFlash = 0;

  // Camera smoothing state
  private camPos = new THREE.Vector3(0, 32, 46);
  private camLook = new THREE.Vector3(0, 0, 0);
  private dynamicFov = 46;
  private titleAngle = 0.4;

  // Input state (continuous held vs edge actions)
  private heldKeys = new Set<string>();
  private touchMoveX = 0;
  private touchMoveZ = 0;
  private touchSprint = false;
  private lastAimX = 1;
  private lastAimZ = 0;
  private lastAimTimer = 0;
  private autoSwitchCooldown = 0;
  private appliedHomeKitKey = '';
  private appliedAwayKitKey = '';
  private isChargingShot = false;
  private shotCharge = 0; // 0..1

  // Callbacks to React HUD
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onContextLostChange?: (lost: boolean) => void;
  private hudSyncTimer = 0;

  constructor(
    container: HTMLElement,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onContextLostChange?: (lost: boolean) => void,
    onlineHandlers?: {
      onOnlineInput?: (ix: number, iz: number, sprint: boolean) => void;
      onOnlineAction?: (action: OnlineActionType) => void;
    },
  ) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.onContextLostChange = onContextLostChange;
    this.onOnlineInput = onlineHandlers?.onOnlineInput;
    this.onOnlineAction = onlineHandlers?.onOnlineAction;

    // 1. Software WebGL probe
    this.isSoftwareGl = this.detectSoftwareWebGL();

    // 2. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Scene, Environment Map, Fog & Camera
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x09131c);
    this.scene.fog = new THREE.Fog(0x09131c, 96, 225);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.disposables.push(envTex);
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(46, width / height, 0.5, 320);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    // 4. Three-Point Stadium Lighting & Volumetric Floodlight Cones
    this.hemiLight = new THREE.HemisphereLight(0xcbe4ff, 0x183d23, 0.86);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff4e0, 2.18);
    this.keyLight.position.set(28, 48, 32);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 140;
    this.keyLight.shadow.camera.left = -54;
    this.keyLight.shadow.camera.right = 54;
    this.keyLight.shadow.camera.top = 38;
    this.keyLight.shadow.camera.bottom = -38;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.65);
    this.rimLight.position.set(-34, 24, -36);
    this.scene.add(this.rimLight);

    // 5. Stadium, Ball & 5v5 Players
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAniso = maxAniso;
    this.stadium = createStadiumEnvironment(this.scene, maxAniso);
    if (this.stadium.pitchMat.map instanceof THREE.CanvasTexture) {
      this.pitchTextures.GRASS = this.stadium.pitchMat.map;
    }
    this.disposables.push(...this.stadium.disposables);
    this.createFloodlightBeams();
    this.createRainSystem();

    const shadowTex = createContactShadowTexture();
    this.disposables.push(shadowTex);

    const ballAssets = createBallModel(maxAniso, shadowTex);
    this.disposables.push(...ballAssets.disposables);
    this.scene.add(ballAssets.mesh, ballAssets.shadow);
    this.ball = {
      x: 0,
      y: BALL_RADIUS,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spinX: 0,
      spinY: 0,
      spinZ: 0,
      ownerId: null,
      lastTouchTeam: null,
      lastTouchPlayerId: null,
      mesh: ballAssets.mesh,
      shadow: ballAssets.shadow,
    };

    this.createTeams(shadowTex);
    this.createOfficials(shadowTex);

    // 6. Pooled InstancedMesh Particles
    const partGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    const partMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 });
    this.particleMesh = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
    this.particleMesh.frustumCulled = false;
    this.scene.add(this.particleMesh);
    this.disposables.push(partGeo, partMat);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 1,
        gravity: 14,
      });
      _mat4.makeScale(0, 0, 0);
      this.particleMesh.setMatrixAt(i, _mat4);
      _colorA.setHex(0xffffff);
      this.particleMesh.setColorAt(i, _colorA);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 7. Listeners
    this.bindEvents();
    this.resetPositionsForKickoff();
    this.syncMeshesFromState(0);
    this.emitHud();

    // Start main loop
    this.clock.start();
    this.scheduleNextFrame();
  }

  private detectSoftwareWebGL(): boolean {
    try {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch {
      return true;
    }
  }

  private createTeams(shadowTex: THREE.CanvasTexture): void {
    (['HOME', 'AWAY'] as TeamId[]).forEach((team) => {
      const roster = team === 'HOME' ? this.homeRoster : this.awayRoster;
      const kitColors = getTeamKitColors(roster, team);
      const kitKey = `${kitColors.primary}|${kitColors.secondary}`;
      if (team === 'HOME') this.appliedHomeKitKey = kitKey;
      else this.appliedAwayKitKey = kitKey;

      HOME_FORMATION.forEach((slot, idx) => {
        const member = roster.starters[idx];
        const pos = getMirrorSlot(slot, team);
        const playerNum = member ? member.number : slot.number;
        const playerName = member ? member.name : `Jugador ${slot.number}`;
        const { meshes, disposables } = createPlayerModel(
          team,
          slot.role,
          playerNum,
          playerName,
          shadowTex,
          kitColors,
        );
        this.disposables.push(...disposables);
        this.scene.add(meshes.root);

        const facing = team === 'HOME' ? 0 : Math.PI;
        this.players.push({
          id: `${team}_${slot.number}`,
          team,
          role: slot.role,
          number: playerNum,
          name: playerName,
          paceMult: member ? member.paceMult : 1,
          x: pos.x,
          z: pos.z,
          vx: 0,
          vz: 0,
          facing,
          homeX: pos.x,
          homeZ: pos.z,
          stamina: 100,
          isSprinting: false,
          tackleTimer: 0,
          tackleCooldown: 0,
          tackleHitBall: false,
          stunTimer: 0,
          kickCooldown: 0,
          kickAnimTimer: 0,
          dribbleTimer: 0,
          dribbleCooldown: 0,
          dribbleDir: 1,
          stridePhase: Math.random() * Math.PI * 2,
          diveSide: 0,
          diveTimer: 0,
          yellowCards: 0,
          sentOff: false,
          injuryLevel: 'NONE',
          injuryTimer: 0,
          meshes,
        });
      });
    });
  }

  private createOfficials(shadowTex: THREE.CanvasTexture): void {
    const refAssets = createRefereeModel(shadowTex);
    this.disposables.push(...refAssets.disposables);
    this.scene.add(refAssets.meshes.root);
    this.referee = {
      x: 0,
      z: -8.5,
      vx: 0,
      vz: 0,
      facing: Math.PI / 2,
      stridePhase: 0,
      cardTimer: 0,
      cardType: 'NONE',
      meshes: refAssets.meshes,
    };

    ([-1, 1] as Array<-1 | 1>).forEach((side) => {
      const lmAssets = createLinesmanModel(shadowTex);
      this.disposables.push(...lmAssets.disposables);
      this.scene.add(lmAssets.meshes.root);
      this.linesmen.push({
        x: side * 8,
        z: side * (PITCH_HALF_W + 1.05),
        side,
        stridePhase: 0,
        flagTimer: 0,
        meshes: lmAssets.meshes,
      });
    });
  }

  private createFloodlightBeams(): void {
    const beamGeo = new THREE.ConeGeometry(16, 48, 16, 1, true);
    beamGeo.translate(0, -24, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef9c3,
      transparent: true,
      opacity: 0.045,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.disposables.push(beamGeo, beamMat);

    const towers: Array<[number, number, number, number]> = [
      [-PITCH_HALF_L - 12, -PITCH_HALF_W - 12, -16, -8],
      [PITCH_HALF_L + 12, -PITCH_HALF_W - 12, 16, -8],
      [-PITCH_HALF_L - 12, PITCH_HALF_W + 12, -16, 8],
      [PITCH_HALF_L + 12, PITCH_HALF_W + 12, 16, 8],
    ];
    towers.forEach(([tx, tz, lx, lz]) => {
      const cone = new THREE.Mesh(beamGeo, beamMat);
      cone.position.set(tx, 25.5, tz);
      cone.lookAt(lx, 0, lz);
      this.scene.add(cone);
      this.floodlightBeams.push(cone);
    });
  }

  private createRainSystem(): void {
    const rainGeo = new THREE.BoxGeometry(0.032, 1.35, 0.032);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xcbe7ff,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, MAX_RAIN);
    this.rainMesh.frustumCulled = false;
    this.scene.add(this.rainMesh);
    this.disposables.push(rainGeo, rainMat);

    for (let i = 0; i < MAX_RAIN; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 106,
        y: Math.random() * 30,
        z: (Math.random() - 0.5) * 74,
        speed: 23 + Math.random() * 11,
      });
      _mat4.makeScale(0, 0, 0);
      this.rainMesh.setMatrixAt(i, _mat4);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  private resetMatchStatsAndDiscipline(): void {
    this.homeScore = 0;
    this.awayScore = 0;
    this.homeShots = 0;
    this.awayShots = 0;
    this.homeShotsOnTarget = 0;
    this.awayShotsOnTarget = 0;
    this.homeFouls = 0;
    this.awayFouls = 0;
    this.homeYellowCards = 0;
    this.awayYellowCards = 0;
    this.homeRedCards = 0;
    this.awayRedCards = 0;
    this.homeInjuries = 0;
    this.awayInjuries = 0;
    this.homePasses = 0;
    this.awayPasses = 0;
    this.homeSaves = 0;
    this.awaySaves = 0;
    this.homePossessionTicks = 0;
    this.totalPossessionTicks = 0;
    this.foulBanner = null;
    this.foulBannerTimer = 0;
    this.freeKickTakerId = null;
    this.fouledVictimId = null;
    this.setPieceType = 'NONE';
    this.setPieceTakerId = null;
    this.setPieceGraceTimer = 0;
    this.cinematicTailTimer = 0;
    this.cinematicElapsed = 0;
    this.lastCinematicKind = null;
    this.lastScorerTeam = null;
    this.lastScorerNumber = null;
    this.lastScorerName = null;
    this.lastScorerId = null;
    this.goalAnimElapsed = 0;
    this.teamPressTimer = 0;
    this.matchElapsed = 0;
    this.nextPossessionSampleSec = 10;
    this.lastPassPlayerId = null;
    this.lastPassTeam = null;
    this.lastPassTime = -99;
    this.lastShotRecord = null;
    this.lastShotTime = -99;
    this.shotMap = [];
    this.possessionTimeline = [{ second: 0, label: '0:00', homePct: 50 }];
    this.replayBuffer = [];
    this.replaySampleTimer = 0;
    this.replays = [];
    this.activeReplay = null;
    this.preReplaySnapshot = null;
    this.serverPlayerStats = null;
    this.playerCounters.clear();

    for (let i = 0; i < this.players.length; i++) {
      this.players[i].yellowCards = 0;
      this.players[i].sentOff = false;
      this.players[i].injuryLevel = 'NONE';
      this.players[i].injuryTimer = 0;
      this.players[i].meshes.yellowMarker.visible = false;
      this.players[i].meshes.injuryMarker.visible = false;
      this.getPlayerCounter(this.players[i].id);
    }

    if (this.referee) {
      this.referee.x = 0;
      this.referee.z = -8.5;
      this.referee.vx = 0;
      this.referee.vz = 0;
      this.referee.cardTimer = 0;
      this.referee.cardType = 'NONE';
    }
  }

  private getPlayerCounter(playerId: string) {
    let entry = this.playerCounters.get(playerId);
    if (!entry) {
      entry = {
        goals: 0,
        assists: 0,
        shots: 0,
        shotsOnTarget: 0,
        passes: 0,
        tackles: 0,
        saves: 0,
        fouls: 0,
        touches: 0,
      };
      this.playerCounters.set(playerId, entry);
    }
    return entry;
  }

  private buildPlayerStats(): PlayerMatchStats[] {
    return this.players.map((p) => {
      const c = this.getPlayerCounter(p.id);
      const rawRating =
        6.5 +
        c.goals * 1.3 +
        c.assists * 0.8 +
        c.saves * 0.45 +
        c.tackles * 0.25 +
        c.passes * 0.08 +
        c.shotsOnTarget * 0.15 -
        c.fouls * 0.25 -
        p.yellowCards * 0.4 -
        (p.sentOff ? 1.5 : 0);
      const rating = Math.round(Math.max(4.0, Math.min(10.0, rawRating)) * 10) / 10;
      return {
        id: p.id,
        team: p.team,
        role: p.role,
        number: p.number,
        name: p.name,
        goals: c.goals,
        assists: c.assists,
        shots: c.shots,
        shotsOnTarget: c.shotsOnTarget,
        passes: c.passes,
        tackles: c.tackles,
        saves: c.saves,
        fouls: c.fouls,
        yellowCards: p.yellowCards,
        sentOff: p.sentOff,
        injuryLevel: p.injuryLevel,
        stamina: Math.round(p.stamina),
        touches: c.touches,
        rating,
      };
    });
  }

  // ---- Public API for React UI ----

  public setRosters(homeRoster: TeamRoster, awayRoster: TeamRoster): void {
    this.homeRoster = cloneRoster(homeRoster);
    this.awayRoster = cloneRoster(awayRoster);
    this.syncPlayersFromRoster('HOME', this.homeRoster);
    this.syncPlayersFromRoster('AWAY', this.awayRoster);
    this.emitHud();
  }

  private syncPlayersFromRoster(team: TeamId, roster: TeamRoster): void {
    const kitColors = getTeamKitColors(roster, team);
    const chem = computeTeamChemistry(roster);
    const kitKey = `${kitColors.primary}|${kitColors.secondary}`;
    const prevKey = team === 'HOME' ? this.appliedHomeKitKey : this.appliedAwayKitKey;
    const kitChanged = kitKey !== prevKey;
    if (team === 'HOME') this.appliedHomeKitKey = kitKey;
    else this.appliedAwayKitKey = kitKey;

    const teamPlayers = this.players.filter((p) => p.team === team);
    for (let i = 0; i < teamPlayers.length; i++) {
      const p = teamPlayers[i];
      const member = roster.starters[i];
      if (!member) continue;
      const effectivePace = member.paceMult * chem.paceMult;
      if (p.number !== member.number || p.name !== member.name || kitChanged) {
        p.number = member.number;
        p.name = member.name;
        p.paceMult = effectivePace;
        updatePlayerIdentityMeshes(p.meshes, p.team, p.role, p.number, p.name, kitColors);
      } else {
        p.paceMult = effectivePace;
      }
    }
  }

  public makeSubstitution(team: TeamId, starterId: string, benchId: string): boolean {
    const roster = team === 'HOME' ? this.homeRoster : this.awayRoster;
    const isActiveMatch = this.phase !== 'TITLE' && this.tutorialStep === 'NONE';
    const res = applySubstitutionToRoster(roster, starterId, benchId, isActiveMatch);
    if (!res) return false;

    if (team === 'HOME') this.homeRoster = res.next;
    else this.awayRoster = res.next;

    const kitColors = getTeamKitColors(res.next, team);
    const teamPlayers = this.players.filter((p) => p.team === team);
    const starterIdx = res.next.starters.findIndex((m) => m.id === res.incoming.id);
    const pitchPlayer = starterIdx >= 0 ? teamPlayers[starterIdx] : undefined;

    if (pitchPlayer) {
      pitchPlayer.number = res.incoming.number;
      pitchPlayer.name = res.incoming.name;
      pitchPlayer.paceMult = res.incoming.paceMult;
      pitchPlayer.stamina = 100;
      pitchPlayer.yellowCards = 0;
      pitchPlayer.sentOff = false;
      pitchPlayer.injuryLevel = 'NONE';
      pitchPlayer.injuryTimer = 0;
      pitchPlayer.stunTimer = 0;
      pitchPlayer.meshes.yellowMarker.visible = false;
      pitchPlayer.meshes.injuryMarker.visible = false;
      updatePlayerIdentityMeshes(
        pitchPlayer.meshes,
        pitchPlayer.team,
        pitchPlayer.role,
        pitchPlayer.number,
        pitchPlayer.name,
        kitColors,
      );
      if (isActiveMatch) {
        // Bring player cleanly on from touchline if previously sent off or far out
        if (Math.abs(pitchPlayer.z) > PITCH_HALF_W - 1) {
          pitchPlayer.x = pitchPlayer.homeX;
          pitchPlayer.z = pitchPlayer.homeZ;
        }
        this.spawnParticles(pitchPlayer.x, 0.35, pitchPlayer.z, 12, 0x38bdf8, 5.0);
        soundEngine.playWhistle('SHORT');
        commentaryEngine.announceSubstitution(team, res.incoming.name, res.incoming.number, res.outgoing.name);
      }
    }

    this.emitHud();
    return true;
  }

  public startMatch(config: MatchConfig): void {
    soundEngine.unlock();
    commentaryEngine.unlock();
    this.onlineTeam = null;
    this.onlineRoomCode = null;
    this.tutorialStep = 'NONE';
    this.tutorialPassTimer = 0;
    this.difficulty = config.difficulty;
    this.durationSeconds = config.durationSeconds;
    this.timeRemaining = config.durationSeconds;
    this.isGoldenGoal = false;
    this.allowDraws = Boolean(config.allowDraws);
    this.weatherMode = config.weatherMode ?? this.weatherMode;
    if (config.pitchSurface && config.pitchSurface !== this.pitchSurface) {
      this.applyPitchSurfaceVisual(config.pitchSurface);
    }
    this.celebrationMode = config.celebrationMode ?? this.celebrationMode;
    this.tacticMode = config.tacticMode ?? this.tacticMode;
    this.gameSpeed = config.gameSpeed ?? this.gameSpeed;
    if (config.cameraMode) {
      this.cameraMode = config.cameraMode;
    }
    if (typeof config.cinematicCamera === 'boolean') {
      this.cinematicCamera = config.cinematicCamera;
    }
    if (config.homeRoster) {
      this.homeRoster = cloneRoster(config.homeRoster);
      this.homeRoster.subsUsed = 0;
    } else {
      this.homeRoster.subsUsed = 0;
    }
    if (config.awayRoster) {
      this.awayRoster = cloneRoster(config.awayRoster);
      this.awayRoster.subsUsed = 0;
    } else {
      this.awayRoster.subsUsed = 0;
    }
    this.syncPlayersFromRoster('HOME', this.homeRoster);
    this.syncPlayersFromRoster('AWAY', this.awayRoster);

    if (this.celebrationMode !== 'ALEATORIA') {
      this.activeCelebration = this.celebrationMode;
    }
    this.applyInitialWeather();
    this.resetMatchStatsAndDiscipline();
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.heldKeys.clear();

    this.resetPositionsForKickoff();
    this.phase = 'KICKOFF';
    this.phaseTimer = 0.85;
    soundEngine.playWhistle('SHORT');
    commentaryEngine.announceKickoff(this.homeRoster.teamName, this.awayRoster.teamName);
    this.emitHud();
  }

  public startOnlineMatch(team: TeamId, roomCode: string, frame: ServerMatchFrame): void {
    soundEngine.unlock();
    commentaryEngine.unlock();
    this.onlineTeam = team;
    this.onlineRoomCode = roomCode;
    this.tutorialStep = 'NONE';
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.heldKeys.clear();
    this.applyServerFrame(frame);
    commentaryEngine.announceKickoff(frame.homeRoster.teamName, frame.awayRoster.teamName);
    this.emitHud();
  }

  public exitOnlineMatch(): void {
    this.onlineTeam = null;
    this.onlineRoomCode = null;
    this.returnToTitle();
  }

  public applyServerFrame(frame: ServerMatchFrame): void {
    this.phase = frame.phase;
    this.timeRemaining = frame.timeRemaining;
    this.isGoldenGoal = frame.isGoldenGoal;
    this.phaseTimer = frame.phaseTimer;
    this.goalAnimElapsed = frame.goalAnimElapsed;
    this.homeScore = frame.homeScore;
    this.awayScore = frame.awayScore;
    this.homeShots = frame.homeShots;
    this.awayShots = frame.awayShots;
    this.homeShotsOnTarget = frame.homeShotsOnTarget;
    this.awayShotsOnTarget = frame.awayShotsOnTarget;
    this.homeFouls = frame.homeFouls;
    this.awayFouls = frame.awayFouls;
    this.homeYellowCards = frame.homeYellowCards;
    this.awayYellowCards = frame.awayYellowCards;
    this.homeRedCards = frame.homeRedCards;
    this.awayRedCards = frame.awayRedCards;
    this.homeInjuries = frame.homeInjuries;
    this.awayInjuries = frame.awayInjuries;
    this.homePasses = frame.homePasses;
    this.awayPasses = frame.awayPasses;
    this.homeSaves = frame.homeSaves;
    this.awaySaves = frame.awaySaves;
    this.homePossessionTicks = frame.homePossessionPct;
    this.totalPossessionTicks = 100;
    this.lastScorerTeam = frame.lastScorerTeam;
    this.lastScorerNumber = frame.lastScorerNumber;
    this.lastScorerName = frame.lastScorerName;
    this.lastScorerId = frame.lastScorerId;
    this.freeKickTakerId = frame.freeKickTakerId;
    this.fouledVictimId = frame.fouledVictimId;
    this.foulBanner = frame.foulBanner;
    this.weatherMode = frame.weatherMode;
    this.activeWeather = frame.activeWeather;
    this.celebrationMode = frame.celebrationMode;
    this.activeCelebration = frame.activeCelebration;
    this.homeRoster = frame.homeRoster;
    this.awayRoster = frame.awayRoster;
    this.shotMap = frame.shotMap ?? [];
    this.possessionTimeline = frame.possessionTimeline ?? [];
    this.serverPlayerStats = frame.playerStats ?? null;

    if (this.onlineTeam) {
      this.activePlayerId = this.onlineTeam === 'HOME' ? frame.activeHomeId : frame.activeAwayId;
      this.tacticMode = this.onlineTeam === 'HOME' ? frame.homeTactic : frame.awayTactic;
      const pressing = this.onlineTeam === 'HOME' ? frame.homePressActive : frame.awayPressActive;
      this.teamPressTimer = pressing ? 1 : 0;
    }

    this.ball.x = frame.ball.x;
    this.ball.y = frame.ball.y;
    this.ball.z = frame.ball.z;
    this.ball.vx = frame.ball.vx;
    this.ball.vy = frame.ball.vy;
    this.ball.vz = frame.ball.vz;
    this.ball.ownerId = frame.ball.ownerId;
    this.ball.lastTouchTeam = frame.ball.lastTouchTeam;

    if (this.referee) {
      this.referee.x = frame.referee.x;
      this.referee.z = frame.referee.z;
      this.referee.vx = frame.referee.vx;
      this.referee.vz = frame.referee.vz;
      this.referee.facing = frame.referee.facing;
      this.referee.cardTimer = frame.referee.cardTimer;
      this.referee.cardType = frame.referee.cardType;
    }

    const homeKit = getTeamKitColors(frame.homeRoster, 'HOME');
    const awayKit = getTeamKitColors(frame.awayRoster, 'AWAY');
    const homeKitKey = `${homeKit.primary}|${homeKit.secondary}`;
    const awayKitKey = `${awayKit.primary}|${awayKit.secondary}`;
    const homeKitChanged = homeKitKey !== this.appliedHomeKitKey;
    const awayKitChanged = awayKitKey !== this.appliedAwayKitKey;
    this.appliedHomeKitKey = homeKitKey;
    this.appliedAwayKitKey = awayKitKey;

    for (let i = 0; i < frame.players.length; i++) {
      const np = frame.players[i];
      const p = this.players.find((pl) => pl.id === np.id);
      if (!p) continue;
      const kitChanged = p.team === 'HOME' ? homeKitChanged : awayKitChanged;
      if (p.number !== np.number || p.name !== np.name || kitChanged) {
        p.number = np.number;
        p.name = np.name;
        updatePlayerIdentityMeshes(
          p.meshes,
          p.team,
          p.role,
          np.number,
          np.name,
          p.team === 'HOME' ? homeKit : awayKit,
        );
      }
      p.paceMult = np.paceMult;
      p.x = np.x;
      p.z = np.z;
      p.vx = np.vx;
      p.vz = np.vz;
      p.facing = np.facing;
      p.stamina = np.stamina;
      p.isSprinting = np.isSprinting;
      p.tackleTimer = np.tackleTimer;
      p.dribbleTimer = np.dribbleTimer;
      p.dribbleDir = np.dribbleDir;
      p.kickAnimTimer = np.kickAnimTimer;
      p.diveSide = np.diveSide;
      p.diveTimer = np.diveTimer;
      p.stunTimer = np.stunTimer;
      p.yellowCards = np.yellowCards;
      p.sentOff = np.sentOff;
      p.injuryLevel = np.injuryLevel;
    }
  }

  public applyServerEvent(event: ServerMatchEvent): void {
    switch (event.type) {
      case 'WHISTLE':
        soundEngine.playWhistle(event.kind);
        break;
      case 'PASS':
        soundEngine.playPass();
        break;
      case 'KICK':
        soundEngine.playKick(event.power);
        this.spawnParticles(event.x, event.y, event.z, 10, 0xe2e8f0, 5.5);
        if (event.power > 0.72) {
          this.hitstopTimer = 0.038;
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
        }
        break;
      case 'POST':
        soundEngine.playPostHit();
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.45);
        this.spawnParticles(event.x, event.y, event.z, 10, 0xfacc15, 6.5);
        commentaryEngine.announcePostHit(event.shooterName);
        break;
      case 'CLOSE_SHOT':
        commentaryEngine.announceCloseShot(event.team, event.shooterName);
        break;
      case 'TACKLE':
        soundEngine.playTackle();
        this.spawnParticles(event.x, 0.2, event.z, 8, 0x3b823c, 4.5);
        break;
      case 'TACKLE_HIT':
        soundEngine.playKick(0.55);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
        this.spawnParticles(event.x, 0.2, event.z, 10, 0x4ade80, 5.5);
        break;
      case 'DRIBBLE':
        soundEngine.playDribble();
        this.spawnParticles(event.x, 0.2, event.z, 10, 0x38bdf8, 5.2);
        break;
      case 'SAVE':
        soundEngine.playKick(0.65);
        this.spawnParticles(event.x, event.y, event.z, 8, 0x38bdf8, 5.0);
        commentaryEngine.announceSave(event.gkName);
        break;
      case 'GOAL':
        this.shakeIntensity = 0.72;
        soundEngine.playWhistle('LONG');
        soundEngine.playGoalCheer();
        this.triggerHaptic([35, 30, 55]);
        this.spawnGoalConfetti(event.team);
        this.captureGoalReplay(
          event.team,
          event.scorerName ?? this.lastScorerName ?? 'Jugador',
          event.scorerNumber ?? this.lastScorerNumber ?? 9,
          event.homeScore ?? this.homeScore,
          event.awayScore ?? this.awayScore,
        );
        commentaryEngine.announceGoal(
          event.team,
          event.scorerName ?? this.lastScorerName,
          event.scorerNumber ?? this.lastScorerNumber,
          event.homeScore ?? this.homeScore,
          event.awayScore ?? this.awayScore,
          this.homeRoster.teamName,
          this.awayRoster.teamName,
        );
        break;
      case 'FOUL':
        soundEngine.playWhistle('DOUBLE');
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
        this.spawnParticles(
          event.x,
          0.35,
          event.z,
          14,
          event.card === 'RED' ? 0xef4444 : event.hasInjury ? 0xfb7185 : 0xfacc15,
          5.5,
        );
        commentaryEngine.announceFoulAndCard(
          event.foulingTeam,
          event.playerNumber,
          event.playerName,
          event.card,
          Boolean(event.isPenalty),
          Boolean(event.fromBehind),
          event.hasInjury,
        );
        break;
      case 'SUB':
        soundEngine.playWhistle('SHORT');
        commentaryEngine.announceSubstitution(
          event.team,
          event.incomingName,
          event.incomingNumber,
          event.outgoingName,
        );
        break;
      case 'FULL_TIME':
        soundEngine.playWhistle('LONG');
        commentaryEngine.announceFullTime(
          event.homeScore,
          event.awayScore,
          this.homeRoster.teamName,
          this.awayRoster.teamName,
        );
        break;
    }
  }

  private applyInitialWeather(): void {
    this.lightningFlash = 0;
    this.lightningTimer = 7 + Math.random() * 6;
    if (this.weatherMode === 'DINAMICO') {
      this.dynamicWeatherIdx = 0;
      this.activeWeather = DYNAMIC_WEATHER_SEQUENCE[0];
      this.weatherCycleTimer = Math.max(18, Math.min(32, this.durationSeconds * 0.25));
    } else {
      this.activeWeather = this.weatherMode;
    }
  }

  public cycleWeatherMode(): void {
    const order: WeatherMode[] = ['DINAMICO', 'DESPEJADO', 'LLUVIA', 'TORMENTA', 'NIEBLA'];
    const idx = order.indexOf(this.weatherMode);
    this.weatherMode = order[(idx + 1) % order.length];
    if (this.weatherMode === 'DINAMICO') {
      this.dynamicWeatherIdx = (this.dynamicWeatherIdx + 1) % DYNAMIC_WEATHER_SEQUENCE.length;
      this.activeWeather = DYNAMIC_WEATHER_SEQUENCE[this.dynamicWeatherIdx];
      this.weatherCycleTimer = 26;
    } else {
      this.activeWeather = this.weatherMode;
    }
    this.emitHud();
  }

  public setPitchSurface(surface: PitchSurface): void {
    this.applyPitchSurfaceVisual(surface);
    this.emitHud();
  }

  private applyPitchSurfaceVisual(surface: PitchSurface): void {
    this.pitchSurface = surface;
    let tex = this.pitchTextures[surface];
    if (!tex) {
      tex = createPitchTexture(this.maxAniso, surface);
      this.pitchTextures[surface] = tex;
      this.disposables.push(tex);
    }
    if (this.stadium.pitchMat.map !== tex) {
      this.stadium.pitchMat.map = tex;
      this.stadium.pitchMat.needsUpdate = true;
    }
  }

  public cycleCelebrationMode(): void {
    const order: CelebrationMode[] = ['ALEATORIA', ...CELEBRATION_TYPES];
    const idx = order.indexOf(this.celebrationMode);
    this.celebrationMode = order[(idx + 1) % order.length];
    if (this.celebrationMode !== 'ALEATORIA') {
      this.activeCelebration = this.celebrationMode;
    }
    this.emitHud();
  }

  public startTutorial(): void {
    soundEngine.unlock();
    this.difficulty = 'FACIL';
    this.tutorialStep = 'TOUCH';
    this.tutorialPassTimer = 0;
    this.isGoldenGoal = false;
    this.resetMatchStatsAndDiscipline();
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.heldKeys.clear();

    this.resetPositionsForKickoff();

    // Arrange clean practice scenario
    const striker = this.players.find((p) => p.id === 'HOME_9');
    const mate = this.players.find((p) => p.id === 'HOME_10');
    const def = this.players.find((p) => p.id === 'AWAY_4');
    if (striker) {
      striker.x = -7;
      striker.z = 0;
      striker.facing = 0;
    }
    if (mate) {
      mate.x = 12;
      mate.z = 9;
      mate.facing = Math.PI;
    }
    if (def) {
      def.x = 7;
      def.z = -1.2;
      def.facing = Math.PI;
    }

    this.ball.x = 0;
    this.ball.z = 0;
    this.ball.y = BALL_RADIUS;
    this.activePlayerId = 'HOME_9';
    this.phase = 'PLAYING';
    soundEngine.playWhistle('SHORT');
    this.emitHud();
  }

  public returnToTitle(): void {
    this.phase = 'TITLE';
    this.tutorialStep = 'NONE';
    this.tutorialPassTimer = 0;
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.heldKeys.clear();
    this.resetMatchStatsAndDiscipline();
    this.resetPositionsForKickoff();
    this.emitHud();
  }

  public togglePause(): void {
    if (this.onlineTeam) return; // Online matches keep running server-authoritatively
    if (this.phase === 'PLAYING' || this.phase === 'KICKOFF') {
      this.phase = 'PAUSED';
      this.heldKeys.clear();
      this.isChargingShot = false;
      this.shotCharge = 0;
      this.emitHud();
    } else if (this.phase === 'PAUSED') {
      this.phase = 'PLAYING';
      this.clock.getDelta();
      this.emitHud();
    }
  }

  public toggleCameraMode(): void {
    this.cameraMode = this.cameraMode === 'BROADCAST' ? 'CHASE' : 'BROADCAST';
    this.emitHud();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitHud();
  }

  public toggleCinematicCamera(): void {
    this.cinematicCamera = !this.cinematicCamera;
    this.emitHud();
  }

  public setCinematicCamera(enabled: boolean): void {
    this.cinematicCamera = enabled;
    this.emitHud();
  }

  public setGameSpeed(speed: GameSpeedMode): void {
    this.gameSpeed = speed;
    this.emitHud();
  }

  public setTacticMode(tactic: TacticMode): void {
    this.tacticMode = tactic;
    this.emitHud();
  }

  public cycleTacticMode(): void {
    if (this.onlineTeam) {
      this.onOnlineAction?.('TACTIC_CYCLE');
      return;
    }
    const order: TacticMode[] = ['EQUILIBRADA', 'OFENSIVA', 'DEFENSIVA'];
    const idx = order.indexOf(this.tacticMode);
    this.tacticMode = order[(idx + 1) % order.length];
    this.emitHud();
  }

  public toggleMute(): void {
    soundEngine.toggleMute();
    commentaryEngine.setGlobalMuted(soundEngine.isMuted());
    this.emitHud();
  }

  public toggleCommentary(): void {
    commentaryEngine.unlock();
    commentaryEngine.toggleEnabled();
    this.emitHud();
  }

  public setCommentaryEnabled(enabled: boolean): void {
    commentaryEngine.setEnabled(enabled);
    this.emitHud();
  }

  // Highlight Replay Playback Controls
  public playReplay(replay: HighlightReplay): void {
    if (!replay || replay.frames.length < 2) return;
    if (!this.preReplaySnapshot) {
      this.preReplaySnapshot = {
        phase: this.phase,
        ball: {
          x: this.ball.x,
          y: this.ball.y,
          z: this.ball.z,
          vx: this.ball.vx,
          vy: this.ball.vy,
          vz: this.ball.vz,
        },
        players: this.players.map((p) => ({
          id: p.id,
          x: p.x,
          z: p.z,
          vx: p.vx,
          vz: p.vz,
          facing: p.facing,
          kickAnimTimer: p.kickAnimTimer,
          dribbleTimer: p.dribbleTimer,
          tackleTimer: p.tackleTimer,
          diveTimer: p.diveTimer,
        })),
      };
    }
    this.syncPlayersFromRoster('HOME', { ...this.homeRoster, primaryColor: replay.homeKit.primary, secondaryColor: replay.homeKit.secondary });
    this.syncPlayersFromRoster('AWAY', { ...this.awayRoster, primaryColor: replay.awayKit.primary, secondaryColor: replay.awayKit.secondary });
    this.activeReplay = replay;
    this.replayTime = 0;
    this.emitHud();
  }

  public stopReplay(): void {
    if (!this.activeReplay) return;
    this.activeReplay = null;
    this.replayTime = 0;
    if (this.preReplaySnapshot) {
      const snap = this.preReplaySnapshot;
      this.preReplaySnapshot = null;
      this.ball.x = snap.ball.x;
      this.ball.y = snap.ball.y;
      this.ball.z = snap.ball.z;
      this.ball.vx = snap.ball.vx;
      this.ball.vy = snap.ball.vy;
      this.ball.vz = snap.ball.vz;
      for (let i = 0; i < snap.players.length; i++) {
        const sp = snap.players[i];
        const p = this.players.find((pl) => pl.id === sp.id);
        if (!p) continue;
        p.x = sp.x;
        p.z = sp.z;
        p.vx = sp.vx;
        p.vz = sp.vz;
        p.facing = sp.facing;
        p.kickAnimTimer = sp.kickAnimTimer;
        p.dribbleTimer = sp.dribbleTimer;
        p.tackleTimer = sp.tackleTimer;
        p.diveTimer = sp.diveTimer;
      }
    }
    this.syncPlayersFromRoster('HOME', this.homeRoster);
    this.syncPlayersFromRoster('AWAY', this.awayRoster);
    this.syncMeshesFromState(0.016);
    this.emitHud();
  }

  public toggleReplaySlowMo(): void {
    this.replaySlowMo = !this.replaySlowMo;
    this.emitHud();
  }

  private recordReplaySample(dt: number): void {
    this.replaySampleTimer += dt;
    if (this.replaySampleTimer < 1 / 30) return;
    this.replaySampleTimer = 0;
    const t = this.replayBuffer.length > 0 ? this.replayBuffer[this.replayBuffer.length - 1].t + 1 / 30 : 0;
    this.replayBuffer.push({
      t,
      ball: {
        x: Math.round(this.ball.x * 100) / 100,
        y: Math.round(this.ball.y * 100) / 100,
        z: Math.round(this.ball.z * 100) / 100,
      },
      players: this.players.map((p) => ({
        id: p.id,
        x: Math.round(p.x * 100) / 100,
        z: Math.round(p.z * 100) / 100,
        facing: Math.round(p.facing * 100) / 100,
        kick: Math.round(p.kickAnimTimer * 100) / 100,
        dribble: Math.round(p.dribbleTimer * 100) / 100,
        tackle: Math.round(p.tackleTimer * 100) / 100,
        dive: Math.round(p.diveTimer * 100) / 100,
      })),
    });
    if (this.replayBuffer.length > 165) {
      this.replayBuffer.shift();
    }
  }

  private captureGoalReplay(
    scoringTeam: TeamId,
    scorerName: string,
    scorerNumber: number,
    homeScore: number,
    awayScore: number,
  ): void {
    if (this.replayBuffer.length < 8) return;
    const t0 = this.replayBuffer[0].t;
    const frames = this.replayBuffer.map((f) => ({
      t: Math.round((f.t - t0) * 1000) / 1000,
      ball: { ...f.ball },
      players: f.players.map((p) => ({ ...p })),
    }));
    const s = Math.max(0, Math.round(this.matchElapsed));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    const replay: HighlightReplay = {
      id: `rep-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      title: `Gol de #${scorerNumber} ${scorerName}`,
      scorerName,
      scorerNumber,
      scoringTeam,
      homeTeamName: this.homeRoster.teamName,
      awayTeamName: this.awayRoster.teamName,
      homeScore,
      awayScore,
      homeKit: getTeamKitColors(this.homeRoster, 'HOME'),
      awayKit: getTeamKitColors(this.awayRoster, 'AWAY'),
      matchClockLabel: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
      createdAt: Date.now(),
      frames,
    };
    this.replays = [replay, ...this.replays].slice(0, 5);
  }

  private updateReplayPlayback(dt: number): void {
    const replay = this.activeReplay;
    if (!replay || replay.frames.length < 2) return;
    const totalDur = Math.max(0.5, replay.frames[replay.frames.length - 1].t);
    const speed = this.replaySlowMo ? 0.52 : 1.0;
    this.replayTime = (this.replayTime + dt * speed) % totalDur;

    // Locate surrounding frames
    let idx = 0;
    for (let i = 0; i < replay.frames.length - 1; i++) {
      if (replay.frames[i + 1].t >= this.replayTime) {
        idx = i;
        break;
      }
    }
    const fa = replay.frames[idx];
    const fb = replay.frames[Math.min(replay.frames.length - 1, idx + 1)];
    const span = Math.max(0.0001, fb.t - fa.t);
    const alpha = Math.max(0, Math.min(1, (this.replayTime - fa.t) / span));

    const prevBx = this.ball.x;
    const prevBz = this.ball.z;
    this.ball.x = fa.ball.x + (fb.ball.x - fa.ball.x) * alpha;
    this.ball.y = fa.ball.y + (fb.ball.y - fa.ball.y) * alpha;
    this.ball.z = fa.ball.z + (fb.ball.z - fa.ball.z) * alpha;
    this.ball.vx = dt > 0 ? (this.ball.x - prevBx) / dt : 0;
    this.ball.vz = dt > 0 ? (this.ball.z - prevBz) / dt : 0;

    for (let i = 0; i < fa.players.length; i++) {
      const pa = fa.players[i];
      const pb = fb.players[i] ?? pa;
      const p = this.players.find((pl) => pl.id === pa.id);
      if (!p) continue;
      const prevPx = p.x;
      const prevPz = p.z;
      p.x = pa.x + (pb.x - pa.x) * alpha;
      p.z = pa.z + (pb.z - pa.z) * alpha;
      p.vx = dt > 0 ? (p.x - prevPx) / dt : 0;
      p.vz = dt > 0 ? (p.z - prevPz) / dt : 0;
      let diff = pb.facing - pa.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      p.facing = pa.facing + diff * alpha;
      p.kickAnimTimer = pa.kick;
      p.dribbleTimer = pa.dribble;
      p.tackleTimer = pa.tackle;
      p.diveTimer = pa.dive;
    }

    this.syncMeshesFromState(dt);
    // Cinematic tight broadcast replay camera tracking the ball
    _vec3A.set(this.ball.x * 0.85 - 5, 13.5, this.ball.z * 0.55 + 21.5);
    _vec3B.set(this.ball.x, Math.max(0.8, this.ball.y * 0.6), this.ball.z * 0.85);
    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _vec3A.x, 6.2, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _vec3A.y, 6.2, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _vec3A.z, 6.2, dt);
    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _vec3B.x, 7.5, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _vec3B.y, 7.5, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _vec3B.z, 7.5, dt);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  // Touch & virtual pad helpers
  public setTouchMove(nx: number, nz: number): void {
    this.touchMoveX = nx;
    this.touchMoveZ = nz;
  }

  public setTouchSprint(sprinting: boolean): void {
    this.touchSprint = sprinting;
  }

  public triggerPassOrSwitch(): void {
    soundEngine.unlock();
    if (this.phase !== 'PLAYING') return;
    if (this.onlineTeam) {
      this.onOnlineAction?.('PASS_SWITCH');
      return;
    }
    this.handlePassOrSwitchAction();
  }

  public triggerThroughPass(): void {
    soundEngine.unlock();
    if (this.phase !== 'PLAYING') return;
    if (this.onlineTeam) {
      this.onOnlineAction?.('THROUGH_PASS');
      return;
    }
    const active = this.getActivePlayer();
    const distToBall = Math.hypot(this.ball.x - active.x, this.ball.z - active.z);
    if (
      (this.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.4 && this.ball.y < 2.0)) &&
      active.kickCooldown <= 0
    ) {
      // Find most advanced forward teammate and lead them well ahead into space
      let bestMate: PlayerState | null = null;
      let bestScore = -Infinity;
      for (let i = 0; i < this.players.length; i++) {
        const mate = this.players[i];
        if (mate.sentOff || mate.team !== 'HOME' || mate.id === active.id || mate.role === 'GK') continue;
        const dx = mate.x - active.x;
        const d = Math.hypot(dx, mate.z - active.z);
        if (d < 3 || d > 54) continue;
        const score = mate.x * 1.4 - d * 0.15;
        if (score > bestScore) {
          bestScore = score;
          bestMate = mate;
        }
      }
      if (bestMate) {
        const leadX = Math.min(PITCH_HALF_L - 4, bestMate.x + Math.max(4.5, bestMate.vx * 0.65));
        const leadZ = Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, bestMate.z + bestMate.vz * 0.5));
        const px = leadX - this.ball.x;
        const pz = leadZ - this.ball.z;
        const dist = Math.hypot(px, pz) || 1;
        this.performPass(active, px / dist, pz / dist, Math.min(1, Math.max(0.55, dist / 24)));
        this.activePlayerId = bestMate.id;
      } else {
        const dirX = Math.cos(active.facing);
        const dirZ = Math.sin(active.facing);
        this.performPass(active, dirX, dirZ, 0.88);
      }
      this.emitHud();
    } else {
      this.triggerTeamPress();
    }
  }

  public triggerChipShot(): void {
    soundEngine.unlock();
    if (this.phase !== 'PLAYING') return;
    if (this.onlineTeam) {
      this.onOnlineAction?.('CHIP_SHOT');
      return;
    }
    const active = this.getActivePlayer();
    const distToBall = Math.hypot(this.ball.x - active.x, this.ball.z - active.z);
    if (
      (this.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.5 && this.ball.y < 2.2)) &&
      active.kickCooldown <= 0
    ) {
      const { ix, iz } = this.getInputMoveVector();
      let dirX = Math.hypot(ix, iz) > 0.15 ? ix : Math.cos(active.facing);
      let dirZ = Math.hypot(ix, iz) > 0.15 ? iz : Math.sin(active.facing);

      // If in defensive half, clear high & wide; otherwise lofted chip shot toward goal
      if (active.x < -8) {
        dirX = Math.max(0.65, dirX);
        const dLen = Math.hypot(dirX, dirZ) || 1;
        this.performShoot(active, dirX / dLen, dirZ / dLen, 0.72, 0.88);
      } else {
        const toGoalX = PITCH_HALF_L - active.x;
        const toGoalZ = 0 - active.z;
        const gLen = Math.hypot(toGoalX, toGoalZ) || 1;
        const gx = toGoalX / gLen;
        const gz = toGoalZ / gLen;
        if (dirX * gx + dirZ * gz > 0.45) {
          dirX = dirX * 0.55 + gx * 0.45;
          dirZ = dirZ * 0.55 + gz * 0.45;
        }
        const dLen = Math.hypot(dirX, dirZ) || 1;
        this.performShoot(active, dirX / dLen, dirZ / dLen, 0.52, 0.92);
      }
    } else {
      this.attemptPlayerTackle(active);
    }
  }

  public triggerTeamPress(): void {
    soundEngine.unlock();
    if (this.phase !== 'PLAYING') return;
    if (this.onlineTeam) {
      this.onOnlineAction?.('PRESS_TOGGLE');
      return;
    }
    this.teamPressTimer = this.teamPressTimer > 0.25 ? 0 : 3.2;
    this.emitHud();
  }

  public startShotCharge(): void {
    soundEngine.unlock();
    if (this.phase !== 'PLAYING') return;
    if (this.onlineTeam) {
      const active = this.getActivePlayer();
      const dist = Math.hypot(this.ball.x - active.x, this.ball.z - active.z);
      if (this.ball.ownerId === active.id || (dist < PLAYER_RADIUS + 2.4 && this.ball.y < 2.2)) {
        this.isChargingShot = true;
      }
      this.onOnlineAction?.('SHOOT_START');
      return;
    }
    const active = this.getActivePlayer();
    const dist = Math.hypot(this.ball.x - active.x, this.ball.z - active.z);
    if (this.ball.ownerId === active.id || (dist < PLAYER_RADIUS + 2.4 && this.ball.y < 2.2)) {
      this.isChargingShot = true;
    } else {
      this.attemptPlayerTackle(active);
    }
  }

  public releaseShotCharge(): void {
    if (this.onlineTeam) {
      this.isChargingShot = false;
      this.shotCharge = 0;
      if (this.phase === 'PLAYING') {
        this.onOnlineAction?.('SHOOT_RELEASE');
      }
      return;
    }
    if (!this.isChargingShot) return;
    const power = Math.max(0.32, this.shotCharge);
    this.isChargingShot = false;
    this.shotCharge = 0;
    if (this.phase === 'PLAYING') {
      this.executeHumanShot(power);
    }
  }

  public triggerDribbleMove(): void {
    soundEngine.unlock();
    if (this.phase !== 'PLAYING') return;
    if (this.onlineTeam) {
      this.onOnlineAction?.('DRIBBLE');
      return;
    }
    const active = this.getActivePlayer();
    if (active.dribbleCooldown > 0 || active.dribbleTimer > 0 || active.stunTimer > 0 || active.tackleTimer > 0) {
      return;
    }

    const { ix, iz } = this.getInputMoveVector();
    const hasInput = Math.hypot(ix, iz) > 0.12;
    active.dribbleDir = active.dribbleDir === 1 ? -1 : 1;

    if (hasInput) {
      active.facing = Math.atan2(iz, ix) + active.dribbleDir * 0.24;
    } else {
      active.facing += active.dribbleDir * 0.42;
    }

    active.dribbleTimer = DRIBBLE_DURATION;
    active.dribbleCooldown = DRIBBLE_COOLDOWN;

    // Ankle-breaker feint against nearby defenders
    for (let i = 0; i < this.players.length; i++) {
      const opp = this.players[i];
      if (opp.team === active.team) continue;
      const dx = opp.x - active.x;
      const dz = opp.z - active.z;
      if (dx * dx + dz * dz < 2.85 * 2.85) {
        opp.stunTimer = 0.38;
      }
    }

    soundEngine.playDribble();
    this.spawnParticles(active.x, 0.2, active.z, 10, 0x38bdf8, 5.2);

    if (this.tutorialStep === 'DRIBBLE') {
      this.tutorialStep = 'PASS';
      const mate = this.players.find((p) => p.id === 'HOME_10');
      if (mate) {
        mate.x = Math.min(26, active.x + 11);
        mate.z = active.z > 0 ? -9 : 9;
      }
    }
    this.emitHud();
  }

  // ---- Input & Lifecycle Listeners ----

  private onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) {
      e.preventDefault();
    }
    soundEngine.unlock();
    commentaryEngine.unlock();

    if (e.repeat) return;

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'PLAYING' || this.phase === 'KICKOFF' || this.phase === 'PAUSED') {
        this.togglePause();
      }
      return;
    }

    if (e.code === 'KeyC') {
      this.toggleCameraMode();
      return;
    }

    if (e.code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (e.code === 'KeyV') {
      this.toggleCommentary();
      return;
    }

    if (this.phase !== 'PLAYING') return;

    this.heldKeys.add(e.code);

    if (e.code === 'KeyE' || e.code === 'KeyX' || e.code === 'KeyJ') {
      this.triggerPassOrSwitch();
    }

    if (e.code === 'KeyU') {
      this.triggerThroughPass();
    }

    if (e.code === 'KeyI') {
      this.triggerChipShot();
    }

    if (e.code === 'KeyR') {
      this.triggerTeamPress();
    }

    if (e.code === 'Tab') {
      this.cycleTacticMode();
    }

    if (e.code === 'KeyQ' || e.code === 'KeyF') {
      this.triggerDribbleMove();
    }

    if (e.code === 'Space' || e.code === 'KeyK') {
      this.startShotCharge();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
    if (e.code === 'Space' || e.code === 'KeyK') {
      this.releaseShotCharge();
    }
  };

  private onWindowBlur = () => {
    this.heldKeys.clear();
    this.touchMoveX = 0;
    this.touchMoveZ = 0;
    this.touchSprint = false;
    this.isChargingShot = false;
    this.shotCharge = 0;
  };

  private onVisibilityChange = () => {
    if (document.hidden) {
      this.onWindowBlur();
    }
  };

  private onResize = () => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private onWebGLContextLost = (e: Event) => {
    e.preventDefault();
    this.onContextLostChange?.(true);
  };

  private onWebGLContextRestored = () => {
    this.onContextLostChange?.(false);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('resize', this.onResize);
    this.renderer.domElement.addEventListener('webglcontextlost', this.onWebGLContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onWebGLContextRestored);
  }

  // ---- Core Gameplay Actions ----

  private getActivePlayer(): PlayerState {
    return this.players.find((p) => p.id === this.activePlayerId) || this.players[4];
  }

  private resetPositionsForKickoff(): void {
    this.ball.x = 0;
    this.ball.y = BALL_RADIUS;
    this.ball.z = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.spinX = 0;
    this.ball.spinY = 0;
    this.ball.spinZ = 0;
    this.ball.ownerId = null;
    this.ball.lastTouchTeam = null;
    this.ball.lastTouchPlayerId = null;

    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      p.vx = 0;
      p.vz = 0;
      p.stamina = 100;
      p.tackleTimer = 0;
      p.tackleCooldown = 0;
      p.tackleHitBall = false;
      p.stunTimer = 0;
      p.kickCooldown = 0;
      p.kickAnimTimer = 0;
      p.dribbleTimer = 0;
      p.dribbleCooldown = 0;
      p.diveTimer = 0;
      p.diveSide = 0;
      if (p.sentOff) {
        p.x = (p.team === 'HOME' ? -10 : 10) + (p.number % 4) * 2.1;
        p.z = -(PITCH_HALF_W + 2.6);
        p.facing = Math.PI / 2;
      } else {
        p.x = p.homeX;
        p.z = p.homeZ;
        p.facing = p.team === 'HOME' ? 0 : Math.PI;
      }
    }

    const active = this.players.find((p) => p.id === this.activePlayerId && !p.sentOff && p.role !== 'GK');
    if (!active) {
      const fallback = this.players.find((p) => p.team === 'HOME' && !p.sentOff && p.role !== 'GK');
      this.activePlayerId = fallback ? fallback.id : 'HOME_9';
    }
  }

  private getInputMoveVector(): { ix: number; iz: number; sprint: boolean } {
    let rawX = this.touchMoveX;
    let rawZ = this.touchMoveZ;

    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) rawX -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) rawX += 1;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) rawZ -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) rawZ += 1;

    const len = Math.hypot(rawX, rawZ);
    if (len > 1) {
      rawX /= len;
      rawZ /= len;
    }

    const sprint =
      this.touchSprint ||
      this.heldKeys.has('ShiftLeft') ||
      this.heldKeys.has('ShiftRight') ||
      Math.hypot(this.touchMoveX, this.touchMoveZ) > 0.86;

    // In CHASE mode, camera looks toward opponent goal (+X for HOME, -X for AWAY)
    if (this.cameraMode === 'CHASE' && len > 0.01) {
      if (this.onlineTeam === 'AWAY') {
        return { ix: rawZ, iz: -rawX, sprint };
      }
      return { ix: -rawZ, iz: rawX, sprint };
    }

    return { ix: rawX, iz: rawZ, sprint };
  }

  private triggerHaptic(ms: number | number[]): void {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore on unsupported browsers
      }
    }
  }

  private getEffectiveAimDirection(active: PlayerState): { dirX: number; dirZ: number } {
    const { ix, iz } = this.getInputMoveVector();
    if (Math.hypot(ix, iz) > 0.15) {
      const len = Math.hypot(ix, iz) || 1;
      return { dirX: ix / len, dirZ: iz / len };
    }
    if (this.lastAimTimer > 0) {
      return { dirX: this.lastAimX, dirZ: this.lastAimZ };
    }
    return { dirX: Math.cos(active.facing), dirZ: Math.sin(active.facing) };
  }

  private handlePassOrSwitchAction(): void {
    const active = this.getActivePlayer();
    const distToBall = Math.hypot(this.ball.x - active.x, this.ball.z - active.z);

    // If active player has or is near the ball -> PASS to best-aligned teammate
    if (
      (this.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.4 && this.ball.y < 2.1)) &&
      active.kickCooldown <= 0
    ) {
      const { dirX: nx, dirZ: nz } = this.getEffectiveAimDirection(active);

      // Score teammates by alignment with aim direction + reasonable pass distance
      let bestMate: PlayerState | null = null;
      let bestScore = -Infinity;
      for (let i = 0; i < this.players.length; i++) {
        const mate = this.players[i];
        if (mate.sentOff || mate.team !== 'HOME' || mate.id === active.id) continue;
        const dx = mate.x - active.x;
        const dz = mate.z - active.z;
        const d = Math.hypot(dx, dz);
        if (d < 2 || d > 54) continue;
        const dot = (dx / d) * nx + (dz / d) * nz;
        if (dot > 0.08) {
          const score = dot * 2.25 - d * 0.022;
          if (score > bestScore) {
            bestScore = score;
            bestMate = mate;
          }
        }
      }

      if (bestMate) {
        const leadX = bestMate.x + bestMate.vx * 0.28;
        const leadZ = bestMate.z + bestMate.vz * 0.28;
        const px = leadX - this.ball.x;
        const pz = leadZ - this.ball.z;
        const dist = Math.hypot(px, pz) || 1;
        this.performPass(active, px / dist, pz / dist, Math.min(1, dist / 26));
        if (bestMate.role !== 'GK') {
          this.activePlayerId = bestMate.id;
        }
      } else {
        this.performPass(active, nx, nz, 0.58);
      }
      this.triggerHaptic(12);
      return;
    }

    // Otherwise SWITCH to outfield HOME player closest to ball (excluding current if possible)
    let bestId = this.activePlayerId;
    let bestDist = Infinity;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.sentOff || p.team !== 'HOME' || p.role === 'GK' || p.id === this.activePlayerId) continue;
      const d = Math.hypot(p.x - this.ball.x, p.z - this.ball.z);
      if (d < bestDist) {
        bestDist = d;
        bestId = p.id;
      }
    }
    this.activePlayerId = bestId;
    this.autoSwitchCooldown = 0.65;
    this.emitHud();
  }

  private executeHumanShot(power: number): void {
    const active = this.getActivePlayer();
    const distToBall = Math.hypot(this.ball.x - active.x, this.ball.z - active.z);
    if (
      (this.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.6 && this.ball.y < 2.2)) &&
      active.kickCooldown <= 0
    ) {
      let { dirX, dirZ } = this.getEffectiveAimDirection(active);

      // Smart goal-corner assist when aiming generally toward opponent goal
      const oppGk = this.players.find((p) => p.team === 'AWAY' && p.role === 'GK');
      const targetCornerZ = oppGk ? (oppGk.z > 0.4 ? -GOAL_HALF_W * 0.62 : oppGk.z < -0.4 ? GOAL_HALF_W * 0.62 : (active.z >= 0 ? -GOAL_HALF_W * 0.52 : GOAL_HALF_W * 0.52)) : 0;
      const toGoalX = PITCH_HALF_L - active.x;
      const toGoalZ = targetCornerZ - active.z;
      const gLen = Math.hypot(toGoalX, toGoalZ) || 1;
      const gx = toGoalX / gLen;
      const gz = toGoalZ / gLen;
      if (dirX * gx + dirZ * gz > 0.56) {
        dirX = dirX * 0.62 + gx * 0.38;
        dirZ = dirZ * 0.62 + gz * 0.38;
      }

      const dLen = Math.hypot(dirX, dirZ) || 1;
      const loft = 0.24 + power * 0.42;
      this.performShoot(active, dirX / dLen, dirZ / dLen, power, loft);
      this.triggerHaptic(18);
    } else {
      this.attemptPlayerTackle(active);
    }
  }

  private attemptPlayerTackle(player: PlayerState): void {
    if (player.sentOff || player.tackleCooldown > 0 || player.tackleTimer > 0 || player.stunTimer > 0) return;
    // Slightly steer lunge toward nearby ball carrier for responsive mobile defending
    const dxBall = this.ball.x - player.x;
    const dzBall = this.ball.z - player.z;
    const distBall = Math.hypot(dxBall, dzBall);
    if (distBall > 0.2 && distBall < 5.5) {
      const toBallAngle = Math.atan2(dzBall, dxBall);
      let diff = toBallAngle - player.facing;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < 1.15) {
        player.facing += diff * 0.72;
      }
    }
    player.tackleTimer = TACKLE_DURATION;
    player.tackleCooldown = TACKLE_COOLDOWN;
    player.tackleHitBall = false;
    soundEngine.playTackle();
    this.triggerHaptic(14);
    this.spawnParticles(player.x, 0.2, player.z, 8, 0x3b823c, 4.5);
  }

  private performPass = (player: PlayerState, dirX: number, dirZ: number, powerNorm: number): void => {
    const chem = computeTeamChemistry(player.team === 'HOME' ? this.homeRoster : this.awayRoster);
    const speed = (15.5 + powerNorm * 10.5) * chem.passMult;
    this.ball.ownerId = null;
    this.ball.vx = dirX * speed + player.vx * 0.2;
    this.ball.vz = dirZ * speed + player.vz * 0.2;
    this.ball.vy = Math.max(this.ball.vy, 1.4 + powerNorm * 1.4);
    this.ball.spinY = 0;
    this.ball.lastTouchTeam = player.team;
    this.ball.lastTouchPlayerId = player.id;
    player.kickCooldown = 0.22;
    player.kickAnimTimer = 0.22;
    player.facing = Math.atan2(dirZ, dirX);

    if (this.phase === 'PLAYING' && this.tutorialStep === 'NONE') {
      if (player.team === 'HOME') this.homePasses += 1;
      else this.awayPasses += 1;
      const counter = this.getPlayerCounter(player.id);
      counter.passes += 1;
      counter.touches += 1;
      this.lastPassPlayerId = player.id;
      this.lastPassTeam = player.team;
      this.lastPassTime = this.matchElapsed;
    }

    soundEngine.playPass();

    if (this.tutorialStep === 'PASS' && player.team === 'HOME') {
      this.tutorialPassTimer = 0.55;
    }
  };

  private performShoot = (
    player: PlayerState,
    dirX: number,
    dirZ: number,
    powerNorm: number,
    loft: number,
  ): void => {
    const speed = 21 + powerNorm * 16.5;
    this.ball.ownerId = null;
    this.ball.vx = dirX * speed;
    this.ball.vz = dirZ * speed;
    this.ball.vy = 2.8 + loft * 9.5;
    // Slight curl spin based on lateral angle
    this.ball.spinY = -dirZ * 2.4 * powerNorm;
    this.ball.lastTouchTeam = player.team;
    this.ball.lastTouchPlayerId = player.id;
    player.kickCooldown = 0.28;
    player.kickAnimTimer = 0.28;
    player.facing = Math.atan2(dirZ, dirX);

    // Track total shots, shots on target & 2D shot map toward opponent goal
    const towardOppGoal = player.team === 'HOME' ? dirX > 0.3 : dirX < -0.3;
    if (towardOppGoal && player.role !== 'GK' && this.tutorialStep === 'NONE') {
      const counter = this.getPlayerCounter(player.id);
      counter.shots += 1;
      counter.touches += 1;
      if (player.team === 'HOME') this.homeShots += 1;
      else this.awayShots += 1;

      let onTarget = false;
      const oppGoalX = player.team === 'HOME' ? PITCH_HALF_L : -PITCH_HALF_L;
      const tGoal = (oppGoalX - this.ball.x) / dirX;
      if (tGoal > 0) {
        const projZ = this.ball.z + dirZ * tGoal;
        if (Math.abs(projZ) <= GOAL_HALF_W + 0.55) {
          onTarget = true;
          counter.shotsOnTarget += 1;
          if (player.team === 'HOME') this.homeShotsOnTarget += 1;
          else this.awayShotsOnTarget += 1;
        }
      }

      const shotRec: ShotRecord = {
        x: Math.round(this.ball.x * 10) / 10,
        z: Math.round(this.ball.z * 10) / 10,
        team: player.team,
        playerId: player.id,
        playerNumber: player.number,
        playerName: player.name,
        onTarget,
        isGoal: false,
        matchSecond: Math.round(this.matchElapsed),
      };
      this.shotMap.push(shotRec);
      this.lastShotRecord = shotRec;
      this.lastShotTime = this.matchElapsed;
    }

    soundEngine.playKick(powerNorm);
    this.spawnParticles(this.ball.x, this.ball.y, this.ball.z, 10, 0xe2e8f0, 5.5);

    if (powerNorm > 0.72) {
      this.hitstopTimer = 0.038;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.38);
    }
  };

  private handleFoul(tackler: PlayerState, victim: PlayerState, fromBehind: boolean): void {
    if (this.phase !== 'PLAYING' || this.tutorialStep !== 'NONE') return;

    this.getPlayerCounter(tackler.id).fouls += 1;
    if (tackler.team === 'HOME') this.homeFouls += 1;
    else this.awayFouls += 1;

    const victimOppGoalX = victim.team === 'HOME' ? PITCH_HALF_L : -PITCH_HALF_L;
    const victimAttackDir = victim.team === 'HOME' ? 1 : -1;
    const isPenalty =
      Math.abs(victim.x - victimOppGoalX) < 12.2 && Math.abs(victim.z) < 9.5;
    const reason: FoulBannerInfo['reason'] = isPenalty ? 'BOX' : fromBehind ? 'BEHIND' : 'TACKLE';

    // Determine card severity (tackle from behind or penalty carries strict discipline)
    const activeTeamCount = this.players.filter((p) => p.team === tackler.team && !p.sentOff).length;
    let card: CardType = 'NONE';
    if (tackler.yellowCards === 0) {
      const yellowProb = isPenalty || fromBehind ? 0.94 : 0.65;
      if (Math.random() < yellowProb) {
        card = 'YELLOW';
        tackler.yellowCards = 1;
        if (tackler.team === 'HOME') this.homeYellowCards += 1;
        else this.awayYellowCards += 1;
      }
    } else if (tackler.role !== 'GK' && activeTeamCount > 3) {
      if (isPenalty || fromBehind || Math.random() < 0.65) {
        card = 'RED';
        tackler.yellowCards = 2;
        tackler.sentOff = true;
        if (tackler.team === 'HOME') {
          this.homeYellowCards += 1;
          this.homeRedCards += 1;
        } else {
          this.awayYellowCards += 1;
          this.awayRedCards += 1;
        }
        tackler.x = (tackler.team === 'HOME' ? -10 : 10) + (tackler.number % 4) * 2.1;
        tackler.z = -(PITCH_HALF_W + 2.6);
        tackler.vx = 0;
        tackler.vz = 0;

        if (tackler.id === this.activePlayerId) {
          const nextHome = this.players.find(
            (p) => p.team === 'HOME' && !p.sentOff && p.role !== 'GK',
          );
          if (nextHome) this.activePlayerId = nextHome.id;
        }
      }
    }

    // Realistic Injury Evaluation on hard fouls (higher risk when tackled from behind or fatigued)
    let injuryKind: InjuryLevel = 'NONE';
    let injuredNumber: number | null = null;
    if (victim.role !== 'GK') {
      const fatigueRisk = victim.stamina < 40 ? 0.16 : 0;
      const wetSlipRisk = this.currentWetness > 0.5 ? 0.08 : 0;
      const injuryChance = (fromBehind ? 0.42 : 0.22) + fatigueRisk + wetSlipRisk;
      if (Math.random() < injuryChance) {
        const severe = victim.injuryLevel === 'LEVE' || (fromBehind && Math.random() < 0.38);
        injuryKind = severe ? 'GRAVE' : 'LEVE';
        victim.injuryLevel = injuryKind;
        victim.injuryTimer = severe ? 24 : 15;
        injuredNumber = victim.number;
        if (victim.team === 'HOME') this.homeInjuries += 1;
        else this.awayInjuries += 1;
      }
    }

    // Place ball cleanly for free kick or penalty kick
    const spotX = isPenalty
      ? victimOppGoalX - victimAttackDir * 8.5
      : Math.max(-PITCH_HALF_L + 4, Math.min(PITCH_HALF_L - 4, victim.x));
    const spotZ = isPenalty ? 0 : Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, victim.z));

    this.foulSpotX = spotX;
    this.foulSpotZ = spotZ;
    this.fouledVictimId = victim.id;
    this.ball.ownerId = null;
    this.ball.x = spotX;
    this.ball.y = BALL_RADIUS;
    this.ball.z = spotZ;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.lastTouchTeam = victim.team;

    // Pick free-kick taker on victim's team (healthy teammate steps up if victim is hurt)
    let taker = victim;
    if (taker.sentOff || taker.role === 'GK' || taker.injuryLevel === 'GRAVE') {
      const alt = this.players.find(
        (p) => p.team === victim.team && !p.sentOff && p.role !== 'GK' && p.id !== victim.id,
      );
      if (alt) taker = alt;
    }
    this.freeKickTakerId = taker.id;
    if (taker.id === victim.id) {
      taker.x = spotX - victimAttackDir * 1.35;
      taker.z = spotZ;
      taker.vx = 0;
      taker.vz = 0;
      taker.stunTimer = 0;
      taker.facing = victimAttackDir > 0 ? 0 : Math.PI;
    } else {
      taker.x = spotX - victimAttackDir * 1.35;
      taker.z = spotZ;
      taker.vx = 0;
      taker.vz = 0;
      taker.facing = victimAttackDir > 0 ? 0 : Math.PI;
      victim.x = spotX - victimAttackDir * 3.2;
      victim.z = Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, spotZ + 2.2));
      victim.vx = 0;
      victim.vz = 0;
    }
    if (victim.team === 'HOME' && taker.role !== 'GK') {
      this.activePlayerId = taker.id;
    }

    // Form a 2-player defensive wall on direct free kicks outside the box, and push defenders back
    const toGoalX = victimOppGoalX - spotX;
    const toGoalZ = 0 - spotZ;
    const toGoalLen = Math.hypot(toGoalX, toGoalZ) || 1;
    const gx = toGoalX / toGoalLen;
    const gz = toGoalZ / toGoalLen;
    const perpX = -gz;
    const perpZ = gx;
    const minDist = isPenalty ? 13.5 : 7.4;

    const defenders = this.players
      .filter((p) => !p.sentOff && p.id !== taker.id && p.role !== 'GK' && p.team === tackler.team)
      .sort((a, b) => Math.hypot(a.x - spotX, a.z - spotZ) - Math.hypot(b.x - spotX, b.z - spotZ));

    for (let i = 0; i < defenders.length; i++) {
      const p = defenders[i];
      if (!isPenalty && i < 2) {
        // Place 2 defenders side-by-side in a wall facing the ball
        const offsetLat = i === 0 ? -0.9 : 0.9;
        p.x = Math.max(-PITCH_HALF_L + 3, Math.min(PITCH_HALF_L - 3, spotX + gx * minDist + perpX * offsetLat));
        p.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, spotZ + gz * minDist + perpZ * offsetLat));
        p.facing = Math.atan2(spotZ - p.z, spotX - p.x);
        p.vx = 0;
        p.vz = 0;
      } else {
        const dx = p.x - spotX;
        const dz = p.z - spotZ;
        const d = Math.hypot(dx, dz);
        if (d < minDist) {
          const pushDirX = d > 0.1 ? dx / d : victimAttackDir;
          const pushDirZ = d > 0.1 ? dz / d : 0;
          p.x = Math.max(-PITCH_HALF_L + 3, Math.min(PITCH_HALF_L - 3, spotX + pushDirX * minDist));
          p.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, spotZ + pushDirZ * minDist));
          p.vx = 0;
          p.vz = 0;
        }
      }
    }

    // Trigger referee whistle, card animation, and HUD banner
    this.isChargingShot = false;
    this.shotCharge = 0;
    this.phase = 'FOUL';
    this.phaseTimer = 1.55;
    this.cinematicElapsed = 0;
    this.lastCinematicKind = 'FOUL';
    this.foulBanner = {
      foulingTeam: tackler.team,
      playerNumber: tackler.number,
      card,
      isPenalty,
      reason,
      injuredNumber,
      injuryKind,
    };
    this.foulBannerTimer = 3.1;

    this.referee.cardType = card;
    this.referee.cardTimer = 2.1;

    soundEngine.playWhistle('DOUBLE');
    commentaryEngine.announceFoulAndCard(
      tackler.team,
      tackler.number,
      tackler.name,
      card,
      isPenalty,
      fromBehind,
      injuryKind !== 'NONE',
    );
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
    this.spawnParticles(
      spotX,
      0.35,
      spotZ,
      14,
      card === 'RED' ? 0xef4444 : injuryKind !== 'NONE' ? 0xfb7185 : 0xfacc15,
      5.5,
    );
    this.emitHud();
  }

  private handleOutOfBounds(
    kind: 'SIDELINE' | 'ENDLINE',
    x: number,
    z: number,
    lastTouchTeam: TeamId | null,
  ): void {
    if (
      this.phase !== 'PLAYING' ||
      this.tutorialStep !== 'NONE' ||
      this.onlineRoomCode ||
      this.setPieceGraceTimer > 0
    ) {
      return;
    }

    const touchTeam: TeamId = lastTouchTeam ?? 'AWAY';
    let type: SetPieceType = 'THROW_IN';
    let awardedTeam: TeamId = touchTeam === 'HOME' ? 'AWAY' : 'HOME';
    let spotX = 0;
    let spotZ = 0;

    if (kind === 'SIDELINE') {
      type = 'THROW_IN';
      const sideSign = z >= 0 ? 1 : -1;
      spotX = Math.max(-PITCH_HALF_L + 3.5, Math.min(PITCH_HALF_L - 3.5, x));
      spotZ = sideSign * (PITCH_HALF_W - 0.6);
      const lm = this.linesmen.find((l) => l.side === sideSign);
      if (lm) lm.flagTimer = 1.65;
    } else {
      const atRightEnd = x >= 0;
      const defendingTeam: TeamId = atRightEnd ? 'AWAY' : 'HOME';
      const attackingTeam: TeamId = atRightEnd ? 'HOME' : 'AWAY';
      const endSign = atRightEnd ? 1 : -1;
      const cornerSignZ = z >= 0 ? 1 : -1;

      if (touchTeam === defendingTeam) {
        type = 'CORNER';
        awardedTeam = attackingTeam;
        spotX = endSign * (PITCH_HALF_L - 1.15);
        spotZ = cornerSignZ * (PITCH_HALF_W - 1.15);
      } else {
        type = 'GOAL_KICK';
        awardedTeam = defendingTeam;
        spotX = endSign * (PITCH_HALF_L - 4.4);
        spotZ = Math.max(-4.2, Math.min(4.2, z));
      }
    }

    this.setPieceType = type;
    this.setPieceTeam = awardedTeam;
    this.setPieceSpotX = spotX;
    this.setPieceSpotZ = spotZ;
    this.cinematicElapsed = 0;

    let taker: PlayerState | undefined;
    if (type === 'GOAL_KICK') {
      taker = this.players.find((p) => p.team === awardedTeam && p.role === 'GK' && !p.sentOff);
    }
    if (!taker) {
      const candidates = this.players
        .filter((p) => p.team === awardedTeam && !p.sentOff && p.role !== 'GK')
        .sort(
          (a, b) =>
            Math.hypot(a.x - spotX, a.z - spotZ) - Math.hypot(b.x - spotX, b.z - spotZ),
        );
      taker = candidates[0] ?? this.players.find((p) => p.team === awardedTeam && !p.sentOff);
    }

    if (!taker) return;
    this.setPieceTakerId = taker.id;

    this.ball.ownerId = null;
    this.ball.x = spotX;
    this.ball.y = type === 'THROW_IN' ? 1.15 : BALL_RADIUS;
    this.ball.z = spotZ;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.lastTouchTeam = awardedTeam;

    if (type === 'THROW_IN') {
      const sideSign = spotZ >= 0 ? 1 : -1;
      taker.x = spotX;
      taker.z = sideSign * (PITCH_HALF_W - 0.15);
      taker.facing = sideSign > 0 ? -Math.PI * 0.5 : Math.PI * 0.5;
      this.lastCinematicKind = 'THROW_IN';
    } else if (type === 'CORNER') {
      const endSign = spotX >= 0 ? 1 : -1;
      const cornerSignZ = spotZ >= 0 ? 1 : -1;
      taker.x = spotX + endSign * 0.95;
      taker.z = spotZ + cornerSignZ * 0.75;
      taker.facing = Math.atan2(-spotZ * 0.85, -endSign * 7.5);
      this.lastCinematicKind = 'CORNER';
    } else {
      const endSign = spotX >= 0 ? 1 : -1;
      taker.x = spotX + endSign * 1.1;
      taker.z = spotZ;
      taker.facing = endSign > 0 ? Math.PI : 0;
      this.lastCinematicKind = null;
    }
    taker.vx = 0;
    taker.vz = 0;
    taker.stunTimer = 0;

    if (awardedTeam === 'HOME' && taker.role !== 'GK') {
      this.activePlayerId = taker.id;
    }

    const oppBoxX = spotX >= 0 ? PITCH_HALF_L - 8.5 : -PITCH_HALF_L + 8.5;
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      if (p.sentOff || p.id === taker.id) continue;
      p.vx = 0;
      p.vz = 0;
      p.tackleTimer = 0;
      p.dribbleTimer = 0;
      if (type === 'CORNER' && p.role !== 'GK') {
        const slotZ = ((i % 4) - 1.5) * 4.2;
        const depthOffset = p.team === awardedTeam ? (p.role === 'FWD' ? 1.8 : 4.2) : 0.8;
        const dirToCenter = spotX >= 0 ? -1 : 1;
        p.x = Math.max(-PITCH_HALF_L + 4, Math.min(PITCH_HALF_L - 4, oppBoxX + dirToCenter * depthOffset));
        p.z = Math.max(-11, Math.min(11, slotZ));
        p.facing = Math.atan2(spotZ - p.z, spotX - p.x);
      } else if (type === 'THROW_IN') {
        const d = Math.hypot(p.x - spotX, p.z - spotZ);
        const minClear = p.team === awardedTeam ? 4.5 : 6.2;
        if (d < minClear) {
          const inwardZ = spotZ >= 0 ? -1 : 1;
          p.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, spotZ + inwardZ * minClear));
        }
        p.facing = Math.atan2(spotZ - p.z, spotX - p.x);
      }
    }

    this.isChargingShot = false;
    this.shotCharge = 0;
    this.phase = 'SET_PIECE';
    this.phaseTimer = type === 'CORNER' ? 1.55 : type === 'THROW_IN' ? 1.35 : 0.95;

    const teamName = awardedTeam === 'HOME' ? this.homeRoster.teamName : this.awayRoster.teamName;
    soundEngine.playWhistle('SHORT');
    commentaryEngine.announceSetPiece(type, teamName);
    this.emitHud();
  }

  private spawnParticles(x: number, y: number, z: number, count: number, colorHex: number, speed: number): void {
    _colorA.setHex(colorHex);
    for (let n = 0; n < count; n++) {
      const idx = this.particleCursor;
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;
      const p = this.particles[idx];
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.85) * speed;
      p.active = true;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = Math.cos(ang) * spd;
      p.vy = 2.5 + Math.random() * spd * 0.85;
      p.vz = Math.sin(ang) * spd;
      p.maxLife = 0.45 + Math.random() * 0.55;
      p.life = p.maxLife;
      p.size = 0.65 + Math.random() * 0.9;
      p.gravity = 13.5;
      this.particleMesh.setColorAt(idx, _colorA);
    }
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
  }

  private spawnGoalConfetti(scoringTeam: TeamId): void {
    const gx = scoringTeam === 'HOME' ? PITCH_HALF_L : -PITCH_HALF_L;
    const palette =
      scoringTeam === 'HOME' ? [0x38bdf8, 0x1d6ff2, 0xfacc15, 0xffffff] : [0xf43f5e, 0xe11d48, 0xfacc15, 0xffffff];
    for (let i = 0; i < 4; i++) {
      this.spawnParticles(
        gx,
        2.4,
        (Math.random() - 0.5) * GOAL_HALF_W * 1.4,
        14,
        palette[i],
        9.5,
      );
    }
  }

  // ---- Main Frame & Fixed Physics Loop ----

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(() => this.tick());
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private afterDraw(cb: () => void): void {
    if (this.disposed) return;
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick(): void {
    if (this.disposed) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);

    if (this.activeReplay) {
      this.updateReplayPlayback(dt);
      this.animateAmbientStadium(dt, false);
    } else if (this.phase === 'TITLE') {
      this.titleAngle += dt * 0.14;
      this.updateTitleCamera(dt);
      this.animateAmbientStadium(dt, false);
    } else if (this.onlineTeam) {
      this.updateOnlineClientFrame(dt);
    } else if (this.phase === 'PAUSED' || this.phase === 'FULL_TIME') {
      // Keep scene crisp without advancing match simulation
      this.animateAmbientStadium(dt, false);
    } else {
      this.updateActiveMatch(dt);
    }

    this.updateWeatherSystem(dt);
    this.updateParticles(dt);
    this.renderer.render(this.scene, this.camera);

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.065) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }

    this.scheduleNextFrame();
  }

  private updateActiveMatch(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateGameplayCamera(dt);
      return;
    }

    // Handle KICKOFF countdown
    if (this.phase === 'KICKOFF') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.phase = 'PLAYING';
        this.emitHud();
      }
      this.syncMeshesFromState(dt);
      this.updateGameplayCamera(dt);
      this.animateAmbientStadium(dt, false);
      return;
    }

    // Handle GOAL celebration timer
    if (this.phase === 'GOAL') {
      this.phaseTimer -= dt;
      this.goalAnimElapsed += dt;

      // Move celebrating scorer gracefully during glide/run celebrations
      if (this.lastScorerId) {
        const scorer = this.players.find((pl) => pl.id === this.lastScorerId);
        if (scorer && !scorer.sentOff) {
          if (this.activeCelebration === 'AVION') {
            const glideSpd = 6.2;
            const sway = Math.sin(this.goalAnimElapsed * 3.4) * 0.4;
            scorer.facing += sway * dt;
            scorer.vx = Math.cos(scorer.facing) * glideSpd;
            scorer.vz = Math.sin(scorer.facing) * glideSpd;
            scorer.x = Math.max(-PITCH_HALF_L + 2.5, Math.min(PITCH_HALF_L - 2.5, scorer.x + scorer.vx * dt));
            scorer.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, scorer.z + scorer.vz * dt));
          } else if (this.activeCelebration === 'DESLIZAMIENTO') {
            const slideSpd =
              this.goalAnimElapsed < 0.55
                ? 7.2
                : Math.max(0, 6.4 * Math.exp(-(this.goalAnimElapsed - 0.55) * 2.1));
            scorer.vx = Math.cos(scorer.facing) * slideSpd;
            scorer.vz = Math.sin(scorer.facing) * slideSpd;
            scorer.x = Math.max(-PITCH_HALF_L + 2.5, Math.min(PITCH_HALF_L - 2.5, scorer.x + scorer.vx * dt));
            scorer.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, scorer.z + scorer.vz * dt));
            if (this.goalAnimElapsed >= 0.45 && this.goalAnimElapsed <= 1.55 && Math.random() < dt * 20) {
              const sprayHex = this.currentWetness > 0.45 ? 0xbfdbfe : 0x22c55e;
              this.spawnParticles(scorer.x, 0.12, scorer.z, 1, sprayHex, 3.2);
            }
          } else {
            scorer.vx = 0;
            scorer.vz = 0;
          }
        }
      }

      this.physicsAccum += dt;
      while (this.physicsAccum >= FIXED_DT) {
        this.physicsAccum -= FIXED_DT;
        stepPhysics(
          FIXED_DT,
          this.ball,
          this.players,
          true,
          this.lastScorerTeam,
          {
            onGoal: () => {},
            onPostHit: () => {},
            onDribbleTouch: () => {},
            onTackleHit: () => {},
            onFoul: () => {},
            onKeeperSave: () => {},
          },
          {
            wetness: this.currentWetness,
            windX: this.currentWindX,
            windZ: this.currentWindZ,
            pitchSurface: this.pitchSurface,
          },
        );
      }
      this.updateOfficials(dt, false);
      this.syncMeshesFromState(dt);
      this.updateGameplayCamera(dt);
      this.animateAmbientStadium(dt, true);

      if (this.phaseTimer <= 0) {
        if (this.tutorialStep === 'DONE') {
          this.phase = 'PAUSED';
          this.emitHud();
          return;
        }
        if (this.isGoldenGoal) {
          this.phase = 'FULL_TIME';
          soundEngine.playWhistle('LONG');
          commentaryEngine.announceFullTime(
            this.homeScore,
            this.awayScore,
            this.homeRoster.teamName,
            this.awayRoster.teamName,
          );
          this.emitHud();
          return;
        }
        this.resetPositionsForKickoff();
        this.phase = 'KICKOFF';
        this.phaseTimer = 0.75;
        soundEngine.playWhistle('SHORT');
        this.emitHud();
      }
      return;
    }

    // Handle FOUL / CARD call pause
    if (this.phase === 'FOUL') {
      this.phaseTimer -= dt;
      this.cinematicElapsed += dt;
      this.updateOfficials(dt, true);
      this.syncMeshesFromState(dt);
      this.updateGameplayCamera(dt);
      this.animateAmbientStadium(dt, false);

      if (this.phaseTimer <= 0) {
        for (let i = 0; i < this.players.length; i++) {
          this.players[i].stunTimer = 0;
        }
        const taker = this.players.find((p) => p.id === this.freeKickTakerId && !p.sentOff);
        if (taker) {
          this.ball.ownerId = taker.id;
          taker.kickCooldown = 0;
        }
        if (this.cinematicCamera) {
          this.cinematicTailTimer = 0.72;
        }
        this.phase = 'PLAYING';
        soundEngine.playWhistle('SHORT');
        this.emitHud();
      }
      return;
    }

    // Handle SET_PIECE (Throw-in, Corner Kick, Goal Kick) with automatic cinematic camera
    if (this.phase === 'SET_PIECE') {
      this.phaseTimer -= dt;
      this.cinematicElapsed += dt;
      this.updateOfficials(dt, false);
      this.syncMeshesFromState(dt);
      this.updateGameplayCamera(dt);
      this.animateAmbientStadium(dt, false);

      if (this.phaseTimer <= 0) {
        const taker = this.players.find((p) => p.id === this.setPieceTakerId && !p.sentOff);
        const type = this.setPieceType;
        this.setPieceGraceTimer = 0.78;
        this.setPieceType = 'NONE';
        this.setPieceTakerId = null;
        this.phase = 'PLAYING';

        if (taker) {
          this.ball.y = BALL_RADIUS;
          if (type === 'THROW_IN' || type === 'CORNER') {
            if (this.cinematicCamera) {
              this.cinematicTailTimer = 0.85;
            }
            // Release clean pass/cross into play for dynamic flow
            const mates = this.players
              .filter((p) => p.team === taker.team && !p.sentOff && p.id !== taker.id && p.role !== 'GK')
              .sort((a, b) => {
                if (type === 'CORNER') {
                  const oppX = taker.team === 'HOME' ? PITCH_HALF_L : -PITCH_HALF_L;
                  return Math.abs(a.x - oppX) - Math.abs(b.x - oppX);
                }
                return Math.hypot(a.x - taker.x, a.z - taker.z) - Math.hypot(b.x - taker.x, b.z - taker.z);
              });
            const target = mates[0];
            if (taker.team === 'AWAY' || type === 'CORNER') {
              if (target) {
                const dx = target.x - this.ball.x;
                const dz = target.z - this.ball.z;
                const dist = Math.hypot(dx, dz) || 1;
                this.performPass(taker, dx / dist, dz / dist, type === 'CORNER' ? 0.82 : 0.56);
                if (type === 'CORNER') {
                  this.ball.vy = 5.4;
                }
                if (taker.team === 'HOME') {
                  this.activePlayerId = target.id;
                }
              } else {
                this.ball.ownerId = taker.id;
                taker.kickCooldown = 0;
              }
            } else {
              // Human throw-in: give control to taker inside touchline
              taker.z = Math.max(-PITCH_HALF_W + 1.2, Math.min(PITCH_HALF_W - 1.2, taker.z));
              this.ball.ownerId = taker.id;
              taker.kickCooldown = 0;
            }
          } else {
            // Goal kick: GK passes cleanly to open defender/midfielder
            const mate = this.players.find(
              (p) => p.team === taker.team && !p.sentOff && p.id !== taker.id && p.role !== 'GK',
            );
            if (mate) {
              const dx = mate.x - this.ball.x;
              const dz = mate.z - this.ball.z;
              const dist = Math.hypot(dx, dz) || 1;
              this.performPass(taker, dx / dist, dz / dist, 0.65);
            } else {
              this.ball.ownerId = taker.id;
            }
          }
        }
        soundEngine.playWhistle('SHORT');
        this.emitHud();
      }
      return;
    }

    if (this.setPieceGraceTimer > 0) {
      this.setPieceGraceTimer = Math.max(0, this.setPieceGraceTimer - dt);
    }
    if (this.cinematicTailTimer > 0) {
      this.cinematicTailTimer = Math.max(0, this.cinematicTailTimer - dt);
    }

    // Transient foul banner & press decay during active play
    if (this.foulBannerTimer > 0) {
      this.foulBannerTimer = Math.max(0, this.foulBannerTimer - dt);
      if (this.foulBannerTimer <= 0) {
        this.foulBanner = null;
      }
    }
    if (this.teamPressTimer > 0) {
      this.teamPressTimer = Math.max(0, this.teamPressTimer - dt);
    }

    const simDt = dt * (this.gameSpeed === 'RAPIDA' ? 1.18 : 1.0);

    // PLAYING phase
    if (!this.isGoldenGoal && this.tutorialStep === 'NONE') {
      this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      this.matchElapsed += dt;
      while (this.matchElapsed >= this.nextPossessionSampleSec) {
        const sec = this.nextPossessionSampleSec;
        const mins = Math.floor(sec / 60);
        const rem = sec % 60;
        const pct =
          this.totalPossessionTicks > 0
            ? Math.round((this.homePossessionTicks / this.totalPossessionTicks) * 100)
            : 50;
        this.possessionTimeline.push({
          second: sec,
          label: `${mins}:${String(rem).padStart(2, '0')}`,
          homePct: pct,
        });
        this.nextPossessionSampleSec += 10;
      }
      if (this.timeRemaining <= 0) {
        if (this.homeScore === this.awayScore && !this.allowDraws) {
          this.isGoldenGoal = true;
          soundEngine.playWhistle('SHORT');
          this.emitHud();
        } else {
          const finalPct =
            this.totalPossessionTicks > 0
              ? Math.round((this.homePossessionTicks / this.totalPossessionTicks) * 100)
              : 50;
          this.possessionTimeline.push({
            second: Math.round(this.matchElapsed),
            label: 'Final',
            homePct: finalPct,
          });
          this.phase = 'FULL_TIME';
          soundEngine.playWhistle('LONG');
          commentaryEngine.announceFullTime(
            this.homeScore,
            this.awayScore,
            this.homeRoster.teamName,
            this.awayRoster.teamName,
          );
          this.emitHud();
          return;
        }
      }
    }

    // Tutorial progression checks
    if (this.tutorialStep === 'TOUCH' && this.ball.ownerId === this.activePlayerId) {
      this.tutorialStep = 'DRIBBLE';
      soundEngine.playPass();
      this.emitHud();
    } else if (this.tutorialStep === 'PASS' && this.tutorialPassTimer > 0) {
      this.tutorialPassTimer -= dt;
      if (this.tutorialPassTimer <= 0) {
        this.tutorialStep = 'SHOOT';
        const striker = this.getActivePlayer();
        striker.x = 20;
        striker.z = 0;
        striker.vx = 0;
        striker.vz = 0;
        striker.facing = 0;
        this.ball.ownerId = striker.id;
        this.ball.x = striker.x + 1.22;
        this.ball.z = 0;
        this.ball.y = BALL_RADIUS;
        const gk = this.players.find((p) => p.id === 'AWAY_1');
        if (gk) {
          gk.x = PITCH_HALF_L - 1.5;
          gk.z = 0;
        }
        soundEngine.playWhistle('SHORT');
        this.emitHud();
      }
    }

    // Shot charge accumulation & aim memory decay
    if (this.isChargingShot) {
      this.shotCharge = Math.min(1, this.shotCharge + dt * 1.45);
    }
    if (this.lastAimTimer > 0) {
      this.lastAimTimer = Math.max(0, this.lastAimTimer - dt);
    }
    if (this.autoSwitchCooldown > 0) {
      this.autoSwitchCooldown = Math.max(0, this.autoSwitchCooldown - dt);
    }

    // Smart Defensive Auto-Switch when defending without the ball
    if (this.tutorialStep === 'NONE' && this.autoSwitchCooldown <= 0) {
      const owner = this.ball.ownerId ? this.players.find((pl) => pl.id === this.ball.ownerId) : null;
      const activeCur = this.getActivePlayer();
      const activeDist = Math.hypot(this.ball.x - activeCur.x, this.ball.z - activeCur.z);
      if ((!owner || owner.team === 'AWAY') && activeDist > 9.5) {
        let closestMate: PlayerState | null = null;
        let closestDist = activeDist - 3.8;
        for (let i = 0; i < this.players.length; i++) {
          const mate = this.players[i];
          if (mate.sentOff || mate.team !== 'HOME' || mate.role === 'GK' || mate.id === activeCur.id) continue;
          const d = Math.hypot(this.ball.x - mate.x, this.ball.z - mate.z);
          if (d < closestDist) {
            closestDist = d;
            closestMate = mate;
          }
        }
        if (closestMate) {
          this.activePlayerId = closestMate.id;
          this.autoSwitchCooldown = 0.65;
        }
      }
    }

    // Apply human controls to active player
    const active = this.getActivePlayer();
    if (active.stunTimer <= 0 && active.tackleTimer <= 0) {
      const { ix, iz, sprint } = this.getInputMoveVector();
      const inputMag = Math.hypot(ix, iz);
      const hasInput = inputMag > 0.06;
      if (inputMag > 0.16) {
        this.lastAimX = ix / inputMag;
        this.lastAimZ = iz / inputMag;
        this.lastAimTimer = 0.45;
      }

      if (active.dribbleTimer > 0) {
        if (hasInput) {
          const targetFacing = Math.atan2(iz, ix);
          let diff = targetFacing - active.facing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          active.facing += diff * Math.min(1, 10 * dt);
        }
      } else {
        const injuryMult = active.injuryLevel === 'GRAVE' ? 0.76 : active.injuryLevel === 'LEVE' ? 0.86 : 1;
        active.isSprinting = active.injuryLevel !== 'GRAVE' && hasInput && sprint && active.stamina > 4;
        const fatigueMult = active.stamina < 20 ? 0.92 : 1;
        const topSpeed =
          PLAYER_BASE_SPEED *
          (active.paceMult || 1) *
          injuryMult *
          fatigueMult *
          (active.isSprinting ? PLAYER_SPRINT_MULT : 1);

        if (hasInput) {
          active.vx += (ix * topSpeed - active.vx) * Math.min(1, PLAYER_ACCEL * 0.25 * dt);
          active.vz += (iz * topSpeed - active.vz) * Math.min(1, PLAYER_ACCEL * 0.25 * dt);

          const targetFacing = Math.atan2(iz, ix);
          let diff = targetFacing - active.facing;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          active.facing += diff * Math.min(1, 16 * dt);

          if (active.isSprinting && Math.random() < dt * 11) {
            const sprayColor = this.currentWetness > 0.45 ? 0xbfdbfe : 0x226633;
            this.spawnParticles(active.x, 0.08, active.z, 1, sprayColor, 2.5);
          }
        } else {
          active.isSprinting = false;
        }
      }
    }

    // Update 5v5 AI (disabled during early tutorial drills, GK active in SHOOT step)
    if (this.tutorialStep === 'NONE') {
      updateTeamAI(
        simDt,
        this.players,
        this.ball,
        this.activePlayerId,
        this.difficulty,
        {
          onPass: this.performPass,
          onShoot: this.performShoot,
          onTackle: (p) => {
            soundEngine.playTackle();
            this.spawnParticles(p.x, 0.15, p.z, 6, 0x3b823c, 4.0);
          },
        },
        null,
        {
          homeTactic: this.tacticMode,
          awayTactic: 'EQUILIBRADA',
          homePressActive: this.teamPressTimer > 0,
        },
      );
    } else if (this.tutorialStep === 'SHOOT') {
      const gk = this.players.find((p) => p.id === 'AWAY_1');
      if (gk) {
        const targetZ = Math.max(-GOAL_HALF_W + 1.2, Math.min(GOAL_HALF_W - 1.2, this.ball.z * 0.45));
        gk.vz += (targetZ - gk.z) * 4.5 * simDt;
        gk.z += gk.vz * simDt;
        gk.vz *= Math.exp(-6 * simDt);
        gk.x = PITCH_HALF_L - 1.65;
        if (this.ball.ownerId === gk.id) {
          this.ball.ownerId = null;
          this.ball.vx = -11;
          this.ball.vy = 2.2;
          this.ball.vz = (Math.random() - 0.5) * 6;
          gk.kickCooldown = 0.45;
        }
      }
    }

    // Sub-stepped physics
    this.physicsAccum += simDt;
    while (this.physicsAccum >= FIXED_DT) {
      this.physicsAccum -= FIXED_DT;
      stepPhysics(FIXED_DT, this.ball, this.players, false, null, {
        onGoal: (scoringTeam) => {
          if (this.phase !== 'PLAYING') return;
          if (scoringTeam === 'HOME') this.homeScore += 1;
          else this.awayScore += 1;

          this.lastScorerTeam = scoringTeam;
          let scorer = this.players.find(
            (pl) => pl.id === this.ball.lastTouchPlayerId && pl.team === scoringTeam && !pl.sentOff,
          );
          if (!scorer) {
            scorer = this.players
              .filter((pl) => pl.team === scoringTeam && !pl.sentOff && pl.role !== 'GK')
              .sort((a, b) => Math.hypot(a.x - this.ball.x, a.z - this.ball.z) - Math.hypot(b.x - this.ball.x, b.z - this.ball.z))[0];
          }
          this.lastScorerNumber = scorer ? scorer.number : null;
          this.lastScorerName = scorer ? scorer.name : null;
          this.lastScorerId = scorer ? scorer.id : null;

          if (this.tutorialStep === 'NONE') {
            if (scorer) {
              this.getPlayerCounter(scorer.id).goals += 1;
            }
            if (
              this.lastPassPlayerId &&
              this.lastPassTeam === scoringTeam &&
              scorer &&
              this.lastPassPlayerId !== scorer.id &&
              this.matchElapsed - this.lastPassTime <= 6.5
            ) {
              this.getPlayerCounter(this.lastPassPlayerId).assists += 1;
            }
            if (
              this.lastShotRecord &&
              this.lastShotRecord.team === scoringTeam &&
              this.matchElapsed - this.lastShotTime <= 3.0
            ) {
              this.lastShotRecord.isGoal = true;
              this.lastShotRecord.onTarget = true;
            }
          }

          if (this.celebrationMode === 'ALEATORIA') {
            const choices = CELEBRATION_TYPES.filter((c) => c !== this.activeCelebration);
            this.activeCelebration = choices[Math.floor(Math.random() * choices.length)];
          } else {
            this.activeCelebration = this.celebrationMode;
          }
          this.goalAnimElapsed = 0;

          if (scorer) {
            scorer.stunTimer = 0;
            scorer.tackleTimer = 0;
            scorer.dribbleTimer = 0;
            scorer.vx = 0;
            scorer.vz = 0;
            // Face scorer angled toward camera/midfield so celebration reads clearly
            if (this.activeCelebration === 'AVION' || this.activeCelebration === 'DESLIZAMIENTO') {
              scorer.facing = scorer.team === 'HOME' ? Math.PI * 0.72 : Math.PI * 0.28;
            } else {
              scorer.facing = Math.PI * 0.5;
            }
          }

          if (this.tutorialStep === 'SHOOT' && scoringTeam === 'HOME') {
            this.tutorialStep = 'DONE';
          }

          this.phase = 'GOAL';
          this.phaseTimer = GOAL_CELEBRATION_DURATION;
          this.foulBanner = null;
          this.foulBannerTimer = 0;
          this.isChargingShot = false;
          this.shotCharge = 0;
          this.shakeIntensity = 0.72;
          this.hitstopTimer = 0.05;
          soundEngine.playWhistle('LONG');
          soundEngine.playGoalCheer();
          this.triggerHaptic([35, 30, 55]);
          this.captureGoalReplay(
            scoringTeam,
            this.lastScorerName ?? 'Jugador',
            this.lastScorerNumber ?? 9,
            this.homeScore,
            this.awayScore,
          );
          commentaryEngine.announceGoal(
            scoringTeam,
            this.lastScorerName,
            this.lastScorerNumber,
            this.homeScore,
            this.awayScore,
            this.homeRoster.teamName,
            this.awayRoster.teamName,
          );
          this.spawnGoalConfetti(scoringTeam);
          this.emitHud();
        },
        onPostHit: (x, y, z, speed) => {
          soundEngine.playPostHit();
          this.triggerHaptic(28);
          this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.65, speed * 0.035));
          this.hitstopTimer = 0.04;
          this.spawnParticles(x, y, z, 10, 0xfacc15, 6.5);
          const shooter = this.players.find((pl) => pl.id === this.ball.lastTouchPlayerId);
          commentaryEngine.announcePostHit(shooter?.name);
        },
        onCloseShot: (shootingTeam, shooterId) => {
          if (this.tutorialStep !== 'NONE') return;
          const shooter = shooterId ? this.players.find((pl) => pl.id === shooterId) : undefined;
          commentaryEngine.announceCloseShot(shootingTeam, shooter?.name);
        },
        onDribbleTouch: (p, impact) => {
          if (this.tutorialStep === 'NONE') {
            this.getPlayerCounter(p.id).touches += 1;
          }
          if (impact > 5) soundEngine.playPass();
        },
        onTackleHit: (x, z) => {
          if (this.tutorialStep === 'NONE' && this.ball.lastTouchPlayerId) {
            this.getPlayerCounter(this.ball.lastTouchPlayerId).tackles += 1;
          }
          soundEngine.playKick(0.55);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.25);
          this.spawnParticles(x, 0.2, z, 10, 0x4ade80, 5.5);
        },
        onFoul: (tackler, victim, fromBehind) => {
          this.handleFoul(tackler, victim, fromBehind);
        },
        onKeeperSave: (gk, x, y, z) => {
          if (this.tutorialStep === 'NONE') {
            if (gk.team === 'HOME') this.homeSaves += 1;
            else this.awaySaves += 1;
            this.getPlayerCounter(gk.id).saves += 1;
            commentaryEngine.announceSave(gk.name);
          }
          soundEngine.playKick(0.65);
          this.spawnParticles(x, y, z, 8, 0x38bdf8, 5.0);
        },
        onOutOfBounds:
          !this.onlineRoomCode && this.tutorialStep === 'NONE' && this.setPieceGraceTimer <= 0
            ? (kind, x, z, lastTouchTeam) => {
                this.handleOutOfBounds(kind, x, z, lastTouchTeam);
              }
            : undefined,
      }, {
        wetness: this.currentWetness,
        windX: this.currentWindX,
        windZ: this.currentWindZ,
        pitchSurface: this.pitchSurface,
      });
    }

    // Track possession ticks
    if (this.ball.lastTouchTeam === 'HOME') {
      this.homePossessionTicks += 1;
      this.totalPossessionTicks += 1;
    } else if (this.ball.lastTouchTeam === 'AWAY') {
      this.totalPossessionTicks += 1;
    }

    if (this.phase === 'PLAYING' && this.tutorialStep === 'NONE') {
      this.recordReplaySample(dt);
    }

    this.updateOfficials(dt, false);
    this.syncMeshesFromState(dt);
    this.updateGameplayCamera(dt);
    this.animateAmbientStadium(dt, false);
  }

  private updateOfficials(dt: number, isFoulFocus: boolean): void {
    if (!this.referee) return;

    if (this.referee.cardTimer > 0) {
      this.referee.cardTimer = Math.max(0, this.referee.cardTimer - dt);
      if (this.referee.cardTimer <= 0) {
        this.referee.cardType = 'NONE';
      }
    }

    const targetX = isFoulFocus
      ? Math.max(-PITCH_HALF_L + 3, Math.min(PITCH_HALF_L - 3, this.foulSpotX - 3.6))
      : Math.max(-PITCH_HALF_L + 4, Math.min(PITCH_HALF_L - 4, this.ball.x * 0.78));
    const targetZ = isFoulFocus
      ? Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, this.foulSpotZ + (this.foulSpotZ > 0 ? -4.2 : 4.2)))
      : Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, this.ball.z + (this.ball.z > 0 ? -8.5 : 8.5)));

    const dx = targetX - this.referee.x;
    const dz = targetZ - this.referee.z;
    const dist = Math.hypot(dx, dz);
    const maxRefSpd = isFoulFocus ? 10.5 : 8.2;

    if (dist > 0.35) {
      const spd = Math.min(maxRefSpd, dist * 3.2);
      this.referee.vx += ((dx / dist) * spd - this.referee.vx) * Math.min(1, 8 * dt);
      this.referee.vz += ((dz / dist) * spd - this.referee.vz) * Math.min(1, 8 * dt);
    } else {
      this.referee.vx *= Math.exp(-8 * dt);
      this.referee.vz *= Math.exp(-8 * dt);
    }

    this.referee.x += this.referee.vx * dt;
    this.referee.z += this.referee.vz * dt;

    const lookX = isFoulFocus ? this.foulSpotX : this.ball.x;
    const lookZ = isFoulFocus ? this.foulSpotZ : this.ball.z;
    const desiredFacing = Math.atan2(lookZ - this.referee.z, lookX - this.referee.x);
    let diff = desiredFacing - this.referee.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.referee.facing += diff * Math.min(1, 10 * dt);

    // Update linesmen jogging along both touchlines
    for (let i = 0; i < this.linesmen.length; i++) {
      const lm = this.linesmen[i];
      const desiredX = Math.max(-PITCH_HALF_L + 4, Math.min(PITCH_HALF_L - 4, this.ball.x * 0.85));
      const moveX = (desiredX - lm.x) * Math.min(1, 3.8 * dt);
      lm.x += moveX;
      lm.z = lm.side * (PITCH_HALF_W + 1.05);
      const speedX = dt > 0 ? Math.abs(moveX / dt) : 0;
      if (speedX > 0.35) {
        lm.stridePhase += dt * 9.5;
      }
      lm.flagTimer = isFoulFocus ? 0.5 : Math.max(0, lm.flagTimer - dt);
      lm.meshes.root.position.set(lm.x, 0, lm.z);
      lm.meshes.root.rotation.y = lm.side === -1 ? -Math.PI / 2 : Math.PI / 2;
      const swing = speedX > 0.35 ? Math.sin(lm.stridePhase) * 0.55 : 0;
      lm.meshes.leftLeg.rotation.z = swing;
      lm.meshes.rightLeg.rotation.z = -swing;
      lm.meshes.rightArm.rotation.z = lm.flagTimer > 0 ? 2.4 : 0.1;
    }
  }

  private syncMeshesFromState(dt: number): void {
    // 1. Ball position, spin quaternion & altitude shadow
    this.ball.mesh.position.set(this.ball.x, this.ball.y, this.ball.z);
    const ballHorizSpeed = Math.hypot(this.ball.vx, this.ball.vz);
    if (ballHorizSpeed > 0.05 && dt > 0) {
      _vec3A.set(this.ball.vz, 0, -this.ball.vx).normalize();
      const angle = (ballHorizSpeed * dt) / BALL_RADIUS;
      _quatA.setFromAxisAngle(_vec3A, angle);
      this.ball.mesh.quaternion.premultiply(_quatA);
    }

    this.ball.shadow.position.set(this.ball.x, 0.025, this.ball.z);
    const heightScale = Math.max(0.45, 1 - this.ball.y * 0.075);
    this.ball.shadow.scale.set(heightScale, heightScale, 1);
    (this.ball.shadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.18, 0.68 - this.ball.y * 0.06);

    // 2. Articulated Players
    for (let i = 0; i < this.players.length; i++) {
      const p = this.players[i];
      const m = p.meshes;
      m.root.position.set(p.x, 0, p.z);
      m.root.rotation.y = -p.facing;

      const speed = Math.hypot(p.vx, p.vz);
      const normSpeed = Math.min(1.4, speed / PLAYER_BASE_SPEED);

      if (speed > 0.35) {
        p.stridePhase += dt * (7.5 + normSpeed * 6.5);
      }

      const legSwing = speed > 0.35 ? Math.sin(p.stridePhase) * 0.72 * Math.min(1, normSpeed) : 0;
      m.root.position.y = 0;
      m.leftLeg.rotation.x = 0;
      m.rightLeg.rotation.x = 0;
      m.leftLeg.rotation.z = legSwing;
      m.rightLeg.rotation.z = -legSwing;
      m.leftArm.rotation.x = 0;
      m.rightArm.rotation.x = 0;
      m.leftArm.rotation.z = -legSwing * 0.78;
      m.rightArm.rotation.z = legSwing * 0.78;

      // Realistic ball-tracking head glance & idle breathing weight shift
      const toBallAngle = Math.atan2(this.ball.z - p.z, this.ball.x - p.x);
      let headDiff = toBallAngle - p.facing;
      while (headDiff > Math.PI) headDiff -= Math.PI * 2;
      while (headDiff < -Math.PI) headDiff += Math.PI * 2;
      m.headGroup.rotation.y = Math.max(-0.55, Math.min(0.55, -headDiff * 0.55));
      m.headGroup.rotation.x = 0;
      m.headGroup.rotation.z = 0;

      // Kick follow-through
      if (p.kickAnimTimer > 0) {
        m.rightLeg.rotation.z = 1.05 * (p.kickAnimTimer / 0.25);
      }

      // Body tilt: goal celebration, foul knockdown, sprint lean, tackle slide, 360 skill dribble, GK dive, or injury limp
      if (this.phase === 'GOAL' && p.team === this.lastScorerTeam) {
        const gt = this.goalAnimElapsed;
        if (p.id === this.lastScorerId) {
          if (this.activeCelebration === 'AVION') {
            // Airplane glide: arms spread wide, forward lean & banking wing roll
            const stride = Math.sin(gt * 14) * 0.68;
            m.leftLeg.rotation.z = stride;
            m.rightLeg.rotation.z = -stride;
            m.leftArm.rotation.x = 1.5;
            m.rightArm.rotation.x = -1.5;
            m.leftArm.rotation.z = -0.18;
            m.rightArm.rotation.z = -0.18;
            m.bodyTilt.rotation.x = Math.sin(gt * 3.8) * 0.36;
            m.bodyTilt.rotation.y = 0;
            m.bodyTilt.rotation.z = -0.28;
            m.bodyTilt.position.y = Math.abs(Math.sin(gt * 14)) * 0.08;
          } else if (this.activeCelebration === 'DESLIZAMIENTO') {
            // Knee slide: brief sprint then drop to knees gliding on turf with triumphant arms
            if (gt < 0.45) {
              const stride = Math.sin(gt * 16) * 0.72;
              m.leftLeg.rotation.z = stride;
              m.rightLeg.rotation.z = -stride;
              m.leftArm.rotation.z = -stride * 0.75;
              m.rightArm.rotation.z = stride * 0.75;
              m.bodyTilt.rotation.x = 0;
              m.bodyTilt.rotation.y = 0;
              m.bodyTilt.rotation.z = -0.22;
              m.bodyTilt.position.y = 0;
            } else {
              m.leftLeg.rotation.z = -1.28;
              m.rightLeg.rotation.z = -1.28;
              m.leftArm.rotation.x = 2.05 + Math.sin(gt * 7) * 0.15;
              m.rightArm.rotation.x = -2.05 - Math.sin(gt * 7) * 0.15;
              m.leftArm.rotation.z = -0.45;
              m.rightArm.rotation.z = -0.45;
              m.bodyTilt.rotation.x = 0;
              m.bodyTilt.rotation.y = 0;
              m.bodyTilt.rotation.z = 0.24;
              m.bodyTilt.position.y = -0.42;
              m.headGroup.rotation.z = 0.22;
            }
          } else if (this.activeCelebration === 'VOLTERETA') {
            // Backflip somersault + landing fist pump
            if (gt < 0.4) {
              const crouch = gt / 0.4;
              m.bodyTilt.position.y = -0.22 * crouch;
              m.bodyTilt.rotation.z = -0.25 * crouch;
              m.bodyTilt.rotation.x = 0;
              m.bodyTilt.rotation.y = 0;
              m.leftArm.rotation.z = -0.7 * crouch;
              m.rightArm.rotation.z = -0.7 * crouch;
            } else if (gt < 1.35) {
              const airT = (gt - 0.4) / 0.95;
              m.root.position.y = Math.sin(airT * Math.PI) * 2.15;
              m.bodyTilt.position.y = 0;
              m.bodyTilt.rotation.x = 0;
              m.bodyTilt.rotation.y = 0;
              m.bodyTilt.rotation.z = airT * Math.PI * 2;
              m.leftLeg.rotation.z = 0.55;
              m.rightLeg.rotation.z = 0.55;
              m.leftArm.rotation.z = 1.2;
              m.rightArm.rotation.z = 1.2;
            } else {
              const post = gt - 1.35;
              m.root.position.y = Math.abs(Math.sin(post * 6)) * 0.22;
              m.bodyTilt.position.y = 0;
              m.bodyTilt.rotation.x = 0;
              m.bodyTilt.rotation.y = 0;
              m.bodyTilt.rotation.z = 0;
              m.leftArm.rotation.x = 2.65;
              m.rightArm.rotation.x = -2.65;
            }
          } else if (this.activeCelebration === 'SIUU') {
            // Iconic leap + 180-degree mid-air spin + wide-stance power landing
            if (gt < 0.38) {
              const prep = gt / 0.38;
              m.bodyTilt.position.y = -0.18 * prep;
              m.bodyTilt.rotation.x = 0;
              m.bodyTilt.rotation.y = 0;
              m.bodyTilt.rotation.z = -0.18 * prep;
              m.leftArm.rotation.z = 0.9 * prep;
              m.rightArm.rotation.z = 0.9 * prep;
            } else if (gt < 1.18) {
              const airT = (gt - 0.38) / 0.8;
              m.root.position.y = Math.sin(airT * Math.PI) * 1.85;
              m.bodyTilt.position.y = 0;
              m.bodyTilt.rotation.x = 0;
              m.bodyTilt.rotation.y = airT * Math.PI;
              m.bodyTilt.rotation.z = 0.08;
              m.leftArm.rotation.x = 2.4;
              m.rightArm.rotation.x = -2.4;
            } else {
              m.root.position.y = 0;
              m.bodyTilt.position.y = -0.12;
              m.bodyTilt.rotation.x = 0;
              m.bodyTilt.rotation.y = Math.PI;
              m.bodyTilt.rotation.z = 0.14;
              m.leftLeg.rotation.x = -0.34;
              m.rightLeg.rotation.x = 0.34;
              m.leftArm.rotation.x = 0.82;
              m.rightArm.rotation.x = -0.82;
              m.leftArm.rotation.z = -0.78;
              m.rightArm.rotation.z = -0.78;
            }
          } else {
            // BAILE: Rhythmic groove dance with alternating arm pumps & hip sway
            const beat = gt * 10.5;
            m.root.position.y = Math.abs(Math.sin(beat)) * 0.24;
            m.bodyTilt.position.y = -Math.abs(Math.cos(beat)) * 0.08;
            m.bodyTilt.rotation.x = Math.sin(beat * 0.5) * 0.24;
            m.bodyTilt.rotation.y = Math.sin(beat * 0.5) * 0.45;
            m.bodyTilt.rotation.z = Math.cos(beat) * 0.12;
            m.leftLeg.rotation.z = Math.sin(beat) * 0.45;
            m.rightLeg.rotation.z = -Math.sin(beat) * 0.45;
            m.leftArm.rotation.x = 1.65 + Math.sin(beat) * 0.95;
            m.rightArm.rotation.x = -1.65 + Math.sin(beat) * 0.95;
            m.headGroup.rotation.x = Math.sin(beat) * 0.22;
          }
        } else {
          // Teammates bounce and cheer with raised arms
          const bounce = Math.abs(Math.sin(gt * 8.5 + p.number)) * 0.42;
          m.root.position.y = bounce;
          m.leftArm.rotation.x = 2.55;
          m.rightArm.rotation.x = -2.55;
          m.bodyTilt.rotation.x = 0;
          m.bodyTilt.rotation.y = 0;
          m.bodyTilt.rotation.z = 0;
          m.bodyTilt.position.y = 0;
        }
      } else if (this.phase === 'FOUL' && p.id === this.fouledVictimId && p.id !== this.freeKickTakerId) {
        m.bodyTilt.rotation.x = 0;
        m.bodyTilt.rotation.y = 0;
        m.bodyTilt.rotation.z = 1.28;
        m.bodyTilt.position.y = -0.34;
      } else if (p.tackleTimer > 0) {
        m.bodyTilt.rotation.y = 0;
        m.bodyTilt.rotation.z = -0.82;
        m.bodyTilt.position.y = -0.24;
      } else if (p.dribbleTimer > 0) {
        const prog = 1 - p.dribbleTimer / DRIBBLE_DURATION;
        m.bodyTilt.rotation.x = 0;
        m.bodyTilt.rotation.y = p.dribbleDir * prog * Math.PI * 2;
        m.bodyTilt.rotation.z = -0.24;
        m.bodyTilt.position.y = 0.08;
      } else if (p.diveTimer > 0) {
        m.bodyTilt.rotation.y = 0;
        m.bodyTilt.rotation.x = p.diveSide * 0.78;
        m.bodyTilt.position.y = -0.18;
      } else if (p.stunTimer > 0) {
        m.bodyTilt.rotation.y = 0;
        m.bodyTilt.rotation.z = 0.28;
        m.bodyTilt.position.y = 0;
      } else {
        const ownGoalX = p.team === 'HOME' ? -PITCH_HALF_L : PITCH_HALF_L;
        const gkReady = p.role === 'GK' && Math.abs(this.ball.x - ownGoalX) < 24;
        const limpRock = p.injuryLevel !== 'NONE' && speed > 0.35 ? Math.sin(p.stridePhase) * 0.14 : 0;
        const idleBreath = speed <= 0.35 ? Math.sin(this.clock.elapsedTime * 3.1 + p.number) * 0.018 : 0;
        m.bodyTilt.rotation.x = limpRock;
        m.bodyTilt.rotation.y = 0;
        m.bodyTilt.rotation.z = gkReady ? -0.18 : -0.14 * normSpeed;
        m.bodyTilt.position.y = gkReady
          ? -0.09 + idleBreath
          : speed > 0.35
            ? Math.abs(Math.sin(p.stridePhase)) * 0.07
            : idleBreath;
        if (gkReady && speed < 1.2) {
          m.leftArm.rotation.z = -0.82;
          m.rightArm.rotation.z = -0.82;
        }
      }

      // Active player ring, yellow card marker, medical cross marker, nameplate & charge indicator
      const isActive = p.id === this.activePlayerId && !p.sentOff && this.phase !== 'TITLE';
      m.activeRing.visible = isActive;
      m.aimArrow.visible = isActive;
      m.chargeArc.visible = isActive && this.isChargingShot;
      m.yellowMarker.visible = p.yellowCards > 0 && !p.sentOff && this.phase !== 'TITLE';
      m.injuryMarker.visible = p.injuryLevel !== 'NONE' && !p.sentOff && this.phase !== 'TITLE';
      m.nameSprite.visible =
        !p.sentOff &&
        this.phase !== 'TITLE' &&
        (isActive ||
          p.id === this.ball.ownerId ||
          (this.phase === 'GOAL' && p.id === this.lastScorerId));
      if (m.yellowMarker.visible) {
        m.yellowMarker.rotation.y += dt * 1.8;
      }
      if (m.injuryMarker.visible) {
        m.injuryMarker.rotation.y += dt * 2.1;
      }
      if (isActive && this.isChargingShot) {
        const s = 0.9 + this.shotCharge * 0.45;
        m.chargeArc.scale.set(s, s, 1);
      }
    }

    // 3. Sync Referee Mesh & Raised Card Animation
    if (this.referee) {
      const rm = this.referee.meshes;
      rm.root.position.set(this.referee.x, 0, this.referee.z);
      rm.root.rotation.y = -this.referee.facing;

      const refSpd = Math.hypot(this.referee.vx, this.referee.vz);
      const normRefSpd = Math.min(1.2, refSpd / PLAYER_BASE_SPEED);
      if (refSpd > 0.35) {
        this.referee.stridePhase += dt * (7.2 + normRefSpd * 6);
      }
      const refSwing = refSpd > 0.35 ? Math.sin(this.referee.stridePhase) * 0.65 * Math.min(1, normRefSpd) : 0;
      rm.leftLeg.rotation.z = refSwing;
      rm.rightLeg.rotation.z = -refSwing;
      rm.leftArm.rotation.z = -refSwing * 0.7;

      const showingCard = this.referee.cardTimer > 0 && this.referee.cardType !== 'NONE';
      rm.yellowCard.visible = showingCard && this.referee.cardType === 'YELLOW';
      rm.redCard.visible = showingCard && this.referee.cardType === 'RED';
      rm.rightArm.rotation.z = showingCard ? 2.75 : refSwing * 0.7;
    }
  }

  private updateTitleCamera(dt: number): void {
    const targetX = Math.cos(this.titleAngle) * 44;
    const targetZ = Math.sin(this.titleAngle) * 32;
    const targetY = 21 + Math.sin(this.titleAngle * 1.7) * 3.5;

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, targetX, 2.5, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, targetY, 2.5, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, targetZ, 2.5, dt);
    this.camLook.set(0, 1.2, 0);

    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private updateGameplayCamera(dt: number): void {
    const active = this.getActivePlayer();
    const isCinematicSetPiece =
      this.cinematicCamera &&
      (this.phase === 'FOUL' ||
        (this.phase === 'SET_PIECE' &&
          (this.setPieceType === 'THROW_IN' || this.setPieceType === 'CORNER')));
    const isCinematicTail =
      this.cinematicCamera && this.cinematicTailTimer > 0 && this.lastCinematicKind !== null;
    let dampPos = 5.2;
    let dampLook = 6.8;
    let cinematicFov: number | null = null;

    if (this.phase === 'GOAL' && this.lastScorerId) {
      const scorer = this.players.find((pl) => pl.id === this.lastScorerId) ?? active;
      const sx = Math.max(-PITCH_HALF_L + 4, Math.min(PITCH_HALF_L - 4, scorer.x));
      const sz = Math.max(-PITCH_HALF_W + 4, Math.min(PITCH_HALF_W - 4, scorer.z));
      _vec3A.set(sx - 3.5, 5.8, sz + 11.5);
      _vec3B.set(sx, 1.35, sz);
      cinematicFov = 40.5;
    } else if (isCinematicSetPiece) {
      dampPos = 4.1;
      dampLook = 5.8;
      if (this.phase === 'FOUL') {
        // Low dramatic broadcast orbit around foul spot / referee / wall
        const sweep = this.cinematicElapsed * 0.55;
        const sideSign = this.foulSpotZ >= 0 ? -1 : 1;
        const fx = Math.max(-PITCH_HALF_L + 5, Math.min(PITCH_HALF_L - 5, this.foulSpotX));
        const fz = Math.max(-PITCH_HALF_W + 4, Math.min(PITCH_HALF_W - 4, this.foulSpotZ));
        const camX = Math.max(-PITCH_HALF_L + 2, Math.min(PITCH_HALF_L - 2, fx - Math.cos(sweep) * 9.5));
        const camZ = Math.max(-PITCH_HALF_W - 3, Math.min(PITCH_HALF_W + 3, fz + sideSign * (7.2 + Math.sin(sweep) * 2.4)));
        _vec3A.set(camX, 3.6 + Math.sin(sweep * 1.4) * 0.45, camZ);
        _vec3B.set(fx, 1.15, fz);
        cinematicFov = 37.5;
      } else if (this.setPieceType === 'THROW_IN') {
        // Low touchline perspective framing the thrower and passing lanes inward
        const sideSign = this.setPieceSpotZ >= 0 ? 1 : -1;
        const pan = Math.sin(this.cinematicElapsed * 0.9) * 1.6;
        const camX = Math.max(-PITCH_HALF_L + 3, Math.min(PITCH_HALF_L - 3, this.setPieceSpotX - 5.2 + pan));
        const camZ = this.setPieceSpotZ + sideSign * 6.8;
        _vec3A.set(camX, 3.85, camZ);
        _vec3B.set(this.setPieceSpotX + 2.0, 1.25, this.setPieceSpotZ - sideSign * 6.2);
        cinematicFov = 38.5;
      } else {
        // CORNER: Low corner-flag crane looking diagonally across the penalty area
        const endSign = this.setPieceSpotX >= 0 ? 1 : -1;
        const cornerSignZ = this.setPieceSpotZ >= 0 ? 1 : -1;
        const pan = Math.sin(this.cinematicElapsed * 0.85) * 1.4;
        _vec3A.set(
          this.setPieceSpotX + endSign * 4.8,
          4.35,
          this.setPieceSpotZ + cornerSignZ * 5.2 + pan * cornerSignZ,
        );
        _vec3B.set(endSign * (PITCH_HALF_L - 8.5), 1.3, -cornerSignZ * 2.5);
        cinematicFov = 37.5;
      }
    } else if (isCinematicTail) {
      // Smooth dynamic follow-through as the set piece or free kick enters play
      dampPos = 3.2;
      dampLook = 4.6;
      const sideSign = this.ball.z >= 0 ? 1 : -1;
      _vec3A.set(
        Math.max(-PITCH_HALF_L + 2, Math.min(PITCH_HALF_L - 2, this.ball.x * 0.8 - 6)),
        8.8,
        Math.max(-PITCH_HALF_W + 2, Math.min(PITCH_HALF_W + 8, this.ball.z + sideSign * 14.5)),
      );
      _vec3B.set(this.ball.x, 1.0, this.ball.z * 0.85);
      cinematicFov = 41.5;
    } else if (this.cameraMode === 'CHASE') {
      const chaseSign = this.onlineTeam === 'AWAY' ? 1 : -1;
      const targetX = active.x + chaseSign * 16.5;
      const targetY = 9.8;
      const targetZ = active.z * 0.65;

      _vec3A.set(targetX, targetY, targetZ);
      _vec3B.set(
        active.x * 0.45 + this.ball.x * 0.55 - chaseSign * 9,
        1.1,
        active.z * 0.35 + this.ball.z * 0.65,
      );
    } else {
      // Classic Broadcast TV Camera (automatically pulls back slightly on narrow portrait mobile viewports)
      const narrowBoost = this.camera.aspect < 1.25 ? Math.min(1, (1.25 - this.camera.aspect) / 0.7) : 0;
      const focusX = this.ball.x * 0.72 + active.x * 0.28;
      const focusZ = this.ball.z * 0.55 + active.z * 0.2;
      const clampedX = Math.max(-28, Math.min(28, focusX));
      const clampedZ = Math.max(-12, Math.min(12, focusZ));

      _vec3A.set(clampedX * 0.85, 25.5 + narrowBoost * 6.5, clampedZ * 0.55 + 37.5 + narrowBoost * 9.0);
      _vec3B.set(clampedX, 0.8, clampedZ * 0.55);
    }

    this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _vec3A.x, dampPos, dt);
    this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _vec3A.y, dampPos, dt);
    this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _vec3A.z, dampPos, dt);

    this.camLook.x = THREE.MathUtils.damp(this.camLook.x, _vec3B.x, dampLook, dt);
    this.camLook.y = THREE.MathUtils.damp(this.camLook.y, _vec3B.y, dampLook, dt);
    this.camLook.z = THREE.MathUtils.damp(this.camLook.z, _vec3B.z, dampLook, dt);

    this.camera.position.copy(this.camPos);

    // Apply decaying camera shake
    if (this.shakeIntensity > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 0.8;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.1);
    }

    this.camera.lookAt(this.camLook);

    // Smooth dynamic broadcast FOV (tightens on goals and cinematic set pieces, opens slightly when sprinting)
    const portraitFovBoost = this.camera.aspect < 1.15 ? 4.5 : 0;
    const baseFov = cinematicFov ?? (active.isSprinting ? 49.5 : 46);
    const targetFov = baseFov + portraitFovBoost;
    const prevFov = this.dynamicFov;
    this.dynamicFov = THREE.MathUtils.damp(this.dynamicFov, targetFov, 4.5, dt);
    if (Math.abs(this.dynamicFov - prevFov) > 0.02) {
      this.camera.fov = this.dynamicFov;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateWeatherSystem(dt: number): void {
    // Advance dynamic weather cycle only during active matches
    if (
      this.weatherMode === 'DINAMICO' &&
      (this.phase === 'PLAYING' || this.phase === 'KICKOFF') &&
      this.tutorialStep === 'NONE'
    ) {
      this.weatherCycleTimer -= dt;
      if (this.weatherCycleTimer <= 0) {
        this.dynamicWeatherIdx = (this.dynamicWeatherIdx + 1) % DYNAMIC_WEATHER_SEQUENCE.length;
        this.activeWeather = DYNAMIC_WEATHER_SEQUENCE[this.dynamicWeatherIdx];
        this.weatherCycleTimer = 24 + Math.random() * 12;
        this.emitHud();
      }
    }

    const preset = WEATHER_PRESETS[this.activeWeather];
    const blend = Math.min(1, dt * 1.45);

    this.currentWetness += (preset.wetness - this.currentWetness) * blend;
    this.currentRain += (preset.rainIntensity - this.currentRain) * blend;
    this.currentWindX += (preset.windX - this.currentWindX) * blend;
    this.currentWindZ += (preset.windZ - this.currentWindZ) * blend;

    // Wet pitch & surface sheen & roughness
    const surfaceRoughBias = SURFACE_PHYSICS[this.pitchSurface].roughnessBias;
    const targetRoughness = Math.max(0.25, Math.min(0.95, preset.pitchRoughness + surfaceRoughBias));
    this.stadium.pitchMat.roughness += (targetRoughness - this.stadium.pitchMat.roughness) * blend;
    this.stadium.pitchMat.metalness += (preset.pitchMetalness - this.stadium.pitchMat.metalness) * blend;

    // Lightning flashes during storms
    let flashBoost = 0;
    if (this.activeWeather === 'TORMENTA' && this.phase !== 'PAUSED') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 6.5 + Math.random() * 7.5;
        soundEngine.playThunder();
      }
    }
    if (this.lightningFlash > 0) {
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.2);
      const pulse = this.lightningFlash > 0.55 || (this.lightningFlash > 0.15 && this.lightningFlash < 0.38);
      flashBoost = pulse ? this.lightningFlash : this.lightningFlash * 0.25;
    }

    // Atmosphere sky & fog interpolation
    _colorA.setHex(preset.skyHex);
    if (flashBoost > 0.01) {
      _colorB.setHex(0x8bb6e8);
      _colorA.lerp(_colorB, Math.min(0.85, flashBoost * 0.78));
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(_colorA, flashBoost > 0.01 ? 0.55 : blend * 1.5);
    }
    if (this.scene.fog instanceof THREE.Fog) {
      this.scene.fog.color.copy(this.scene.background as THREE.Color);
      this.scene.fog.near += (preset.fogNear - this.scene.fog.near) * blend;
      this.scene.fog.far += (preset.fogFar - this.scene.fog.far) * blend;
    }

    // Lighting & floodlight volumetric beams
    const targetHemi = preset.hemiIntensity + flashBoost * 1.1;
    const targetKey = preset.keyIntensity + flashBoost * 2.8;
    const targetRim = preset.rimIntensity + flashBoost * 1.2;
    this.hemiLight.intensity += (targetHemi - this.hemiLight.intensity) * (flashBoost > 0 ? 0.6 : blend);
    this.keyLight.intensity += (targetKey - this.keyLight.intensity) * (flashBoost > 0 ? 0.6 : blend);
    this.rimLight.intensity += (targetRim - this.rimLight.intensity) * (flashBoost > 0 ? 0.6 : blend);
    this.renderer.toneMappingExposure = 1.08 + flashBoost * 0.35;

    if (this.floodlightBeams.length > 0) {
      const mat = this.floodlightBeams[0].material as THREE.MeshBasicMaterial;
      mat.opacity += (preset.beamOpacity - mat.opacity) * blend;
    }

    // 3D Falling Rain Streaks (zero-GC pooled InstancedMesh)
    const activeDrops = Math.floor(MAX_RAIN * Math.min(1, this.currentRain));
    const slantX = this.currentWindX * 0.045;
    const slantZ = this.currentWindZ * 0.045;
    _quatA.setFromEuler(new THREE.Euler(slantZ, 0, -slantX));

    for (let i = 0; i < MAX_RAIN; i++) {
      if (i >= activeDrops || this.currentRain < 0.02) {
        _mat4.makeScale(0, 0, 0);
        this.rainMesh.setMatrixAt(i, _mat4);
        continue;
      }
      const d = this.rainDrops[i];
      if (this.phase !== 'PAUSED') {
        d.y -= d.speed * dt;
        d.x += this.currentWindX * 1.35 * dt;
        d.z += this.currentWindZ * 1.35 * dt;
        if (d.y < 0.2) {
          d.y = 26 + Math.random() * 5;
          d.x = (Math.random() - 0.5) * 106;
          d.z = (Math.random() - 0.5) * 74;
        }
      }
      _vec3A.set(d.x, d.y, d.z);
      _vec3B.set(1, 0.75 + this.currentRain * 0.55, 1);
      _mat4.compose(_vec3A, _quatA, _vec3B);
      this.rainMesh.setMatrixAt(i, _mat4);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;

    // Ground rain splash droplets on the pitch
    if (this.currentRain > 0.35 && this.phase !== 'PAUSED' && Math.random() < this.currentRain * 0.85) {
      this.spawnParticles(
        (Math.random() - 0.5) * PITCH_HALF_L * 1.9,
        0.08,
        (Math.random() - 0.5) * PITCH_HALF_W * 1.9,
        1,
        0x93c5fd,
        2.0,
      );
    }
  }

  private animateAmbientStadium(_dt: number, excitedCrowd: boolean): void {
    const t = this.clock.elapsedTime;
    const windSpeed = 4.2 + Math.hypot(this.currentWindX, this.currentWindZ) * 2.2;
    const windLean = Math.min(0.45, Math.hypot(this.currentWindX, this.currentWindZ) * 0.08);
    for (let i = 0; i < this.stadium.cornerFlags.length; i++) {
      this.stadium.cornerFlags[i].rotation.y = windLean + Math.sin(t * windSpeed + i) * (0.22 + windLean * 0.45);
    }
    // Physical goal net ripple & spring vibration on goal celebration
    if (excitedCrowd && this.lastScorerTeam) {
      const nets = this.lastScorerTeam === 'HOME' ? this.stadium.rightNetMeshes : this.stadium.leftNetMeshes;
      const pulse = 0.72 + Math.sin(t * 24) * 0.14;
      const decay = Math.max(0, 1 - this.goalAnimElapsed * 0.45);
      const jitter = Math.sin(t * 28) * 0.09 * decay;
      for (let i = 0; i < nets.length; i++) {
        (nets[i].material as THREE.MeshStandardMaterial).opacity = pulse;
        nets[i].scale.set(1 + jitter, 1, 1 - jitter * 0.4);
      }
    } else {
      for (let i = 0; i < this.stadium.leftNetMeshes.length; i++) {
        this.stadium.leftNetMeshes[i].scale.set(1, 1, 1);
      }
      for (let i = 0; i < this.stadium.rightNetMeshes.length; i++) {
        this.stadium.rightNetMeshes[i].scale.set(1, 1, 1);
      }
    }
  }

  private updateParticles(dt: number): void {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleMesh.setMatrixAt(i, _mat4);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.08) {
        p.y = 0.08;
        p.vy = -p.vy * 0.35;
        p.vx *= 0.8;
        p.vz *= 0.8;
      }
      const scale = p.size * (p.life / p.maxLife);
      _vec3A.set(p.x, p.y, p.z);
      _quatA.setFromEuler(new THREE.Euler(p.life * 6, p.life * 4, 0));
      _vec3B.set(scale, scale, scale);
      _mat4.compose(_vec3A, _quatA, _vec3B);
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    if (anyChanged) {
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private updateOnlineClientFrame(dt: number): void {
    if (this.phase === 'PLAYING') {
      if (this.isChargingShot) {
        this.shotCharge = Math.min(1, this.shotCharge + dt * 1.45);
      }
      const { ix, iz, sprint } = this.getInputMoveVector();
      this.onlineInputTimer += dt;
      const changed =
        Math.abs(ix - this.lastSentInput.ix) > 0.05 ||
        Math.abs(iz - this.lastSentInput.iz) > 0.05 ||
        sprint !== this.lastSentInput.sprint;
      if (changed || this.onlineInputTimer >= 0.045) {
        this.onlineInputTimer = 0;
        this.lastSentInput = { ix, iz, sprint };
        this.onOnlineInput?.(ix, iz, sprint);
      }
    }

    // Light client-side velocity dead-reckoning between 30Hz server frames
    if (this.phase === 'PLAYING' || this.phase === 'GOAL') {
      this.ball.x += this.ball.vx * dt * 0.55;
      this.ball.z += this.ball.vz * dt * 0.55;
      for (let i = 0; i < this.players.length; i++) {
        const p = this.players[i];
        p.x += p.vx * dt * 0.55;
        p.z += p.vz * dt * 0.55;
      }
    }

    if (this.phase === 'PLAYING') {
      this.recordReplaySample(dt);
    }

    this.updateOfficials(dt, this.phase === 'FOUL');
    this.syncMeshesFromState(dt);
    this.updateGameplayCamera(dt);
    this.animateAmbientStadium(dt, this.phase === 'GOAL');
  }

  private emitHud(): void {
    const active = this.getActivePlayer();
    const homePossessionPct =
      this.totalPossessionTicks > 0
        ? Math.round((this.homePossessionTicks / this.totalPossessionTicks) * 100)
        : 50;

    const ownerPlayer = this.ball.ownerId ? this.players.find((p) => p.id === this.ball.ownerId) : null;
    const teamHasPossession =
      ownerPlayer !== undefined && ownerPlayer !== null
        ? ownerPlayer.team === 'HOME'
        : this.ball.lastTouchTeam === 'HOME';

    this.onHudUpdate({
      phase: this.phase,
      tutorialStep: this.tutorialStep,
      homeScore: this.homeScore,
      awayScore: this.awayScore,
      timeRemaining: this.timeRemaining,
      isGoldenGoal: this.isGoldenGoal,
      lastScorerTeam: this.lastScorerTeam,
      lastScorerNumber: this.lastScorerNumber,
      lastScorerName: this.lastScorerName,
      activePlayerNumber: active.number,
      activePlayerName: active.name,
      activePlayerStamina: Math.round(active.stamina),
      activePlayerYellowCards: active.yellowCards,
      activePlayerInjury: active.injuryLevel,
      hasBallPossession: this.ball.ownerId === active.id,
      teamHasPossession,
      dribbleCooldownRatio: Math.max(0, Math.min(1, active.dribbleCooldown / DRIBBLE_COOLDOWN)),
      shotCharge: this.shotCharge,
      teamPressActive: this.teamPressTimer > 0,
      tacticMode: this.tacticMode,
      gameSpeed: this.gameSpeed,
      homeShots: this.homeShots,
      awayShots: this.awayShots,
      homeShotsOnTarget: this.homeShotsOnTarget,
      awayShotsOnTarget: this.awayShotsOnTarget,
      homeFouls: this.homeFouls,
      awayFouls: this.awayFouls,
      homeYellowCards: this.homeYellowCards,
      awayYellowCards: this.awayYellowCards,
      homeRedCards: this.homeRedCards,
      awayRedCards: this.awayRedCards,
      homeInjuries: this.homeInjuries,
      awayInjuries: this.awayInjuries,
      homePasses: this.homePasses,
      awayPasses: this.awayPasses,
      homeSaves: this.homeSaves,
      awaySaves: this.awaySaves,
      homePossessionPct,
      foulBanner: this.foulBanner,
      weatherMode: this.weatherMode,
      activeWeather: this.activeWeather,
      pitchSurface: this.pitchSurface,
      celebrationMode: this.celebrationMode,
      activeCelebration: this.activeCelebration,
      homeRoster: this.homeRoster,
      awayRoster: this.awayRoster,
      playerStats: this.serverPlayerStats ?? this.buildPlayerStats(),
      shotMap: this.shotMap,
      possessionTimeline: this.possessionTimeline,
      replays: this.replays,
      activeReplay: this.activeReplay,
      replayProgress:
        this.activeReplay && this.activeReplay.frames.length > 1
          ? Math.max(
              0,
              Math.min(
                1,
                this.replayTime /
                  Math.max(0.1, this.activeReplay.frames[this.activeReplay.frames.length - 1].t),
              ),
            )
          : 0,
      replaySlowMo: this.replaySlowMo,
      onlineTeam: this.onlineTeam,
      onlineRoomCode: this.onlineRoomCode,
      cameraMode: this.cameraMode,
      cinematicCamera: this.cinematicCamera,
      cinematicActiveLabel: this.cinematicCamera
        ? this.phase === 'FOUL'
          ? this.foulBanner?.isPenalty
            ? 'PENALTI'
            : 'FALTA'
          : this.phase === 'SET_PIECE'
            ? this.setPieceType === 'THROW_IN'
              ? 'SAQUE DE BANDA'
              : this.setPieceType === 'CORNER'
                ? 'SAQUE DE ESQUINA'
                : null
            : null
        : null,
      setPieceType: this.setPieceType,
      setPieceTeam: this.setPieceTeam,
      muted: soundEngine.isMuted(),
      commentaryEnabled: commentaryEngine.isEnabled(),
      lastCommentaryText: commentaryEngine.getLastLine(),
      difficulty: this.difficulty,
      durationSeconds: this.durationSeconds,
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('resize', this.onResize);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onWebGLContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onWebGLContextRestored);

    for (let i = 0; i < this.disposables.length; i++) {
      this.disposables[i].dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
