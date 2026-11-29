import { Film, Sparkles, Swords, Trophy } from 'lucide-react';
import { useState } from 'react';
import type { RankInfo } from '../game/ranked';
import type { HudSnapshot } from '../game/types';
import { PostMatchD3Panel } from './PostMatchD3Panel';
import { RankBadge } from './RankBadge';

export interface CareerMatchSummary {
  season: number;
  matchday: number;
  budgetEarned: number;
  userRank: number;
  seasonCompleted: boolean;
  wonTitle: boolean;
}

export interface RankedMatchSummary {
  cupDelta: number;
  previousRank: RankInfo;
  newRank: RankInfo;
  promoted: boolean;
  demoted: boolean;
  milestonePmReward: number;
  unlockedTierName: string | null;
}

interface ModalOverlayProps {
  hud: HudSnapshot;
  lastPointsEarned?: number;
  careerSummary?: CareerMatchSummary | null;
  rankedSummary?: RankedMatchSummary | null;
  onResume: () => void;
  onRestart: () => void;
  onNextRankedMatch?: () => void;
  onOpenSquad: () => void;
  onOpenReplays: () => void;
  onRepeatTutorial: () => void;
  onReturnToTitle: () => void;
}

type FullTimeTab = 'SUMMARY' | 'ANALYTICS' | 'PLAYERS';

interface StatRowProps {
  label: string;
  homeVal: number;
  awayVal: number;
  suffix?: string;
  accent?: 'YELLOW' | 'RED';
}

function StatRow({ label, homeVal, awayVal, suffix = '', accent }: StatRowProps) {
  const total = homeVal + awayVal;
  const homePct = total > 0 ? Math.round((homeVal / total) * 100) : 50;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="w-14 text-left font-mono tabular-nums font-bold text-sky-300">
          {homeVal}
          {suffix}
        </span>
        <span className="flex items-center gap-1.5 font-medium text-slate-300">
          {accent === 'YELLOW' && (
            <span className="inline-block h-3 w-2 rounded-[1.5px] bg-amber-400" />
          )}
          {accent === 'RED' && (
            <span className="inline-block h-3 w-2 rounded-[1.5px] bg-rose-500" />
          )}
          {label}
        </span>
        <span className="w-14 text-right font-mono tabular-nums font-bold text-rose-300">
          {awayVal}
          {suffix}
        </span>
      </div>
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="h-full bg-sky-500 transition-[width] duration-300"
          style={{ width: `${homePct}%` }}
        />
        <div
          className="h-full bg-rose-500 transition-[width] duration-300"
          style={{ width: `${100 - homePct}%` }}
        />
      </div>
    </div>
  );
}

function TeamPerformanceRadar({ hud }: { hud: HudSnapshot }) {
  const size = 216;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 72;

  const awayPoss = 100 - hud.homePossessionPct;
  const maxShots = Math.max(4, hud.homeShots, hud.awayShots);
  const maxPasses = Math.max(6, hud.homePasses, hud.awayPasses);
  const maxSaves = Math.max(3, hud.homeSaves, hud.awaySaves);

  const homeAcc = hud.homeShots > 0 ? (hud.homeShotsOnTarget / hud.homeShots) * 100 : 40;
  const awayAcc = hud.awayShots > 0 ? (hud.awayShotsOnTarget / hud.awayShots) * 100 : 40;

  const homeFair = Math.max(
    15,
    100 - hud.homeFouls * 15 - hud.homeYellowCards * 14 - hud.homeRedCards * 30,
  );
  const awayFair = Math.max(
    15,
    100 - hud.awayFouls * 15 - hud.awayYellowCards * 14 - hud.awayRedCards * 30,
  );

  const axes = [
    { label: 'Posesión', home: hud.homePossessionPct, away: awayPoss },
    { label: 'Tiros', home: Math.round((hud.homeShots / maxShots) * 100), away: Math.round((hud.awayShots / maxShots) * 100) },
    { label: 'Puntería', home: Math.round(homeAcc), away: Math.round(awayAcc) },
    { label: 'Pases', home: Math.round((hud.homePasses / maxPasses) * 100), away: Math.round((hud.awayPasses / maxPasses) * 100) },
    { label: 'Defensa', home: Math.round((hud.homeSaves / maxSaves) * 80 + 20), away: Math.round((hud.awaySaves / maxSaves) * 80 + 20) },
    { label: 'Limpieza', home: homeFair, away: awayFair },
  ];

  const getPoint = (idx: number, valNorm: number) => {
    const angle = -Math.PI / 2 + (idx * Math.PI * 2) / axes.length;
    const r = (Math.max(12, Math.min(100, valNorm)) / 100) * maxR;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  };

  const toPoly = (key: 'home' | 'away') =>
    axes
      .map((axis, idx) => {
        const pt = getPoint(idx, axis[key]);
        return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
      })
      .join(' ');

  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-white/10 bg-slate-900/60 p-3">
      <div className="mb-1 text-[11px] font-bold tracking-wider text-slate-300 uppercase">
        Radar de Desempeño
      </div>
      <svg viewBox={`0 0 ${size} ${size}`} className="h-52 w-52 overflow-visible" role="img" aria-label="Gráfico de radar comparativo">
        {[0.33, 0.66, 1].map((ring) => {
          const pts = axes
            .map((_, idx) => {
              const angle = -Math.PI / 2 + (idx * Math.PI * 2) / axes.length;
              const r = maxR * ring;
              return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`;
            })
            .join(' ');
          return (
            <polygon
              key={ring}
              points={pts}
              fill="none"
              stroke="rgba(148, 163, 184, 0.2)"
              strokeWidth="1"
            />
          );
        })}

        {axes.map((axis, idx) => {
          const angle = -Math.PI / 2 + (idx * Math.PI * 2) / axes.length;
          const ox = cx + Math.cos(angle) * maxR;
          const oy = cy + Math.sin(angle) * maxR;
          const lx = cx + Math.cos(angle) * (maxR + 18);
          const ly = cy + Math.sin(angle) * (maxR + 14);
          return (
            <g key={axis.label}>
              <line
                x1={cx}
                y1={cy}
                x2={ox}
                y2={oy}
                stroke="rgba(148, 163, 184, 0.2)"
                strokeWidth="1"
              />
              <text
                x={lx}
                y={ly + 3}
                textAnchor="middle"
                fill="#cbd5e1"
                fontSize="9.5"
                fontWeight="600"
              >
                {axis.label}
              </text>
            </g>
          );
        })}

        <polygon
          points={toPoly('away')}
          fill="rgba(244, 63, 94, 0.25)"
          stroke="#fb7185"
          strokeWidth="2"
        />
        <polygon
          points={toPoly('home')}
          fill="rgba(56, 189, 248, 0.28)"
          stroke="#38bdf8"
          strokeWidth="2"
        />
      </svg>
      <div className="mt-1 flex items-center gap-4 text-[11px] font-semibold">
        <span className="flex items-center gap-1.5 text-sky-300">
          <span className="h-2.5 w-2.5 rounded-xs bg-sky-400" />
          {hud.homeRoster.teamName}
        </span>
        <span className="flex items-center gap-1.5 text-rose-300">
          <span className="h-2.5 w-2.5 rounded-xs bg-rose-400" />
          {hud.awayRoster.teamName}
        </span>
      </div>
    </div>
  );
}

const DIFFICULTY_LABELS: Record<HudSnapshot['difficulty'], string> = {
  FACIL: 'Fácil',
  NORMAL: 'Normal',
  DIFICIL: 'Difícil',
};

export function ModalOverlay({
  hud,
  lastPointsEarned = 0,
  careerSummary = null,
  rankedSummary = null,
  onResume,
  onRestart,
  onNextRankedMatch,
  onOpenSquad,
  onOpenReplays,
  onRepeatTutorial,
  onReturnToTitle,
}: ModalOverlayProps) {
  const [fullTimeTab, setFullTimeTab] = useState<FullTimeTab>('ANALYTICS');

  const isTutorialDone = hud.tutorialStep === 'DONE' && hud.phase === 'PAUSED';
  const isPaused = hud.phase === 'PAUSED' && !isTutorialDone;
  const isFullTime = hud.phase === 'FULL_TIME';
  if (!isPaused && !isFullTime && !isTutorialDone) return null;

  const homeWon = hud.homeScore > hud.awayScore;
  const isDraw = hud.homeScore === hud.awayScore;
  const awayPossession = 100 - hud.homePossessionPct;
  const durationMins = Math.floor(hud.durationSeconds / 60);
  const durationSecs = hud.durationSeconds % 60;
  const durationLabel = `${durationMins}:${String(durationSecs).padStart(2, '0')}`;

  if (isTutorialDone) {
    return (
      <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/78 p-4">
        <div className="w-full max-w-md rounded-xl border border-cyan-400/25 bg-slate-950 p-6 shadow-2xl text-center">
          <h2 className="font-display text-3xl font-extrabold tracking-wide text-cyan-300">
            ¡TUTORIAL COMPLETADO!
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            Ya dominas el control del balón al pie, el regate 360°, el pase y el tiro con potencia.
          </p>

          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onRestart}
              className="w-full rounded-lg bg-sky-500 px-4 py-3 font-display text-xl font-bold tracking-wider text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
            >
              JUGAR PARTIDO 5V5
            </button>
            <button
              type="button"
              onClick={onRepeatTutorial}
              className="w-full rounded-lg border border-white/15 bg-slate-900 px-4 py-2.5 font-display text-base font-bold tracking-wider text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              REPETIR TUTORIAL
            </button>
            <button
              type="button"
              onClick={onReturnToTitle}
              className="w-full rounded-lg border border-white/12 bg-transparent px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-900 hover:text-white transition-colors cursor-pointer"
            >
              Volver al Menú
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/84 p-4 overflow-y-auto">
      <div
        className={`my-auto w-full rounded-xl border border-white/15 bg-slate-950 p-5 sm:p-6 shadow-2xl ${
          isFullTime ? 'max-w-4xl' : 'max-w-md'
        }`}
      >
        <div className="text-center">
          {isFullTime && (
            <div className="text-[11px] font-semibold tracking-widest text-sky-400 uppercase">
              Resumen del Partido · {DIFFICULTY_LABELS[hud.difficulty]} · {durationLabel}
            </div>
          )}
          <h2 className="mt-0.5 font-display text-3xl font-extrabold tracking-wide text-white">
            {isPaused
              ? 'PARTIDO EN PAUSA'
              : isDraw
                ? 'EMPATE'
                : homeWon
                  ? '¡VICTORIA AZUL!'
                  : 'VICTORIA ROJA'}
          </h2>
          <p className="mt-1 text-sm text-slate-400">
            {isPaused
              ? 'Pulsa Esc o Reanudar para volver al campo.'
              : hud.isGoldenGoal
                ? 'Decidido por Gol de Oro en tiempo extra.'
                : 'Final del tiempo reglamentario.'}
          </p>
        </div>

        {/* Score Summary */}
        <div className="mt-4 flex items-center justify-between rounded-lg border border-white/10 bg-slate-900/90 px-6 py-3">
          <div className="flex flex-col items-center">
            <span className="text-xs font-bold tracking-wider text-sky-400">
              {hud.homeRoster.teamName.toUpperCase()}
            </span>
            <span className="font-display text-4xl font-extrabold tabular-nums text-white leading-tight">
              {hud.homeScore}
            </span>
          </div>
          <span className="font-display text-2xl font-bold text-slate-500">-</span>
          <div className="flex flex-col items-center">
            <span className="text-xs font-bold tracking-wider text-rose-400">
              {hud.awayRoster.teamName.toUpperCase()}
            </span>
            <span className="font-display text-4xl font-extrabold tabular-nums text-white leading-tight">
              {hud.awayScore}
            </span>
          </div>
        </div>

        {isFullTime && lastPointsEarned > 0 && (
          <div className="mt-2.5 flex items-center justify-center gap-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-200">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>Recompensa de Partido: +{lastPointsEarned} Puntos de Mejora (PM) para tus cartas</span>
          </div>
        )}

        {isFullTime && careerSummary && (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/12 px-3 py-1.5 text-xs font-bold text-emerald-200 tabular-nums">
            <Trophy className="h-3.5 w-3.5 text-amber-300" />
            <span>
              {careerSummary.wonTitle
                ? `¡CAMPEÓN DE LIGA T${careerSummary.season}!`
                : `Carrera T${careerSummary.season} · Jornada ${careerSummary.matchday} · ${careerSummary.userRank}º puesto`}
              {' · '}+€{careerSummary.budgetEarned}k presupuesto
            </span>
          </div>
        )}

        {isFullTime && rankedSummary && (
          <div className="mt-2.5 flex flex-col gap-2 rounded-xl border border-amber-400/40 bg-slate-900/95 p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <RankBadge
                  tierId={rankedSummary.newRank.tier.id}
                  division={rankedSummary.newRank.division}
                  size="sm"
                />
                <div>
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    <Swords className="h-3.5 w-3.5" />
                    <span>
                      {rankedSummary.promoted
                        ? `¡ASCENSO A ${rankedSummary.newRank.fullLabel.toUpperCase()}!`
                        : rankedSummary.demoted
                          ? `Descenso a ${rankedSummary.newRank.fullLabel}`
                          : `Division Rivals · ${rankedSummary.newRank.fullLabel}`}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-300 tabular-nums">
                    Total actual: <strong className="text-white">{rankedSummary.newRank.cups} Copas</strong>
                    {rankedSummary.milestonePmReward > 0 && rankedSummary.unlockedTierName && (
                      <span className="ml-2 font-bold text-emerald-300">
                        · Recompensa {rankedSummary.unlockedTierName}: +{rankedSummary.milestonePmReward} PM
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <span
                className={`font-display text-2xl font-extrabold tabular-nums ${
                  rankedSummary.cupDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {rankedSummary.cupDelta >= 0 ? `+${rankedSummary.cupDelta}` : rankedSummary.cupDelta} Copas
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${rankedSummary.newRank.progressPct}%`,
                  backgroundColor: rankedSummary.newRank.tier.accentColor,
                }}
              />
            </div>
          </div>
        )}

        {/* Full-Time Tab Switcher */}
        {isFullTime && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900 p-1">
            {(
              [
                { id: 'ANALYTICS', label: 'Posesión y Mapa de Tiros (D3)' },
                { id: 'PLAYERS', label: 'Desglose por Jugador (D3)' },
                { id: 'SUMMARY', label: 'Estadísticas y Radar' },
              ] as Array<{ id: FullTimeTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFullTimeTab(tab.id)}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                  fullTimeTab === tab.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {/* Full-Time Content or Pause Summary */}
        {isFullTime && fullTimeTab === 'ANALYTICS' && (
          <div className="mt-4">
            <PostMatchD3Panel hud={hud} mode="ANALYTICS" />
          </div>
        )}

        {isFullTime && fullTimeTab === 'PLAYERS' && (
          <div className="mt-4">
            <PostMatchD3Panel hud={hud} mode="PLAYERS" />
          </div>
        )}

        {(!isFullTime || fullTimeTab === 'SUMMARY') && (
          <div className={`mt-4 grid gap-3 ${isFullTime ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
            {isFullTime && <TeamPerformanceRadar hud={hud} />}

            <div className="space-y-2.5 rounded-lg border border-white/10 bg-slate-900/60 p-4">
              <StatRow
                label="Posesión"
                homeVal={hud.homePossessionPct}
                awayVal={awayPossession}
                suffix="%"
              />
              <StatRow
                label="Tiros a puerta"
                homeVal={hud.homeShotsOnTarget}
                awayVal={hud.awayShotsOnTarget}
              />
              {isFullTime && (
                <>
                  <StatRow label="Tiros totales" homeVal={hud.homeShots} awayVal={hud.awayShots} />
                  <StatRow label="Pases" homeVal={hud.homePasses} awayVal={hud.awayPasses} />
                  <StatRow label="Paradas" homeVal={hud.homeSaves} awayVal={hud.awaySaves} />
                </>
              )}
              <StatRow label="Faltas" homeVal={hud.homeFouls} awayVal={hud.awayFouls} />
              <StatRow
                label="Tarjetas amarillas"
                homeVal={hud.homeYellowCards}
                awayVal={hud.awayYellowCards}
                accent="YELLOW"
              />
              {(isFullTime || hud.homeRedCards > 0 || hud.awayRedCards > 0) && (
                <StatRow
                  label="Tarjetas rojas"
                  homeVal={hud.homeRedCards}
                  awayVal={hud.awayRedCards}
                  accent="RED"
                />
              )}
              {(isFullTime || hud.homeInjuries > 0 || hud.awayInjuries > 0) && (
                <StatRow label="Lesiones" homeVal={hud.homeInjuries} awayVal={hud.awayInjuries} />
              )}
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="mt-5 flex flex-col gap-2.5">
          {isPaused && (
            <>
              <button
                type="button"
                onClick={onResume}
                className="w-full rounded-lg bg-sky-500 px-4 py-2.5 font-display text-lg font-bold tracking-wider text-slate-950 hover:bg-sky-400 transition-colors cursor-pointer"
              >
                REANUDAR
              </button>
              <button
                type="button"
                onClick={onOpenSquad}
                className="w-full rounded-lg border border-sky-400/35 bg-slate-900 px-4 py-2 font-display text-base font-bold tracking-wider text-sky-300 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                PLANTILLA Y CAMBIOS
              </button>
            </>
          )}

          {hud.replays.length > 0 && (
            <button
              type="button"
              onClick={onOpenReplays}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-amber-400/45 bg-amber-500/15 px-4 py-2 font-display text-base font-bold tracking-wider text-amber-200 hover:bg-amber-500/25 transition-colors cursor-pointer"
            >
              <Film className="h-4 w-4" />
              <span>REPETICIONES Y COMPARTIR ({hud.replays.length})</span>
            </button>
          )}

          {(!hud.onlineRoomCode || hud.onlineTeam === 'HOME') &&
            !(isFullTime && careerSummary) &&
            !(isFullTime && rankedSummary) && (
              <button
                type="button"
                onClick={onRestart}
                className={`w-full rounded-lg px-4 py-2.5 font-display text-lg font-bold tracking-wider transition-colors cursor-pointer ${
                  isPaused
                    ? 'border border-white/15 bg-slate-900 text-white hover:bg-slate-800'
                    : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
                }`}
              >
                {hud.onlineRoomCode
                  ? 'REVANCHA ONLINE'
                  : isPaused
                    ? 'REINICIAR PARTIDO'
                    : 'JUGAR DE NUEVO'}
              </button>
            )}

          {isFullTime && rankedSummary && onNextRankedMatch && (
            <button
              type="button"
              onClick={onNextRankedMatch}
              className="w-full rounded-lg bg-emerald-500 px-4 py-2.5 font-display text-lg font-extrabold tracking-wider text-slate-950 hover:bg-emerald-400 transition-colors cursor-pointer"
            >
              SIGUIENTE PARTIDO RANKED
            </button>
          )}

          <button
            type="button"
            onClick={onReturnToTitle}
            className={`w-full rounded-lg px-4 py-2.5 transition-colors cursor-pointer ${
              isFullTime && careerSummary
                ? 'bg-emerald-500 font-display text-lg font-extrabold tracking-wider text-slate-950 hover:bg-emerald-400'
                : 'border border-white/12 bg-transparent text-sm font-medium text-slate-300 hover:bg-slate-900 hover:text-white'
            }`}
          >
            {hud.onlineRoomCode
              ? 'Salir de la Sala Online'
              : isFullTime && careerSummary
                ? 'CONTINUAR EN MODO CARRERA'
                : isFullTime && rankedSummary
                  ? 'VOLVER A DIVISION RIVALS'
                  : 'Volver al Menú'}
          </button>
        </div>
      </div>
    </div>
  );
}
