import {
  Calendar,
  Coins,
  Crown,
  FastForward,
  Play,
  RotateCcw,
  Shield,
  Trophy,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  USER_CLUB_ID,
  buildCareerClubs,
  computeCareerStandings,
  getNextUserFixture,
  type CareerClub,
  type CareerFixture,
  type CareerState,
} from '../game/career';
import type { TeamRoster } from '../game/squad';

type CareerSubTab = 'TABLE' | 'FIXTURES' | 'CLUB';

const DIFFICULTY_LABELS: Record<CareerClub['difficulty'], string> = {
  FACIL: 'Fácil',
  NORMAL: 'Normal',
  DIFICIL: 'Difícil',
};

interface CareerPanelProps {
  career: CareerState;
  homeRoster: TeamRoster;
  onPlayMatchday: (fixture: CareerFixture, rivalClub: CareerClub) => void;
  onSimulateMatchday: (fixture: CareerFixture, rivalClub: CareerClub) => string | null;
  onNextSeason: () => void;
  onOpenSquad: () => void;
  onBuyPmTraining: () => string | null;
  onBuySquadBoost: () => string | null;
  onBuyAcademyPackage: () => string | null;
  onResetCareer: () => void;
}

export function CareerPanel({
  career,
  homeRoster,
  onPlayMatchday,
  onSimulateMatchday,
  onNextSeason,
  onOpenSquad,
  onBuyPmTraining,
  onBuySquadBoost,
  onBuyAcademyPackage,
  onResetCareer,
}: CareerPanelProps) {
  const [subTab, setSubTab] = useState<CareerSubTab>('TABLE');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const clubs = useMemo(
    () => buildCareerClubs(homeRoster, career.season),
    [homeRoster, career.season],
  );
  const clubMap = useMemo(() => new Map(clubs.map((c) => [c.id, c])), [clubs]);
  const standings = useMemo(() => computeCareerStandings(career, clubs), [career, clubs]);
  const nextFixture = useMemo(() => getNextUserFixture(career), [career]);
  const userStandingIndex = standings.findIndex((r) => r.isUser);
  const userRank = userStandingIndex >= 0 ? userStandingIndex + 1 : 1;
  const userClub = clubMap.get(USER_CLUB_ID)!;

  const rivalClub = useMemo(() => {
    if (!nextFixture) return null;
    const rivalId =
      nextFixture.homeClubId === USER_CLUB_ID
        ? nextFixture.awayClubId
        : nextFixture.homeClubId;
    return clubMap.get(rivalId) ?? null;
  }, [nextFixture, clubMap]);

  const userIsHome = nextFixture ? nextFixture.homeClubId === USER_CLUB_ID : true;
  const isChampion = !nextFixture && userRank === 1;
  const currentPm = homeRoster.upgradePoints ?? 450;

  const showNotice = (msg: string | null) => {
    if (!msg) return;
    setActionNotice(msg);
    window.setTimeout(() => setActionNotice(null), 3500);
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Season & Club Summary Metrics */}
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-white/10 bg-slate-900/80 p-2.5 text-center tabular-nums sm:grid-cols-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Temporada
          </div>
          <div className="font-display text-base font-extrabold text-white">
            T{career.season} · J{Math.min(5, career.currentMatchday)}/5
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Posición
          </div>
          <div className="font-display text-base font-extrabold text-sky-300">
            {userRank}º Liga
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Presupuesto
          </div>
          <div className="font-display text-base font-extrabold text-emerald-300">
            €{career.budget}k
          </div>
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Títulos
          </div>
          <div className="flex items-center justify-center gap-1 font-display text-base font-extrabold text-amber-300">
            <Trophy className="h-3.5 w-3.5" />
            <span>{career.trophies}</span>
          </div>
        </div>
      </div>

      {actionNotice && (
        <div className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200">
          {actionNotice}
        </div>
      )}

      {/* Next Match Card or End-of-Season Trophy Card */}
      {nextFixture && rivalClub ? (
        <div className="flex flex-col justify-between gap-3 rounded-lg border border-sky-400/30 bg-slate-900/95 p-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold text-sky-300 tabular-nums">
              Jornada {nextFixture.matchday} de 5 · {userIsHome ? 'En casa' : 'Visitante'} · IA{' '}
              {DIFFICULTY_LABELS[rivalClub.difficulty]}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-white">
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block h-3 w-3 rounded-full border border-white/40"
                  style={{ backgroundColor: userClub.kit.primary }}
                />
                <span>{userClub.name}</span>
                <span className="text-xs font-mono text-slate-400">({userClub.overall})</span>
              </span>
              <span className="text-xs text-slate-500">vs</span>
              <span className="flex items-center gap-1.5">
                <span
                  className="inline-block h-3 w-3 rounded-full border border-white/40"
                  style={{ backgroundColor: rivalClub.kit.primary }}
                />
                <span>{rivalClub.name}</span>
                <span className="text-xs font-mono text-slate-400">({rivalClub.overall})</span>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => showNotice(onSimulateMatchday(nextFixture, rivalClub))}
              title="Simular esta jornada rápidamente"
              className="flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition-colors hover:bg-slate-700 hover:text-white whitespace-nowrap cursor-pointer"
            >
              <FastForward className="h-3.5 w-3.5 text-sky-300" />
              <span>Simular</span>
            </button>
            <button
              type="button"
              onClick={() => onPlayMatchday(nextFixture, rivalClub)}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 font-display text-base font-extrabold tracking-wider text-slate-950 shadow-md transition-colors hover:bg-emerald-400 whitespace-nowrap cursor-pointer"
            >
              <Play className="h-4 w-4 fill-slate-950" />
              <span>JUGAR JORNADA {nextFixture.matchday}</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`flex flex-col justify-between gap-3 rounded-lg border p-3 sm:flex-row sm:items-center ${
            isChampion
              ? 'border-amber-400/45 bg-amber-500/10'
              : 'border-white/15 bg-slate-900/95'
          }`}
        >
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Crown className="h-4 w-4" />
              <span>
                {isChampion
                  ? `¡CAMPEÓN DE LA TEMPORADA ${career.season}!`
                  : `Temporada ${career.season} completada · ${userRank}º puesto`}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-300">
              {isChampion
                ? 'Levantaste el trofeo de liga. Tus cartas y presupuesto pasan a la siguiente temporada.'
                : 'Avanza a la siguiente temporada para luchar por el campeonato con tu plantilla.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onNextSeason}
            className="shrink-0 rounded-lg bg-amber-400 px-4 py-2 font-display text-sm font-extrabold tracking-wider text-slate-950 transition-colors hover:bg-amber-300 whitespace-nowrap cursor-pointer"
          >
            TEMPORADA {career.season + 1}
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
        <button
          type="button"
          onClick={() => setSubTab('TABLE')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'TABLE'
              ? 'bg-sky-500 text-slate-950'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Trophy className="h-3.5 w-3.5" />
          <span>Clasificación</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('FIXTURES')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'FIXTURES'
              ? 'bg-sky-500 text-slate-950'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Calendar className="h-3.5 w-3.5" />
          <span>Calendario</span>
        </button>
        <button
          type="button"
          onClick={() => setSubTab('CLUB')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            subTab === 'CLUB'
              ? 'bg-sky-500 text-slate-950'
              : 'text-slate-300 hover:bg-slate-800 hover:text-white'
          }`}
        >
          <Coins className="h-3.5 w-3.5" />
          <span>Entrenamiento</span>
        </button>
      </div>

      {/* Sub-tab Content */}
      {subTab === 'TABLE' && (
        <div className="overflow-x-auto rounded-lg border border-white/10 bg-slate-900/70">
          <table className="w-full min-w-[340px] text-left text-xs tabular-nums">
            <thead className="border-b border-white/10 bg-slate-950/70 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-2.5 py-2">#</th>
                <th className="px-2 py-2">Club</th>
                <th className="px-1.5 py-2 text-center">PJ</th>
                <th className="px-1.5 py-2 text-center">G</th>
                <th className="px-1.5 py-2 text-center">E</th>
                <th className="px-1.5 py-2 text-center">P</th>
                <th className="px-1.5 py-2 text-center">DG</th>
                <th className="px-2.5 py-2 text-right">PTS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {standings.map((row, idx) => (
                <tr
                  key={row.clubId}
                  className={
                    row.isUser
                      ? 'bg-sky-500/15 font-semibold text-white'
                      : 'text-slate-300 hover:bg-slate-800/40'
                  }
                >
                  <td className="px-2.5 py-2 font-mono text-[11px]">
                    <span className={idx === 0 ? 'font-bold text-amber-300' : 'text-slate-400'}>
                      {idx + 1}
                    </span>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full border border-white/40"
                        style={{ backgroundColor: row.kit.primary }}
                      />
                      <span className="truncate">{row.name}</span>
                    </div>
                  </td>
                  <td className="px-1.5 py-2 text-center">{row.played}</td>
                  <td className="px-1.5 py-2 text-center">{row.won}</td>
                  <td className="px-1.5 py-2 text-center">{row.drawn}</td>
                  <td className="px-1.5 py-2 text-center">{row.lost}</td>
                  <td className="px-1.5 py-2 text-center">
                    {row.gd > 0 ? `+${row.gd}` : row.gd}
                  </td>
                  <td className="px-2.5 py-2 text-right font-mono font-bold text-white">
                    {row.points}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'FIXTURES' && (
        <div className="max-h-[218px] space-y-2 overflow-y-auto pr-1">
          {[1, 2, 3, 4, 5].map((md) => {
            const list = career.fixtures.filter((f) => f.matchday === md);
            return (
              <div
                key={md}
                className="rounded-lg border border-white/10 bg-slate-900/70 p-2.5"
              >
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  <span>Jornada {md}</span>
                  <span>
                    {md < career.currentMatchday || career.currentMatchday > 5
                      ? 'Completada'
                      : md === career.currentMatchday
                        ? 'En curso'
                        : 'Programada'}
                  </span>
                </div>
                <div className="space-y-1">
                  {list.map((fx) => {
                    const home = clubMap.get(fx.homeClubId);
                    const away = clubMap.get(fx.awayClubId);
                    const involvesUser =
                      fx.homeClubId === USER_CLUB_ID || fx.awayClubId === USER_CLUB_ID;
                    return (
                      <div
                        key={fx.id}
                        className={`flex items-center justify-between rounded px-2 py-1 text-xs ${
                          involvesUser
                            ? 'bg-sky-500/12 font-semibold text-white'
                            : 'text-slate-300'
                        }`}
                      >
                        <span className="flex-1 truncate text-right">{home?.name}</span>
                        <span className="mx-2.5 min-w-[44px] text-center font-mono font-bold tabular-nums text-amber-300">
                          {fx.played ? `${fx.homeGoals} - ${fx.awayGoals}` : 'vs'}
                        </span>
                        <span className="flex-1 truncate text-left">{away?.name}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {subTab === 'CLUB' && (
        <div className="max-h-[260px] space-y-2.5 overflow-y-auto pr-1">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/60 px-3 py-2 text-xs">
            <span className="text-slate-300 tabular-nums">
              Puntos de mejora disponibles:{' '}
              <strong className="text-amber-300">{currentPm} PM</strong>
            </span>
            <button
              type="button"
              onClick={onOpenSquad}
              className="flex items-center gap-1.5 rounded-md border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-200 transition-colors hover:bg-sky-500/25 cursor-pointer"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Editar Club, Cartas y Kits</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="flex flex-col justify-between rounded-lg border border-white/10 bg-slate-900/80 p-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <TrendingUp className="h-3.5 w-3.5 text-sky-400" />
                  <span>Sesión Táctica</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Convierte presupuesto en +130 PM para mejorar tus cartas.
                </p>
              </div>
              <button
                type="button"
                disabled={career.budget < 100}
                onClick={() => showNotice(onBuyPmTraining())}
                className="mt-2.5 w-full rounded-md bg-sky-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 cursor-pointer tabular-nums"
              >
                Invertir €100k
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-white/10 bg-slate-900/80 p-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Shield className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Campus Élite</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Sube +1 nivel (+2 MED) al jugador con menor media de tu plantilla.
                </p>
              </div>
              <button
                type="button"
                disabled={career.budget < 170}
                onClick={() => showNotice(onBuySquadBoost())}
                className="mt-2.5 w-full rounded-md bg-emerald-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 cursor-pointer tabular-nums"
              >
                Invertir €170k
              </button>
            </div>

            <div className="flex flex-col justify-between rounded-lg border border-white/10 bg-slate-900/80 p-3">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Crown className="h-3.5 w-3.5 text-amber-300" />
                  <span>Cantera Pro</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Sube +1 nivel a un jugador y suma +80 PM extra al club.
                </p>
              </div>
              <button
                type="button"
                disabled={career.budget < 240}
                onClick={() => showNotice(onBuyAcademyPackage())}
                className="mt-2.5 w-full rounded-md bg-amber-400 px-2.5 py-1.5 text-xs font-bold text-slate-950 transition-colors hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 cursor-pointer tabular-nums"
              >
                Invertir €240k
              </button>
            </div>
          </div>

          {career.history.length > 0 && (
            <div className="rounded-lg border border-white/10 bg-slate-900/60 p-2.5">
              <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Historial de Temporadas
              </div>
              <div className="space-y-1 text-xs tabular-nums">
                {career.history
                  .slice()
                  .reverse()
                  .map((h) => (
                    <div
                      key={h.season}
                      className="flex items-center justify-between rounded bg-slate-950/60 px-2 py-1 text-slate-300"
                    >
                      <span>
                        Temporada {h.season} · Campeón:{' '}
                        <strong className="text-amber-300">{h.championName}</strong>
                      </span>
                      <span className="font-mono text-sky-300">
                        {h.userRank}º ({h.userPoints} pts)
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-xs text-slate-300 tabular-nums">
            <span>
              Balance: {career.careerWins}G · {career.careerDraws}E · {career.careerLosses}P
              {' · '}Goles {career.careerGoalsFor}:{career.careerGoalsAgainst}
            </span>
            {!confirmReset ? (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex items-center gap-1 text-xs font-semibold text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reiniciar Carrera</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-rose-300">¿Reiniciar a Temporada 1?</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetCareer();
                    setConfirmReset(false);
                  }}
                  className="rounded bg-rose-500 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-rose-400 cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded border border-white/15 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
