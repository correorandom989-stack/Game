import type { WebSocket } from 'ws';
import { updateTeamAI } from '../game/ai.ts';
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
} from '../game/constants.ts';
import type {
  ClientWsMessage,
  NetPlayerFrame,
  OnlineActionType,
  OnlineRoomLobby,
  OnlineRoomSummary,
  ServerMatchEvent,
  ServerMatchFrame,
  ServerWsMessage,
} from '../game/onlineProtocol.ts';
import { stepPhysics } from '../game/physics.ts';
import { applySubstitutionToRoster, cloneRoster, createDefaultRoster, type TeamRoster } from '../game/squad.ts';
import type {
  ActiveCelebration,
  ActiveWeather,
  BallState,
  CardType,
  CelebrationMode,
  Difficulty,
  FoulBannerInfo,
  GamePhase,
  InjuryLevel,
  PlayerMatchStats,
  PlayerState,
  PossessionSample,
  ShotRecord,
  TacticMode,
  TeamId,
  WeatherMode,
} from '../game/types.ts';

const CELEBRATION_TYPES: ActiveCelebration[] = [
  'AVION',
  'DESLIZAMIENTO',
  'VOLTERETA',
  'SIUU',
  'BAILE',
];

const DYNAMIC_WEATHER_SEQUENCE: ActiveWeather[] = [
  'DESPEJADO',
  'NIEBLA',
  'LLUVIA',
  'TORMENTA',
  'LLUVIA',
  'DESPEJADO',
];

const WEATHER_PHYSICS: Record<ActiveWeather, { wetness: number; windX: number; windZ: number }> = {
  DESPEJADO: { wetness: 0.0, windX: 0, windZ: 0 },
  NIEBLA: { wetness: 0.22, windX: 0.4, windZ: -0.3 },
  LLUVIA: { wetness: 0.84, windX: 2.1, windZ: 1.2 },
  TORMENTA: { wetness: 1.0, windX: 4.4, windZ: 2.6 },
};

interface ClientControlState {
  ix: number;
  iz: number;
  sprint: boolean;
  chargingShot: boolean;
  shotCharge: number;
}

interface RoomClient {
  ws: WebSocket;
  name: string;
  team: TeamId;
  ready: boolean;
  control: ClientControlState;
}

interface OnlineRoom {
  code: string;
  host: RoomClient;
  guest: RoomClient | null;
  status: 'WAITING' | 'PLAYING' | 'FINISHED';
  difficulty: Difficulty;
  durationSeconds: number;
  weatherMode: WeatherMode;
  activeWeather: ActiveWeather;
  dynamicWeatherIdx: number;
  weatherCycleTimer: number;
  celebrationMode: CelebrationMode;
  activeCelebration: ActiveCelebration;
  homeRoster: TeamRoster;
  awayRoster: TeamRoster;

  // Authoritative simulation state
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
  homePossessionTicks: number;
  totalPossessionTicks: number;
  lastScorerTeam: TeamId | null;
  lastScorerNumber: number | null;
  lastScorerName: string | null;
  lastScorerId: string | null;
  activeHomeId: string;
  activeAwayId: string;
  freeKickTakerId: string | null;
  fouledVictimId: string | null;
  foulSpotX: number;
  foulSpotZ: number;
  foulBanner: FoulBannerInfo | null;
  foulBannerTimer: number;
  homeTactic: TacticMode;
  awayTactic: TacticMode;
  homePressTimer: number;
  awayPressTimer: number;
  matchElapsed: number;
  nextPossessionSampleSec: number;
  lastPassPlayerId: string | null;
  lastPassTeam: TeamId | null;
  lastPassTime: number;
  lastShotRecord: ShotRecord | null;
  lastShotTime: number;
  shotMap: ShotRecord[];
  possessionTimeline: PossessionSample[];
  playerCounters: Map<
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
  >;

  ball: BallState;
  players: PlayerState[];
  referee: {
    x: number;
    z: number;
    vx: number;
    vz: number;
    facing: number;
    cardTimer: number;
    cardType: CardType;
  };
  tickTimer: ReturnType<typeof setInterval> | null;
  physicsAccum: number;
  tickCount: number;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export class OnlineRoomManager {
  private rooms = new Map<string, OnlineRoom>();
  private clientToRoom = new Map<WebSocket, string>();

  public listRooms(): OnlineRoomSummary[] {
    const out: OnlineRoomSummary[] = [];
    for (const room of this.rooms.values()) {
      out.push({
        code: room.code,
        hostName: room.host.name,
        guestName: room.guest ? room.guest.name : null,
        status: room.status,
        durationSeconds: room.durationSeconds,
        weatherMode: room.weatherMode,
        celebrationMode: room.celebrationMode,
      });
    }
    return out;
  }

  public handleDisconnect(ws: WebSocket): void {
    const code = this.clientToRoom.get(ws);
    if (!code) return;
    this.clientToRoom.delete(ws);

    const room = this.rooms.get(code);
    if (!room) return;

    if (room.host.ws === ws) {
      if (room.tickTimer) clearInterval(room.tickTimer);
      if (room.guest) {
        this.clientToRoom.delete(room.guest.ws);
        this.send(room.guest.ws, {
          type: 'room:left',
          reason: 'El anfitrión abandonó la sala.',
        });
      }
      this.rooms.delete(code);
    } else if (room.guest && room.guest.ws === ws) {
      room.guest = null;
      if (room.status === 'PLAYING') {
        // Continue or return to waiting lobby cleanly
        if (room.tickTimer) {
          clearInterval(room.tickTimer);
          room.tickTimer = null;
        }
        room.status = 'WAITING';
        room.host.ready = false;
        this.send(room.host.ws, {
          type: 'room:left',
          reason: 'El rival se desconectó del partido.',
        });
        this.rooms.delete(code);
        this.clientToRoom.delete(room.host.ws);
      } else {
        this.broadcastLobby(room);
      }
    }
  }

  public handleMessage(ws: WebSocket, msg: ClientWsMessage): void {
    switch (msg.type) {
      case 'room:create': {
        this.handleDisconnect(ws);
        let code = generateRoomCode();
        while (this.rooms.has(code)) code = generateRoomCode();

        const homeRoster = cloneRoster(msg.roster || createDefaultRoster('HOME'));
        homeRoster.teamName = msg.playerName.trim().slice(0, 16) || 'Equipo Azul';
        homeRoster.subsUsed = 0;

        const host: RoomClient = {
          ws,
          name: msg.playerName.trim().slice(0, 16) || 'Jugador 1',
          team: 'HOME',
          ready: true,
          control: { ix: 0, iz: 0, sprint: false, chargingShot: false, shotCharge: 0 },
        };

        const room = this.createRoomObject(
          code,
          host,
          homeRoster,
          msg.difficulty,
          msg.durationSeconds,
          msg.weatherMode,
          msg.celebrationMode,
        );
        this.rooms.set(code, room);
        this.clientToRoom.set(ws, code);
        this.send(ws, { type: 'room:joined', lobby: this.buildLobby(room, 'HOME') });
        break;
      }

      case 'room:join': {
        this.handleDisconnect(ws);
        const code = msg.code.trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          this.send(ws, { type: 'room:error', message: `No existe ninguna sala con el código ${code}.` });
          return;
        }
        if (room.guest) {
          this.send(ws, { type: 'room:error', message: 'La sala ya está completa (2/2 jugadores).' });
          return;
        }

        const awayRoster = cloneRoster(msg.roster || createDefaultRoster('AWAY'));
        awayRoster.teamName = msg.playerName.trim().slice(0, 16) || 'Equipo Rojo';
        awayRoster.subsUsed = 0;
        room.awayRoster = awayRoster;

        room.guest = {
          ws,
          name: msg.playerName.trim().slice(0, 16) || 'Jugador 2',
          team: 'AWAY',
          ready: true,
          control: { ix: 0, iz: 0, sprint: false, chargingShot: false, shotCharge: 0 },
        };
        this.clientToRoom.set(ws, code);

        this.send(ws, { type: 'room:joined', lobby: this.buildLobby(room, 'AWAY') });
        this.send(room.host.ws, { type: 'room:update', lobby: this.buildLobby(room, 'HOME') });
        break;
      }

      case 'room:leave':
        this.handleDisconnect(ws);
        break;

      case 'room:ready': {
        const room = this.getRoomFor(ws);
        if (!room) return;
        const client = room.host.ws === ws ? room.host : room.guest;
        if (!client) return;
        client.ready = msg.ready;
        this.broadcastLobby(room);
        break;
      }

      case 'room:update_roster': {
        const room = this.getRoomFor(ws);
        if (!room || room.status === 'PLAYING') return;
        const isHost = room.host.ws === ws;
        const nextRoster = cloneRoster(msg.roster);
        nextRoster.subsUsed = 0;
        if (isHost) {
          room.homeRoster = nextRoster;
        } else {
          room.awayRoster = nextRoster;
        }
        this.syncPlayersFromRosters(room);
        this.broadcastLobby(room);
        break;
      }

      case 'room:start': {
        const room = this.getRoomFor(ws);
        if (!room || room.host.ws !== ws) return;
        this.startRoomMatch(room);
        break;
      }

      case 'room:rematch': {
        const room = this.getRoomFor(ws);
        if (!room || room.host.ws !== ws) return;
        this.startRoomMatch(room);
        break;
      }

      case 'match:input': {
        const room = this.getRoomFor(ws);
        if (!room || room.status !== 'PLAYING') return;
        const client = room.host.ws === ws ? room.host : room.guest;
        if (!client) return;
        const len = Math.hypot(msg.ix, msg.iz);
        client.control.ix = len > 1 ? msg.ix / len : msg.ix;
        client.control.iz = len > 1 ? msg.iz / len : msg.iz;
        client.control.sprint = Boolean(msg.sprint);
        break;
      }

      case 'match:action': {
        const room = this.getRoomFor(ws);
        if (!room || room.status !== 'PLAYING' || room.phase !== 'PLAYING') return;
        const client = room.host.ws === ws ? room.host : room.guest;
        if (!client) return;
        this.handleClientAction(room, client, msg.action);
        break;
      }

      case 'match:sub': {
        const room = this.getRoomFor(ws);
        if (!room || room.status !== 'PLAYING') return;
        const client = room.host.ws === ws ? room.host : room.guest;
        if (!client) return;
        this.handleClientSubstitution(room, client.team, msg.starterId, msg.benchId);
        break;
      }
    }
  }

  private getRoomFor(ws: WebSocket): OnlineRoom | undefined {
    const code = this.clientToRoom.get(ws);
    return code ? this.rooms.get(code) : undefined;
  }

  private createRoomObject(
    code: string,
    host: RoomClient,
    homeRoster: TeamRoster,
    difficulty: Difficulty,
    durationSeconds: number,
    weatherMode: WeatherMode,
    celebrationMode: CelebrationMode,
  ): OnlineRoom {
    const awayRoster = createDefaultRoster('AWAY');
    const activeWeather: ActiveWeather = weatherMode === 'DINAMICO' ? 'DESPEJADO' : weatherMode;
    const activeCelebration: ActiveCelebration =
      celebrationMode === 'ALEATORIA' ? 'AVION' : celebrationMode;

    const ball: BallState = {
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
      mesh: null as unknown as BallState['mesh'],
      shadow: null as unknown as BallState['shadow'],
    };

    const players: PlayerState[] = [];
    (['HOME', 'AWAY'] as TeamId[]).forEach((team) => {
      const roster = team === 'HOME' ? homeRoster : awayRoster;
      HOME_FORMATION.forEach((slot, idx) => {
        const member = roster.starters[idx];
        const pos = getMirrorSlot(slot, team);
        players.push({
          id: `${team}_${slot.number}`,
          team,
          role: slot.role,
          number: member ? member.number : slot.number,
          name: member ? member.name : `Jugador ${slot.number}`,
          paceMult: member ? member.paceMult : 1,
          x: pos.x,
          z: pos.z,
          vx: 0,
          vz: 0,
          facing: team === 'HOME' ? 0 : Math.PI,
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
          stridePhase: 0,
          diveSide: 0,
          diveTimer: 0,
          yellowCards: 0,
          sentOff: false,
          injuryLevel: 'NONE',
          injuryTimer: 0,
          meshes: null as unknown as PlayerState['meshes'],
        });
      });
    });

    return {
      code,
      host,
      guest: null,
      status: 'WAITING',
      difficulty: difficulty || 'NORMAL',
      durationSeconds: Math.max(60, Math.min(300, durationSeconds || 120)),
      weatherMode: weatherMode || 'DINAMICO',
      activeWeather,
      dynamicWeatherIdx: 0,
      weatherCycleTimer: 26,
      celebrationMode: celebrationMode || 'ALEATORIA',
      activeCelebration,
      homeRoster,
      awayRoster,
      phase: 'KICKOFF',
      timeRemaining: durationSeconds || 120,
      isGoldenGoal: false,
      phaseTimer: 0.85,
      goalAnimElapsed: 0,
      homeScore: 0,
      awayScore: 0,
      homeShots: 0,
      awayShots: 0,
      homeShotsOnTarget: 0,
      awayShotsOnTarget: 0,
      homeFouls: 0,
      awayFouls: 0,
      homeYellowCards: 0,
      awayYellowCards: 0,
      homeRedCards: 0,
      awayRedCards: 0,
      homeInjuries: 0,
      awayInjuries: 0,
      homePasses: 0,
      awayPasses: 0,
      homeSaves: 0,
      awaySaves: 0,
      homePossessionTicks: 0,
      totalPossessionTicks: 0,
      lastScorerTeam: null,
      lastScorerNumber: null,
      lastScorerName: null,
      lastScorerId: null,
      activeHomeId: 'HOME_9',
      activeAwayId: 'AWAY_9',
      freeKickTakerId: null,
      fouledVictimId: null,
      foulSpotX: 0,
      foulSpotZ: 0,
      foulBanner: null,
      foulBannerTimer: 0,
      homeTactic: 'EQUILIBRADA',
      awayTactic: 'EQUILIBRADA',
      homePressTimer: 0,
      awayPressTimer: 0,
      matchElapsed: 0,
      nextPossessionSampleSec: 10,
      lastPassPlayerId: null,
      lastPassTeam: null,
      lastPassTime: -99,
      lastShotRecord: null,
      lastShotTime: -99,
      shotMap: [],
      possessionTimeline: [{ second: 0, label: '0:00', homePct: 50 }],
      playerCounters: new Map(),
      ball,
      players,
      referee: {
        x: 0,
        z: -8.5,
        vx: 0,
        vz: 0,
        facing: Math.PI / 2,
        cardTimer: 0,
        cardType: 'NONE',
      },
      tickTimer: null,
      physicsAccum: 0,
      tickCount: 0,
    };
  }

  private getCounter(room: OnlineRoom, playerId: string) {
    let entry = room.playerCounters.get(playerId);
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
      room.playerCounters.set(playerId, entry);
    }
    return entry;
  }

  private buildPlayerStats(room: OnlineRoom): PlayerMatchStats[] {
    return room.players.map((p) => {
      const c = this.getCounter(room, p.id);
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

  private syncPlayersFromRosters(room: OnlineRoom): void {
    (['HOME', 'AWAY'] as TeamId[]).forEach((team) => {
      const roster = team === 'HOME' ? room.homeRoster : room.awayRoster;
      const teamPlayers = room.players.filter((p) => p.team === team);
      for (let i = 0; i < teamPlayers.length; i++) {
        const m = roster.starters[i];
        if (!m) continue;
        teamPlayers[i].number = m.number;
        teamPlayers[i].name = m.name;
        teamPlayers[i].paceMult = m.paceMult;
      }
    });
  }

  private startRoomMatch(room: OnlineRoom): void {
    if (room.tickTimer) {
      clearInterval(room.tickTimer);
      room.tickTimer = null;
    }

    room.status = 'PLAYING';
    room.phase = 'KICKOFF';
    room.phaseTimer = 0.85;
    room.timeRemaining = room.durationSeconds;
    room.isGoldenGoal = false;
    room.homeScore = 0;
    room.awayScore = 0;
    room.homeShots = 0;
    room.awayShots = 0;
    room.homeShotsOnTarget = 0;
    room.awayShotsOnTarget = 0;
    room.homeFouls = 0;
    room.awayFouls = 0;
    room.homeYellowCards = 0;
    room.awayYellowCards = 0;
    room.homeRedCards = 0;
    room.awayRedCards = 0;
    room.homeInjuries = 0;
    room.awayInjuries = 0;
    room.homePasses = 0;
    room.awayPasses = 0;
    room.homeSaves = 0;
    room.awaySaves = 0;
    room.homePossessionTicks = 0;
    room.totalPossessionTicks = 0;
    room.homeRoster.subsUsed = 0;
    room.awayRoster.subsUsed = 0;
    room.foulBanner = null;
    room.foulBannerTimer = 0;
    room.homePressTimer = 0;
    room.awayPressTimer = 0;
    room.matchElapsed = 0;
    room.nextPossessionSampleSec = 10;
    room.lastPassPlayerId = null;
    room.lastPassTeam = null;
    room.lastPassTime = -99;
    room.lastShotRecord = null;
    room.lastShotTime = -99;
    room.shotMap = [];
    room.possessionTimeline = [{ second: 0, label: '0:00', homePct: 50 }];
    room.playerCounters.clear();
    room.lastScorerTeam = null;
    room.lastScorerNumber = null;
    room.lastScorerName = null;
    room.lastScorerId = null;
    room.freeKickTakerId = null;
    room.fouledVictimId = null;
    room.activeWeather = room.weatherMode === 'DINAMICO' ? 'DESPEJADO' : room.weatherMode;
    room.dynamicWeatherIdx = 0;
    room.weatherCycleTimer = 26;

    for (let i = 0; i < room.players.length; i++) {
      room.players[i].yellowCards = 0;
      room.players[i].sentOff = false;
      room.players[i].injuryLevel = 'NONE';
      room.players[i].injuryTimer = 0;
      this.getCounter(room, room.players[i].id);
    }

    this.syncPlayersFromRosters(room);
    this.resetPositionsForKickoff(room);
    this.broadcastLobby(room);
    this.broadcastFrame(room);
    this.broadcastEvent(room, { type: 'WHISTLE', kind: 'SHORT' });

    const stepMs = 1000 / 60;
    room.tickTimer = setInterval(() => this.tickRoom(room, 1 / 60), stepMs);
  }

  private resetPositionsForKickoff(room: OnlineRoom): void {
    room.ball.x = 0;
    room.ball.y = BALL_RADIUS;
    room.ball.z = 0;
    room.ball.vx = 0;
    room.ball.vy = 0;
    room.ball.vz = 0;
    room.ball.ownerId = null;
    room.ball.lastTouchTeam = null;
    room.ball.lastTouchPlayerId = null;

    for (let i = 0; i < room.players.length; i++) {
      const p = room.players[i];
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

    room.activeHomeId =
      room.players.find((p) => p.team === 'HOME' && !p.sentOff && p.role === 'FWD')?.id ||
      room.players.find((p) => p.team === 'HOME' && !p.sentOff && p.role !== 'GK')?.id ||
      'HOME_9';
    room.activeAwayId =
      room.players.find((p) => p.team === 'AWAY' && !p.sentOff && p.role === 'FWD')?.id ||
      room.players.find((p) => p.team === 'AWAY' && !p.sentOff && p.role !== 'GK')?.id ||
      'AWAY_9';
  }

  private tickRoom(room: OnlineRoom, dt: number): void {
    room.tickCount += 1;

    if (room.phase === 'FULL_TIME') {
      room.status = 'FINISHED';
      if (room.tickTimer) {
        clearInterval(room.tickTimer);
        room.tickTimer = null;
      }
      this.broadcastFrame(room);
      this.broadcastLobby(room);
      return;
    }

    // Dynamic weather progression
    if (room.weatherMode === 'DINAMICO' && (room.phase === 'PLAYING' || room.phase === 'KICKOFF')) {
      room.weatherCycleTimer -= dt;
      if (room.weatherCycleTimer <= 0) {
        room.dynamicWeatherIdx = (room.dynamicWeatherIdx + 1) % DYNAMIC_WEATHER_SEQUENCE.length;
        room.activeWeather = DYNAMIC_WEATHER_SEQUENCE[room.dynamicWeatherIdx];
        room.weatherCycleTimer = 24 + Math.random() * 12;
      }
    }
    const weatherPhys = WEATHER_PHYSICS[room.activeWeather];

    if (room.phase === 'KICKOFF') {
      room.phaseTimer -= dt;
      if (room.phaseTimer <= 0) {
        room.phase = 'PLAYING';
      }
      if (room.tickCount % 2 === 0) this.broadcastFrame(room);
      return;
    }

    if (room.phase === 'GOAL') {
      room.phaseTimer -= dt;
      room.goalAnimElapsed += dt;

      if (room.lastScorerId) {
        const scorer = room.players.find((pl) => pl.id === room.lastScorerId);
        if (scorer && !scorer.sentOff) {
          if (room.activeCelebration === 'AVION') {
            scorer.facing += Math.sin(room.goalAnimElapsed * 3.4) * 0.4 * dt;
            scorer.vx = Math.cos(scorer.facing) * 6.2;
            scorer.vz = Math.sin(scorer.facing) * 6.2;
            scorer.x = Math.max(-PITCH_HALF_L + 2.5, Math.min(PITCH_HALF_L - 2.5, scorer.x + scorer.vx * dt));
            scorer.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, scorer.z + scorer.vz * dt));
          } else if (room.activeCelebration === 'DESLIZAMIENTO') {
            const slideSpd =
              room.goalAnimElapsed < 0.55
                ? 7.2
                : Math.max(0, 6.4 * Math.exp(-(room.goalAnimElapsed - 0.55) * 2.1));
            scorer.vx = Math.cos(scorer.facing) * slideSpd;
            scorer.vz = Math.sin(scorer.facing) * slideSpd;
            scorer.x = Math.max(-PITCH_HALF_L + 2.5, Math.min(PITCH_HALF_L - 2.5, scorer.x + scorer.vx * dt));
            scorer.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, scorer.z + scorer.vz * dt));
          }
        }
      }

      room.physicsAccum += dt;
      while (room.physicsAccum >= FIXED_DT) {
        room.physicsAccum -= FIXED_DT;
        stepPhysics(
          FIXED_DT,
          room.ball,
          room.players,
          true,
          room.lastScorerTeam,
          {
            onGoal: () => {},
            onPostHit: () => {},
            onDribbleTouch: () => {},
            onTackleHit: () => {},
            onFoul: () => {},
            onKeeperSave: () => {},
          },
          weatherPhys,
        );
      }
      this.updateReferee(room, dt, false);

      if (room.phaseTimer <= 0) {
        if (room.isGoldenGoal) {
          room.phase = 'FULL_TIME';
          this.broadcastEvent(room, {
            type: 'FULL_TIME',
            homeScore: room.homeScore,
            awayScore: room.awayScore,
          });
          this.broadcastFrame(room);
          return;
        }
        this.resetPositionsForKickoff(room);
        room.phase = 'KICKOFF';
        room.phaseTimer = 0.75;
        this.broadcastEvent(room, { type: 'WHISTLE', kind: 'SHORT' });
      }
      if (room.tickCount % 2 === 0) this.broadcastFrame(room);
      return;
    }

    if (room.phase === 'FOUL') {
      room.phaseTimer -= dt;
      this.updateReferee(room, dt, true);
      if (room.phaseTimer <= 0) {
        for (let i = 0; i < room.players.length; i++) room.players[i].stunTimer = 0;
        const taker = room.players.find((p) => p.id === room.freeKickTakerId && !p.sentOff);
        if (taker) {
          room.ball.ownerId = taker.id;
          taker.kickCooldown = 0;
        }
        room.phase = 'PLAYING';
        this.broadcastEvent(room, { type: 'WHISTLE', kind: 'SHORT' });
      }
      if (room.tickCount % 2 === 0) this.broadcastFrame(room);
      return;
    }

    // PLAYING phase
    if (room.foulBannerTimer > 0) {
      room.foulBannerTimer = Math.max(0, room.foulBannerTimer - dt);
      if (room.foulBannerTimer <= 0) room.foulBanner = null;
    }
    if (room.homePressTimer > 0) room.homePressTimer = Math.max(0, room.homePressTimer - dt);
    if (room.awayPressTimer > 0) room.awayPressTimer = Math.max(0, room.awayPressTimer - dt);

    if (!room.isGoldenGoal) {
      room.timeRemaining = Math.max(0, room.timeRemaining - dt);
      room.matchElapsed += dt;
      while (room.matchElapsed >= room.nextPossessionSampleSec) {
        const sec = room.nextPossessionSampleSec;
        const mins = Math.floor(sec / 60);
        const rem = sec % 60;
        const pct =
          room.totalPossessionTicks > 0
            ? Math.round((room.homePossessionTicks / room.totalPossessionTicks) * 100)
            : 50;
        room.possessionTimeline.push({
          second: sec,
          label: `${mins}:${String(rem).padStart(2, '0')}`,
          homePct: pct,
        });
        room.nextPossessionSampleSec += 10;
      }
      if (room.timeRemaining <= 0) {
        if (room.homeScore === room.awayScore) {
          room.isGoldenGoal = true;
          this.broadcastEvent(room, { type: 'WHISTLE', kind: 'SHORT' });
        } else {
          const finalPct =
            room.totalPossessionTicks > 0
              ? Math.round((room.homePossessionTicks / room.totalPossessionTicks) * 100)
              : 50;
          room.possessionTimeline.push({
            second: Math.round(room.matchElapsed),
            label: 'Final',
            homePct: finalPct,
          });
          room.phase = 'FULL_TIME';
          this.broadcastEvent(room, {
            type: 'FULL_TIME',
            homeScore: room.homeScore,
            awayScore: room.awayScore,
          });
          this.broadcastFrame(room);
          return;
        }
      }
    }

    // Apply human controls for Host (HOME) and Guest (AWAY if connected)
    this.applyHumanControl(room, room.host, room.activeHomeId, dt);
    if (room.guest) {
      this.applyHumanControl(room, room.guest, room.activeAwayId, dt);
    }

    updateTeamAI(
      dt,
      room.players,
      room.ball,
      room.activeHomeId,
      room.difficulty,
      {
        onPass: (p, dx, dz, pow) => this.performPass(room, p, dx, dz, pow),
        onShoot: (p, dx, dz, pow, loft) => this.performShoot(room, p, dx, dz, pow, loft),
        onTackle: (p) => this.broadcastEvent(room, { type: 'TACKLE', x: p.x, z: p.z }),
      },
      room.guest ? room.activeAwayId : null,
      {
        homeTactic: room.homeTactic,
        awayTactic: room.awayTactic,
        homePressActive: room.homePressTimer > 0,
        awayPressActive: room.awayPressTimer > 0,
      },
    );

    room.physicsAccum += dt;
    while (room.physicsAccum >= FIXED_DT) {
      room.physicsAccum -= FIXED_DT;
      stepPhysics(
        FIXED_DT,
        room.ball,
        room.players,
        false,
        null,
        {
          onGoal: (scoringTeam) => this.handleGoal(room, scoringTeam),
          onPostHit: (x, y, z) => {
            const shooter = room.players.find((pl) => pl.id === room.ball.lastTouchPlayerId);
            this.broadcastEvent(room, {
              type: 'POST',
              x,
              y,
              z,
              shooterName: shooter?.name,
              team: shooter?.team,
            });
          },
          onCloseShot: (shootingTeam, shooterId) => {
            const shooter = shooterId ? room.players.find((pl) => pl.id === shooterId) : undefined;
            this.broadcastEvent(room, {
              type: 'CLOSE_SHOT',
              team: shootingTeam,
              shooterName: shooter?.name,
              shooterNumber: shooter?.number,
            });
          },
          onDribbleTouch: (p, impact) => {
            this.getCounter(room, p.id).touches += 1;
            if (impact > 5) this.broadcastEvent(room, { type: 'PASS' });
          },
          onTackleHit: (x, z) => {
            if (room.ball.lastTouchPlayerId) {
              this.getCounter(room, room.ball.lastTouchPlayerId).tackles += 1;
            }
            this.broadcastEvent(room, { type: 'TACKLE_HIT', x, z });
          },
          onFoul: (tackler, victim, fromBehind) => this.handleFoul(room, tackler, victim, fromBehind),
          onKeeperSave: (gk, x, y, z) => {
            if (gk.team === 'HOME') room.homeSaves += 1;
            else room.awaySaves += 1;
            this.getCounter(room, gk.id).saves += 1;
            this.broadcastEvent(room, { type: 'SAVE', x, y, z, gkName: gk.name, team: gk.team });
          },
        },
        weatherPhys,
      );
    }

    if (room.ball.lastTouchTeam === 'HOME') {
      room.homePossessionTicks += 1;
      room.totalPossessionTicks += 1;
    } else if (room.ball.lastTouchTeam === 'AWAY') {
      room.totalPossessionTicks += 1;
    }

    this.updateReferee(room, dt, false);
    if (room.tickCount % 2 === 0) this.broadcastFrame(room);
  }

  private applyHumanControl(room: OnlineRoom, client: RoomClient, activeId: string, dt: number): void {
    if (client.control.chargingShot) {
      client.control.shotCharge = Math.min(1, client.control.shotCharge + dt * 1.45);
    }
    const active = room.players.find((p) => p.id === activeId);
    if (!active || active.sentOff || active.stunTimer > 0 || active.tackleTimer > 0) return;

    const { ix, iz, sprint } = client.control;
    const hasInput = Math.hypot(ix, iz) > 0.06;

    if (active.dribbleTimer > 0) {
      if (hasInput) {
        const targetFacing = Math.atan2(iz, ix);
        let diff = targetFacing - active.facing;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        active.facing += diff * Math.min(1, 10 * dt);
      }
      return;
    }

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
    } else {
      active.isSprinting = false;
    }
  }

  private handleClientAction(
    room: OnlineRoom,
    client: RoomClient,
    action: OnlineActionType,
  ): void {
    if (action === 'TACTIC_CYCLE') {
      const order: TacticMode[] = ['EQUILIBRADA', 'OFENSIVA', 'DEFENSIVA'];
      if (client.team === 'HOME') {
        room.homeTactic = order[(order.indexOf(room.homeTactic) + 1) % order.length];
      } else {
        room.awayTactic = order[(order.indexOf(room.awayTactic) + 1) % order.length];
      }
      return;
    }

    if (action === 'PRESS_TOGGLE') {
      if (client.team === 'HOME') {
        room.homePressTimer = room.homePressTimer > 0.25 ? 0 : 3.2;
      } else {
        room.awayPressTimer = room.awayPressTimer > 0.25 ? 0 : 3.2;
      }
      return;
    }

    const activeId = client.team === 'HOME' ? room.activeHomeId : room.activeAwayId;
    const active = room.players.find((p) => p.id === activeId);
    if (!active || active.sentOff) return;
    const distToBall = Math.hypot(room.ball.x - active.x, room.ball.z - active.z);

    if (action === 'PASS_SWITCH') {
      if (
        (room.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.3 && room.ball.y < 2.0)) &&
        active.kickCooldown <= 0
      ) {
        const { ix, iz } = client.control;
        const aimX = Math.hypot(ix, iz) > 0.15 ? ix : Math.cos(active.facing);
        const aimZ = Math.hypot(ix, iz) > 0.15 ? iz : Math.sin(active.facing);
        const aimLen = Math.hypot(aimX, aimZ) || 1;
        const nx = aimX / aimLen;
        const nz = aimZ / aimLen;

        let bestMate: PlayerState | null = null;
        let bestScore = -Infinity;
        for (let i = 0; i < room.players.length; i++) {
          const mate = room.players[i];
          if (mate.sentOff || mate.team !== client.team || mate.id === active.id) continue;
          const dx = mate.x - active.x;
          const dz = mate.z - active.z;
          const d = Math.hypot(dx, dz);
          if (d < 2 || d > 52) continue;
          const dot = (dx / d) * nx + (dz / d) * nz;
          if (dot > 0.15) {
            const score = dot * 2.2 - d * 0.025;
            if (score > bestScore) {
              bestScore = score;
              bestMate = mate;
            }
          }
        }

        if (bestMate) {
          const px = bestMate.x + bestMate.vx * 0.28 - room.ball.x;
          const pz = bestMate.z + bestMate.vz * 0.28 - room.ball.z;
          const dist = Math.hypot(px, pz) || 1;
          this.performPass(room, active, px / dist, pz / dist, Math.min(1, dist / 26));
          if (bestMate.role !== 'GK') {
            if (client.team === 'HOME') room.activeHomeId = bestMate.id;
            else room.activeAwayId = bestMate.id;
          }
        } else {
          this.performPass(room, active, nx, nz, 0.58);
        }
      } else {
        let bestId = activeId;
        let bestDist = Infinity;
        for (let i = 0; i < room.players.length; i++) {
          const p = room.players[i];
          if (p.sentOff || p.team !== client.team || p.role === 'GK' || p.id === activeId) continue;
          const d = Math.hypot(p.x - room.ball.x, p.z - room.ball.z);
          if (d < bestDist) {
            bestDist = d;
            bestId = p.id;
          }
        }
        if (client.team === 'HOME') room.activeHomeId = bestId;
        else room.activeAwayId = bestId;
      }
      return;
    }

    if (action === 'THROUGH_PASS') {
      if (
        (room.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.4 && room.ball.y < 2.0)) &&
        active.kickCooldown <= 0
      ) {
        const attackDir = client.team === 'HOME' ? 1 : -1;
        let bestMate: PlayerState | null = null;
        let bestScore = -Infinity;
        for (let i = 0; i < room.players.length; i++) {
          const mate = room.players[i];
          if (mate.sentOff || mate.team !== client.team || mate.id === active.id || mate.role === 'GK') continue;
          const d = Math.hypot(mate.x - active.x, mate.z - active.z);
          if (d < 3 || d > 54) continue;
          const score = mate.x * attackDir * 1.4 - d * 0.15;
          if (score > bestScore) {
            bestScore = score;
            bestMate = mate;
          }
        }
        if (bestMate) {
          const leadX = Math.max(-PITCH_HALF_L + 4, Math.min(PITCH_HALF_L - 4, bestMate.x + attackDir * 4.5 + bestMate.vx * 0.55));
          const leadZ = Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, bestMate.z + bestMate.vz * 0.45));
          const px = leadX - room.ball.x;
          const pz = leadZ - room.ball.z;
          const dist = Math.hypot(px, pz) || 1;
          this.performPass(room, active, px / dist, pz / dist, Math.min(1, Math.max(0.55, dist / 24)));
          if (client.team === 'HOME') room.activeHomeId = bestMate.id;
          else room.activeAwayId = bestMate.id;
        } else {
          this.performPass(room, active, Math.cos(active.facing), Math.sin(active.facing), 0.88);
        }
      } else {
        if (client.team === 'HOME') room.homePressTimer = 3.2;
        else room.awayPressTimer = 3.2;
      }
      return;
    }

    if (action === 'CHIP_SHOT') {
      if (
        (room.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.5 && room.ball.y < 2.2)) &&
        active.kickCooldown <= 0
      ) {
        const { ix, iz } = client.control;
        let dirX = Math.hypot(ix, iz) > 0.15 ? ix : Math.cos(active.facing);
        let dirZ = Math.hypot(ix, iz) > 0.15 ? iz : Math.sin(active.facing);
        const oppGoalX = client.team === 'HOME' ? PITCH_HALF_L : -PITCH_HALF_L;
        const toGoalX = oppGoalX - active.x;
        const toGoalZ = 0 - active.z;
        const gLen = Math.hypot(toGoalX, toGoalZ) || 1;
        const gx = toGoalX / gLen;
        const gz = toGoalZ / gLen;
        if (dirX * gx + dirZ * gz > 0.45) {
          dirX = dirX * 0.55 + gx * 0.45;
          dirZ = dirZ * 0.55 + gz * 0.45;
        }
        const dLen = Math.hypot(dirX, dirZ) || 1;
        this.performShoot(room, active, dirX / dLen, dirZ / dLen, 0.54, 0.92);
      } else if (active.tackleCooldown <= 0 && active.tackleTimer <= 0 && active.stunTimer <= 0) {
        active.tackleTimer = TACKLE_DURATION;
        active.tackleCooldown = TACKLE_COOLDOWN;
        active.tackleHitBall = false;
        this.broadcastEvent(room, { type: 'TACKLE', x: active.x, z: active.z });
      }
      return;
    }

    if (action === 'DRIBBLE') {
      if (active.dribbleCooldown > 0 || active.dribbleTimer > 0 || active.stunTimer > 0 || active.tackleTimer > 0) {
        return;
      }
      const { ix, iz } = client.control;
      active.dribbleDir = active.dribbleDir === 1 ? -1 : 1;
      active.facing =
        Math.hypot(ix, iz) > 0.12
          ? Math.atan2(iz, ix) + active.dribbleDir * 0.24
          : active.facing + active.dribbleDir * 0.42;
      active.dribbleTimer = DRIBBLE_DURATION;
      active.dribbleCooldown = DRIBBLE_COOLDOWN;

      for (let i = 0; i < room.players.length; i++) {
        const opp = room.players[i];
        if (opp.team === active.team) continue;
        const dx = opp.x - active.x;
        const dz = opp.z - active.z;
        if (dx * dx + dz * dz < 2.85 * 2.85) opp.stunTimer = 0.38;
      }
      this.broadcastEvent(room, { type: 'DRIBBLE', x: active.x, z: active.z });
      return;
    }

    if (action === 'SHOOT_START') {
      if (room.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.4 && room.ball.y < 2.2)) {
        client.control.chargingShot = true;
      } else if (active.tackleCooldown <= 0 && active.tackleTimer <= 0 && active.stunTimer <= 0) {
        active.tackleTimer = TACKLE_DURATION;
        active.tackleCooldown = TACKLE_COOLDOWN;
        active.tackleHitBall = false;
        this.broadcastEvent(room, { type: 'TACKLE', x: active.x, z: active.z });
      }
      return;
    }

    if (action === 'SHOOT_RELEASE' && client.control.chargingShot) {
      const power = Math.max(0.32, client.control.shotCharge);
      client.control.chargingShot = false;
      client.control.shotCharge = 0;
      if (
        (room.ball.ownerId === active.id || (distToBall < PLAYER_RADIUS + 2.5 && room.ball.y < 2.2)) &&
        active.kickCooldown <= 0
      ) {
        const { ix, iz } = client.control;
        let dirX = Math.hypot(ix, iz) > 0.15 ? ix : Math.cos(active.facing);
        let dirZ = Math.hypot(ix, iz) > 0.15 ? iz : Math.sin(active.facing);
        const oppGoalX = client.team === 'HOME' ? PITCH_HALF_L : -PITCH_HALF_L;
        const toGoalX = oppGoalX - active.x;
        const toGoalZ = 0 - active.z;
        const gLen = Math.hypot(toGoalX, toGoalZ) || 1;
        const gx = toGoalX / gLen;
        const gz = toGoalZ / gLen;
        if (dirX * gx + dirZ * gz > 0.65) {
          dirX = dirX * 0.68 + gx * 0.32;
          dirZ = dirZ * 0.68 + gz * 0.32;
        }
        const dLen = Math.hypot(dirX, dirZ) || 1;
        this.performShoot(room, active, dirX / dLen, dirZ / dLen, power, 0.24 + power * 0.42);
      }
    }
  }

  private handleClientSubstitution(
    room: OnlineRoom,
    team: TeamId,
    starterId: string,
    benchId: string,
  ): void {
    const roster = team === 'HOME' ? room.homeRoster : room.awayRoster;
    const res = applySubstitutionToRoster(roster, starterId, benchId, true);
    if (!res) return;

    if (team === 'HOME') room.homeRoster = res.next;
    else room.awayRoster = res.next;

    const teamPlayers = room.players.filter((p) => p.team === team);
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
      if (Math.abs(pitchPlayer.z) > PITCH_HALF_W - 1) {
        pitchPlayer.x = pitchPlayer.homeX;
        pitchPlayer.z = pitchPlayer.homeZ;
      }
    }

    this.broadcastEvent(room, {
      type: 'SUB',
      team,
      incomingName: res.incoming.name,
      incomingNumber: res.incoming.number,
      outgoingName: res.outgoing.name,
    });
    this.broadcastFrame(room);
  }

  private performPass(room: OnlineRoom, player: PlayerState, dirX: number, dirZ: number, powerNorm: number): void {
    const speed = 15.5 + powerNorm * 10.5;
    room.ball.ownerId = null;
    room.ball.vx = dirX * speed + player.vx * 0.2;
    room.ball.vz = dirZ * speed + player.vz * 0.2;
    room.ball.vy = Math.max(room.ball.vy, 1.4 + powerNorm * 1.4);
    room.ball.spinY = 0;
    room.ball.lastTouchTeam = player.team;
    room.ball.lastTouchPlayerId = player.id;
    player.kickCooldown = 0.22;
    player.kickAnimTimer = 0.22;
    player.facing = Math.atan2(dirZ, dirX);
    if (player.team === 'HOME') room.homePasses += 1;
    else room.awayPasses += 1;
    const c = this.getCounter(room, player.id);
    c.passes += 1;
    c.touches += 1;
    room.lastPassPlayerId = player.id;
    room.lastPassTeam = player.team;
    room.lastPassTime = room.matchElapsed;
    this.broadcastEvent(room, { type: 'PASS' });
  }

  private performShoot(
    room: OnlineRoom,
    player: PlayerState,
    dirX: number,
    dirZ: number,
    powerNorm: number,
    loft: number,
  ): void {
    const speed = 21 + powerNorm * 16.5;
    room.ball.ownerId = null;
    room.ball.vx = dirX * speed;
    room.ball.vz = dirZ * speed;
    room.ball.vy = 2.8 + loft * 9.5;
    room.ball.spinY = -dirZ * 2.4 * powerNorm;
    room.ball.lastTouchTeam = player.team;
    room.ball.lastTouchPlayerId = player.id;
    player.kickCooldown = 0.28;
    player.kickAnimTimer = 0.28;
    player.facing = Math.atan2(dirZ, dirX);

    const towardOppGoal = player.team === 'HOME' ? dirX > 0.3 : dirX < -0.3;
    if (towardOppGoal && player.role !== 'GK') {
      const c = this.getCounter(room, player.id);
      c.shots += 1;
      c.touches += 1;
      if (player.team === 'HOME') room.homeShots += 1;
      else room.awayShots += 1;
      let onTarget = false;
      const oppGoalX = player.team === 'HOME' ? PITCH_HALF_L : -PITCH_HALF_L;
      const tGoal = (oppGoalX - room.ball.x) / dirX;
      if (tGoal > 0) {
        const projZ = room.ball.z + dirZ * tGoal;
        if (Math.abs(projZ) <= GOAL_HALF_W + 0.55) {
          onTarget = true;
          c.shotsOnTarget += 1;
          if (player.team === 'HOME') room.homeShotsOnTarget += 1;
          else room.awayShotsOnTarget += 1;
        }
      }
      const shotRec: ShotRecord = {
        x: Math.round(room.ball.x * 10) / 10,
        z: Math.round(room.ball.z * 10) / 10,
        team: player.team,
        playerId: player.id,
        playerNumber: player.number,
        playerName: player.name,
        onTarget,
        isGoal: false,
        matchSecond: Math.round(room.matchElapsed),
      };
      room.shotMap.push(shotRec);
      room.lastShotRecord = shotRec;
      room.lastShotTime = room.matchElapsed;
    }

    this.broadcastEvent(room, {
      type: 'KICK',
      power: powerNorm,
      x: room.ball.x,
      y: room.ball.y,
      z: room.ball.z,
    });
  }

  private handleGoal(room: OnlineRoom, scoringTeam: TeamId): void {
    if (room.phase !== 'PLAYING') return;
    if (scoringTeam === 'HOME') room.homeScore += 1;
    else room.awayScore += 1;

    room.lastScorerTeam = scoringTeam;
    let scorer = room.players.find(
      (pl) => pl.id === room.ball.lastTouchPlayerId && pl.team === scoringTeam && !pl.sentOff,
    );
    if (!scorer) {
      scorer = room.players
        .filter((pl) => pl.team === scoringTeam && !pl.sentOff && pl.role !== 'GK')
        .sort(
          (a, b) =>
            Math.hypot(a.x - room.ball.x, a.z - room.ball.z) -
            Math.hypot(b.x - room.ball.x, b.z - room.ball.z),
        )[0];
    }
    room.lastScorerNumber = scorer ? scorer.number : null;
    room.lastScorerName = scorer ? scorer.name : null;
    room.lastScorerId = scorer ? scorer.id : null;

    if (scorer) {
      this.getCounter(room, scorer.id).goals += 1;
    }
    if (
      room.lastPassPlayerId &&
      room.lastPassTeam === scoringTeam &&
      scorer &&
      room.lastPassPlayerId !== scorer.id &&
      room.matchElapsed - room.lastPassTime <= 6.5
    ) {
      this.getCounter(room, room.lastPassPlayerId).assists += 1;
    }
    if (room.lastShotRecord && room.lastShotRecord.team === scoringTeam && room.matchElapsed - room.lastShotTime <= 3.0) {
      room.lastShotRecord.isGoal = true;
      room.lastShotRecord.onTarget = true;
    }

    if (room.celebrationMode === 'ALEATORIA') {
      const choices = CELEBRATION_TYPES.filter((c) => c !== room.activeCelebration);
      room.activeCelebration = choices[Math.floor(Math.random() * choices.length)];
    } else {
      room.activeCelebration = room.celebrationMode;
    }
    room.goalAnimElapsed = 0;
    if (scorer) {
      scorer.stunTimer = 0;
      scorer.tackleTimer = 0;
      scorer.dribbleTimer = 0;
      scorer.vx = 0;
      scorer.vz = 0;
      scorer.facing =
        room.activeCelebration === 'AVION' || room.activeCelebration === 'DESLIZAMIENTO'
          ? scorer.team === 'HOME'
            ? Math.PI * 0.72
            : Math.PI * 0.28
          : Math.PI * 0.5;
    }

    room.phase = 'GOAL';
    room.phaseTimer = 2.75;
    room.foulBanner = null;
    room.foulBannerTimer = 0;
    this.broadcastEvent(room, {
      type: 'GOAL',
      team: scoringTeam,
      scorerName: scorer?.name,
      scorerNumber: scorer?.number,
      homeScore: room.homeScore,
      awayScore: room.awayScore,
    });
    this.broadcastFrame(room);
  }

  private handleFoul(room: OnlineRoom, tackler: PlayerState, victim: PlayerState, fromBehind: boolean): void {
    if (room.phase !== 'PLAYING') return;
    this.getCounter(room, tackler.id).fouls += 1;
    if (tackler.team === 'HOME') room.homeFouls += 1;
    else room.awayFouls += 1;

    const victimOppGoalX = victim.team === 'HOME' ? PITCH_HALF_L : -PITCH_HALF_L;
    const victimAttackDir = victim.team === 'HOME' ? 1 : -1;
    const isPenalty = Math.abs(victim.x - victimOppGoalX) < 12.2 && Math.abs(victim.z) < 9.5;
    const reason: FoulBannerInfo['reason'] = isPenalty ? 'BOX' : fromBehind ? 'BEHIND' : 'TACKLE';

    const activeTeamCount = room.players.filter((p) => p.team === tackler.team && !p.sentOff).length;
    let card: CardType = 'NONE';
    if (tackler.yellowCards === 0) {
      if (Math.random() < (isPenalty || fromBehind ? 0.94 : 0.65)) {
        card = 'YELLOW';
        tackler.yellowCards = 1;
        if (tackler.team === 'HOME') room.homeYellowCards += 1;
        else room.awayYellowCards += 1;
      }
    } else if (tackler.role !== 'GK' && activeTeamCount > 3) {
      if (isPenalty || fromBehind || Math.random() < 0.65) {
        card = 'RED';
        tackler.yellowCards = 2;
        tackler.sentOff = true;
        if (tackler.team === 'HOME') {
          room.homeYellowCards += 1;
          room.homeRedCards += 1;
        } else {
          room.awayYellowCards += 1;
          room.awayRedCards += 1;
        }
        tackler.x = (tackler.team === 'HOME' ? -10 : 10) + (tackler.number % 4) * 2.1;
        tackler.z = -(PITCH_HALF_W + 2.6);
        tackler.vx = 0;
        tackler.vz = 0;

        if (tackler.id === room.activeHomeId) {
          room.activeHomeId =
            room.players.find((p) => p.team === 'HOME' && !p.sentOff && p.role !== 'GK')?.id || room.activeHomeId;
        }
        if (tackler.id === room.activeAwayId) {
          room.activeAwayId =
            room.players.find((p) => p.team === 'AWAY' && !p.sentOff && p.role !== 'GK')?.id || room.activeAwayId;
        }
      }
    }

    let injuryKind: InjuryLevel = 'NONE';
    let injuredNumber: number | null = null;
    if (victim.role !== 'GK') {
      const fatigueRisk = victim.stamina < 40 ? 0.16 : 0;
      const wetRisk = WEATHER_PHYSICS[room.activeWeather].wetness > 0.5 ? 0.08 : 0;
      if (Math.random() < (fromBehind ? 0.42 : 0.22) + fatigueRisk + wetRisk) {
        const severe = victim.injuryLevel === 'LEVE' || (fromBehind && Math.random() < 0.38);
        injuryKind = severe ? 'GRAVE' : 'LEVE';
        victim.injuryLevel = injuryKind;
        victim.injuryTimer = severe ? 24 : 15;
        injuredNumber = victim.number;
        if (victim.team === 'HOME') room.homeInjuries += 1;
        else room.awayInjuries += 1;
      }
    }

    const spotX = isPenalty
      ? victimOppGoalX - victimAttackDir * 8.5
      : Math.max(-PITCH_HALF_L + 4, Math.min(PITCH_HALF_L - 4, victim.x));
    const spotZ = isPenalty ? 0 : Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, victim.z));

    room.foulSpotX = spotX;
    room.foulSpotZ = spotZ;
    room.fouledVictimId = victim.id;
    room.ball.ownerId = null;
    room.ball.x = spotX;
    room.ball.y = BALL_RADIUS;
    room.ball.z = spotZ;
    room.ball.vx = 0;
    room.ball.vy = 0;
    room.ball.vz = 0;
    room.ball.lastTouchTeam = victim.team;

    let taker = victim;
    if (taker.sentOff || taker.role === 'GK' || taker.injuryLevel === 'GRAVE') {
      const alt = room.players.find(
        (p) => p.team === victim.team && !p.sentOff && p.role !== 'GK' && p.id !== victim.id,
      );
      if (alt) taker = alt;
    }
    room.freeKickTakerId = taker.id;
    taker.x = spotX - victimAttackDir * 1.35;
    taker.z = spotZ;
    taker.vx = 0;
    taker.vz = 0;
    taker.stunTimer = 0;
    taker.facing = victimAttackDir > 0 ? 0 : Math.PI;
    if (taker.id !== victim.id) {
      victim.x = spotX - victimAttackDir * 3.2;
      victim.z = Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, spotZ + 2.2));
      victim.vx = 0;
      victim.vz = 0;
    }

    if (victim.team === 'HOME' && taker.role !== 'GK') room.activeHomeId = taker.id;
    if (victim.team === 'AWAY' && taker.role !== 'GK') room.activeAwayId = taker.id;

    const toGoalX = victimOppGoalX - spotX;
    const toGoalZ = 0 - spotZ;
    const toGoalLen = Math.hypot(toGoalX, toGoalZ) || 1;
    const gx = toGoalX / toGoalLen;
    const gz = toGoalZ / toGoalLen;
    const perpX = -gz;
    const perpZ = gx;
    const minDist = isPenalty ? 13.5 : 7.4;

    const defenders = room.players
      .filter((p) => !p.sentOff && p.id !== taker.id && p.role !== 'GK' && p.team === tackler.team)
      .sort((a, b) => Math.hypot(a.x - spotX, a.z - spotZ) - Math.hypot(b.x - spotX, b.z - spotZ));

    for (let i = 0; i < defenders.length; i++) {
      const p = defenders[i];
      if (!isPenalty && i < 2) {
        const offsetLat = i === 0 ? -0.9 : 0.9;
        p.x = Math.max(-PITCH_HALF_L + 3, Math.min(PITCH_HALF_L - 3, spotX + gx * minDist + perpX * offsetLat));
        p.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, spotZ + gz * minDist + perpZ * offsetLat));
        p.facing = Math.atan2(spotZ - p.z, spotX - p.x);
        p.vx = 0;
        p.vz = 0;
      } else {
        const d = Math.hypot(p.x - spotX, p.z - spotZ);
        if (d < minDist) {
          const pdx = d > 0.1 ? (p.x - spotX) / d : victimAttackDir;
          const pdz = d > 0.1 ? (p.z - spotZ) / d : 0;
          p.x = Math.max(-PITCH_HALF_L + 3, Math.min(PITCH_HALF_L - 3, spotX + pdx * minDist));
          p.z = Math.max(-PITCH_HALF_W + 2.5, Math.min(PITCH_HALF_W - 2.5, spotZ + pdz * minDist));
          p.vx = 0;
          p.vz = 0;
        }
      }
    }

    room.phase = 'FOUL';
    room.phaseTimer = 1.45;
    room.foulBanner = {
      foulingTeam: tackler.team,
      playerNumber: tackler.number,
      card,
      isPenalty,
      reason,
      injuredNumber,
      injuryKind,
    };
    room.foulBannerTimer = 3.1;
    room.referee.cardType = card;
    room.referee.cardTimer = 2.1;

    this.broadcastEvent(room, {
      type: 'FOUL',
      x: spotX,
      z: spotZ,
      card,
      hasInjury: injuryKind !== 'NONE',
      foulingTeam: tackler.team,
      playerNumber: tackler.number,
      playerName: tackler.name,
      isPenalty,
      fromBehind,
    });
    this.broadcastFrame(room);
  }

  private updateReferee(room: OnlineRoom, dt: number, isFoulFocus: boolean): void {
    if (room.referee.cardTimer > 0) {
      room.referee.cardTimer = Math.max(0, room.referee.cardTimer - dt);
      if (room.referee.cardTimer <= 0) room.referee.cardType = 'NONE';
    }
    const targetX = isFoulFocus
      ? Math.max(-PITCH_HALF_L + 3, Math.min(PITCH_HALF_L - 3, room.foulSpotX - 3.6))
      : Math.max(-PITCH_HALF_L + 4, Math.min(PITCH_HALF_L - 4, room.ball.x * 0.78));
    const targetZ = isFoulFocus
      ? Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, room.foulSpotZ + (room.foulSpotZ > 0 ? -4.2 : 4.2)))
      : Math.max(-PITCH_HALF_W + 3, Math.min(PITCH_HALF_W - 3, room.ball.z + (room.ball.z > 0 ? -8.5 : 8.5)));

    const dx = targetX - room.referee.x;
    const dz = targetZ - room.referee.z;
    const dist = Math.hypot(dx, dz);
    const maxRefSpd = isFoulFocus ? 10.5 : 8.2;
    if (dist > 0.35) {
      const spd = Math.min(maxRefSpd, dist * 3.2);
      room.referee.vx += ((dx / dist) * spd - room.referee.vx) * Math.min(1, 8 * dt);
      room.referee.vz += ((dz / dist) * spd - room.referee.vz) * Math.min(1, 8 * dt);
    } else {
      room.referee.vx *= Math.exp(-8 * dt);
      room.referee.vz *= Math.exp(-8 * dt);
    }
    room.referee.x += room.referee.vx * dt;
    room.referee.z += room.referee.vz * dt;

    const lookX = isFoulFocus ? room.foulSpotX : room.ball.x;
    const lookZ = isFoulFocus ? room.foulSpotZ : room.ball.z;
    const desiredFacing = Math.atan2(lookZ - room.referee.z, lookX - room.referee.x);
    let diff = desiredFacing - room.referee.facing;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    room.referee.facing += diff * Math.min(1, 10 * dt);
  }

  private buildLobby(room: OnlineRoom, myTeam: TeamId): OnlineRoomLobby {
    return {
      code: room.code,
      myTeam,
      hostName: room.host.name,
      guestName: room.guest ? room.guest.name : null,
      hostReady: room.host.ready,
      guestReady: room.guest ? room.guest.ready : false,
      status: room.status,
      difficulty: room.difficulty,
      durationSeconds: room.durationSeconds,
      weatherMode: room.weatherMode,
      celebrationMode: room.celebrationMode,
      homeRoster: room.homeRoster,
      awayRoster: room.awayRoster,
    };
  }

  private broadcastLobby(room: OnlineRoom): void {
    this.send(room.host.ws, { type: 'room:update', lobby: this.buildLobby(room, 'HOME') });
    if (room.guest) {
      this.send(room.guest.ws, { type: 'room:update', lobby: this.buildLobby(room, 'AWAY') });
    }
  }

  private broadcastFrame(room: OnlineRoom): void {
    const homePossessionPct =
      room.totalPossessionTicks > 0
        ? Math.round((room.homePossessionTicks / room.totalPossessionTicks) * 100)
        : 50;

    const players: NetPlayerFrame[] = room.players.map((p) => ({
      id: p.id,
      team: p.team,
      role: p.role,
      number: p.number,
      name: p.name,
      paceMult: p.paceMult,
      x: p.x,
      z: p.z,
      vx: p.vx,
      vz: p.vz,
      facing: p.facing,
      stamina: p.stamina,
      isSprinting: p.isSprinting,
      tackleTimer: p.tackleTimer,
      dribbleTimer: p.dribbleTimer,
      dribbleDir: p.dribbleDir,
      kickAnimTimer: p.kickAnimTimer,
      diveSide: p.diveSide,
      diveTimer: p.diveTimer,
      stunTimer: p.stunTimer,
      yellowCards: p.yellowCards,
      sentOff: p.sentOff,
      injuryLevel: p.injuryLevel,
    }));

    const frame: ServerMatchFrame = {
      phase: room.phase,
      timeRemaining: room.timeRemaining,
      isGoldenGoal: room.isGoldenGoal,
      phaseTimer: room.phaseTimer,
      goalAnimElapsed: room.goalAnimElapsed,
      homeScore: room.homeScore,
      awayScore: room.awayScore,
      homeShots: room.homeShots,
      awayShots: room.awayShots,
      homeShotsOnTarget: room.homeShotsOnTarget,
      awayShotsOnTarget: room.awayShotsOnTarget,
      homeFouls: room.homeFouls,
      awayFouls: room.awayFouls,
      homeYellowCards: room.homeYellowCards,
      awayYellowCards: room.awayYellowCards,
      homeRedCards: room.homeRedCards,
      awayRedCards: room.awayRedCards,
      homeInjuries: room.homeInjuries,
      awayInjuries: room.awayInjuries,
      homePasses: room.homePasses,
      awayPasses: room.awayPasses,
      homeSaves: room.homeSaves,
      awaySaves: room.awaySaves,
      homePossessionPct,
      lastScorerTeam: room.lastScorerTeam,
      lastScorerNumber: room.lastScorerNumber,
      lastScorerName: room.lastScorerName,
      lastScorerId: room.lastScorerId,
      activeHomeId: room.activeHomeId,
      activeAwayId: room.activeAwayId,
      freeKickTakerId: room.freeKickTakerId,
      fouledVictimId: room.fouledVictimId,
      foulBanner: room.foulBanner,
      weatherMode: room.weatherMode,
      activeWeather: room.activeWeather,
      celebrationMode: room.celebrationMode,
      activeCelebration: room.activeCelebration,
      homeTactic: room.homeTactic,
      awayTactic: room.awayTactic,
      homePressActive: room.homePressTimer > 0,
      awayPressActive: room.awayPressTimer > 0,
      ball: {
        x: room.ball.x,
        y: room.ball.y,
        z: room.ball.z,
        vx: room.ball.vx,
        vy: room.ball.vy,
        vz: room.ball.vz,
        ownerId: room.ball.ownerId,
        lastTouchTeam: room.ball.lastTouchTeam,
      },
      referee: { ...room.referee },
      players,
      homeRoster: room.homeRoster,
      awayRoster: room.awayRoster,
      playerStats: this.buildPlayerStats(room),
      shotMap: room.shotMap,
      possessionTimeline: room.possessionTimeline,
    };

    const msg: ServerWsMessage = { type: 'match:frame', frame };
    this.send(room.host.ws, msg);
    if (room.guest) this.send(room.guest.ws, msg);
  }

  private broadcastEvent(room: OnlineRoom, event: ServerMatchEvent): void {
    const msg: ServerWsMessage = { type: 'match:event', event };
    this.send(room.host.ws, msg);
    if (room.guest) this.send(room.guest.ws, msg);
  }

  private send(ws: WebSocket, msg: ServerWsMessage): void {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(msg));
    }
  }
}
