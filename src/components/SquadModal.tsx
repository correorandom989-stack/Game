import {
  ArrowLeftRight,
  ArrowUpCircle,
  CloudDownload,
  CloudUpload,
  Link2,
  Palette,
  Pencil,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  CLUB_LABELS,
  DEFAULT_TEAM_KIT_COLORS,
  STYLE_LABELS,
  applySubstitutionToRoster,
  cloneRoster,
  computeTeamChemistry,
  getContrastTextColor,
  getMemberLevel,
  getMemberRarity,
  getMemberUpgradeCost,
  getTeamKitColors,
  upgradeMemberInRoster,
  type CardRarity,
  type SquadMember,
  type TeamRoster,
} from '../game/squad';
import type { HudSnapshot, InjuryLevel, TeamId } from '../game/types';

const RARITY_STYLES: Record<CardRarity, { badge: string; border: string; label: string }> = {
  BRONCE: {
    badge: 'bg-amber-800/70 text-amber-200 border-amber-600/50',
    border: 'border-amber-700/40',
    label: 'BRONCE',
  },
  PLATA: {
    badge: 'bg-slate-500/40 text-slate-100 border-slate-300/40',
    border: 'border-slate-400/35',
    label: 'PLATA',
  },
  ORO: {
    badge: 'bg-amber-400/25 text-amber-200 border-amber-300/55',
    border: 'border-amber-400/45',
    label: 'ORO',
  },
  ICONO: {
    badge: 'bg-cyan-400/25 text-cyan-200 border-cyan-300/60',
    border: 'border-cyan-400/55',
    label: 'ÍCONO',
  },
};

interface SquadModalProps {
  open: boolean;
  isMatchActive: boolean;
  onlineTeam: TeamId | null;
  homeRoster: TeamRoster;
  awayRoster: TeamRoster;
  playerStats: HudSnapshot['playerStats'];
  onClose: () => void;
  onUpdateRosters: (home: TeamRoster, away: TeamRoster) => void;
  onSubstitute: (team: TeamId, starterId: string, benchId: string) => void;
}

export function SquadModal({
  open,
  isMatchActive,
  onlineTeam,
  homeRoster,
  awayRoster,
  playerStats,
  onClose,
  onUpdateRosters,
  onSubstitute,
}: SquadModalProps) {
  const [tabTeam, setTabTeam] = useState<TeamId>(onlineTeam ?? 'HOME');
  const [selectedStarterId, setSelectedStarterId] = useState<string | null>(null);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [clubCode, setClubCode] = useState('');
  const [cloudStatus, setCloudStatus] = useState<string | null>(null);
  const [cloudBusy, setCloudBusy] = useState(false);

  if (!open) return null;

  const activeTab: TeamId = onlineTeam ? tabTeam : tabTeam;
  const canManageTab = !onlineTeam || onlineTeam === activeTab;
  const canEditAppearance = canManageTab && (!onlineTeam || !isMatchActive);
  const roster = activeTab === 'HOME' ? homeRoster : awayRoster;
  const homeKit = getTeamKitColors(homeRoster, 'HOME');
  const awayKit = getTeamKitColors(awayRoster, 'AWAY');
  const kitColors = activeTab === 'HOME' ? homeKit : awayKit;
  const kitTextColor = getContrastTextColor(kitColors.primary);
  const chemistry = computeTeamChemistry(roster);
  const upgradePoints = roster.upgradePoints ?? 450;
  const teamStats = playerStats.filter((p) => p.team === activeTab);
  const subsRemaining = Math.max(0, roster.maxSubs - roster.subsUsed);

  const handleSelectStarter = (member: SquadMember) => {
    if (!canManageTab) return;
    if (isMatchActive && subsRemaining <= 0) return;
    setSelectedStarterId((prev) => (prev === member.id ? null : member.id));
  };

  const handleSelectBench = (benchMember: SquadMember) => {
    if (!canManageTab || !selectedStarterId) return;
    if (isMatchActive) {
      onSubstitute(activeTab, selectedStarterId, benchMember.id);
    } else {
      const res = applySubstitutionToRoster(roster, selectedStarterId, benchMember.id, false);
      if (res) {
        if (activeTab === 'HOME') {
          onUpdateRosters(res.next, awayRoster);
        } else {
          onUpdateRosters(homeRoster, res.next);
        }
      }
    }
    setSelectedStarterId(null);
  };

  const startEditName = (member: SquadMember) => {
    if (!canManageTab || isMatchActive) return;
    setEditingMemberId(member.id);
    setEditDraft(member.name);
  };

  const commitEditName = (memberId: string) => {
    const clean = editDraft.trim().slice(0, 14);
    if (clean) {
      const next = cloneRoster(roster);
      const s = next.starters.find((m) => m.id === memberId);
      const b = next.bench.find((m) => m.id === memberId);
      if (s) s.name = clean;
      if (b) b.name = clean;
      if (activeTab === 'HOME') onUpdateRosters(next, awayRoster);
      else onUpdateRosters(homeRoster, next);
    }
    setEditingMemberId(null);
  };

  const handleUpdateKitColor = (field: 'primaryColor' | 'secondaryColor', hex: string) => {
    if (!canEditAppearance) return;
    const next = cloneRoster(roster);
    next[field] = hex.toLowerCase();
    if (activeTab === 'HOME') onUpdateRosters(next, awayRoster);
    else onUpdateRosters(homeRoster, next);
  };

  const handleResetKitColors = () => {
    if (!canEditAppearance) return;
    const defaults = DEFAULT_TEAM_KIT_COLORS[activeTab];
    const next = cloneRoster(roster);
    next.primaryColor = defaults.primary;
    next.secondaryColor = defaults.secondary;
    if (activeTab === 'HOME') onUpdateRosters(next, awayRoster);
    else onUpdateRosters(homeRoster, next);
  };

  const handleUpgradeCard = (memberId: string) => {
    if (!canEditAppearance || isMatchActive) return;
    const next = upgradeMemberInRoster(roster, memberId);
    if (!next) return;
    if (activeTab === 'HOME') onUpdateRosters(next, awayRoster);
    else onUpdateRosters(homeRoster, next);
  };

  const handleSaveOnline = async () => {
    if (!canManageTab || cloudBusy) return;
    setCloudBusy(true);
    setCloudStatus(null);
    try {
      const res = await fetch('/api/squads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clubCode.trim(), roster }),
      });
      const data = (await res.json()) as { code?: string; error?: string };
      if (!res.ok || !data.code) {
        setCloudStatus(data.error || 'Error al guardar plantilla.');
      } else {
        setClubCode(data.code);
        setCloudStatus(`Guardada online con código ${data.code}`);
      }
    } catch {
      setCloudStatus('No se pudo conectar con el servidor.');
    } finally {
      setCloudBusy(false);
    }
  };

  const handleLoadOnline = async () => {
    const code = clubCode.trim().toUpperCase();
    if (!canManageTab || isMatchActive || !code || cloudBusy) return;
    setCloudBusy(true);
    setCloudStatus(null);
    try {
      const res = await fetch(`/api/squads/${encodeURIComponent(code)}`);
      const data = (await res.json()) as { code?: string; roster?: TeamRoster; error?: string };
      if (!res.ok || !data.roster) {
        setCloudStatus(data.error || 'Código no encontrado.');
      } else {
        const loaded = cloneRoster(data.roster);
        loaded.subsUsed = 0;
        if (activeTab === 'HOME') onUpdateRosters(loaded, awayRoster);
        else onUpdateRosters(homeRoster, loaded);
        setCloudStatus(`Plantilla ${data.code} cargada.`);
      }
    } catch {
      setCloudStatus('No se pudo cargar la plantilla.');
    } finally {
      setCloudBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/82 p-3 sm:p-5">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/15 bg-slate-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-white">
              PLANTILLA Y CAMBIOS
            </h2>
            <p className="text-xs text-slate-400">
              {isMatchActive
                ? `Selecciona un titular y luego un suplente para hacer el cambio (${subsRemaining} disponibles).`
                : 'Personaliza los nombres, ajusta tu once titular o guarda tu plantilla online.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar plantilla"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Team Tabs + Cloud Squad Sync */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-900/60 px-5 py-2.5">
          <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => {
                setTabTeam('HOME');
                setSelectedStarterId(null);
              }}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'HOME'
                  ? 'bg-slate-800 text-white ring-1 ring-white/25'
                  : 'text-slate-300 hover:bg-slate-800/60'
              }`}
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border border-white/40"
                style={{ backgroundColor: homeKit.primary }}
              />
              <span>
                {homeRoster.teamName} {onlineTeam === 'HOME' ? '(Tú)' : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTabTeam('AWAY');
                setSelectedStarterId(null);
              }}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'AWAY'
                  ? 'bg-slate-800 text-white ring-1 ring-white/25'
                  : 'text-slate-300 hover:bg-slate-800/60'
              }`}
            >
              <span
                className="inline-block h-2.5 w-2.5 rounded-full border border-white/40"
                style={{ backgroundColor: awayKit.primary }}
              />
              <span>
                {awayRoster.teamName} {onlineTeam === 'AWAY' ? '(Tú)' : ''}
              </span>
            </button>
          </div>

          {canManageTab && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={clubCode}
                onChange={(e) => setClubCode(e.target.value.toUpperCase())}
                placeholder="Código Club (ej. PRO-9)"
                maxLength={12}
                className="h-8 w-36 rounded-md border border-white/15 bg-slate-950 px-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveOnline}
                disabled={cloudBusy}
                title="Guardar plantilla en el servidor online"
                className="flex h-8 items-center gap-1.5 rounded-md border border-sky-400/35 bg-sky-500/15 px-2.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/25 cursor-pointer whitespace-nowrap"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                <span>Guardar Online</span>
              </button>
              {!isMatchActive && (
                <button
                  type="button"
                  onClick={handleLoadOnline}
                  disabled={cloudBusy || !clubCode.trim()}
                  title="Cargar plantilla guardada por código"
                  className="flex h-8 items-center gap-1.5 rounded-md border border-white/15 bg-slate-900 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                >
                  <CloudDownload className="h-3.5 w-3.5" />
                  <span>Cargar</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Kit Color Customizer Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-900/35 px-5 py-2.5">
          <div className="flex items-center gap-3">
            <svg viewBox="0 0 44 40" className="h-9 w-10 shrink-0 drop-shadow" aria-hidden="true">
              <path
                d="M12 4 L17 4 C18.5 7 25.5 7 27 4 L32 4 L41 12 L36 19 L31 15 L31 36 L13 36 L13 15 L8 19 L3 12 Z"
                fill={kitColors.primary}
                stroke={kitColors.secondary}
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <rect x="19" y="8" width="6" height="27" fill={kitColors.secondary} fillOpacity="0.28" />
              <text
                x="22"
                y="26"
                textAnchor="middle"
                fill={kitTextColor}
                fontSize="12"
                fontWeight="800"
                fontFamily="'Barlow Condensed', sans-serif"
              >
                10
              </text>
            </svg>
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-slate-200 uppercase">
                <Palette className="h-3.5 w-3.5 text-sky-400" />
                <span>Equipación · {roster.teamName}</span>
              </div>
              <p className="text-[11px] text-slate-400">
                {canEditAppearance
                  ? 'Elige el color primario y secundario de la camiseta en el campo.'
                  : onlineTeam && isMatchActive
                    ? 'Colores bloqueados durante el partido online.'
                    : 'Solo puedes editar los colores de tu equipo.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`flex items-center gap-2 rounded-lg border border-white/12 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 ${
                canEditAppearance ? 'cursor-pointer hover:border-white/25' : 'opacity-50 cursor-not-allowed'
              }`}
            >
              <span>Primario</span>
              <input
                type="color"
                aria-label={`Color primario de ${roster.teamName}`}
                value={kitColors.primary}
                disabled={!canEditAppearance}
                onChange={(e) => handleUpdateKitColor('primaryColor', e.target.value)}
                className="h-6 w-7 cursor-pointer rounded border border-white/20 bg-transparent p-0 disabled:cursor-not-allowed"
              />
              <span className="hidden sm:inline font-mono text-[10px] uppercase text-slate-400">
                {kitColors.primary}
              </span>
            </label>

            <label
              className={`flex items-center gap-2 rounded-lg border border-white/12 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 ${
                canEditAppearance ? 'cursor-pointer hover:border-white/25' : 'opacity-50 cursor-not-allowed'
              }`}
            >
              <span>Secundario</span>
              <input
                type="color"
                aria-label={`Color secundario de ${roster.teamName}`}
                value={kitColors.secondary}
                disabled={!canEditAppearance}
                onChange={(e) => handleUpdateKitColor('secondaryColor', e.target.value)}
                className="h-6 w-7 cursor-pointer rounded border border-white/20 bg-transparent p-0 disabled:cursor-not-allowed"
              />
              <span className="hidden sm:inline font-mono text-[10px] uppercase text-slate-400">
                {kitColors.secondary}
              </span>
            </label>

            {canEditAppearance && (
              <button
                type="button"
                onClick={handleResetKitColors}
                title="Restablecer colores por defecto"
                className="flex h-9 items-center gap-1 rounded-lg border border-white/12 bg-slate-900 px-2.5 text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Restablecer</span>
              </button>
            )}
          </div>
        </div>

        {cloudStatus && (
          <div className="border-b border-sky-500/25 bg-sky-950/50 px-5 py-1.5 text-xs font-medium text-sky-200">
            {cloudStatus}
          </div>
        )}

        {/* Team Chemistry & Upgrade Points Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-950 px-5 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              <Link2 className="h-4 w-4 text-emerald-400" />
              <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">Química</span>
              <span
                className={`font-display text-lg font-extrabold ${
                  chemistry.score >= 85
                    ? 'text-emerald-400'
                    : chemistry.score >= 65
                      ? 'text-sky-400'
                      : 'text-amber-400'
                }`}
              >
                {chemistry.score}/100
              </span>
            </div>
            <div className="hidden sm:block h-2 w-24 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-[width] duration-300 ${
                  chemistry.score >= 85
                    ? 'bg-emerald-400'
                    : chemistry.score >= 65
                      ? 'bg-sky-400'
                      : 'bg-amber-400'
                }`}
                style={{ width: `${chemistry.score}%` }}
              />
            </div>
            <span className="text-[11px] font-semibold text-slate-400">
              {chemistry.label} · {chemistry.linkCount}/6 enlaces ·{' '}
              <span className="text-emerald-300">
                +{Math.max(0, Math.round((chemistry.paceMult - 1) * 100))}% ritmo / +
                {Math.max(0, Math.round((chemistry.passMult - 1) * 100))}% pase
              </span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-200">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            <span>{upgradePoints} PM</span>
            <span className="hidden sm:inline font-normal text-amber-200/75">disponibles</span>
          </div>
        </div>

        {/* Roster Grid: 5 Starters vs 4 Bench */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-2">
          {/* Starters */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">
                Titulares en Campo (5)
              </span>
              {isMatchActive && (
                <span className="font-mono text-xs font-semibold text-sky-300">
                  Cambios: {roster.subsUsed}/{roster.maxSubs}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {roster.starters.map((member, idx) => {
                const live = teamStats[idx];
                const stamina = isMatchActive && live ? live.stamina : 100;
                const yellowCards = isMatchActive && live ? live.yellowCards : 0;
                const sentOff = isMatchActive && live ? live.sentOff : false;
                const injury: InjuryLevel = isMatchActive && live ? live.injuryLevel : 'NONE';
                const selected = selectedStarterId === member.id;
                const rarity = getMemberRarity(member);
                const level = getMemberLevel(member);
                const cost = getMemberUpgradeCost(member);
                const rarityUi = RARITY_STYLES[rarity];
                const slotNatural = chemistry.slotMatches[idx];

                return (
                  <div
                    key={member.id}
                    onClick={() => handleSelectStarter(member)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                      canManageTab ? 'cursor-pointer' : 'opacity-80'
                    } ${
                      selected
                        ? 'border-amber-400 bg-amber-500/15'
                        : injury !== 'NONE'
                          ? 'border-rose-500/35 bg-rose-950/25 hover:bg-rose-950/35'
                          : `${rarityUi.border} bg-slate-900/80 hover:bg-slate-800/80`
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border-2 font-display text-sm font-extrabold"
                        style={
                          member.role === 'GK'
                            ? {
                                backgroundColor: activeTab === 'HOME' ? '#f59e0b' : '#10b981',
                                borderColor: '#0f172a',
                                color: '#0f172a',
                              }
                            : {
                                backgroundColor: kitColors.primary,
                                borderColor: kitColors.secondary,
                                color: kitTextColor,
                              }
                        }
                      >
                        {member.number}
                      </span>

                      <div className="min-w-0">
                        {editingMemberId === member.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={editDraft}
                            maxLength={14}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onBlur={() => commitEditName(member.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitEditName(member.id);
                              if (e.key === 'Escape') setEditingMemberId(null);
                            }}
                            className="w-28 rounded border border-sky-400 bg-slate-950 px-1.5 py-0.5 text-xs font-semibold text-white focus:outline-none"
                          />
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-white">
                              {member.name}
                            </span>
                            <span className={`rounded border px-1 py-0 text-[9px] font-bold ${rarityUi.badge}`}>
                              {rarityUi.label} · Nv.{level}
                            </span>
                            {!isMatchActive && canManageTab && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startEditName(member);
                                }}
                                title="Editar nombre"
                                className="text-slate-400 hover:text-sky-300 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          <span className={`font-semibold ${slotNatural ? 'text-emerald-300' : 'text-amber-300'}`}>
                            {member.positionLabel}
                          </span>
                          <span className="font-bold text-slate-200">MED {member.rating}</span>
                          {member.style && (
                            <span className="text-[10px] text-slate-400">· {STYLE_LABELS[member.style]}</span>
                          )}
                          {member.clubTag && (
                            <span className="text-[10px] text-sky-300/80">· {CLUB_LABELS[member.clubTag]}</span>
                          )}
                          {yellowCards > 0 && !sentOff && (
                            <span className="inline-block h-3 w-2 rounded-[1.5px] bg-amber-400" title="Amarilla" />
                          )}
                          {sentOff && (
                            <span className="font-semibold text-rose-400">Expulsado</span>
                          )}
                          {injury !== 'NONE' && (
                            <span className="flex items-center gap-0.5 font-semibold text-rose-400">
                              <ShieldAlert className="h-3 w-3" />
                              {injury === 'GRAVE' ? 'Lesionado' : 'Tocado'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {!isMatchActive && canEditAppearance && level < 5 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUpgradeCard(member.id);
                          }}
                          disabled={upgradePoints < cost}
                          title={`Mejorar carta (+2 MED) por ${cost} PM`}
                          className="flex items-center gap-1 rounded border border-amber-400/45 bg-amber-500/15 px-1.5 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          <ArrowUpCircle className="h-3 w-3" />
                          <span>{cost}</span>
                        </button>
                      )}

                      <div className="w-12 text-right">
                        <div className="font-mono text-[11px] font-bold tabular-nums text-sky-300">
                          {stamina}%
                        </div>
                        <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full ${
                              stamina > 55 ? 'bg-emerald-400' : stamina > 30 ? 'bg-amber-400' : 'bg-rose-500'
                            }`}
                            style={{ width: `${stamina}%` }}
                          />
                        </div>
                      </div>

                      {canManageTab && (!isMatchActive || subsRemaining > 0) && (
                        <span
                          className={`rounded px-2 py-1 text-[11px] font-bold whitespace-nowrap ${
                            selected
                              ? 'bg-amber-400 text-slate-950'
                              : 'border border-white/12 bg-slate-950 text-slate-200'
                          }`}
                        >
                          {selected ? 'Elegido' : 'Cambiar'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bench */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">
                Banquillo de Suplentes ({roster.bench.length})
              </span>
              {selectedStarterId && (
                <span className="text-xs font-semibold text-amber-300">
                  Pulsa un suplente para entrar
                </span>
              )}
            </div>

            <div className="space-y-2">
              {roster.bench.map((member) => {
                const rarity = getMemberRarity(member);
                const level = getMemberLevel(member);
                const cost = getMemberUpgradeCost(member);
                const rarityUi = RARITY_STYLES[rarity];
                return (
                  <div
                    key={member.id}
                    onClick={() => handleSelectBench(member)}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 transition-colors ${
                      selectedStarterId && canManageTab
                        ? 'border-emerald-400/50 bg-emerald-950/25 hover:bg-emerald-900/35 cursor-pointer'
                        : `${rarityUi.border} bg-slate-900/50`
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/15 bg-slate-800 font-display text-sm font-bold text-slate-200">
                        {member.number}
                      </span>

                      <div className="min-w-0">
                        {editingMemberId === member.id ? (
                          <input
                            type="text"
                            autoFocus
                            value={editDraft}
                            maxLength={14}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setEditDraft(e.target.value)}
                            onBlur={() => commitEditName(member.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitEditName(member.id);
                              if (e.key === 'Escape') setEditingMemberId(null);
                            }}
                            className="w-28 rounded border border-sky-400 bg-slate-950 px-1.5 py-0.5 text-xs font-semibold text-white focus:outline-none"
                          />
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-slate-100">
                              {member.name}
                            </span>
                            <span className={`rounded border px-1 py-0 text-[9px] font-bold ${rarityUi.badge}`}>
                              {rarityUi.label} · Nv.{level}
                            </span>
                            {!isMatchActive && canManageTab && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  startEditName(member);
                                }}
                                title="Editar nombre"
                                className="text-slate-400 hover:text-sky-300 cursor-pointer"
                              >
                                <Pencil className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                          <span className="font-semibold text-slate-300">{member.positionLabel}</span>
                          <span className="font-bold text-slate-200">MED {member.rating}</span>
                          {member.style && (
                            <span className="text-[10px] text-slate-400">· {STYLE_LABELS[member.style]}</span>
                          )}
                          <span className="text-emerald-400">· 100%</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isMatchActive && canEditAppearance && level < 5 && !selectedStarterId && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleUpgradeCard(member.id);
                          }}
                          disabled={upgradePoints < cost}
                          title={`Mejorar carta (+2 MED) por ${cost} PM`}
                          className="flex items-center gap-1 rounded border border-amber-400/45 bg-amber-500/15 px-1.5 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          <ArrowUpCircle className="h-3 w-3" />
                          <span>{cost}</span>
                        </button>
                      )}

                      {selectedStarterId && canManageTab && (
                        <span className="flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 whitespace-nowrap">
                          <ArrowLeftRight className="h-3 w-3" />
                          Entrar
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {!canManageTab && (
              <div className="mt-2 rounded-lg border border-white/10 bg-slate-900/70 p-3 text-xs text-slate-400">
                Estás viendo la plantilla rival. Selecciona tu pestaña para editar nombres o hacer cambios.
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-slate-900/70 px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-sky-500 px-5 py-2 font-display text-base font-bold tracking-wider text-slate-950 hover:bg-sky-400 cursor-pointer"
          >
            LISTO
          </button>
        </div>
      </div>
    </div>
  );
}
