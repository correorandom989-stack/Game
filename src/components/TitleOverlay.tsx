import {
  Award,
  Camera,
  Clapperboard,
  Film,
  Flame,
  Globe,
  Mic,
  MicOff,
  Play,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ACHIEVEMENTS, type AchievementProgressState } from '../game/achievements';
import {
  USER_CLUB_ID,
  buildCareerClubs,
  computeCareerStandings,
  getNextUserFixture,
  type CareerClub,
  type CareerFixture,
  type CareerState,
} from '../game/career';
import {
  generateRankedOpponent,
  getRankInfo,
  type RankedOpponent,
  type RankedState,
} from '../game/ranked';
import {
  CLUB_LABELS,
  STYLE_LABELS,
  computeTeamChemistry,
  getMemberLevel,
  getMemberRarity,
  getTeamKitColors,
  type CardRarity,
  type TeamRoster,
} from '../game/squad';
import type {
  CameraMode,
  CelebrationMode,
  Difficulty,
  GameSpeedMode,
  MatchConfig,
  PitchSurface,
  TacticMode,
  WeatherMode,
} from '../game/types';
import { AchievementsPanel, AchievementStrip } from './AchievementsPanel';
import { CareerPanel } from './CareerPanel';
import { RankBadge } from './RankBadge';
import { RankedPanel } from './RankedPanel';

export type TitleHubTab = 'INICIO' | 'RANKED' | 'CAREER' | 'ACHIEVEMENTS';

interface TitleOverlayProps {
  difficulty: Difficulty;
  durationSeconds: number;
  weatherMode: WeatherMode;
  pitchSurface: PitchSurface;
  celebrationMode: CelebrationMode;
  tacticMode: TacticMode;
  gameSpeed: GameSpeedMode;
  cameraMode: CameraMode;
  cinematicCamera: boolean;
  commentaryEnabled: boolean;
  homeRoster: TeamRoster;
  awayRoster: TeamRoster;
  replayCount: number;
  achievementState: AchievementProgressState;
  careerState: CareerState;
  rankedState: RankedState;
  hubTab: TitleHubTab;
  disableKeyShortcut?: boolean;
  onChangeHubTab: (tab: TitleHubTab) => void;
  onChangeDifficulty: (d: Difficulty) => void;
  onChangeDuration: (sec: number) => void;
  onChangeWeatherMode: (w: WeatherMode) => void;
  onChangePitchSurface: (s: PitchSurface) => void;
  onChangeCelebrationMode: (c: CelebrationMode) => void;
  onChangeTacticMode: (t: TacticMode) => void;
  onChangeGameSpeed: (s: GameSpeedMode) => void;
  onChangeCameraMode: (c: CameraMode) => void;
  onToggleCinematicCamera: () => void;
  onToggleCommentary: () => void;
  onStart: (config: MatchConfig) => void;
  onPlayRanked: (opponent: RankedOpponent) => void;
  onPlayCareerMatchday: (fixture: CareerFixture, rivalClub: CareerClub) => void;
  onSimulateCareerMatchday: (fixture: CareerFixture, rivalClub: CareerClub) => string | null;
  onNextCareerSeason: () => void;
  onBuyCareerPmTraining: () => string | null;
  onBuyCareerSquadBoost: () => string | null;
  onBuyCareerAcademyPackage: () => string | null;
  onResetCareer: () => void;
  onStartTutorial: () => void;
  onOpenSquad: () => void;
  onOpenReplays: () => void;
  onOpenOnline: () => void;
}

const DIFFICULTIES: Array<{ value: Difficulty; label: string }> = [
  { value: 'FACIL', label: 'Fácil' },
  { value: 'NORMAL', label: 'Normal' },
  { value: 'DIFICIL', label: 'Difícil' },
];

const DURATIONS: Array<{ value: number; label: string }> = [
  { value: 90, label: '90 s' },
  { value: 120, label: '2 min' },
  { value: 180, label: '3 min' },
  { value: 300, label: '5 min' },
];

const WEATHERS: Array<{ value: WeatherMode; label: string }> = [
  { value: 'DINAMICO', label: 'Dinámico' },
  { value: 'DESPEJADO', label: 'Despejado' },
  { value: 'LLUVIA', label: 'Lluvia' },
  { value: 'TORMENTA', label: 'Tormenta' },
  { value: 'NIEBLA', label: 'Niebla' },
];

const PITCH_SURFACES: Array<{ value: PitchSurface; label: string; hint: string }> = [
  { value: 'GRASS', label: 'Grass', hint: 'Césped natural · bote y rodado estándar' },
  { value: 'TURF', label: 'Turf', hint: 'Sintético · rodado ágil y bote vivo' },
  { value: 'STREET', label: 'Street', hint: 'Asfalto · balón rápido y bote alto' },
];

const CELEBRATIONS: Array<{ value: CelebrationMode; label: string }> = [
  { value: 'ALEATORIA', label: 'Aleatoria' },
  { value: 'AVION', label: 'Avión' },
  { value: 'DESLIZAMIENTO', label: 'Rodillas' },
  { value: 'VOLTERETA', label: 'Voltereta' },
  { value: 'SIUU', label: 'Salto 180°' },
  { value: 'BAILE', label: 'Baile' },
];

const TACTICS: Array<{ value: TacticMode; label: string }> = [
  { value: 'DEFENSIVA', label: 'Defensiva' },
  { value: 'EQUILIBRADA', label: 'Equilibrada' },
  { value: 'OFENSIVA', label: 'Ofensiva' },
];

const RARITY_CARD_STYLES: Record<
  CardRarity,
  { border: string; bg: string; labelColor: string; label: string }
> = {
  BRONCE: {
    border: 'border-amber-700/70',
    bg: 'from-amber-950 via-stone-900 to-slate-950',
    labelColor: 'text-amber-400',
    label: 'Bronce',
  },
  PLATA: {
    border: 'border-slate-300/60',
    bg: 'from-slate-700 via-slate-900 to-slate-950',
    labelColor: 'text-slate-200',
    label: 'Plata',
  },
  ORO: {
    border: 'border-amber-400/75',
    bg: 'from-amber-500/35 via-slate-900 to-slate-950',
    labelColor: 'text-amber-300',
    label: 'Oro Élite',
  },
  ICONO: {
    border: 'border-cyan-300/80',
    bg: 'from-cyan-500/30 via-slate-900 to-slate-950',
    labelColor: 'text-cyan-200',
    label: 'Ícono FC',
  },
};

export function TitleOverlay({
  difficulty,
  durationSeconds,
  weatherMode,
  pitchSurface,
  celebrationMode,
  tacticMode,
  gameSpeed,
  cameraMode,
  cinematicCamera,
  commentaryEnabled,
  homeRoster,
  awayRoster,
  replayCount,
  achievementState,
  careerState,
  rankedState,
  hubTab,
  disableKeyShortcut = false,
  onChangeHubTab,
  onChangeDifficulty,
  onChangeDuration,
  onChangeWeatherMode,
  onChangePitchSurface,
  onChangeCelebrationMode,
  onChangeTacticMode,
  onChangeGameSpeed,
  onChangeCameraMode,
  onToggleCinematicCamera,
  onToggleCommentary,
  onStart,
  onPlayRanked,
  onPlayCareerMatchday,
  onSimulateCareerMatchday,
  onNextCareerSeason,
  onBuyCareerPmTraining,
  onBuyCareerSquadBoost,
  onBuyCareerAcademyPackage,
  onResetCareer,
  onStartTutorial,
  onOpenSquad,
  onOpenReplays,
  onOpenOnline,
}: TitleOverlayProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const homeKit = getTeamKitColors(homeRoster, 'HOME');
  const awayKit = getTeamKitColors(awayRoster, 'AWAY');
  const homeChem = computeTeamChemistry(homeRoster);
  const teamOvr = useMemo(
    () =>
      Math.round(
        homeRoster.starters.reduce((sum, p) => sum + p.rating, 0) /
          Math.max(1, homeRoster.starters.length),
      ),
    [homeRoster.starters],
  );
  const starPlayer = useMemo(() => {
    return [...homeRoster.starters].sort((a, b) => b.rating - a.rating)[0] ?? homeRoster.starters[0];
  }, [homeRoster.starters]);
  const starRarity = starPlayer ? getMemberRarity(starPlayer) : 'ORO';
  const starStyle = RARITY_CARD_STYLES[starRarity];

  const rankInfo = useMemo(() => getRankInfo(rankedState.cups), [rankedState.cups]);
  const nextRankedOpponent = useMemo(
    () => generateRankedOpponent(rankedState.cups, homeRoster, 0),
    [rankedState.cups, homeRoster],
  );
  const unlockedAchievements = ACHIEVEMENTS.filter((a) =>
    Boolean(achievementState.unlockedAt[a.id]),
  ).length;

  const careerClubs = useMemo(
    () => buildCareerClubs(homeRoster, careerState.season),
    [homeRoster, careerState.season],
  );
  const careerStandings = useMemo(
    () => computeCareerStandings(careerState, careerClubs),
    [careerState, careerClubs],
  );
  const careerUserRank = Math.max(1, careerStandings.findIndex((r) => r.isUser) + 1);

  useEffect(() => {
    if (disableKeyShortcut || hubTab === 'ACHIEVEMENTS') return;
    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON') return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (hubTab === 'RANKED') {
          onPlayRanked(nextRankedOpponent);
          return;
        }
        if (hubTab === 'CAREER') {
          const nextFx = getNextUserFixture(careerState);
          if (nextFx) {
            const rivalId =
              nextFx.homeClubId === USER_CLUB_ID ? nextFx.awayClubId : nextFx.homeClubId;
            const rival = careerClubs.find((c) => c.id === rivalId);
            if (rival) {
              onPlayCareerMatchday(nextFx, rival);
              return;
            }
          }
          onNextCareerSeason();
          return;
        }
        onStart({
          difficulty,
          durationSeconds,
          weatherMode,
          pitchSurface,
          celebrationMode,
          tacticMode,
          gameSpeed,
          cameraMode,
          cinematicCamera,
        });
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    hubTab,
    careerState,
    careerClubs,
    nextRankedOpponent,
    difficulty,
    durationSeconds,
    weatherMode,
    pitchSurface,
    celebrationMode,
    tacticMode,
    gameSpeed,
    cameraMode,
    cinematicCamera,
    disableKeyShortcut,
    onStart,
    onPlayRanked,
    onPlayCareerMatchday,
    onNextCareerSeason,
  ]);

  const activeSurfaceMeta =
    PITCH_SURFACES.find((item) => item.value === pitchSurface) ?? PITCH_SURFACES[0];

  const cyclePitchSurface = () => {
    const idx = PITCH_SURFACES.findIndex((item) => item.value === pitchSurface);
    const next = PITCH_SURFACES[(idx + 1) % PITCH_SURFACES.length];
    onChangePitchSurface(next.value);
  };

  const launchQuickMatch = () =>
    onStart({
      difficulty,
      durationSeconds,
      weatherMode,
      pitchSurface,
      celebrationMode,
      tacticMode,
      gameSpeed,
      cameraMode,
      cinematicCamera,
    });

  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-b from-slate-950/88 via-slate-950/32 to-slate-950/92 overflow-y-auto">
      {/* EA FC Mobile Style Top Club Bar */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-slate-950/90 px-4 py-2.5 backdrop-blur-md sm:px-6">
        {/* Zone 1: Club Mark & OVR */}
        <div className="flex items-center gap-3 shrink-0">
          <div
            className="flex h-9 w-9 items-center justify-center rounded-lg border-2 font-display text-base font-extrabold shadow-md"
            style={{
              backgroundColor: homeKit.primary,
              borderColor: homeKit.secondary,
              color: '#ffffff',
            }}
          >
            {teamOvr}
          </div>
          <div className="leading-tight">
            <div className="font-display text-base font-extrabold tracking-wide text-white whitespace-nowrap">
              ESTADIO PRO FC
            </div>
            <div className="text-[11px] font-medium text-slate-300 tabular-nums whitespace-nowrap">
              {homeRoster.teamName} · GRL {teamOvr} · Q{homeChem.score}
            </div>
          </div>
        </div>

        {/* Zone 2: Clean Single-Line Navigation */}
        <nav className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
          {(
            [
              { id: 'INICIO', label: 'Inicio' },
              { id: 'RANKED', label: 'Division Rivals' },
              { id: 'CAREER', label: 'Carrera' },
              { id: 'ACHIEVEMENTS', label: `Logros (${unlockedAchievements}/${ACHIEVEMENTS.length})` },
            ] as Array<{ id: TitleHubTab; label: string }>
          ).map((item) => {
            const active = hubTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeHubTab(item.id)}
                className={`relative py-1.5 font-display text-sm sm:text-base font-bold tracking-wider transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                <span>{item.label.toUpperCase()}</span>
                {active && (
                  <span className="absolute inset-x-0 -bottom-2.5 h-0.5 bg-emerald-400" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Currencies & Live Rank Status */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="hidden md:flex items-center gap-3 text-xs font-semibold text-slate-200 tabular-nums">
            <span className="text-amber-300">{homeRoster.upgradePoints ?? 450} PM</span>
            <span className="text-slate-600" aria-hidden="true">·</span>
            <span className="text-emerald-300">€{careerState.budget}k</span>
          </div>
          <button
            type="button"
            onClick={() => onChangeHubTab('RANKED')}
            className="flex items-center gap-2 rounded-lg border border-white/15 bg-slate-900/95 px-2.5 py-1.5 text-left transition-colors hover:border-amber-400/50 hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RankBadge tierId={rankInfo.tier.id} division={rankInfo.division} size="xs" />
            <div className="leading-none tabular-nums">
              <div className="font-display text-xs font-extrabold tracking-wide text-white">
                {rankInfo.fullLabel.toUpperCase()}
              </div>
              <div className="mt-0.5 font-mono text-[10px] font-bold text-amber-300">
                {rankedState.cups} Copas
              </div>
            </div>
          </button>
        </div>
      </header>

      {/* Main Content Stage */}
      <div className="mx-auto my-auto w-full max-w-6xl px-4 py-4 sm:px-6">
        {hubTab === 'INICIO' ? (
          <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-12">
            {/* Left Stage: FC Mobile Featured Star Card + Starting 5 + Achievements */}
            <div className="flex flex-col justify-between gap-3 lg:col-span-4">
              {/* Featured FC Mobile Player Card */}
              <div
                className={`relative overflow-hidden rounded-xl border bg-gradient-to-br p-4 shadow-2xl ${starStyle.border} ${starStyle.bg}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className={`text-[11px] font-bold uppercase tracking-widest ${starStyle.labelColor}`}>
                      {starStyle.label} · Capitán
                    </div>
                    <div className="mt-0.5 font-display text-5xl font-extrabold leading-none text-white tabular-nums">
                      {starPlayer?.rating ?? 87}
                    </div>
                    <div className="mt-1 font-display text-lg font-bold tracking-wider text-sky-300">
                      {starPlayer?.positionLabel ?? 'DEL'} · #{starPlayer?.number ?? 9}
                    </div>
                  </div>

                  <div className="flex flex-col items-end text-right">
                    <div
                      className="flex h-12 w-12 items-center justify-center rounded-xl border-2 font-display text-xl font-extrabold shadow-lg"
                      style={{
                        backgroundColor: homeKit.primary,
                        borderColor: homeKit.secondary,
                        color: '#ffffff',
                      }}
                    >
                      #{starPlayer?.number ?? 9}
                    </div>
                    <div className="mt-2 text-[11px] font-semibold text-slate-300">
                      {starPlayer?.clubTag ? CLUB_LABELS[starPlayer.clubTag] : 'Estelar'} ·{' '}
                      {starPlayer?.style ? STYLE_LABELS[starPlayer.style] : 'Veloz'}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-end justify-between gap-2 border-t border-white/10 pt-3">
                  <div>
                    <div className="font-display text-2xl font-extrabold tracking-wide text-white">
                      {(starPlayer?.name ?? 'Álvaro').toUpperCase()}
                    </div>
                    <div className="text-xs text-slate-300 tabular-nums">
                      Nivel {starPlayer ? getMemberLevel(starPlayer) : 1}/5 · Ritmo{' '}
                      {Math.round((starPlayer?.paceMult ?? 1.05) * 100)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={onOpenSquad}
                    className="rounded-lg bg-white/12 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-white/20 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Mejorar Cartas
                  </button>
                </div>
              </div>

              {/* Active 5 Lineup & Chemistry */}
              <div className="rounded-xl border border-white/12 bg-slate-950/90 p-3 shadow-xl">
                <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Quinteto Titular · {homeRoster.teamName}</span>
                  <span className="text-emerald-400 tabular-nums">Química {homeChem.score}/100</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {homeRoster.starters.map((player) => (
                    <button
                      key={player.id}
                      type="button"
                      onClick={onOpenSquad}
                      className="rounded-lg border border-white/10 bg-slate-900 px-1 py-1.5 text-center transition-colors hover:border-sky-400/50 hover:bg-slate-800 cursor-pointer"
                    >
                      <div className="font-display text-sm font-extrabold text-amber-300 leading-none tabular-nums">
                        {player.rating}
                      </div>
                      <div className="mt-0.5 text-[10px] font-bold text-sky-400">
                        {player.positionLabel}
                      </div>
                      <div className="truncate text-[10px] font-semibold text-slate-200">
                        {player.name}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Achievements Compact Strip */}
              <AchievementStrip
                state={achievementState}
                onOpenAchievements={() => onChangeHubTab('ACHIEVEMENTS')}
              />
            </div>

            {/* Right Stage: EA FC Mobile Mode Hub & Match Rules */}
            <div className="flex flex-col gap-3 lg:col-span-8">
              {/* Featured Mode Banner: Division Rivals / Ranked */}
              <div className="flex flex-col justify-between gap-4 rounded-xl border border-amber-400/35 bg-slate-950/92 p-4 shadow-2xl sm:flex-row sm:items-center">
                <div className="flex items-center gap-3.5 min-w-0">
                  <RankBadge tierId={rankInfo.tier.id} division={rankInfo.division} size="md" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      <Swords className="h-3.5 w-3.5 shrink-0" />
                      <span>Division Rivals · Cara a Cara Ranked</span>
                      {rankedState.streak >= 2 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-0.5 text-emerald-300">
                            <Flame className="h-3 w-3" />
                            {rankedState.streak}V
                          </span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-0.5 font-display text-2xl sm:text-3xl font-extrabold tracking-wide text-white text-balance">
                      {rankInfo.fullLabel.toUpperCase()} · {rankedState.cups} COPAS
                    </h2>
                    <div className="mt-1.5 flex items-center gap-3 text-xs text-slate-300 tabular-nums">
                      <span>
                        Próximo rival: <strong className="text-white">{nextRankedOpponent.name}</strong> ({nextRankedOpponent.overall} GRL)
                      </span>
                      {rankInfo.nextGoalCups !== null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-sky-300">+{rankInfo.cupsToNext} al ascenso</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:w-48">
                  <button
                    type="button"
                    onClick={() => onPlayRanked(nextRankedOpponent)}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 font-display text-lg font-extrabold tracking-wider text-slate-950 shadow-lg transition-colors hover:bg-emerald-400 whitespace-nowrap cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-slate-950" />
                    <span>JUGAR RANKED</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeHubTab('RANKED')}
                    className="w-full rounded-lg border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    Ver Rangos y Clasificación
                  </button>
                </div>
              </div>

              {/* 2-Column Mode Tiles: Quick Match & Career */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* Quick Exhibition Match Tile */}
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-sky-400/30 bg-slate-950/90 p-4 shadow-xl">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                      Amistoso 5v5 · {homeRoster.teamName} vs {awayRoster.teamName}
                    </div>
                    <h3 className="mt-0.5 font-display text-xl font-extrabold tracking-wide text-white">
                      PARTIDO RÁPIDO
                    </h3>
                    <p className="mt-1 text-xs text-slate-300 tabular-nums">
                      IA {difficulty === 'FACIL' ? 'Fácil' : difficulty === 'DIFICIL' ? 'Difícil' : 'Normal'} ·{' '}
                      {durationSeconds >= 120 ? `${durationSeconds / 60} min` : `${durationSeconds} s`} ·{' '}
                      {activeSurfaceMeta.label} · Cinemática {cinematicCamera ? 'ON' : 'OFF'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={launchQuickMatch}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2.5 font-display text-base font-extrabold tracking-wider text-slate-950 transition-colors hover:bg-sky-400 whitespace-nowrap cursor-pointer"
                    >
                      <Play className="h-4 w-4 fill-slate-950" />
                      <span>JUGAR PARTIDO</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsOpen((prev) => !prev)}
                      title="Ajustes del partido y cámaras"
                      className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                        settingsOpen
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span>Ajustes</span>
                    </button>
                  </div>
                </div>

                {/* Career Mode Tile */}
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/12 bg-slate-950/90 p-4 shadow-xl">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                      <Trophy className="h-3.5 w-3.5" />
                      <span>Liga Pro · Temporada {careerState.season}</span>
                    </div>
                    <h3 className="mt-0.5 font-display text-xl font-extrabold tracking-wide text-white">
                      MODO CARRERA
                    </h3>
                    <p className="mt-1 text-xs text-slate-300 tabular-nums">
                      Jornada {Math.min(5, careerState.currentMatchday)}/5 · {careerUserRank}º en tabla · €{careerState.budget}k presupuesto
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeHubTab('CAREER')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-400/15 px-4 py-2.5 font-display text-base font-extrabold tracking-wider text-amber-200 transition-colors hover:bg-amber-400/25 whitespace-nowrap cursor-pointer"
                  >
                    <Trophy className="h-4 w-4" />
                    <span>ENTRAR A LIGA PRO</span>
                  </button>
                </div>
              </div>

              {/* 4-Button Secondary Hub Deck */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={onOpenSquad}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-slate-950/90 px-3 py-2.5 font-display text-sm font-bold tracking-wider text-slate-100 transition-colors hover:border-sky-400/45 hover:bg-slate-900 whitespace-nowrap cursor-pointer"
                >
                  <Users className="h-4 w-4 text-sky-400 shrink-0" />
                  <span>ESCUADRA Y KITS</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenOnline}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-400/35 bg-slate-950/90 px-3 py-2.5 font-display text-sm font-bold tracking-wider text-emerald-300 transition-colors hover:bg-slate-900 whitespace-nowrap cursor-pointer"
                >
                  <Globe className="h-4 w-4 shrink-0" />
                  <span>ONLINE 1V1</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenReplays}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/35 bg-slate-950/90 px-3 py-2.5 font-display text-sm font-bold tracking-wider text-amber-200 transition-colors hover:bg-slate-900 whitespace-nowrap cursor-pointer"
                >
                  <Film className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>CLIPS 3D{replayCount > 0 ? ` (${replayCount})` : ''}</span>
                </button>
                <button
                  type="button"
                  onClick={onStartTutorial}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/35 bg-slate-950/90 px-3 py-2.5 font-display text-sm font-bold tracking-wider text-cyan-300 transition-colors hover:bg-slate-900 whitespace-nowrap cursor-pointer"
                >
                  <span>TUTORIAL</span>
                </button>
              </div>

              {/* Match Configuration & Camera Panel (Always visible on toggle, compact strip otherwise) */}
              {settingsOpen ? (
                <div className="rounded-xl border border-white/12 bg-slate-950/94 p-4 shadow-xl">
                  <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                    <span className="font-display text-sm font-extrabold tracking-wider text-white">
                      AJUSTES DEL PARTIDO Y CÁMARAS
                    </span>
                    <div className="flex items-center gap-2 text-xs text-slate-300">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full border border-white/40"
                        style={{ backgroundColor: homeKit.primary }}
                      />
                      <span>{homeRoster.teamName}</span>
                      <span className="text-slate-500">vs</span>
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full border border-white/40"
                        style={{ backgroundColor: awayKit.primary }}
                      />
                      <span>{awayRoster.teamName}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col items-start gap-1">
                      <span className="text-xs font-semibold text-slate-300">Dificultad Amistoso</span>
                      <div className="flex w-full items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
                        {DIFFICULTIES.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => onChangeDifficulty(item.value)}
                            className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                              difficulty === item.value
                                ? 'bg-sky-500 text-slate-950'
                                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col items-start gap-1">
                      <span className="text-xs font-semibold text-slate-300">Duración</span>
                      <div className="flex w-full items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
                        {DURATIONS.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => onChangeDuration(item.value)}
                            className={`flex-1 rounded-md px-1.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                              durationSeconds === item.value
                                ? 'bg-sky-500 text-slate-950'
                                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col items-start gap-1">
                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                        <Shield className="h-3.5 w-3.5 text-sky-400" />
                        Mentalidad Táctica
                      </span>
                      <div className="flex w-full items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
                        {TACTICS.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => onChangeTacticMode(item.value)}
                            className={`flex-1 rounded-md px-1.5 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                              tacticMode === item.value
                                ? 'bg-emerald-500 text-slate-950'
                                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col items-start gap-1">
                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                        <Zap className="h-3.5 w-3.5 text-amber-300" />
                        Ritmo de Juego
                      </span>
                      <div className="flex w-full items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
                        <button
                          type="button"
                          onClick={() => onChangeGameSpeed('NORMAL')}
                          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            gameSpeed === 'NORMAL'
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          Simulación
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeGameSpeed('RAPIDA')}
                          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            gameSpeed === 'RAPIDA'
                              ? 'bg-amber-400 text-slate-950'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          Rápida (+18%)
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex flex-col items-start gap-1">
                      <span className="text-xs font-semibold text-slate-300">Clima del Estadio</span>
                      <div className="flex w-full flex-wrap items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
                        {WEATHERS.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => onChangeWeatherMode(item.value)}
                            className={`flex-1 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              weatherMode === item.value
                                ? 'bg-sky-500 text-slate-950'
                                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-col items-start gap-1">
                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                        <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                        Celebración 3D
                      </span>
                      <div className="grid w-full grid-cols-3 gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
                        {CELEBRATIONS.map((item) => (
                          <button
                            key={item.value}
                            type="button"
                            onClick={() => onChangeCelebrationMode(item.value)}
                            className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              celebrationMode === item.value
                                ? 'bg-amber-400 text-slate-950'
                                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-col gap-1">
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-300">
                        Superficie del Campo (Pitch Surface)
                      </span>
                      <span className="text-[11px] text-slate-400">{activeSurfaceMeta.hint}</span>
                    </div>
                    <div className="flex w-full items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
                      {PITCH_SURFACES.map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => onChangePitchSurface(item.value)}
                          className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                            pitchSurface === item.value
                              ? 'bg-emerald-500 text-slate-950'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div className="flex flex-col items-start gap-1">
                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                        <Camera className="h-3.5 w-3.5 text-sky-400" />
                        Cámara Principal
                      </span>
                      <div className="flex w-full items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
                        <button
                          type="button"
                          onClick={() => onChangeCameraMode('BROADCAST')}
                          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            cameraMode === 'BROADCAST'
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          TV Estadio
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeCameraMode('CHASE')}
                          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                            cameraMode === 'CHASE'
                              ? 'bg-sky-500 text-slate-950'
                              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                          }`}
                        >
                          Cámara Pro
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col items-start gap-1">
                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                        <Clapperboard className="h-3.5 w-3.5 text-amber-300" />
                        Cámara Cinemática
                      </span>
                      <button
                        type="button"
                        onClick={onToggleCinematicCamera}
                        className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                          cinematicCamera
                            ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                            : 'border-white/10 bg-slate-900 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        <span>{cinematicCamera ? 'Banda, Córner y Faltas' : 'Desactivada'}</span>
                        <span className="font-mono text-[10px]">{cinematicCamera ? 'ON' : 'OFF'}</span>
                      </button>
                    </div>

                    <div className="flex flex-col items-start gap-1">
                      <span className="flex items-center gap-1 text-xs font-semibold text-slate-300">
                        {commentaryEnabled ? (
                          <Mic className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <MicOff className="h-3.5 w-3.5 text-rose-400" />
                        )}
                        Narrador de Voz
                      </span>
                      <button
                        type="button"
                        onClick={onToggleCommentary}
                        className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                          commentaryEnabled
                            ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-300 hover:bg-emerald-950/80'
                            : 'border-white/10 bg-slate-900 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        <span>{commentaryEnabled ? 'Voz en Español' : 'Silenciado'}</span>
                        <span className="font-mono text-[10px]">
                          {commentaryEnabled ? 'ON' : 'OFF'}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-950/82 px-3.5 py-2 text-xs text-slate-300">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>Cámara: {cameraMode === 'BROADCAST' ? 'TV Estadio' : 'Pro'}</span>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={cyclePitchSurface}
                      className="font-semibold text-emerald-300 transition-colors hover:text-emerald-200 whitespace-nowrap cursor-pointer"
                    >
                      Pitch Surface: {activeSurfaceMeta.label}
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onToggleCinematicCamera}
                      className={`font-semibold transition-colors cursor-pointer ${
                        cinematicCamera ? 'text-amber-300 hover:text-amber-200' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Cinemática: {cinematicCamera ? 'Activa' : 'Desactivada'}
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onToggleCommentary}
                      className={`font-semibold transition-colors cursor-pointer ${
                        commentaryEnabled ? 'text-emerald-300 hover:text-emerald-200' : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Narrador: {commentaryEnabled ? 'Español ON' : 'OFF'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                  >
                    Configurar clima, táctica y ritmo
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-5xl rounded-xl border border-white/12 bg-slate-950/92 p-4 sm:p-5 shadow-2xl">
            <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
              <h2 className="font-display text-xl font-extrabold tracking-wider text-white">
                {hubTab === 'RANKED'
                  ? 'DIVISION RIVALS · RANKED Y RANGOS'
                  : hubTab === 'CAREER'
                    ? 'MODO CARRERA · LIGA PRO'
                    : 'SALA DE LOGROS DEL CLUB'}
              </h2>
              <button
                type="button"
                onClick={() => onChangeHubTab('INICIO')}
                className="rounded-md border border-white/12 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                Volver al Lobby
              </button>
            </div>

            {hubTab === 'RANKED' && (
              <RankedPanel
                ranked={rankedState}
                homeRoster={homeRoster}
                onPlayRanked={onPlayRanked}
              />
            )}

            {hubTab === 'CAREER' && (
              <CareerPanel
                career={careerState}
                homeRoster={homeRoster}
                onPlayMatchday={onPlayCareerMatchday}
                onSimulateMatchday={onSimulateCareerMatchday}
                onNextSeason={onNextCareerSeason}
                onOpenSquad={onOpenSquad}
                onBuyPmTraining={onBuyCareerPmTraining}
                onBuySquadBoost={onBuyCareerSquadBoost}
                onBuyAcademyPackage={onBuyCareerAcademyPackage}
                onResetCareer={onResetCareer}
              />
            )}

            {hubTab === 'ACHIEVEMENTS' && <AchievementsPanel state={achievementState} />}
          </div>
        )}
      </div>

      {/* Bottom Controls Legend */}
      <footer className="border-t border-white/10 bg-slate-950/85 px-4 py-2 text-center text-[11px] font-medium text-slate-400">
        WASD / Joystick Mover · Q Regate · E Pase / Cambiar · U Filtrado / Presión · I Vaselina · Espacio Tiro / Entrada · Tab Táctica · V Narrador
      </footer>
    </div>
  );
}
