import * as d3 from 'd3';
import { useMemo, useState } from 'react';
import { PITCH_HALF_L, PITCH_HALF_W } from '../game/constants';
import type { HudSnapshot, PlayerMatchStats, ShotRecord, TeamId } from '../game/types';

interface PostMatchD3PanelProps {
  hud: HudSnapshot;
  mode: 'ANALYTICS' | 'PLAYERS';
}

const ROLE_LABELS: Record<PlayerMatchStats['role'], string> = {
  GK: 'POR',
  DEF: 'DEF',
  MID_L: 'MED',
  MID_R: 'MED',
  FWD: 'DEL',
};

function PossessionChartsD3({ hud }: { hud: HudSnapshot }) {
  const homePct = Math.max(0, Math.min(100, hud.homePossessionPct));
  const awayPct = 100 - homePct;

  // 1. D3 Donut Chart
  const donutSize = 168;
  const donutR = 64;
  const donutInner = 42;
  const donutSlices = useMemo(() => {
    const pie = d3
      .pie<{ team: TeamId; value: number }>()
      .value((d) => d.value)
      .sort(null);
    const arcGen = d3
      .arc<d3.PieArcDatum<{ team: TeamId; value: number }>>()
      .innerRadius(donutInner)
      .outerRadius(donutR)
      .padAngle(0.03)
      .cornerRadius(4);

    return pie([
      { team: 'HOME', value: Math.max(1, homePct) },
      { team: 'AWAY', value: Math.max(1, awayPct) },
    ]).map((slice) => ({
      team: slice.data.team,
      path: arcGen(slice) || '',
      value: slice.data.team === 'HOME' ? homePct : awayPct,
    }));
  }, [homePct, awayPct]);

  // 2. D3 Timeline Area + Line Chart
  const timelineW = 360;
  const timelineH = 152;
  const margin = { top: 14, right: 16, bottom: 26, left: 32 };

  const timelineData = useMemo(() => {
    const raw =
      hud.possessionTimeline.length >= 2
        ? hud.possessionTimeline
        : [
            { second: 0, label: '0:00', homePct: 50 },
            { second: Math.max(10, hud.durationSeconds), label: 'Final', homePct },
          ];
    const maxSec = Math.max(10, raw[raw.length - 1].second);
    const xScale = d3
      .scaleLinear()
      .domain([0, maxSec])
      .range([margin.left, timelineW - margin.right]);
    const yScale = d3
      .scaleLinear()
      .domain([0, 100])
      .range([timelineH - margin.bottom, margin.top]);

    const areaGen = d3
      .area<typeof raw[number]>()
      .x((d) => xScale(d.second))
      .y0(yScale(50))
      .y1((d) => yScale(d.homePct))
      .curve(d3.curveMonotoneX);

    const lineGen = d3
      .line<typeof raw[number]>()
      .x((d) => xScale(d.second))
      .y((d) => yScale(d.homePct))
      .curve(d3.curveMonotoneX);

    const ticks = xScale.ticks(4).map((t) => ({
      x: xScale(t),
      label: `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`,
    }));

    return {
      points: raw.map((d) => ({
        x: xScale(d.second),
        y: yScale(d.homePct),
        label: d.label,
        homePct: d.homePct,
      })),
      areaPath: areaGen(raw) || '',
      linePath: lineGen(raw) || '',
      midY: yScale(50),
      y25: yScale(25),
      y75: yScale(75),
      ticks,
    };
  }, [hud.possessionTimeline, hud.durationSeconds, homePct]);

  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
      {/* Donut */}
      <div className="flex flex-col items-center justify-center rounded-lg border border-white/10 bg-slate-900/75 p-3 md:col-span-5">
        <div className="mb-1 text-[11px] font-bold tracking-wider text-slate-300 uppercase">
          Cuota de Posesión (D3)
        </div>
        <svg viewBox={`0 0 ${donutSize} ${donutSize}`} className="h-36 w-36" role="img" aria-label="Gráfica circular de posesión">
          <g transform={`translate(${donutSize / 2}, ${donutSize / 2})`}>
            {donutSlices.map((s) => (
              <path
                key={s.team}
                d={s.path}
                fill={s.team === 'HOME' ? '#38bdf8' : '#f43f5e'}
              />
            ))}
            <text
              y="-3"
              textAnchor="middle"
              fill="#f8fafc"
              fontSize="18"
              fontWeight="800"
              fontFamily="'Barlow Condensed', sans-serif"
            >
              {homePct}% / {awayPct}%
            </text>
            <text y="13" textAnchor="middle" fill="#94a3b8" fontSize="9" fontWeight="600">
              AZUL vs ROJO
            </text>
          </g>
        </svg>
        <div className="mt-1 flex items-center gap-4 text-[11px] font-semibold">
          <span className="flex items-center gap-1.5 text-sky-300">
            <span className="h-2.5 w-2.5 rounded-xs bg-sky-400" />
            {hud.homeRoster.teamName} ({homePct}%)
          </span>
          <span className="flex items-center gap-1.5 text-rose-300">
            <span className="h-2.5 w-2.5 rounded-xs bg-rose-500" />
            {hud.awayRoster.teamName} ({awayPct}%)
          </span>
        </div>
      </div>

      {/* Timeline */}
      <div className="flex flex-col justify-between rounded-lg border border-white/10 bg-slate-900/75 p-3 md:col-span-7">
        <div className="mb-1 flex items-center justify-between">
          <span className="text-[11px] font-bold tracking-wider text-slate-300 uppercase">
            Evolución de Posesión en el Partido (D3)
          </span>
          <span className="text-[10px] text-slate-400">Línea central = 50%</span>
        </div>
        <svg
          viewBox={`0 0 ${timelineW} ${timelineH}`}
          className="h-36 w-full"
          role="img"
          aria-label="Línea temporal de posesión"
        >
          <defs>
            <linearGradient id="possGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.25" />
            </linearGradient>
          </defs>
          <line
            x1={margin.left}
            x2={timelineW - margin.right}
            y1={timelineData.y75}
            y2={timelineData.y75}
            stroke="rgba(148,163,184,0.14)"
            strokeDasharray="2 3"
          />
          <line
            x1={margin.left}
            x2={timelineW - margin.right}
            y1={timelineData.midY}
            y2={timelineData.midY}
            stroke="rgba(226,232,240,0.35)"
            strokeDasharray="4 3"
          />
          <line
            x1={margin.left}
            x2={timelineW - margin.right}
            y1={timelineData.y25}
            y2={timelineData.y25}
            stroke="rgba(148,163,184,0.14)"
            strokeDasharray="2 3"
          />

          <text x={4} y={timelineData.y75 + 3} fill="#94a3b8" fontSize="9">
            75%
          </text>
          <text x={4} y={timelineData.midY + 3} fill="#cbd5e1" fontSize="9" fontWeight="700">
            50%
          </text>
          <text x={4} y={timelineData.y25 + 3} fill="#94a3b8" fontSize="9">
            25%
          </text>

          <path d={timelineData.areaPath} fill="url(#possGrad)" />
          <path d={timelineData.linePath} fill="none" stroke="#38bdf8" strokeWidth="2.2" />

          {timelineData.points.map((pt, idx) => (
            <circle
              key={`${pt.label}_${idx}`}
              cx={pt.x}
              cy={pt.y}
              r={2.8}
              fill={pt.homePct >= 50 ? '#38bdf8' : '#fb7185'}
              stroke="#0f172a"
              strokeWidth="1"
            />
          ))}

          {timelineData.ticks.map((t, i) => (
            <text
              key={`${t.label}_${i}`}
              x={t.x}
              y={timelineH - 6}
              textAnchor="middle"
              fill="#94a3b8"
              fontSize="9"
            >
              {t.label}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}

function ShotHeatmapD3({ hud }: { hud: HudSnapshot }) {
  const [teamFilter, setTeamFilter] = useState<'ALL' | TeamId>('ALL');
  const [selectedShot, setSelectedShot] = useState<ShotRecord | null>(null);

  const pitchW = 460;
  const pitchH = 246;
  const pad = 16;

  const filteredShots = useMemo(
    () =>
      teamFilter === 'ALL' ? hud.shotMap : hud.shotMap.filter((s) => s.team === teamFilter),
    [hud.shotMap, teamFilter],
  );

  const { xScale, zScale, heatCells, colorScale } = useMemo(() => {
    const xs = d3
      .scaleLinear()
      .domain([-PITCH_HALF_L, PITCH_HALF_L])
      .range([pad, pitchW - pad]);
    const zs = d3
      .scaleLinear()
      .domain([-PITCH_HALF_W, PITCH_HALF_W])
      .range([pad, pitchH - pad]);

    // 14x9 smoothed spatial density grid using Gaussian kernel over shot locations
    const cols = 14;
    const rows = 9;
    const cellW = (pitchW - pad * 2) / cols;
    const cellH = (pitchH - pad * 2) / rows;
    const cells: Array<{ x: number; y: number; w: number; h: number; density: number }> = [];
    let maxD = 0.001;

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const cxWorld = -PITCH_HALF_L + ((c + 0.5) / cols) * (PITCH_HALF_L * 2);
        const czWorld = -PITCH_HALF_W + ((r + 0.5) / rows) * (PITCH_HALF_W * 2);
        let sum = 0;
        for (let k = 0; k < filteredShots.length; k++) {
          const s = filteredShots[k];
          const dx = s.x - cxWorld;
          const dz = s.z - czWorld;
          const distSq = dx * dx + dz * dz;
          const weight = s.isGoal ? 1.8 : s.onTarget ? 1.25 : 0.9;
          sum += weight * Math.exp(-distSq / 42);
        }
        if (sum > maxD) maxD = sum;
        cells.push({
          x: pad + c * cellW,
          y: pad + r * cellH,
          w: cellW + 0.5,
          h: cellH + 0.5,
          density: sum,
        });
      }
    }

    const cs = d3.scaleSequential(d3.interpolateYlOrRd).domain([0, maxD]);
    return { xScale: xs, zScale: zs, heatCells: cells, colorScale: cs };
  }, [filteredShots]);

  return (
    <div className="rounded-lg border border-white/10 bg-slate-900/75 p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold tracking-wider text-slate-300 uppercase">
            Mapa de Calor y Precisión de Tiros (D3)
          </div>
          <div className="text-[11px] text-slate-400">
            {filteredShots.length} disparos registrados · Pasa o haz clic en un punto para inspeccionar
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-md border border-white/10 bg-slate-950 p-0.5 text-[11px] font-semibold">
          {(['ALL', 'HOME', 'AWAY'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => {
                setTeamFilter(f);
                setSelectedShot(null);
              }}
              className={`rounded px-2 py-1 transition-colors cursor-pointer ${
                teamFilter === f
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {f === 'ALL'
                ? 'Todos'
                : f === 'HOME'
                  ? hud.homeRoster.teamName
                  : hud.awayRoster.teamName}
            </button>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${pitchW} ${pitchH}`}
        className="w-full rounded-lg border border-emerald-500/20 bg-emerald-950/60"
        role="img"
        aria-label="Mapa de calor de tiros en el campo"
      >
        {/* Turf Stripes */}
        <rect x={pad} y={pad} width={pitchW - pad * 2} height={pitchH - pad * 2} fill="#144528" />
        {/* D3 Heatmap Overlay */}
        {filteredShots.length > 0 &&
          heatCells.map((cell, idx) =>
            cell.density > 0.08 ? (
              <rect
                key={idx}
                x={cell.x}
                y={cell.y}
                width={cell.w}
                height={cell.h}
                fill={colorScale(cell.density)}
                opacity={Math.min(0.68, cell.density * 0.42)}
              />
            ) : null,
          )}

        {/* Pitch Lines */}
        <rect
          x={pad}
          y={pad}
          width={pitchW - pad * 2}
          height={pitchH - pad * 2}
          fill="none"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="1.5"
        />
        <line
          x1={pitchW / 2}
          y1={pad}
          x2={pitchW / 2}
          y2={pitchH - pad}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1.2"
        />
        <circle
          cx={pitchW / 2}
          cy={pitchH / 2}
          r={28}
          fill="none"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1.2"
        />
        {/* Penalty Boxes */}
        <rect
          x={pad}
          y={pitchH / 2 - 48}
          width={64}
          height={96}
          fill="none"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1.2"
        />
        <rect
          x={pitchW - pad - 64}
          y={pitchH / 2 - 48}
          width={64}
          height={96}
          fill="none"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="1.2"
        />
        {/* Goals */}
        <rect x={pad - 5} y={pitchH / 2 - 22} width={5} height={44} fill="#38bdf8" opacity="0.7" />
        <rect x={pitchW - pad} y={pitchH / 2 - 22} width={5} height={44} fill="#f43f5e" opacity="0.7" />

        {/* Individual Shots */}
        {filteredShots.map((shot, idx) => {
          const sx = xScale(shot.x);
          const sy = zScale(shot.z);
          const isHome = shot.team === 'HOME';
          const fill = shot.isGoal ? '#facc15' : isHome ? '#38bdf8' : '#fb7185';
          const radius = shot.isGoal ? 6.2 : shot.onTarget ? 4.6 : 3.6;
          return (
            <circle
              key={`${shot.playerId}_${idx}`}
              cx={sx}
              cy={sy}
              r={radius}
              fill={fill}
              stroke="#0f172a"
              strokeWidth={shot.isGoal ? 1.8 : 1.2}
              opacity={shot.onTarget || shot.isGoal ? 0.95 : 0.68}
              className="cursor-pointer"
              onMouseEnter={() => setSelectedShot(shot)}
              onClick={() => setSelectedShot(shot)}
            />
          );
        })}
      </svg>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-3 text-slate-300">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
            Gol
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-400" />
            Tiro Azul
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
            Tiro Rojo
          </span>
        </div>

        <span className="font-medium text-sky-300">
          {selectedShot
            ? `#${selectedShot.playerNumber} ${selectedShot.playerName} (${selectedShot.matchSecond}s) · ${
                selectedShot.isGoal ? 'GOL' : selectedShot.onTarget ? 'A puerta' : 'Desviado'
              }`
            : filteredShots.length === 0
              ? 'No hubo disparos en este filtro'
              : 'Selecciona un disparo para ver el detalle'}
        </span>
      </div>
    </div>
  );
}

function PlayerStatsBreakdownD3({ hud }: { hud: HudSnapshot }) {
  const [teamFilter, setTeamFilter] = useState<'ALL' | TeamId>('ALL');

  const sortedPlayers = useMemo(() => {
    const base =
      teamFilter === 'ALL'
        ? hud.playerStats
        : hud.playerStats.filter((p) => p.team === teamFilter);
    return [...base].sort(
      (a, b) => d3.descending(a.rating, b.rating) || d3.descending(a.goals, b.goals),
    );
  }, [hud.playerStats, teamFilter]);

  const mvp = sortedPlayers[0];

  // D3 Horizontal Rating Bars
  const chartW = 460;
  const rowH = 22;
  const chartH = Math.max(80, sortedPlayers.length * rowH + 14);
  const leftPad = 112;
  const rightPad = 36;

  const { yBand, xScale } = useMemo(() => {
    const yb = d3
      .scaleBand()
      .domain(sortedPlayers.map((p) => p.id))
      .range([8, chartH - 8])
      .padding(0.24);
    const xs = d3
      .scaleLinear()
      .domain([0, 10])
      .range([leftPad, chartW - rightPad]);
    return { yBand: yb, xScale: xs };
  }, [sortedPlayers, chartH]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold tracking-wider text-slate-300 uppercase">
            Valoración y Rendimiento Individual (D3)
          </span>
          {mvp && (
            <span className="rounded bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
              MVP: #{mvp.number} {mvp.name} ({mvp.rating.toFixed(1)})
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 rounded-md border border-white/10 bg-slate-900 p-0.5 text-[11px] font-semibold">
          {(['ALL', 'HOME', 'AWAY'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setTeamFilter(f)}
              className={`rounded px-2 py-1 transition-colors cursor-pointer ${
                teamFilter === f
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              {f === 'ALL'
                ? 'Todos'
                : f === 'HOME'
                  ? hud.homeRoster.teamName
                  : hud.awayRoster.teamName}
            </button>
          ))}
        </div>
      </div>

      {/* D3 Horizontal Bar Chart */}
      <div className="rounded-lg border border-white/10 bg-slate-900/75 p-2.5">
        <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full" role="img" aria-label="Gráfica de valoración por jugador">
          {sortedPlayers.map((p) => {
            const y = yBand(p.id) ?? 0;
            const h = yBand.bandwidth();
            const w = Math.max(4, xScale(p.rating) - leftPad);
            return (
              <g key={p.id}>
                <text
                  x={leftPad - 8}
                  y={y + h * 0.72}
                  textAnchor="end"
                  fill="#e2e8f0"
                  fontSize="10"
                  fontWeight="600"
                >
                  #{p.number} {p.name}
                </text>
                <rect
                  x={leftPad}
                  y={y}
                  width={chartW - leftPad - rightPad}
                  height={h}
                  rx={3}
                  fill="rgba(30,41,59,0.85)"
                />
                <rect
                  x={leftPad}
                  y={y}
                  width={w}
                  height={h}
                  rx={3}
                  fill={p.team === 'HOME' ? '#38bdf8' : '#f43f5e'}
                />
                <text
                  x={leftPad + w + 6}
                  y={y + h * 0.72}
                  fill="#f8fafc"
                  fontSize="10"
                  fontWeight="700"
                >
                  {p.rating.toFixed(1)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Detailed Per-Player Statistical Table */}
      <div className="overflow-x-auto rounded-lg border border-white/10 bg-slate-900/75">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-white/10 bg-slate-950/60 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-2.5 py-2">Jugador</th>
              <th className="px-1.5 py-2 text-center">Pos</th>
              <th className="px-1.5 py-2 text-center">G</th>
              <th className="px-1.5 py-2 text-center">A</th>
              <th className="px-1.5 py-2 text-center">Tiros</th>
              <th className="px-1.5 py-2 text-center">Pases</th>
              <th className="px-1.5 py-2 text-center">Entr.</th>
              <th className="px-1.5 py-2 text-center">Par.</th>
              <th className="px-1.5 py-2 text-center">Faltas</th>
              <th className="px-2 py-2 text-right">Nota</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {sortedPlayers.map((p) => (
              <tr key={p.id} className="hover:bg-slate-800/40">
                <td className="px-2.5 py-1.5 font-semibold text-slate-100 whitespace-nowrap">
                  <span
                    className={`mr-1.5 inline-block h-2 w-2 rounded-full ${
                      p.team === 'HOME' ? 'bg-sky-400' : 'bg-rose-400'
                    }`}
                  />
                  #{p.number} {p.name}
                  {p.yellowCards === 1 && (
                    <span className="ml-1.5 inline-block h-2.5 w-1.5 rounded-[1px] bg-amber-400 align-middle" />
                  )}
                  {p.sentOff && (
                    <span className="ml-1.5 inline-block h-2.5 w-1.5 rounded-[1px] bg-rose-500 align-middle" />
                  )}
                </td>
                <td className="px-1.5 py-1.5 text-center font-mono text-[10px] text-slate-400">
                  {ROLE_LABELS[p.role]}
                </td>
                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums font-bold text-amber-300">
                  {p.goals}
                </td>
                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums text-emerald-300">
                  {p.assists}
                </td>
                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums text-slate-200">
                  {p.shots} ({p.shotsOnTarget})
                </td>
                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums text-slate-200">
                  {p.passes}
                </td>
                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums text-slate-200">
                  {p.tackles}
                </td>
                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums text-sky-300">
                  {p.saves}
                </td>
                <td className="px-1.5 py-1.5 text-center font-mono tabular-nums text-slate-300">
                  {p.fouls}
                </td>
                <td className="px-2 py-1.5 text-right font-mono tabular-nums font-bold text-white">
                  {p.rating.toFixed(1)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PostMatchD3Panel({ hud, mode }: PostMatchD3PanelProps) {
  if (mode === 'PLAYERS') {
    return <PlayerStatsBreakdownD3 hud={hud} />;
  }

  return (
    <div className="space-y-3">
      <PossessionChartsD3 hud={hud} />
      <ShotHeatmapD3 hud={hud} />
    </div>
  );
}
