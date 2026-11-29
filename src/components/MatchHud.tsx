import {
  BookOpen,
  Camera,
  Clapperboard,
  CloudFog,
  CloudLightning,
  CloudRain,
  Film,
  LogOut,
  Mic,
  MicOff,
  MoonStar,
  Pause,
  Shield,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { HighlightReplay } from '../game/replay';
import { getContrastTextColor, getTeamKitColors } from '../game/squad';
import type {
  ActiveCelebration,
  ActiveWeather,
  CelebrationMode,
  HudSnapshot,
  TacticMode,
  TutorialStep,
} from '../game/types';

interface MatchHudProps {
  hud: HudSnapshot;
  careerMatchLabel?: string | null;
  rankedMatchLabel?: string | null;
  onTogglePause: () => void;
  onToggleCamera: () => void;
  onToggleCinematicCamera: () => void;
  onCycleWeather: () => void;
  onCycleCelebration: () => void;
  onCycleTactic: () => void;
  onToggleCommentary: () => void;
  onOpenSquad: () => void;
  onPlayReplay: (replay: HighlightReplay) => void;
  onOpenReplays: () => void;
  onExitOnline: () => void;
  onToggleMute: () => void;
  onStartTutorial: () => void;
  onFinishTutorialToMatch: () => void;
  onDribble: () => void;
  onThroughPass: () => void;
  onChipShot: () => void;
  onTeamPress: () => void;
  onTouchMove: (x: number, z: number) => void;
  onTouchSprint: (sprinting: boolean) => void;
  onTouchPass: () => void;
  onTouchShootStart: () => void;
  onTouchShootEnd: () => void;
}

const WEATHER_LABELS: Record<ActiveWeather, string> = {
  DESPEJADO: 'Despejado',
  LLUVIA: 'Lluvia',
  TORMENTA: 'Tormenta',
  NIEBLA: 'Niebla',
};

const CELEBRATION_LABELS: Record<CelebrationMode | ActiveCelebration, string> = {
  ALEATORIA: 'Aleatoria',
  AVION: 'Avión',
  DESLIZAMIENTO: 'Rodillas',
  VOLTERETA: 'Voltereta',
  SIUU: 'Salto 180°',
  BAILE: 'Baile',
};

const TACTIC_SHORT: Record<TacticMode, { short: string; label: string; color: string }> = {
  DEFENSIVA: { short: 'DEF', label: 'Defensiva', color: 'text-sky-300 border-sky-400/40' },
  EQUILIBRADA: { short: 'EQU', label: 'Equilibrada', color: 'text-slate-200 border-white/15' },
  OFENSIVA: { short: 'ATA', label: 'Ofensiva', color: 'text-amber-300 border-amber-400/45' },
};

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const TUTORIAL_COPY: Record<Exclude<TutorialStep, 'NONE' | 'DONE'>, { step: string; title: string; detail: string }> = {
  TOUCH: {
    step: '1 / 4',
    title: 'Conducción y Control',
    detail: 'Usa el joystick izquierdo (o WASD) para ir al balón. Al tocarlo se pegará a tu pie.',
  },
  DRIBBLE: {
    step: '2 / 4',
    title: 'Regate 360°',
    detail: 'Pulsa el botón REGATE (o la tecla Q) para esquivar al defensa rival.',
  },
  PASS: {
    step: '3 / 4',
    title: 'Pase al Compañero',
    detail: 'Pulsa PASE (o la tecla E) para enviar el balón a tu compañero desmarcado.',
  },
  SHOOT: {
    step: '4 / 4',
    title: '¡Tiro a Puerta!',
    detail: 'Mantén pulsado TIRO (o Espacio) para cargar potencia y marcar gol.',
  },
};

export function MatchHud({
  hud,
  careerMatchLabel = null,
  rankedMatchLabel = null,
  onTogglePause,
  onToggleCamera,
  onToggleCinematicCamera,
  onCycleWeather,
  onCycleCelebration,
  onCycleTactic,
  onToggleCommentary,
  onOpenSquad,
  onPlayReplay,
  onOpenReplays,
  onExitOnline,
  onToggleMute,
  onStartTutorial,
  onFinishTutorialToMatch,
  onDribble,
  onThroughPass,
  onChipShot,
  onTeamPress,
  onTouchMove,
  onTouchSprint,
  onTouchPass,
  onTouchShootStart,
  onTouchShootEnd,
}: MatchHudProps) {
  const joyOrigin = useRef<{ x: number; y: number } | null>(null);
  const [thumbOffset, setThumbOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [sprintHeld, setSprintHeld] = useState(false);

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    // Relative anchoring from where the user's thumb lands for effortless mobile control
    joyOrigin.current = { x: e.clientX, y: e.clientY };
    setThumbOffset({ x: 0, y: 0 });
    onTouchMove(0, 0);
  };

  const updateJoystick = (clientX: number, clientY: number, cx: number, cy: number) => {
    const dx = clientX - cx;
    const dy = clientY - cy;
    const maxR = 44;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const ox = dist > 1 ? Math.cos(angle) * clampedDist : 0;
    const oy = dist > 1 ? Math.sin(angle) * clampedDist : 0;
    setThumbOffset({ x: ox, y: oy });
    if (dist < 5) {
      onTouchMove(0, 0);
    } else {
      onTouchMove(ox / maxR, oy / maxR);
    }
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyOrigin.current) return;
    updateJoystick(e.clientX, e.clientY, joyOrigin.current.x, joyOrigin.current.y);
  };

  const handleJoyEnd = () => {
    joyOrigin.current = null;
    setThumbOffset({ x: 0, y: 0 });
    onTouchMove(0, 0);
  };

  const isAttacking = hud.teamHasPossession || hud.hasBallPossession;
  const activeTutorial =
    hud.tutorialStep !== 'NONE' && hud.tutorialStep !== 'DONE' ? TUTORIAL_COPY[hud.tutorialStep] : null;
  const isJoySprinting = Math.hypot(thumbOffset.x, thumbOffset.y) > 35 || sprintHeld;

  const myTeam = hud.onlineTeam ?? 'HOME';
  const myRoster = myTeam === 'HOME' ? hud.homeRoster : hud.awayRoster;
  const homeKit = getTeamKitColors(hud.homeRoster, 'HOME');
  const awayKit = getTeamKitColors(hud.awayRoster, 'AWAY');
  const homeKitText = getContrastTextColor(homeKit.primary);
  const awayKitText = getContrastTextColor(awayKit.primary);
  const subsLeft = Math.max(0, myRoster.maxSubs - myRoster.subsUsed);
  const myTeamNeedsSub = hud.playerStats.some(
    (p) => p.team === myTeam && (p.injuryLevel !== 'NONE' || p.stamina < 32),
  );
  const tacticUi = TACTIC_SHORT[hud.tacticMode];
  const latestReplay = hud.replays[0] ?? null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 md:p-4">
      {/* Top Row: Player Info + Scoreboard + Utility Controls */}
      <div className="flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          {/* Top-Left: Active Player Card + Tactical Switcher */}
          <div className="hidden sm:flex items-center gap-2">
            <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-950/88 px-3 py-1.5 text-xs font-medium text-slate-300">
              <span className="font-bold text-white">
                #{hud.activePlayerNumber} {hud.activePlayerName}
              </span>
              {hud.activePlayerYellowCards > 0 && (
                <span
                  title="Tarjeta amarilla"
                  className="inline-block h-3.5 w-2.5 rounded-[2px] bg-amber-400 shadow-sm"
                />
              )}
              {hud.activePlayerInjury !== 'NONE' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-rose-400">
                    {hud.activePlayerInjury === 'GRAVE' ? '+ Lesionado' : '+ Tocado'}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-sky-300">{hud.activePlayerStamina}%</span>
              {hud.hasBallPossession && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-emerald-400">Balón</span>
                </>
              )}
            </div>

            {hud.tutorialStep === 'NONE' && (
              <button
                type="button"
                onClick={onCycleTactic}
                title={`Mentalidad: ${tacticUi.label} (Tab)`}
                className={`pointer-events-auto flex h-8 items-center gap-1.5 rounded-lg border bg-slate-950/88 px-2.5 text-xs font-bold cursor-pointer transition-colors hover:bg-slate-900 ${tacticUi.color}`}
              >
                <Shield className="h-3.5 w-3.5" />
                <span className="font-display tracking-wider">{tacticUi.short}</span>
              </button>
            )}
          </div>

          {/* Scoreboard + Mobile Active Stamina Strip + Voice Subtitle Strip */}
          <div className="mx-auto flex flex-col items-center gap-1">
            <div className="flex items-center overflow-hidden rounded-lg border border-white/15 bg-slate-950/92 shadow-lg">
              <div
                className="flex items-center gap-2 sm:gap-2.5 border-b-2 px-2.5 sm:px-3.5 py-1.5"
                style={{
                  backgroundColor: homeKit.primary,
                  borderBottomColor: homeKit.secondary,
                  color: homeKitText,
                }}
              >
                <span className="font-display text-xs sm:text-sm font-bold tracking-wider">
                  {hud.homeRoster.teamName.slice(0, 6).toUpperCase()}
                </span>
                <span className="font-display text-xl sm:text-2xl font-extrabold tabular-nums leading-none">
                  {hud.homeScore}
                </span>
              </div>

              <div className="flex min-w-[74px] sm:min-w-[86px] flex-col items-center justify-center px-2.5 sm:px-4 py-1">
                <span className="font-mono text-sm sm:text-base font-bold tabular-nums leading-tight text-slate-50">
                  {hud.tutorialStep !== 'NONE'
                    ? 'TUTORIAL'
                    : hud.isGoldenGoal
                      ? 'GOL ORO'
                      : formatClock(hud.timeRemaining)}
                </span>
                {hud.phase === 'KICKOFF' ? (
                  <span className="text-[10px] font-semibold tracking-wider text-amber-300">SAQUE</span>
                ) : hud.phase === 'FOUL' ? (
                  <span className="text-[10px] font-semibold tracking-wider text-amber-300">ÁRBITRO</span>
                ) : hud.phase === 'SET_PIECE' ? (
                  <span className="text-[10px] font-semibold tracking-wider text-amber-300">
                    {hud.setPieceType === 'CORNER'
                      ? 'CÓRNER'
                      : hud.setPieceType === 'THROW_IN'
                        ? 'BANDA'
                        : 'PUERTA'}
                  </span>
                ) : rankedMatchLabel ? (
                  <span className="text-[10px] font-semibold tracking-wider text-amber-300">
                    {rankedMatchLabel}
                  </span>
                ) : careerMatchLabel ? (
                  <span className="text-[10px] font-semibold tracking-wider text-emerald-300">
                    {careerMatchLabel}
                  </span>
                ) : null}
              </div>

              <div
                className="flex items-center gap-2 sm:gap-2.5 border-b-2 px-2.5 sm:px-3.5 py-1.5"
                style={{
                  backgroundColor: awayKit.primary,
                  borderBottomColor: awayKit.secondary,
                  color: awayKitText,
                }}
              >
                <span className="font-display text-xl sm:text-2xl font-extrabold tabular-nums leading-none">
                  {hud.awayScore}
                </span>
                <span className="font-display text-xs sm:text-sm font-bold tracking-wider">
                  {hud.awayRoster.teamName.slice(0, 6).toUpperCase()}
                </span>
              </div>
            </div>

            {/* Compact Mobile Active Player Stamina Indicator */}
            <div className="flex sm:hidden items-center gap-1.5 rounded-md border border-white/10 bg-slate-950/88 px-2.5 py-0.5 text-[11px] font-semibold text-slate-200">
              <span>#{hud.activePlayerNumber} {hud.activePlayerName}</span>
              <span className="font-mono text-sky-300">{hud.activePlayerStamina}%</span>
              {hud.activePlayerYellowCards > 0 && (
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-amber-400" />
              )}
              {hud.activePlayerInjury !== 'NONE' && (
                <span className="text-rose-400">+{hud.activePlayerInjury === 'GRAVE' ? 'Les' : 'Golpe'}</span>
              )}
            </div>

            {hud.onlineRoomCode && (
              <div className="rounded border border-emerald-400/35 bg-slate-950/92 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300">
                ONLINE · SALA {hud.onlineRoomCode} · TÚ: {hud.onlineTeam === 'HOME' ? 'LOCAL' : 'VISITANTE'}
              </div>
            )}

            {hud.cinematicActiveLabel && (
              <div className="flex items-center gap-1.5 rounded-md border border-amber-400/40 bg-slate-950/90 px-3 py-0.5 text-[10px] font-bold tracking-wider text-amber-300 shadow">
                <Clapperboard className="h-3 w-3 shrink-0" />
                <span>CÁMARA CINEMÁTICA · {hud.cinematicActiveLabel}</span>
              </div>
            )}

            {hud.lastCommentaryText && (
              <div className="flex max-w-md items-center gap-2 rounded-lg border border-sky-400/25 bg-slate-950/92 px-3 py-1 text-[11px] font-medium text-slate-100 shadow-lg">
                <Mic className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                <span className="line-clamp-1">{hud.lastCommentaryText}</span>
              </div>
            )}
          </div>

          {/* Top-Right Compact Controls */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            {latestReplay && hud.tutorialStep === 'NONE' && (
              <button
                type="button"
                onClick={onOpenReplays}
                title="Ver o compartir repeticiones 3D"
                aria-label="Repeticiones"
                className="flex h-9 items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer transition-colors whitespace-nowrap shrink-0"
              >
                <Film className="h-4 w-4" />
                <span className="hidden lg:inline">Repetición</span>
              </button>
            )}

            {hud.tutorialStep === 'NONE' && (
              <button
                type="button"
                onClick={onOpenSquad}
                title={`Plantilla y Cambios (${subsLeft} restantes) (T)`}
                aria-label="Plantilla y Cambios"
                className={`flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  myTeamNeedsSub && subsLeft > 0
                    ? 'border-amber-400/60 bg-amber-950/90 text-amber-200 hover:bg-amber-900'
                    : 'border-white/12 bg-slate-950/88 text-slate-200 hover:bg-slate-800'
                }`}
              >
                <Users className="h-4 w-4 text-sky-400" />
                <span className="hidden md:inline">Cambios ({subsLeft})</span>
              </button>
            )}

            {!hud.onlineRoomCode && hud.tutorialStep === 'NONE' && (
              <>
                <button
                  type="button"
                  onClick={onCycleCelebration}
                  title={`Celebración 3D: ${CELEBRATION_LABELS[hud.celebrationMode]}`}
                  aria-label="Cambiar celebración de gol"
                  className="hidden lg:flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-slate-950/88 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="h-4 w-4 text-amber-300" />
                  <span>{CELEBRATION_LABELS[hud.celebrationMode]}</span>
                </button>

                <button
                  type="button"
                  onClick={onStartTutorial}
                  title="Abrir tutorial interactivo"
                  aria-label="Tutorial interactivo"
                  className="hidden xl:flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-slate-950/88 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  <BookOpen className="h-4 w-4 text-cyan-400" />
                  <span>Tutorial</span>
                </button>

                <button
                  type="button"
                  onClick={onCycleWeather}
                  title={`Clima actual: ${WEATHER_LABELS[hud.activeWeather]}`}
                  aria-label="Cambiar clima"
                  className="flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-slate-950/88 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors whitespace-nowrap shrink-0"
                >
                  {hud.activeWeather === 'LLUVIA' && <CloudRain className="h-4 w-4 text-sky-400" />}
                  {hud.activeWeather === 'TORMENTA' && <CloudLightning className="h-4 w-4 text-amber-300" />}
                  {hud.activeWeather === 'NIEBLA' && <CloudFog className="h-4 w-4 text-slate-300" />}
                  {hud.activeWeather === 'DESPEJADO' && <MoonStar className="h-4 w-4 text-cyan-300" />}
                  <span className="hidden md:inline">{WEATHER_LABELS[hud.activeWeather]}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleCommentary}
              title={`Narrador de voz (V): ${hud.commentaryEnabled ? 'Activado' : 'Silenciado'}`}
              aria-label="Activar o silenciar narrador de voz"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-slate-950/88 text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
            >
              {hud.commentaryEnabled ? (
                <Mic className="h-4 w-4 text-sky-400" />
              ) : (
                <MicOff className="h-4 w-4 text-slate-400" />
              )}
            </button>

            {!hud.onlineRoomCode && hud.tutorialStep === 'NONE' && (
              <button
                type="button"
                onClick={onToggleCinematicCamera}
                title={`Cámara cinemática en banda, córner y faltas: ${hud.cinematicCamera ? 'ON' : 'OFF'}`}
                aria-label="Activar o desactivar cámara cinemática"
                className={`hidden sm:flex h-9 items-center gap-1 rounded-lg border px-2 text-xs font-semibold cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                  hud.cinematicCamera
                    ? 'border-amber-400/45 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-white/12 bg-slate-950/88 text-slate-400 hover:bg-slate-800'
                }`}
              >
                <Clapperboard className="h-4 w-4" />
                <span className="hidden lg:inline">Cine</span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleCamera}
              title="Cambiar cámara (C)"
              aria-label="Cambiar cámara"
              className="flex h-9 items-center gap-1.5 rounded-lg border border-white/12 bg-slate-950/88 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="h-4 w-4 text-sky-400" />
              <span className="hidden md:inline">{hud.cameraMode === 'BROADCAST' ? 'TV' : 'Pro'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              title="Silenciar o activar audio (M)"
              aria-label={hud.muted ? 'Activar sonido' : 'Silenciar'}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-slate-950/88 text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
            >
              {hud.muted ? (
                <VolumeX className="h-4 w-4 text-rose-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-emerald-400" />
              )}
            </button>

            {hud.onlineRoomCode ? (
              <button
                type="button"
                onClick={onExitOnline}
                title="Salir del partido online"
                aria-label="Salir del partido online"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-500/35 bg-rose-950/85 text-rose-200 hover:bg-rose-900 cursor-pointer transition-colors shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onTogglePause}
                title="Pausa (Esc)"
                aria-label="Pausar partido"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-slate-950/88 text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors shrink-0"
              >
                <Pause className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Referee Foul / Yellow & Red Card Call Banner */}
        {hud.foulBanner && (hud.phase === 'FOUL' || hud.phase === 'PLAYING') && (
          <div className="mx-auto flex items-center gap-3 rounded-lg border border-amber-300/35 bg-slate-950/92 px-4 py-2 shadow-xl">
            {hud.foulBanner.card === 'YELLOW' && (
              <span className="inline-block h-5 w-3.5 rounded-[2px] bg-amber-400 shadow" />
            )}
            {hud.foulBanner.card === 'RED' && (
              <span className="inline-block h-5 w-3.5 rounded-[2px] bg-rose-500 shadow" />
            )}
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span
                className={
                  hud.foulBanner.card === 'RED'
                    ? 'font-display text-sm tracking-wider text-rose-400'
                    : hud.foulBanner.card === 'YELLOW'
                      ? 'font-display text-sm tracking-wider text-amber-300'
                      : 'font-display text-sm tracking-wider text-slate-100'
                }
              >
                {hud.foulBanner.card === 'RED'
                  ? 'DOBLE AMARILLA · ROJA'
                  : hud.foulBanner.card === 'YELLOW'
                    ? 'TARJETA AMARILLA'
                    : 'FALTA'}
              </span>
              {hud.foulBanner.isPenalty && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="font-display text-sm tracking-wider text-emerald-400">¡PENALTI!</span>
                </>
              )}
              {hud.foulBanner.reason === 'BEHIND' && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="text-amber-200">Entrada por detrás</span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-slate-200">
                {hud.foulBanner.foulingTeam === 'HOME' ? 'Azul' : 'Rojo'} #{hud.foulBanner.playerNumber}
              </span>
              {hud.foulBanner.injuredNumber !== null && hud.foulBanner.injuryKind !== 'NONE' && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="font-semibold text-rose-300">
                    {hud.foulBanner.injuryKind === 'GRAVE'
                      ? `¡Lesión #${hud.foulBanner.injuredNumber}!`
                      : `Golpe #${hud.foulBanner.injuredNumber}`}
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Guided Interactive Tutorial Banner */}
        {activeTutorial && (
          <div className="pointer-events-auto mx-auto flex w-full max-w-xl items-center justify-between gap-4 rounded-xl border border-cyan-400/35 bg-slate-950/92 px-4 py-2.5 shadow-xl">
            <div className="flex flex-col">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
                <span>Paso {activeTutorial.step}</span>
                <span aria-hidden="true">·</span>
                <span className="text-white">{activeTutorial.title}</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-200">{activeTutorial.detail}</p>
            </div>
            <button
              type="button"
              onClick={onFinishTutorialToMatch}
              className="rounded-md border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              Saltar
            </button>
          </div>
        )}
      </div>

      {/* Center Goal Celebration Banner */}
      {hud.phase === 'GOAL' && (
        <div className="mx-auto my-auto flex flex-col items-center animate-goal-pop">
          <div
            className="rounded-xl border-2 px-7 py-4 text-center shadow-2xl"
            style={
              hud.lastScorerTeam === 'HOME'
                ? {
                    backgroundColor: homeKit.primary,
                    borderColor: homeKit.secondary,
                    color: homeKitText,
                  }
                : {
                    backgroundColor: awayKit.primary,
                    borderColor: awayKit.secondary,
                    color: awayKitText,
                  }
            }
          >
            <div className="font-display text-5xl md:text-6xl font-extrabold tracking-widest leading-none">
              ¡GOL!
            </div>
            <div className="mt-1 text-sm font-semibold opacity-95">
              {hud.lastScorerTeam === 'HOME' ? hud.homeRoster.teamName : hud.awayRoster.teamName}
              {hud.lastScorerNumber ? ` · #${hud.lastScorerNumber}` : ''}
              {hud.lastScorerName ? ` ${hud.lastScorerName}` : ''}
            </div>
            <div className="mt-1 text-[11px] font-bold tracking-wider uppercase opacity-90">
              Celebración: {CELEBRATION_LABELS[hud.activeCelebration]}
            </div>
            {latestReplay && (
              <button
                type="button"
                onClick={() => onPlayReplay(latestReplay)}
                className="pointer-events-auto mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-slate-950/90 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-slate-900 cursor-pointer"
              >
                <Film className="h-3.5 w-3.5" />
                <span>Ver Repetición</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom Controls: Left Ergonomic Touch Joystick + Tactical Quick Buttons | Right 6-Button Tactile Cluster */}
      <div className="flex items-end justify-between gap-2 pb-[env(safe-area-inset-bottom)]">
        {/* Bottom-Left: Relative-Anchor Virtual Analog Joystick + Quick Tactical Pad */}
        <div className="flex items-end gap-1.5 sm:gap-2.5">
          <div className="flex flex-col items-center gap-1">
            <div
              onPointerDown={handleJoyStart}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyEnd}
              onPointerCancel={handleJoyEnd}
              aria-label="Joystick de movimiento"
              className={`pointer-events-auto touch-none relative flex h-28 w-28 sm:h-30 sm:w-30 items-center justify-center rounded-full border-2 cursor-grab active:cursor-grabbing select-none transition-colors ${
                hud.tutorialStep === 'TOUCH'
                  ? 'border-cyan-300 bg-slate-950/78 ring-4 ring-cyan-400/25'
                  : isJoySprinting
                    ? 'border-sky-400/80 bg-slate-950/75 ring-2 ring-sky-400/25'
                    : 'border-white/25 bg-slate-950/68'
              }`}
            >
              <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/15" />
              <div
                className={`pointer-events-none h-11 w-11 rounded-full border-2 shadow-md transition-colors ${
                  isJoySprinting
                    ? 'border-sky-100 bg-sky-400/95'
                    : 'border-white/60 bg-slate-200/90'
                }`}
                style={{
                  transform: `translate3d(${thumbOffset.x}px, ${thumbOffset.y}px, 0)`,
                }}
              />
            </div>
            <span className="hidden md:block text-[10px] font-medium text-slate-300/80">
              Joystick / WASD
            </span>
          </div>

          {/* Left Tactical Buttons (Presión + Mentalidad) */}
          {hud.tutorialStep === 'NONE' && (
            <div className="pointer-events-auto mb-1 flex flex-col gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onTeamPress();
                }}
                className={`touch-none flex h-10 w-14 sm:h-11 sm:w-16 flex-col items-center justify-center rounded-xl border-2 font-display leading-none shadow-lg transition-transform active:scale-95 cursor-pointer ${
                  hud.teamPressActive
                    ? 'border-amber-200 bg-amber-500 text-slate-950'
                    : 'border-white/20 bg-slate-950/85 text-slate-100 hover:bg-slate-900'
                }`}
              >
                <span className="text-[10px] sm:text-[11px] font-extrabold tracking-wide">PRESIÓN</span>
                <span className="hidden sm:inline mt-0.5 text-[9px] font-sans opacity-75">R</span>
              </button>

              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  onCycleTactic();
                }}
                className={`touch-none flex h-9 w-14 flex-col items-center justify-center rounded-xl border bg-slate-950/85 font-display leading-none shadow-lg transition-transform active:scale-95 cursor-pointer sm:hidden ${tacticUi.color}`}
              >
                <span className="text-[10px] font-extrabold tracking-wide">{tacticUi.short}</span>
                <span className="mt-0.5 text-[8px] font-sans opacity-75">Táctica</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom-Center Shot Power Bar */}
        {hud.shotCharge > 0.02 && (
          <div className="mb-4 flex items-center gap-2 rounded-lg border border-white/15 bg-slate-950/92 px-3 py-1.5 shadow-lg">
            <span className="font-display text-xs font-bold tracking-wider text-amber-300">POTENCIA</span>
            <div className="h-2.5 w-24 sm:w-32 overflow-hidden rounded-sm bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-amber-400 to-rose-500 transition-[width] duration-75"
                style={{ width: `${Math.round(hud.shotCharge * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Bottom-Right: Responsive Zero-Overlap 6-Button Tactile Action Arc */}
        <div className="relative h-48 w-64 shrink-0 origin-bottom-right scale-[0.82] sm:scale-100">
          {/* 1. ESPRINT (Top-Right) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              setSprintHeld(true);
              onTouchSprint(true);
            }}
            onPointerUp={() => {
              setSprintHeld(false);
              onTouchSprint(false);
            }}
            onPointerLeave={() => {
              if (sprintHeld) {
                setSprintHeld(false);
                onTouchSprint(false);
              }
            }}
            onPointerCancel={() => {
              setSprintHeld(false);
              onTouchSprint(false);
            }}
            className={`pointer-events-auto touch-none absolute right-0 top-0 flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 font-display leading-none shadow-lg transition-transform active:scale-95 cursor-pointer ${
              sprintHeld
                ? 'border-sky-200 bg-sky-400 text-slate-950'
                : 'border-white/25 bg-slate-950/88 text-slate-100 hover:bg-slate-900'
            }`}
          >
            <span className="text-[11px] font-extrabold tracking-wide">ESPRINT</span>
            <span className="hidden sm:inline mt-0.5 text-[9px] font-sans opacity-75">Shift</span>
          </button>

          {/* 2. VASELINA / DESPEJE (Upper-Middle) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onChipShot();
            }}
            className="pointer-events-auto touch-none absolute right-16 top-1 flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 border-violet-300/60 bg-violet-600/90 font-display leading-none text-white shadow-lg transition-transform hover:bg-violet-500 active:scale-95 cursor-pointer"
          >
            <span className="text-[10px] font-extrabold tracking-wide">
              {isAttacking ? 'VASELINA' : 'DESPEJE'}
            </span>
            <span className="hidden sm:inline mt-0.5 text-[9px] font-sans opacity-80">I</span>
          </button>

          {/* 3. REGATE (Upper-Left) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onDribble();
            }}
            disabled={hud.dribbleCooldownRatio > 0}
            className={`pointer-events-auto touch-none absolute left-3 top-6 flex h-14 w-14 flex-col items-center justify-center overflow-hidden rounded-full border-2 font-display leading-none shadow-lg transition-transform active:scale-95 cursor-pointer ${
              hud.tutorialStep === 'DRIBBLE'
                ? 'border-cyan-200 bg-cyan-400 text-slate-950 ring-4 ring-cyan-300/40'
                : hud.dribbleCooldownRatio > 0
                  ? 'border-white/15 bg-slate-950/75 text-slate-400 cursor-not-allowed'
                  : 'border-cyan-300/70 bg-cyan-500/92 text-slate-950 hover:bg-cyan-400'
            }`}
          >
            {hud.dribbleCooldownRatio > 0 && (
              <span
                className="absolute inset-x-0 bottom-0 bg-cyan-400/25"
                style={{ height: `${Math.round((1 - hud.dribbleCooldownRatio) * 100)}%` }}
              />
            )}
            <span className="relative z-10 text-[11px] font-extrabold tracking-wide">REGATE</span>
            <span className="hidden sm:inline relative z-10 mt-0.5 text-[9px] font-sans opacity-75">Q</span>
          </button>

          {/* 4. PASE FILTRADO / PRESIÓN (Middle-Left) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onThroughPass();
            }}
            className={`pointer-events-auto touch-none absolute bottom-14 left-16 flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 font-display leading-none shadow-lg transition-transform active:scale-95 cursor-pointer ${
              isAttacking
                ? 'border-emerald-300/70 bg-emerald-600/90 text-white hover:bg-emerald-500'
                : hud.teamPressActive
                  ? 'border-amber-200 bg-amber-500 text-slate-950'
                  : 'border-amber-300/50 bg-slate-900/90 text-amber-200 hover:bg-slate-800'
            }`}
          >
            <span className="text-[10px] font-extrabold tracking-wide">
              {isAttacking ? 'FILTRADO' : 'PRESIÓN'}
            </span>
            <span className="hidden sm:inline mt-0.5 text-[9px] font-sans opacity-80">U</span>
          </button>

          {/* 5. PASE / CAMBIAR (Bottom-Left) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchPass();
            }}
            className={`pointer-events-auto touch-none absolute bottom-1 left-2 flex h-15 w-15 flex-col items-center justify-center rounded-full border-2 font-display leading-none shadow-lg transition-transform active:scale-95 cursor-pointer ${
              hud.tutorialStep === 'PASS'
                ? 'border-emerald-200 bg-emerald-400 text-slate-950 ring-4 ring-emerald-300/40'
                : isAttacking
                  ? 'border-sky-300/70 bg-blue-600/92 text-white hover:bg-blue-500'
                  : 'border-slate-300/45 bg-slate-800/92 text-slate-100 hover:bg-slate-700'
            }`}
          >
            <span className="text-xs font-extrabold tracking-wide">
              {isAttacking ? 'PASE' : 'CAMBIAR'}
            </span>
            <span className="hidden sm:inline mt-0.5 text-[9px] font-sans opacity-80">E</span>
          </button>

          {/* 6. TIRO / ENTRADA (Primary Large Button, Bottom-Right) */}
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchShootStart();
            }}
            onPointerUp={onTouchShootEnd}
            onPointerLeave={onTouchShootEnd}
            onPointerCancel={onTouchShootEnd}
            className={`pointer-events-auto touch-none absolute bottom-0 right-0 flex h-19 w-19 flex-col items-center justify-center rounded-full border-2 font-display leading-none shadow-xl transition-transform active:scale-95 cursor-pointer ${
              hud.tutorialStep === 'SHOOT'
                ? 'border-amber-100 bg-amber-400 text-slate-950 ring-4 ring-amber-300/45'
                : isAttacking
                  ? 'border-amber-200/85 bg-amber-500/95 text-slate-950 hover:bg-amber-400'
                  : 'border-rose-300/75 bg-rose-600/92 text-white hover:bg-rose-500'
            }`}
          >
            <span className="text-base font-extrabold tracking-wide">
              {isAttacking ? 'TIRO' : 'ENTRADA'}
            </span>
            <span className="hidden sm:inline mt-0.5 text-[10px] font-sans opacity-80">Espacio</span>
          </button>
        </div>
      </div>
    </div>
  );
}
