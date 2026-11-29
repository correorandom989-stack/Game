import { useCallback, useEffect, useRef, useState } from 'react';
import { AchievementToast } from './components/AchievementsPanel';
import { MatchHud } from './components/MatchHud';
import { ModalOverlay } from './components/ModalOverlay';
import { OnlineLobbyModal } from './components/OnlineLobbyModal';
import { ActiveReplayHud, ReplayVaultModal } from './components/ReplayOverlay';
import { SquadModal } from './components/SquadModal';
import { TitleOverlay, type TitleHubTab } from './components/TitleOverlay';
import {
  evaluateAchievements,
  loadAchievementState,
  type AchievementDef,
  type AchievementProgressState,
  type AchievementStats,
} from './game/achievements';
import {
  buildCareerClubs,
  buildRivalRoster,
  loadCareerState,
  recordCareerMatchdayResult,
  resetCareerCampaign,
  saveCareerState,
  simulateUserCareerMatchday,
  startNextCareerSeason,
  upgradeLowestStarterWithCareerBudget,
  type CareerClub,
  type CareerFixture,
  type CareerState,
} from './game/career';
import {
  buildRankedRivalRoster,
  generateRankedOpponent,
  getRankInfo,
  loadRankedState,
  recordRankedMatchResult,
  type RankedOpponent,
  type RankedState,
} from './game/ranked';
import { commentaryEngine } from './game/commentary';
import { FootballEngine } from './game/engine';
import type { ClientWsMessage, OnlineRoomLobby, ServerWsMessage } from './game/onlineProtocol';
import type { HighlightReplay } from './game/replay';
import {
  cloneRoster,
  computeTeamChemistry,
  createDefaultRoster,
  getMemberLevel,
  loadSavedRoster,
  saveLocalRoster,
  type TeamRoster,
} from './game/squad';
import type { CareerMatchSummary, RankedMatchSummary } from './components/ModalOverlay';
import type {
  CameraMode,
  CelebrationMode,
  Difficulty,
  GameSpeedMode,
  HudSnapshot,
  MatchConfig,
  PitchSurface,
  TacticMode,
  TeamId,
  WeatherMode,
} from './game/types';

const DEFAULT_HOME_ROSTER = createDefaultRoster('HOME');
const DEFAULT_AWAY_ROSTER = createDefaultRoster('AWAY');

const INITIAL_HUD: HudSnapshot = {
  phase: 'TITLE',
  tutorialStep: 'NONE',
  homeScore: 0,
  awayScore: 0,
  timeRemaining: 120,
  isGoldenGoal: false,
  lastScorerTeam: null,
  lastScorerNumber: null,
  lastScorerName: null,
  activePlayerNumber: 9,
  activePlayerName: 'Álvaro',
  activePlayerStamina: 100,
  activePlayerYellowCards: 0,
  activePlayerInjury: 'NONE',
  hasBallPossession: false,
  teamHasPossession: false,
  dribbleCooldownRatio: 0,
  shotCharge: 0,
  teamPressActive: false,
  tacticMode: 'EQUILIBRADA',
  gameSpeed: 'NORMAL',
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
  homePossessionPct: 50,
  foulBanner: null,
  weatherMode: 'DINAMICO',
  activeWeather: 'DESPEJADO',
  pitchSurface: 'GRASS',
  celebrationMode: 'ALEATORIA',
  activeCelebration: 'AVION',
  homeRoster: DEFAULT_HOME_ROSTER,
  awayRoster: DEFAULT_AWAY_ROSTER,
  playerStats: [],
  shotMap: [],
  possessionTimeline: [],
  replays: [],
  activeReplay: null,
  replayProgress: 0,
  replaySlowMo: true,
  onlineTeam: null,
  onlineRoomCode: null,
  cameraMode: 'BROADCAST',
  cinematicCamera: true,
  cinematicActiveLabel: null,
  setPieceType: 'NONE',
  setPieceTeam: 'HOME',
  muted: false,
  commentaryEnabled: true,
  lastCommentaryText: null,
  difficulty: 'NORMAL',
  durationSeconds: 120,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FootballEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const onlineLobbyRef = useRef<OnlineRoomLobby | null>(null);
  const inOnlineMatchRef = useRef(false);
  const fullTimeRewardedRef = useRef(false);
  const prevMyGoalsRef = useRef(0);
  const prevMySavesRef = useRef(0);
  const activeCareerFixtureRef = useRef<{
    fixtureId: string;
    matchday: number;
    season: number;
    rivalDifficulty: Difficulty;
    rivalRoster: TeamRoster;
  } | null>(null);
  const activeRankedOpponentRef = useRef<{
    opponent: RankedOpponent;
    rivalRoster: TeamRoster;
  } | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [achievementState, setAchievementState] = useState<AchievementProgressState>(() =>
    loadAchievementState(),
  );
  const achievementStateRef = useRef<AchievementProgressState>(achievementState);
  const [careerState, setCareerState] = useState<CareerState>(() => loadCareerState());
  const careerStateRef = useRef<CareerState>(careerState);
  const [rankedState, setRankedState] = useState<RankedState>(() => loadRankedState());
  const rankedStateRef = useRef<RankedState>(rankedState);
  const [titleHubTab, setTitleHubTab] = useState<TitleHubTab>('INICIO');
  const [careerMatchSummary, setCareerMatchSummary] = useState<CareerMatchSummary | null>(null);
  const [rankedMatchSummary, setRankedMatchSummary] = useState<RankedMatchSummary | null>(null);
  const [activeCareerLabel, setActiveCareerLabel] = useState<string | null>(null);
  const [activeRankedLabel, setActiveRankedLabel] = useState<string | null>(null);
  const [toastQueue, setToastQueue] = useState<AchievementDef[]>([]);
  const [difficulty, setDifficulty] = useState<Difficulty>('NORMAL');
  const [durationSeconds, setDurationSeconds] = useState<number>(120);
  const [weatherMode, setWeatherMode] = useState<WeatherMode>('DINAMICO');
  const [pitchSurface, setPitchSurface] = useState<PitchSurface>('GRASS');
  const [celebrationMode, setCelebrationMode] = useState<CelebrationMode>('ALEATORIA');
  const [tacticMode, setTacticMode] = useState<TacticMode>('EQUILIBRADA');
  const [gameSpeed, setGameSpeed] = useState<GameSpeedMode>('NORMAL');
  const [cameraMode, setCameraMode] = useState<CameraMode>('BROADCAST');
  const [cinematicCamera, setCinematicCamera] = useState<boolean>(true);
  const [commentaryEnabled, setCommentaryEnabled] = useState<boolean>(true);
  const [liveCommentaryText, setLiveCommentaryText] = useState<string | null>(null);
  const [homeRoster, setHomeRoster] = useState<TeamRoster>(() => loadSavedRoster('HOME'));
  const [awayRoster, setAwayRoster] = useState<TeamRoster>(() => loadSavedRoster('AWAY'));

  const [squadModalOpen, setSquadModalOpen] = useState(false);
  const [replayModalOpen, setReplayModalOpen] = useState(false);
  const [lastPointsEarned, setLastPointsEarned] = useState(0);
  const [onlineLobbyOpen, setOnlineLobbyOpen] = useState(false);
  const [playerName, setPlayerName] = useState('Jugador 1');
  const [onlineLobby, setOnlineLobby] = useState<OnlineRoomLobby | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const runAchievementEvaluation = useCallback(
    (updater: (stats: AchievementStats) => AchievementStats) => {
      const { nextState, newlyUnlocked, totalPmBonus } = evaluateAchievements(
        achievementStateRef.current,
        updater,
      );
      achievementStateRef.current = nextState;
      setAchievementState(nextState);
      if (newlyUnlocked.length > 0) {
        setToastQueue((prev) => [...prev, ...newlyUnlocked]);
      }
      if (totalPmBonus > 0) {
        setHomeRoster((prev) => {
          const next = cloneRoster(prev);
          next.upgradePoints = (next.upgradePoints ?? 450) + totalPmBonus;
          return next;
        });
      }
    },
    [],
  );

  const sendWs = useCallback((msg: ClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  useEffect(() => {
    commentaryEngine.setLineListener((line) => {
      setLiveCommentaryText(line);
    });
    return () => {
      commentaryEngine.setLineListener(() => {});
    };
  }, []);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const engine = new FootballEngine(
      mountEl,
      (snapshot) => {
        setHud(snapshot);
        setCommentaryEnabled(snapshot.commentaryEnabled);
        setCinematicCamera(snapshot.cinematicCamera);
        setPitchSurface(snapshot.pitchSurface);
      },
      (lost) => setContextLost(lost),
      {
        onOnlineInput: (ix, iz, sprint) => {
          sendWs({ type: 'match:input', ix, iz, sprint });
        },
        onOnlineAction: (action) => {
          sendWs({ type: 'match:action', action });
        },
      },
    );
    engineRef.current = engine;
    engine.setRosters(loadSavedRoster('HOME'), loadSavedRoster('AWAY'));

    // Auto-load shared ?replay=CODE link if present in URL
    const params = new URLSearchParams(window.location.search);
    const sharedCode = params.get('replay')?.trim().toUpperCase();
    if (sharedCode) {
      fetch(`/api/replays/${encodeURIComponent(sharedCode)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data: { replay?: HighlightReplay } | null) => {
          if (data?.replay) {
            engine.playReplay(data.replay);
          }
        })
        .catch(() => {});
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [sendWs]);

  // Persist local club rosters, kits, PM, and upgraded cards across sessions
  useEffect(() => {
    if (hud.onlineRoomCode || onlineLobbyRef.current) return;
    saveLocalRoster('HOME', homeRoster);
    saveLocalRoster('AWAY', awayRoster);
    if (hud.phase === 'TITLE') {
      engineRef.current?.setRosters(homeRoster, awayRoster);
    }
  }, [homeRoster, awayRoster, hud.onlineRoomCode, hud.phase]);

  // Auto-dismiss achievement toast queue
  useEffect(() => {
    if (toastQueue.length === 0) return;
    const timer = window.setTimeout(() => {
      setToastQueue((prev) => prev.slice(1));
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [toastQueue]);

  // Track squad chemistry & card upgrade level achievements
  useEffect(() => {
    const chem = computeTeamChemistry(homeRoster).score;
    let maxLvl = 1;
    for (const p of [...homeRoster.starters, ...homeRoster.bench]) {
      const lvl = getMemberLevel(p);
      if (lvl > maxLvl) maxLvl = lvl;
    }
    const cur = achievementStateRef.current.stats;
    if (chem > cur.bestChemistry || maxLvl > cur.maxCardLevel) {
      runAchievementEvaluation((stats) => ({
        ...stats,
        bestChemistry: Math.max(stats.bestChemistry, chem),
        maxCardLevel: Math.max(stats.maxCardLevel, maxLvl),
      }));
    }
  }, [homeRoster, runAchievementEvaluation]);

  // Track live goals and goalkeeper saves (excluding tutorial and replay playback)
  useEffect(() => {
    if (hud.phase === 'TITLE' || hud.tutorialStep !== 'NONE' || hud.activeReplay) {
      if (hud.phase === 'TITLE') {
        prevMyGoalsRef.current = 0;
        prevMySavesRef.current = 0;
      }
      return;
    }
    const myTeam = hud.onlineTeam ?? 'HOME';
    const myGoals = myTeam === 'HOME' ? hud.homeScore : hud.awayScore;
    const mySaves = myTeam === 'HOME' ? hud.homeSaves : hud.awaySaves;

    const goalDelta = myGoals > prevMyGoalsRef.current ? myGoals - prevMyGoalsRef.current : 0;
    const saveDelta = mySaves > prevMySavesRef.current ? mySaves - prevMySavesRef.current : 0;

    prevMyGoalsRef.current = myGoals;
    prevMySavesRef.current = mySaves;

    if (goalDelta > 0 || saveDelta > 0) {
      runAchievementEvaluation((stats) => ({
        ...stats,
        totalGoals: stats.totalGoals + goalDelta,
        totalSaves: stats.totalSaves + saveDelta,
        hatTricks: myGoals >= 3 ? Math.max(stats.hatTricks, 1) : stats.hatTricks,
      }));
    }
  }, [
    hud.phase,
    hud.tutorialStep,
    hud.activeReplay,
    hud.onlineTeam,
    hud.homeScore,
    hud.awayScore,
    hud.homeSaves,
    hud.awaySaves,
    runAchievementEvaluation,
  ]);

  // Reward Puntos de Mejora (PM) & evaluate full-time achievements on match completion
  useEffect(() => {
    if (hud.phase !== 'FULL_TIME') {
      fullTimeRewardedRef.current = false;
      return;
    }
    if (fullTimeRewardedRef.current) return;
    fullTimeRewardedRef.current = true;
    const myTeam = hud.onlineTeam ?? 'HOME';
    const myGoals = myTeam === 'HOME' ? hud.homeScore : hud.awayScore;
    const oppGoals = myTeam === 'HOME' ? hud.awayScore : hud.homeScore;
    const won = myGoals > oppGoals;
    const earned = 80 + (won ? 150 : 0) + myGoals * 40;
    setLastPointsEarned(earned);
    if (myTeam === 'HOME') {
      setHomeRoster((prev) => {
        const next = cloneRoster(prev);
        next.upgradePoints = (next.upgradePoints ?? 450) + earned;
        return next;
      });
    } else {
      setAwayRoster((prev) => {
        const next = cloneRoster(prev);
        next.upgradePoints = (next.upgradePoints ?? 450) + earned;
        return next;
      });
    }

    const myPasses = myTeam === 'HOME' ? hud.homePasses : hud.awayPasses;
    const myPossession = myTeam === 'HOME' ? hud.homePossessionPct : 100 - hud.homePossessionPct;
    const isCleanSheet = oppGoals === 0;
    const isHardAiWin = won && hud.difficulty === 'DIFICIL' && !hud.onlineRoomCode;
    const isTikiTaka = myPasses >= 15 && myPossession >= 55;

    runAchievementEvaluation((stats) => ({
      ...stats,
      totalWins: stats.totalWins + (won ? 1 : 0),
      cleanSheets: stats.cleanSheets + (isCleanSheet ? 1 : 0),
      hatTricks: myGoals >= 3 ? Math.max(stats.hatTricks, 1) : stats.hatTricks,
      hardWins: stats.hardWins + (isHardAiWin ? 1 : 0),
      tikiTakaMatches: stats.tikiTakaMatches + (isTikiTaka ? 1 : 0),
    }));

    const activeCareer = activeCareerFixtureRef.current;
    if (activeCareer && !hud.onlineRoomCode) {
      const clubs = buildCareerClubs(homeRoster, activeCareer.season);
      const res = recordCareerMatchdayResult(
        careerStateRef.current,
        activeCareer.fixtureId,
        myGoals,
        oppGoals,
        clubs,
      );
      careerStateRef.current = res.nextState;
      setCareerState(res.nextState);
      setCareerMatchSummary({
        season: activeCareer.season,
        matchday: activeCareer.matchday,
        budgetEarned: res.budgetEarned,
        userRank: res.userRank,
        seasonCompleted: res.seasonCompleted,
        wonTitle: res.wonTitle,
      });
      if (res.wonTitle) {
        setHomeRoster((prev) => {
          const next = cloneRoster(prev);
          next.upgradePoints = (next.upgradePoints ?? 450) + 250;
          return next;
        });
      }
    }

    const activeRanked = activeRankedOpponentRef.current;
    if (activeRanked && !hud.onlineRoomCode) {
      const rRes = recordRankedMatchResult(
        rankedStateRef.current,
        activeRanked.opponent,
        myGoals,
        oppGoals,
      );
      rankedStateRef.current = rRes.nextState;
      setRankedState(rRes.nextState);
      setRankedMatchSummary({
        cupDelta: rRes.cupDelta,
        previousRank: rRes.previousRank,
        newRank: rRes.newRank,
        promoted: rRes.promoted,
        demoted: rRes.demoted,
        milestonePmReward: rRes.milestonePmReward,
        unlockedTierName: rRes.unlockedTierName,
      });
      if (rRes.milestonePmReward > 0) {
        setHomeRoster((prev) => {
          const next = cloneRoster(prev);
          next.upgradePoints = (next.upgradePoints ?? 450) + rRes.milestonePmReward;
          return next;
        });
      }
    }
  }, [
    hud.phase,
    hud.onlineTeam,
    hud.onlineRoomCode,
    hud.homeScore,
    hud.awayScore,
    hud.homePasses,
    hud.awayPasses,
    hud.homePossessionPct,
    hud.difficulty,
    homeRoster,
    runAchievementEvaluation,
  ]);

  const ensureWs = useCallback((): Promise<WebSocket> => {
    const existing = wsRef.current;
    if (existing && existing.readyState === WebSocket.OPEN) {
      return Promise.resolve(existing);
    }

    if (existing && existing.readyState === WebSocket.CONNECTING) {
      return new Promise((resolve, reject) => {
        existing.addEventListener('open', () => resolve(existing), { once: true });
        existing.addEventListener('error', () => reject(new Error('WS error')), { once: true });
      });
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as ServerWsMessage;
        switch (msg.type) {
          case 'room:joined':
          case 'room:update': {
            onlineLobbyRef.current = msg.lobby;
            setOnlineLobby(msg.lobby);
            setOnlineError(null);
            setHomeRoster(msg.lobby.homeRoster);
            setAwayRoster(msg.lobby.awayRoster);
            engineRef.current?.setRosters(msg.lobby.homeRoster, msg.lobby.awayRoster);
            if (msg.lobby.status !== 'PLAYING') {
              inOnlineMatchRef.current = false;
            }
            break;
          }
          case 'room:left': {
            onlineLobbyRef.current = null;
            inOnlineMatchRef.current = false;
            setOnlineLobby(null);
            setSquadModalOpen(false);
            engineRef.current?.exitOnlineMatch();
            if (msg.reason) {
              setOnlineError(msg.reason);
              setOnlineLobbyOpen(true);
            }
            break;
          }
          case 'room:error': {
            setOnlineError(msg.message);
            break;
          }
          case 'match:frame': {
            const lobby = onlineLobbyRef.current;
            if (!lobby) break;
            if (!inOnlineMatchRef.current) {
              inOnlineMatchRef.current = true;
              setOnlineLobbyOpen(false);
              setSquadModalOpen(false);
              engineRef.current?.startOnlineMatch(lobby.myTeam, lobby.code, msg.frame);
            } else {
              engineRef.current?.applyServerFrame(msg.frame);
            }
            setHomeRoster(msg.frame.homeRoster);
            setAwayRoster(msg.frame.awayRoster);
            break;
          }
          case 'match:event': {
            engineRef.current?.applyServerEvent(msg.event);
            break;
          }
        }
      } catch {
        // Ignore malformed server message
      }
    };

    ws.onclose = () => {
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
      if (inOnlineMatchRef.current || onlineLobbyRef.current) {
        onlineLobbyRef.current = null;
        inOnlineMatchRef.current = false;
        setOnlineLobby(null);
        setSquadModalOpen(false);
        engineRef.current?.exitOnlineMatch();
        setOnlineError('Conexión perdida con el servidor online.');
      }
    };

    return new Promise((resolve, reject) => {
      ws.addEventListener('open', () => resolve(ws), { once: true });
      ws.addEventListener('error', () => reject(new Error('No se pudo conectar con el servidor.')), {
        once: true,
      });
    });
  }, []);

  // Hotkey T to open/close Squad & Substitutions modal during match
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyT' && hud.tutorialStep === 'NONE' && !onlineLobbyOpen) {
        e.preventDefault();
        setSquadModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [hud.tutorialStep, onlineLobbyOpen]);

  const handleStartMatch = useCallback(
    (config: MatchConfig) => {
      activeCareerFixtureRef.current = null;
      activeRankedOpponentRef.current = null;
      setActiveCareerLabel(null);
      setActiveRankedLabel(null);
      setCareerMatchSummary(null);
      setRankedMatchSummary(null);
      engineRef.current?.startMatch({
        ...config,
        allowDraws: false,
        pitchSurface: config.pitchSurface ?? pitchSurface,
        tacticMode: config.tacticMode ?? tacticMode,
        gameSpeed: config.gameSpeed ?? gameSpeed,
        cameraMode: config.cameraMode ?? cameraMode,
        cinematicCamera: config.cinematicCamera ?? cinematicCamera,
        homeRoster,
        awayRoster,
      });
    },
    [pitchSurface, tacticMode, gameSpeed, cameraMode, cinematicCamera, homeRoster, awayRoster],
  );

  const handlePlayRanked = useCallback(
    (opponent: RankedOpponent) => {
      const rivalRoster = buildRankedRivalRoster(opponent);
      activeCareerFixtureRef.current = null;
      activeRankedOpponentRef.current = { opponent, rivalRoster };
      setActiveCareerLabel(null);
      setCareerMatchSummary(null);
      setRankedMatchSummary(null);
      const rank = getRankInfo(rankedStateRef.current.cups);
      setActiveRankedLabel(`RANKED · ${rank.fullLabel.toUpperCase()}`);
      engineRef.current?.startMatch({
        difficulty: opponent.difficulty,
        durationSeconds,
        allowDraws: false,
        weatherMode,
        pitchSurface,
        celebrationMode,
        tacticMode,
        gameSpeed,
        cameraMode,
        cinematicCamera,
        homeRoster,
        awayRoster: rivalRoster,
      });
    },
    [
      durationSeconds,
      weatherMode,
      pitchSurface,
      celebrationMode,
      tacticMode,
      gameSpeed,
      cameraMode,
      cinematicCamera,
      homeRoster,
    ],
  );

  const handleNextRankedMatch = useCallback(() => {
    const nextOpp = generateRankedOpponent(rankedStateRef.current.cups, homeRoster, 1);
    handlePlayRanked(nextOpp);
  }, [homeRoster, handlePlayRanked]);

  const handlePlayCareerMatchday = useCallback(
    (fixture: CareerFixture, rivalClub: CareerClub) => {
      const rivalRoster = buildRivalRoster(rivalClub, careerStateRef.current.season);
      activeRankedOpponentRef.current = null;
      setActiveRankedLabel(null);
      setRankedMatchSummary(null);
      activeCareerFixtureRef.current = {
        fixtureId: fixture.id,
        matchday: fixture.matchday,
        season: careerStateRef.current.season,
        rivalDifficulty: rivalClub.difficulty,
        rivalRoster,
      };
      setActiveCareerLabel(`T${careerStateRef.current.season} · J${fixture.matchday}`);
      setCareerMatchSummary(null);
      engineRef.current?.startMatch({
        difficulty: rivalClub.difficulty,
        durationSeconds,
        allowDraws: true,
        weatherMode,
        pitchSurface,
        celebrationMode,
        tacticMode,
        gameSpeed,
        cameraMode,
        cinematicCamera,
        homeRoster,
        awayRoster: rivalRoster,
      });
    },
    [
      durationSeconds,
      weatherMode,
      pitchSurface,
      celebrationMode,
      tacticMode,
      gameSpeed,
      cameraMode,
      cinematicCamera,
      homeRoster,
    ],
  );

  const handleSimulateCareerMatchday = useCallback(
    (fixture: CareerFixture, rivalClub: CareerClub): string | null => {
      const res = simulateUserCareerMatchday(
        careerStateRef.current,
        fixture,
        homeRoster,
        rivalClub,
      );
      careerStateRef.current = res.nextState;
      setCareerState(res.nextState);
      const pmBonus = 60 + (res.wonTitle ? 250 : 0);
      setHomeRoster((prev) => {
        const next = cloneRoster(prev);
        next.upgradePoints = (next.upgradePoints ?? 450) + pmBonus;
        return next;
      });
      if (res.wonTitle) {
        return `¡CAMPEÓN T${res.nextState.season}! ${homeRoster.teamName} ${res.userGoals}-${res.rivalGoals} ${rivalClub.name} (+€${res.budgetEarned}k, +${pmBonus} PM)`;
      }
      return `Jornada ${fixture.matchday}: ${homeRoster.teamName} ${res.userGoals}-${res.rivalGoals} ${rivalClub.name} (+€${res.budgetEarned}k, +${pmBonus} PM)`;
    },
    [homeRoster],
  );

  const handleNextCareerSeason = useCallback(() => {
    const next = startNextCareerSeason(careerStateRef.current);
    careerStateRef.current = next;
    setCareerState(next);
  }, []);

  const handleResetCareer = useCallback(() => {
    const fresh = resetCareerCampaign();
    careerStateRef.current = fresh;
    setCareerState(fresh);
  }, []);

  const handleBuyCareerPmTraining = useCallback((): string | null => {
    if (careerStateRef.current.budget < 100) return 'Presupuesto insuficiente (€100k necesarios).';
    const next = { ...careerStateRef.current, budget: careerStateRef.current.budget - 100 };
    saveCareerState(next);
    careerStateRef.current = next;
    setCareerState(next);
    setHomeRoster((prev) => {
      const nextRoster = cloneRoster(prev);
      nextRoster.upgradePoints = (nextRoster.upgradePoints ?? 450) + 130;
      return nextRoster;
    });
    return 'Sesión Táctica completada: +130 PM añadidos a tu club.';
  }, []);

  const handleBuyCareerSquadBoost = useCallback((): string | null => {
    if (careerStateRef.current.budget < 170) return 'Presupuesto insuficiente (€170k necesarios).';
    const upgraded = upgradeLowestStarterWithCareerBudget(homeRoster);
    if (!upgraded) {
      return 'Todos tus jugadores ya alcanzaron el nivel máximo (Nv. 5).';
    }
    const next = { ...careerStateRef.current, budget: careerStateRef.current.budget - 170 };
    saveCareerState(next);
    careerStateRef.current = next;
    setCareerState(next);
    setHomeRoster(upgraded.nextRoster);
    return `Campus Élite: ${upgraded.upgradedName} subió a ${upgraded.newRating} MED.`;
  }, [homeRoster]);

  const handleBuyCareerAcademyPackage = useCallback((): string | null => {
    if (careerStateRef.current.budget < 240) return 'Presupuesto insuficiente (€240k necesarios).';
    const upgraded = upgradeLowestStarterWithCareerBudget(homeRoster);
    const next = { ...careerStateRef.current, budget: careerStateRef.current.budget - 240 };
    saveCareerState(next);
    careerStateRef.current = next;
    setCareerState(next);
    if (upgraded) {
      const nextRoster = cloneRoster(upgraded.nextRoster);
      nextRoster.upgradePoints = (nextRoster.upgradePoints ?? 450) + 80;
      setHomeRoster(nextRoster);
      return `Cantera Pro: ${upgraded.upgradedName} subió a ${upgraded.newRating} MED y sumaste +80 PM.`;
    }
    setHomeRoster((prev) => {
      const nextRoster = cloneRoster(prev);
      nextRoster.upgradePoints = (nextRoster.upgradePoints ?? 450) + 240;
      return nextRoster;
    });
    return 'Cantera Pro: plantilla al máximo, +240 PM añadidos al club.';
  }, [homeRoster]);

  const handleStartTutorial = useCallback(() => {
    activeCareerFixtureRef.current = null;
    activeRankedOpponentRef.current = null;
    setActiveCareerLabel(null);
    setActiveRankedLabel(null);
    setCareerMatchSummary(null);
    setRankedMatchSummary(null);
    setSquadModalOpen(false);
    setOnlineLobbyOpen(false);
    engineRef.current?.startTutorial();
  }, []);

  const handleRestartMatch = useCallback(() => {
    if (hud.onlineRoomCode) {
      inOnlineMatchRef.current = false;
      sendWs({ type: 'room:rematch' });
      return;
    }
    const activeCareer = activeCareerFixtureRef.current;
    const activeRanked = activeRankedOpponentRef.current;
    setRankedMatchSummary(null);
    setCareerMatchSummary(null);
    engineRef.current?.startMatch({
      difficulty: activeCareer
        ? activeCareer.rivalDifficulty
        : activeRanked
          ? activeRanked.opponent.difficulty
          : difficulty,
      durationSeconds,
      allowDraws: Boolean(activeCareer),
      weatherMode,
      pitchSurface,
      celebrationMode,
      tacticMode,
      gameSpeed,
      cameraMode,
      cinematicCamera,
      homeRoster,
      awayRoster: activeCareer
        ? activeCareer.rivalRoster
        : activeRanked
          ? activeRanked.rivalRoster
          : awayRoster,
    });
  }, [
    hud.onlineRoomCode,
    sendWs,
    difficulty,
    durationSeconds,
    weatherMode,
    pitchSurface,
    celebrationMode,
    tacticMode,
    gameSpeed,
    cameraMode,
    cinematicCamera,
    homeRoster,
    awayRoster,
  ]);

  const handleExitOnlineOrTitle = useCallback(() => {
    if (hud.onlineRoomCode || onlineLobbyRef.current) {
      sendWs({ type: 'room:leave' });
      onlineLobbyRef.current = null;
      inOnlineMatchRef.current = false;
      setOnlineLobby(null);
      setSquadModalOpen(false);
      setOnlineLobbyOpen(false);
      engineRef.current?.exitOnlineMatch();
      return;
    }
    if (activeCareerFixtureRef.current) {
      setTitleHubTab('CAREER');
      activeCareerFixtureRef.current = null;
      setActiveCareerLabel(null);
      setCareerMatchSummary(null);
    } else if (activeRankedOpponentRef.current) {
      setTitleHubTab('RANKED');
      activeRankedOpponentRef.current = null;
      setActiveRankedLabel(null);
      setRankedMatchSummary(null);
    }
    engineRef.current?.setRosters(homeRoster, awayRoster);
    engineRef.current?.returnToTitle();
  }, [hud.onlineRoomCode, sendWs, homeRoster, awayRoster]);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleToggleCamera = useCallback(() => {
    engineRef.current?.toggleCameraMode();
  }, []);

  const handleToggleCinematicCamera = useCallback(() => {
    setCinematicCamera((prev) => {
      const next = !prev;
      engineRef.current?.setCinematicCamera(next);
      return next;
    });
  }, []);

  const handleCycleWeather = useCallback(() => {
    engineRef.current?.cycleWeatherMode();
  }, []);

  const handleChangePitchSurface = useCallback((surface: PitchSurface) => {
    setPitchSurface(surface);
    engineRef.current?.setPitchSurface(surface);
  }, []);

  const handleCycleCelebration = useCallback(() => {
    engineRef.current?.cycleCelebrationMode();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleCycleTactic = useCallback(() => {
    engineRef.current?.cycleTacticMode();
  }, []);

  const handleToggleCommentary = useCallback(() => {
    engineRef.current?.toggleCommentary();
  }, []);

  const handleDribble = useCallback(() => {
    engineRef.current?.triggerDribbleMove();
  }, []);

  const handleThroughPass = useCallback(() => {
    engineRef.current?.triggerThroughPass();
  }, []);

  const handleChipShot = useCallback(() => {
    engineRef.current?.triggerChipShot();
  }, []);

  const handleTeamPress = useCallback(() => {
    engineRef.current?.triggerTeamPress();
  }, []);

  const handleTouchMove = useCallback((x: number, z: number) => {
    engineRef.current?.setTouchMove(x, z);
  }, []);

  const handleTouchSprint = useCallback((sprinting: boolean) => {
    engineRef.current?.setTouchSprint(sprinting);
  }, []);

  const handleTouchPass = useCallback(() => {
    engineRef.current?.triggerPassOrSwitch();
  }, []);

  const handleTouchShootStart = useCallback(() => {
    engineRef.current?.startShotCharge();
  }, []);

  const handleTouchShootEnd = useCallback(() => {
    engineRef.current?.releaseShotCharge();
  }, []);

  const handlePlayReplay = useCallback(
    (replay: HighlightReplay) => {
      engineRef.current?.playReplay(replay);
      runAchievementEvaluation((stats) => ({
        ...stats,
        replaysWatched: stats.replaysWatched + 1,
      }));
    },
    [runAchievementEvaluation],
  );

  const handleStopReplay = useCallback(() => {
    engineRef.current?.stopReplay();
  }, []);

  const handleToggleReplaySlowMo = useCallback(() => {
    engineRef.current?.toggleReplaySlowMo();
  }, []);

  const handleUpdateRosters = useCallback(
    (nextHome: TeamRoster, nextAway: TeamRoster) => {
      setHomeRoster(nextHome);
      setAwayRoster(nextAway);
      engineRef.current?.setRosters(nextHome, nextAway);
      const lobby = onlineLobbyRef.current;
      if (lobby && lobby.status !== 'PLAYING') {
        sendWs({
          type: 'room:update_roster',
          roster: lobby.myTeam === 'HOME' ? nextHome : nextAway,
        });
      }
    },
    [sendWs],
  );

  const handleSubstitute = useCallback(
    (team: TeamId, starterId: string, benchId: string) => {
      if (hud.onlineRoomCode) {
        sendWs({ type: 'match:sub', starterId, benchId });
        return;
      }
      engineRef.current?.makeSubstitution(team, starterId, benchId);
    },
    [hud.onlineRoomCode, sendWs],
  );

  const handleCreateRoom = useCallback(async () => {
    setOnlineError(null);
    try {
      await ensureWs();
      sendWs({
        type: 'room:create',
        playerName: playerName.trim() || 'Jugador 1',
        roster: homeRoster,
        durationSeconds,
        weatherMode,
        celebrationMode,
        difficulty,
      });
    } catch {
      setOnlineError('No se pudo conectar con el servidor online.');
    }
  }, [ensureWs, sendWs, playerName, homeRoster, durationSeconds, weatherMode, celebrationMode, difficulty]);

  const handleJoinRoom = useCallback(
    async (code: string) => {
      const clean = code.trim().toUpperCase();
      if (!clean) return;
      setOnlineError(null);
      try {
        await ensureWs();
        sendWs({
          type: 'room:join',
          code: clean,
          playerName: playerName.trim() || 'Jugador 2',
          roster: awayRoster,
        });
      } catch {
        setOnlineError('No se pudo conectar con el servidor online.');
      }
    },
    [ensureWs, sendWs, playerName, awayRoster],
  );

  const handleLeaveRoom = useCallback(() => {
    sendWs({ type: 'room:leave' });
    onlineLobbyRef.current = null;
    inOnlineMatchRef.current = false;
    setOnlineLobby(null);
    setOnlineError(null);
    setOnlineLobbyOpen(false);
  }, [sendWs]);

  const handleStartOnlineMatch = useCallback(() => {
    inOnlineMatchRef.current = false;
    sendWs({ type: 'room:start' });
  }, [sendWs]);

  const isMatchActive = hud.phase !== 'TITLE' && hud.tutorialStep === 'NONE';
  const displayedHomeRoster = isMatchActive ? hud.homeRoster : homeRoster;
  const displayedAwayRoster = isMatchActive ? hud.awayRoster : awayRoster;
  const effectiveHud: HudSnapshot =
    liveCommentaryText !== hud.lastCommentaryText
      ? { ...hud, lastCommentaryText: liveCommentaryText }
      : hud;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      {/* Isolated WebGL canvas container (never re-rendered on HUD state changes) */}
      <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

      {contextLost && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-slate-950/95 p-6 text-center">
          <div className="max-w-sm rounded-xl border border-white/15 bg-slate-900 p-6">
            <h2 className="font-display text-2xl font-bold text-white">Contexto 3D Suspendido</h2>
            <p className="mt-2 text-sm text-slate-300">
              El navegador liberó temporalmente los gráficos WebGL. Recarga la página si no se restaura automáticamente.
            </p>
          </div>
        </div>
      )}

      {hud.phase === 'TITLE' && !hud.activeReplay && (
        <TitleOverlay
          difficulty={difficulty}
          durationSeconds={durationSeconds}
          weatherMode={weatherMode}
          pitchSurface={pitchSurface}
          celebrationMode={celebrationMode}
          tacticMode={tacticMode}
          gameSpeed={gameSpeed}
          cameraMode={cameraMode}
          cinematicCamera={cinematicCamera}
          commentaryEnabled={commentaryEnabled}
          homeRoster={homeRoster}
          awayRoster={awayRoster}
          replayCount={hud.replays.length}
          achievementState={achievementState}
          careerState={careerState}
          rankedState={rankedState}
          hubTab={titleHubTab}
          disableKeyShortcut={squadModalOpen || onlineLobbyOpen || replayModalOpen}
          onChangeHubTab={setTitleHubTab}
          onChangeDifficulty={setDifficulty}
          onChangeDuration={setDurationSeconds}
          onChangeWeatherMode={setWeatherMode}
          onChangePitchSurface={handleChangePitchSurface}
          onChangeCelebrationMode={setCelebrationMode}
          onChangeTacticMode={setTacticMode}
          onChangeGameSpeed={setGameSpeed}
          onChangeCameraMode={setCameraMode}
          onToggleCinematicCamera={handleToggleCinematicCamera}
          onToggleCommentary={handleToggleCommentary}
          onStart={handleStartMatch}
          onPlayRanked={handlePlayRanked}
          onPlayCareerMatchday={handlePlayCareerMatchday}
          onSimulateCareerMatchday={handleSimulateCareerMatchday}
          onNextCareerSeason={handleNextCareerSeason}
          onBuyCareerPmTraining={handleBuyCareerPmTraining}
          onBuyCareerSquadBoost={handleBuyCareerSquadBoost}
          onBuyCareerAcademyPackage={handleBuyCareerAcademyPackage}
          onResetCareer={handleResetCareer}
          onStartTutorial={handleStartTutorial}
          onOpenSquad={() => setSquadModalOpen(true)}
          onOpenReplays={() => setReplayModalOpen(true)}
          onOpenOnline={() => {
            setOnlineError(null);
            setOnlineLobbyOpen(true);
          }}
        />
      )}

      {hud.phase !== 'TITLE' && !hud.activeReplay && (
        <MatchHud
          hud={effectiveHud}
          careerMatchLabel={activeCareerLabel}
          rankedMatchLabel={activeRankedLabel}
          onTogglePause={handleTogglePause}
          onToggleCamera={handleToggleCamera}
          onToggleCinematicCamera={handleToggleCinematicCamera}
          onCycleWeather={handleCycleWeather}
          onCycleCelebration={handleCycleCelebration}
          onCycleTactic={handleCycleTactic}
          onToggleCommentary={handleToggleCommentary}
          onOpenSquad={() => setSquadModalOpen(true)}
          onPlayReplay={handlePlayReplay}
          onOpenReplays={() => setReplayModalOpen(true)}
          onExitOnline={handleExitOnlineOrTitle}
          onToggleMute={handleToggleMute}
          onStartTutorial={handleStartTutorial}
          onFinishTutorialToMatch={handleRestartMatch}
          onDribble={handleDribble}
          onThroughPass={handleThroughPass}
          onChipShot={handleChipShot}
          onTeamPress={handleTeamPress}
          onTouchMove={handleTouchMove}
          onTouchSprint={handleTouchSprint}
          onTouchPass={handleTouchPass}
          onTouchShootStart={handleTouchShootStart}
          onTouchShootEnd={handleTouchShootEnd}
        />
      )}

      {!hud.activeReplay && (
        <ModalOverlay
          hud={hud}
          lastPointsEarned={lastPointsEarned}
          careerSummary={careerMatchSummary}
          rankedSummary={rankedMatchSummary}
          onResume={handleTogglePause}
          onRestart={handleRestartMatch}
          onNextRankedMatch={handleNextRankedMatch}
          onOpenSquad={() => setSquadModalOpen(true)}
          onOpenReplays={() => setReplayModalOpen(true)}
          onRepeatTutorial={handleStartTutorial}
          onReturnToTitle={handleExitOnlineOrTitle}
        />
      )}

      {hud.activeReplay && (
        <ActiveReplayHud
          replay={hud.activeReplay}
          progress={hud.replayProgress}
          slowMo={hud.replaySlowMo}
          onToggleSlowMo={handleToggleReplaySlowMo}
          onStop={handleStopReplay}
        />
      )}

      <ReplayVaultModal
        open={replayModalOpen}
        replays={hud.replays}
        onClose={() => setReplayModalOpen(false)}
        onPlayReplay={handlePlayReplay}
      />

      <SquadModal
        open={squadModalOpen}
        isMatchActive={isMatchActive}
        onlineTeam={onlineLobby?.myTeam ?? hud.onlineTeam}
        homeRoster={displayedHomeRoster}
        awayRoster={displayedAwayRoster}
        playerStats={hud.playerStats}
        onClose={() => setSquadModalOpen(false)}
        onUpdateRosters={handleUpdateRosters}
        onSubstitute={handleSubstitute}
      />

      <OnlineLobbyModal
        open={onlineLobbyOpen}
        playerName={playerName}
        onChangePlayerName={setPlayerName}
        lobby={onlineLobby}
        errorMsg={onlineError}
        onClose={() => setOnlineLobbyOpen(false)}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
        onStartOnlineMatch={handleStartOnlineMatch}
        onOpenSquadModal={() => setSquadModalOpen(true)}
      />

      <AchievementToast achievement={toastQueue[0] ?? null} />
    </main>
  );
}
