import { Award, Check, Flame, Lock, Play, RefreshCw, Shield, Trophy } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  RANK_TIERS,
  buildDivisionLeaderboard,
  generateRankedOpponent,
  getRankInfo,
  type RankedOpponent,
  type RankedState,
} from '../game/ranked';
import type { TeamRoster } from '../game/squad';
import { RankBadge } from './RankBadge';

type RankedSubTab = 'LADDER' | 'STANDINGS' | 'HISTORY';

const DIFFICULTY_LABELS: Record<RankedOpponent['difficulty'], string> = {
  FACIL: 'Fácil',
  NORMAL: 'Normal',
  DIFICIL: 'Difícil',
};

interface RankedPanelProps {
  ranked: RankedState;
  homeRoster: TeamRoster;
  onPlayRanked: (opponent: RankedOpponent) => void;
}

export function RankedPanel({ ranked, homeRoster, onPlayRanked }: RankedPanelProps) {
  const [subTab, setSubTab] = useState<RankedSubTab>('LADDER');
  const [rivalSeed, setRivalSeed] = useState(0);

  const rankInfo = useMemo(() => getRankInfo(ranked.cups), [ranked.cups]);
  const opponent = useMemo(
    () => generateRankedOpponent(ranked.cups, homeRoster, rivalSeed),
    [ranked.cups, homeRoster, rivalSeed],
  );
  const leaderboard = useMemo(
    () => buildDivisionLeaderboard(ranked.cups, homeRoster),
    [ranked.cups, homeRoster],
  );
  const totalGames = ranked.wins + ranked.losses;
  const winRate = totalGames > 0 ? Math.round((ranked.wins / totalGames) * 100) : 0;

  return (
    <div className="flex flex-col gap-3">
      {/* Top Rank Banner & Matchmaking Card */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/12 bg-slate-900/90 p-3.5 md:grid-cols-12 md:items-center">
        <div className="flex items-center gap-3.5 md:col-span-7">
          <RankBadge tierId={rankInfo.tier.id} division={rankInfo.division} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <span>Division Rivals · Temp. {ranked.season}</span>
              {ranked.streak >= 2 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <Flame className="h-3 w-3" />
                    Racha {ranked.streak}V
                  </span>
                </>
              )}
            </div>
            <div className="mt-0.5 flex items-baseline gap-2.5">
              <h3 className="font-display text-2xl font-extrabold tracking-wide text-white">
                {rankInfo.fullLabel.toUpperCase()}
              </h3>
              <span className="font-mono text-sm font-bold text-amber-300 tabular-nums">
                {ranked.cups.toLocaleString('es-ES')} Copas
              </span>
            </div>
            <div className="mt-2">
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
                <span>{rankInfo.tier.subtitle}</span>
                {rankInfo.nextGoalCups !== null ? (
                  <span className="font-semibold text-sky-300">
                    +{rankInfo.cupsToNext} para ascender
                  </span>
                ) : (
                  <span className="font-semibold text-amber-300">Cima Global</span>
                )}
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${rankInfo.progressPct}%`,
                    backgroundColor: rankInfo.tier.accentColor,
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Rival Matchmaking Preview & Play CTA */}
        <div className="flex flex-col justify-between gap-2 rounded-lg border border-white/10 bg-slate-950/90 p-3 md:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Rival Emparejado · {DIFFICULTY_LABELS[opponent.difficulty]}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-white">
                <span
                  className="inline-block h-3 w-3 shrink-0 rounded-full border border-white/40"
                  style={{ backgroundColor: opponent.kit.primary }}
                />
                <span className="truncate">{opponent.name}</span>
                <span className="font-mono text-xs text-amber-300 tabular-nums">
                  {opponent.overall} GRL
                </span>
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {opponent.rankLabel} · {opponent.cups} Copas
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRivalSeed((s) => s + 1)}
              title="Buscar otro rival"
              aria-label="Cambiar rival emparejado"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/12 bg-slate-900 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onPlayRanked(opponent)}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2.5 font-display text-lg font-extrabold tracking-wider text-slate-950 shadow-lg transition-colors hover:bg-emerald-400 cursor-pointer"
          >
            <Play className="h-4 w-4 fill-slate-950" />
            <span>JUGAR PARTIDO RANKED</span>
          </button>
        </div>
      </div>

      {/* Season Competitive KPIs */}
      <div className="grid grid-cols-4 gap-2 rounded-lg border border-white/10 bg-slate-900/70 p-2 text-center tabular-nums">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Balance
          </div>
          <div className="font-display text-base font-extrabold text-white">
            {ranked.wins}V - {ranked.losses}D
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            % Victoria
          </div>
          <div className="font-display text-base font-extrabold text-sky-300">{winRate}%</div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Máx. Copas
          </div>
          <div className="font-display text-base font-extrabold text-amber-300">
            {ranked.peakCups}
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Goles
          </div>
          <div className="font-display text-base font-extrabold text-emerald-300">
            {ranked.goalsFor}:{ranked.goalsAgainst}
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
        <button
          type="button"
          onClick={() => setSubTab('LADDER')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'LADDER'
              ? 'bg-sky-500 text-slate-950'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Award className="h-3.5 w-3.5" />
          <span>Ruta de Rangos</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('STANDINGS')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'STANDINGS'
              ? 'bg-sky-500 text-slate-950'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Trophy className="h-3.5 w-3.5" />
          <span>División</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('HISTORY')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'HISTORY'
              ? 'bg-sky-500 text-slate-950'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Shield className="h-3.5 w-3.5" />
          <span>Historial ({ranked.history.length})</span>
        </button>
      </div>

      {/* Sub-tab Content */}
      {subTab === 'LADDER' && (
        <div className="grid max-h-[225px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
          {RANK_TIERS.map((tier) => {
            const isCurrent = rankInfo.tier.id === tier.id;
            const isReached = ranked.cups >= tier.minCups;
            const claimed = ranked.claimedTierRewards.includes(tier.id);
            return (
              <div
                key={tier.id}
                className={`flex items-center gap-3 rounded-lg border p-2.5 transition-colors ${
                  isCurrent
                    ? 'border-amber-400/55 bg-slate-900'
                    : isReached
                      ? 'border-emerald-400/30 bg-slate-900/75'
                      : 'border-white/10 bg-slate-950/75 opacity-80'
                }`}
              >
                <RankBadge
                  tierId={tier.id}
                  division={isCurrent ? rankInfo.division : tier.hasDivisions ? 'I' : 'ÉLITE'}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-display text-sm font-extrabold tracking-wide text-white">
                      {tier.name.toUpperCase()}
                    </span>
                    {claimed ? (
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {tier.maxCups !== null ? `${tier.minCups}–${tier.maxCups} Copas` : `${tier.minCups}+ Copas`}
                  </div>
                  <div className="mt-0.5 text-[11px] font-semibold tabular-nums">
                    {tier.rewardPm > 0 ? (
                      <span className={claimed ? 'text-emerald-400' : 'text-amber-300'}>
                        {claimed ? `Recompensa +${tier.rewardPm} PM` : `Ascenso: +${tier.rewardPm} PM`}
                      </span>
                    ) : (
                      <span className="text-slate-400">Rango inicial</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'STANDINGS' && (
        <div className="max-h-[225px] overflow-y-auto rounded-lg border border-white/10 bg-slate-900/75">
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-white/10 bg-slate-950/75 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-2 py-2">Club</th>
                <th className="px-2 py-2">Rango</th>
                <th className="px-2 py-2 text-center">GRL</th>
                <th className="px-3 py-2 text-right">Copas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {leaderboard.map((entry, idx) => (
                <tr
                  key={entry.id}
                  className={entry.isUser ? 'bg-sky-500/15 font-bold text-white' : 'text-slate-300'}
                >
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-400">{idx + 1}</td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
                        style={{ backgroundColor: entry.kit.primary }}
                      />
                      <span className="truncate">{entry.name}</span>
                    </div>
                  </td>
                  <td className="px-2 py-2 text-[11px] text-slate-300">{entry.rankLabel}</td>
                  <td className="px-2 py-2 text-center font-mono text-amber-300">{entry.overall}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-white">
                    {entry.cups}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'HISTORY' && (
        <div className="max-h-[225px] space-y-1.5 overflow-y-auto pr-1">
          {ranked.history.length === 0 ? (
            <div className="rounded-lg border border-white/10 bg-slate-900/60 p-5 text-center text-xs text-slate-400">
              Aún no has disputado partidos en Division Rivals esta temporada. Pulsa{' '}
              <strong className="text-emerald-300">Jugar Partido Ranked</strong> para empezar a sumar copas.
            </div>
          ) : (
            ranked.history.map((item) => {
              const won = item.userGoals > item.rivalGoals;
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-white/10 bg-slate-900/80 px-3 py-2 text-xs tabular-nums"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-white truncate">
                      vs {item.rivalName}{' '}
                      <span className="font-mono text-[11px] text-slate-400">
                        ({item.rivalOverall} GRL)
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {item.rankLabelAfter} · {item.cupsAfter} Copas
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono text-sm font-extrabold text-white">
                      {item.userGoals} - {item.rivalGoals}
                    </span>
                    <span
                      className={`min-w-[46px] text-right font-mono font-bold ${
                        won ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {item.cupDelta >= 0 ? `+${item.cupDelta}` : item.cupDelta}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
