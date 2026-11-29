import { Award, Check, Lock } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ACHIEVEMENTS,
  getAchievementMetricValue,
  type AchievementCategory,
  type AchievementDef,
  type AchievementProgressState,
  type AchievementTier,
} from '../game/achievements';
import { AchievementIcon } from './AchievementIcon';

type FilterTab = 'ALL' | AchievementCategory;

const FILTER_TABS: Array<{ value: FilterTab; label: string }> = [
  { value: 'ALL', label: 'Todos' },
  { value: 'PARTIDOS', label: 'Partidos' },
  { value: 'GOLES', label: 'Goles' },
  { value: 'CLUB', label: 'Club' },
];

const TIER_LABEL: Record<AchievementTier, string> = {
  BRONCE: 'Bronce',
  PLATA: 'Plata',
  ORO: 'Oro',
  ELITE: 'Élite',
};

const TIER_TEXT_COLOR: Record<AchievementTier, string> = {
  BRONCE: 'text-amber-400',
  PLATA: 'text-slate-200',
  ORO: 'text-yellow-300',
  ELITE: 'text-sky-300',
};

interface AchievementStripProps {
  state: AchievementProgressState;
  onOpenAchievements: () => void;
}

export function AchievementStrip({ state, onOpenAchievements }: AchievementStripProps) {
  const unlockedCount = useMemo(
    () => ACHIEVEMENTS.filter((a) => Boolean(state.unlockedAt[a.id])).length,
    [state.unlockedAt],
  );

  const previewItems = useMemo(() => {
    const unlocked = ACHIEVEMENTS.filter((a) => Boolean(state.unlockedAt[a.id]));
    const locked = ACHIEVEMENTS.filter((a) => !state.unlockedAt[a.id]);
    return [...unlocked, ...locked].slice(0, 6);
  }, [state.unlockedAt]);

  return (
    <button
      type="button"
      onClick={onOpenAchievements}
      className="group mb-4 flex w-full items-center justify-between gap-3 rounded-xl border border-white/12 bg-slate-950/92 px-3 py-2.5 text-left transition-colors hover:border-sky-400/40 hover:bg-slate-900/95 cursor-pointer"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-300 group-hover:text-white">
          <Award className="h-3.5 w-3.5 text-amber-300 shrink-0" />
          <span>Sala de Logros</span>
        </div>
        <div className="mt-0.5 text-xs text-slate-400 tabular-nums">
          <span className="font-semibold text-amber-300">{unlockedCount}</span> / {ACHIEVEMENTS.length}{' '}
          completados · Ver hitos
        </div>
      </div>

      <div className="flex items-center -space-x-1.5 shrink-0">
        {previewItems.map((def) => (
          <div key={def.id} title={def.title} className="transition-transform group-hover:scale-105">
            <AchievementIcon
              id={def.id}
              tier={def.tier}
              unlocked={Boolean(state.unlockedAt[def.id])}
              size="sm"
            />
          </div>
        ))}
      </div>
    </button>
  );
}

interface AchievementsPanelProps {
  state: AchievementProgressState;
}

export function AchievementsPanel({ state }: AchievementsPanelProps) {
  const [filter, setFilter] = useState<FilterTab>('ALL');

  const unlockedCount = useMemo(
    () => ACHIEVEMENTS.filter((a) => Boolean(state.unlockedAt[a.id])).length,
    [state.unlockedAt],
  );

  const earnedPm = useMemo(
    () =>
      ACHIEVEMENTS.reduce(
        (sum, def) => (state.unlockedAt[def.id] ? sum + def.rewardPm : sum),
        0,
      ),
    [state.unlockedAt],
  );

  const filtered = useMemo(() => {
    const base =
      filter === 'ALL'
        ? ACHIEVEMENTS
        : ACHIEVEMENTS.filter((item) => item.category === filter);
    return [...base].sort((a, b) => {
      const aUnlocked = Boolean(state.unlockedAt[a.id]);
      const bUnlocked = Boolean(state.unlockedAt[b.id]);
      if (aUnlocked === bUnlocked) return 0;
      return aUnlocked ? -1 : 1;
    });
  }, [filter, state.unlockedAt]);

  return (
    <div className="flex flex-col">
      {/* Summary & Category Segmented Control */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-slate-300 tabular-nums">
          <span className="font-semibold text-white">
            {unlockedCount} / {ACHIEVEMENTS.length} desbloqueados
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="font-semibold text-amber-300">+{earnedPm} PM obtenidos</span>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-slate-900 p-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilter(tab.value)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.value
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Achievements Grid */}
      <div className="grid max-h-[340px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
        {filtered.map((def) => {
          const unlockedTs = state.unlockedAt[def.id];
          const unlocked = Boolean(unlockedTs);
          const rawVal = getAchievementMetricValue(def.id, state.stats);
          const current = unlocked ? def.target : Math.min(def.target, rawVal);
          const pct = Math.min(100, Math.round((current / def.target) * 100));

          return (
            <div
              key={def.id}
              className={`flex items-start gap-3 rounded-lg border p-2.5 transition-colors ${
                unlocked
                  ? 'border-amber-400/30 bg-slate-900/95'
                  : 'border-white/10 bg-slate-900/55'
              }`}
            >
              <AchievementIcon id={def.id} tier={def.tier} unlocked={unlocked} size="md" />

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className={`truncate text-sm font-bold ${
                      unlocked ? 'text-white' : 'text-slate-200'
                    }`}
                  >
                    {def.title}
                  </h3>
                  {unlocked ? (
                    <Check className="h-4 w-4 shrink-0 text-emerald-400" aria-label="Completado" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-label="Bloqueado" />
                  )}
                </div>

                <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-400">
                  {def.description}
                </p>

                <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <div className="flex items-center gap-1.5">
                    <span className={`font-semibold ${TIER_TEXT_COLOR[def.tier]}`}>
                      {TIER_LABEL[def.tier]}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-semibold text-amber-300">+{def.rewardPm} PM</span>
                  </div>
                  <span className={unlocked ? 'font-semibold text-emerald-400' : 'text-slate-400'}>
                    {current}/{def.target}
                  </span>
                </div>

                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${
                      unlocked ? 'bg-emerald-400' : 'bg-sky-500/80'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

interface AchievementToastProps {
  achievement: AchievementDef | null;
}

export function AchievementToast({ achievement }: AchievementToastProps) {
  if (!achievement) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed top-4 right-4 z-50 flex items-center gap-3 rounded-xl border border-amber-400/45 bg-slate-950/95 px-3.5 py-2.5 shadow-2xl backdrop-blur-md"
    >
      <AchievementIcon id={achievement.id} tier={achievement.tier} unlocked size="sm" />
      <div>
        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
          Logro Desbloqueado
        </div>
        <div className="text-sm font-bold text-white">{achievement.title}</div>
        <div className="text-[11px] font-semibold text-emerald-400 tabular-nums">
          +{achievement.rewardPm} PM añadidos al club
        </div>
      </div>
    </div>
  );
}
