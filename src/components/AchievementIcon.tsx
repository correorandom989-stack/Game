import type { AchievementId, AchievementTier } from '../game/achievements';

interface AchievementIconProps {
  id: AchievementId;
  tier: AchievementTier;
  unlocked: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const TIER_PALETTE: Record<
  AchievementTier,
  { rim: string; bgFrom: string; bgTo: string; ink: string; accent: string }
> = {
  BRONCE: {
    rim: '#d97706',
    bgFrom: '#451a03',
    bgTo: '#78350f',
    ink: '#fde68a',
    accent: '#f59e0b',
  },
  PLATA: {
    rim: '#cbd5e1',
    bgFrom: '#1e293b',
    bgTo: '#334155',
    ink: '#f8fafc',
    accent: '#94a3b8',
  },
  ORO: {
    rim: '#facc15',
    bgFrom: '#422006',
    bgTo: '#713f12',
    ink: '#fef08a',
    accent: '#eab308',
  },
  ELITE: {
    rim: '#38bdf8',
    bgFrom: '#0c4a6e',
    bgTo: '#0f172a',
    ink: '#e0f2fe',
    accent: '#22d3ee',
  },
};

function renderMotif(id: AchievementId, ink: string, accent: string) {
  switch (id) {
    case 'first_goal':
      // Ball crossing goal net with spark
      return (
        <g stroke={ink} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M12 31V17h24v14" />
          <path d="M16 17v14M22 17v8M28 17v8M32 17v14M12 22h24" strokeOpacity="0.45" strokeWidth="1.3" />
          <circle cx="24" cy="28" r="5.2" fill={accent} stroke={ink} strokeWidth="1.9" />
          <path d="M24 25.3l2.2 1.6-.8 2.5h-2.8l-.8-2.5z" fill={ink} stroke="none" />
        </g>
      );
    case 'first_win':
      // Podium & laurel flag
      return (
        <g stroke={ink} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M16 34h16" />
          <path d="M19 34v-6h10v6" fill={accent} fillOpacity="0.28" />
          <path d="M24 28V13" />
          <path d="M24 13l11 4.2L24 21.5z" fill={accent} />
        </g>
      );
    case 'clean_sheet':
      // Fortified goalkeeper shield with zero-conceded lock bar
      return (
        <g stroke={ink} strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path
            d="M24 11l11 4.2v8.2c0 6.8-4.7 12.1-11 14.3-6.3-2.2-11-7.5-11-14.3v-8.2L24 11z"
            fill={accent}
            fillOpacity="0.25"
          />
          <ellipse cx="24" cy="24" rx="4.2" ry="5.8" strokeWidth="2.4" />
          <path d="M19 29l10-10" stroke={accent} strokeWidth="2.2" />
        </g>
      );
    case 'hat_trick':
      // Three-star royal crown
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M13 32l-2-12 7.5 5L24 15l5.5 10L37 20l-2 12H13z" fill={accent} fillOpacity="0.32" />
          <circle cx="11" cy="17.5" r="1.8" fill={ink} stroke="none" />
          <circle cx="24" cy="12.5" r="2.2" fill={accent} stroke={ink} strokeWidth="1.4" />
          <circle cx="37" cy="17.5" r="1.8" fill={ink} stroke="none" />
          <path d="M14 35h20" />
        </g>
      );
    case 'keeper_wall':
      // Distinct goalkeeper gloves
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path
            d="M17 34v-4l-3.5-4.5a2 2 0 0 1 3.1-2.5l1.9 2V16a1.8 1.8 0 0 1 3.6 0v6h1.2v-7.2a1.8 1.8 0 0 1 3.6 0V22h1.2v-5.5a1.8 1.8 0 0 1 3.6 0V27c0 3.2-2 5.4-4.2 7H17z"
            fill={accent}
            fillOpacity="0.32"
          />
          <path d="M17 31h10.5" stroke={accent} strokeWidth="2.2" />
        </g>
      );
    case 'tiki_taka':
      // Triangular passing constellation
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M15 31L24 15l9 16H15z" strokeDasharray="3 2.5" stroke={accent} />
          <circle cx="24" cy="15" r="3.4" fill={accent} />
          <circle cx="15" cy="31" r="3.4" fill={ink} />
          <circle cx="33" cy="31" r="3.4" fill={ink} />
        </g>
      );
    case 'sniper_10':
      // Precision crosshair & golden strike
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="24" cy="24" r="10.5" />
          <circle cx="24" cy="24" r="4.8" fill={accent} fillOpacity="0.38" />
          <path d="M24 10v5M24 33v5M10 24h5M33 24h5" stroke={accent} strokeWidth="2.4" />
        </g>
      );
    case 'veteran_winner':
      // Championship chalice cup
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M16 14h16v6.5c0 4.6-3.4 8-8 8s-8-3.4-8-8V14z" fill={accent} fillOpacity="0.36" />
          <path d="M16 16h-4c0 4 1.6 6.5 4.2 6.8M32 16h4c0 4-1.6 6.5-4.2 6.8" />
          <path d="M24 28.5V34M18 34h12" />
        </g>
      );
    case 'hard_win':
      // Lightning spear & crest
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M26 11L15 26h8l-2 11 12-16h-8l1-10z" fill={accent} />
        </g>
      );
    case 'team_chemist':
      // Linked tactical chemistry nodes
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M24 13l9.5 5.5v11L24 35l-9.5-5.5v-11L24 13z" fill={accent} fillOpacity="0.22" />
          <path d="M18.5 22h11M24 16.5v11" stroke={accent} strokeWidth="2.3" />
          <circle cx="24" cy="13" r="2.2" fill={ink} />
          <circle cx="33.5" cy="29.5" r="2.2" fill={ink} />
          <circle cx="14.5" cy="29.5" r="2.2" fill={ink} />
        </g>
      );
    case 'card_collector':
      // Upgraded star player card
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="14.5" y="12" width="19" height="24" rx="2.5" fill={accent} fillOpacity="0.26" />
          <path d="M24 16.5l1.9 3.9 4.3.6-3.1 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3.1-3 4.3-.6z" fill={accent} />
          <path d="M18 32h12" />
        </g>
      );
    case 'replay_director':
      // Cinema clapper & play frame
      return (
        <g stroke={ink} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="12.5" y="15" width="23" height="18" rx="2.5" fill={accent} fillOpacity="0.22" />
          <path d="M12.5 20.5h23M17 15l2.5 5.5M23 15l2.5 5.5M29 15l2.5 5.5" />
          <path d="M21.5 24l6 3.2-6 3.2z" fill={accent} />
        </g>
      );
  }
}

export function AchievementIcon({ id, tier, unlocked, size = 'md' }: AchievementIconProps) {
  const dimClass =
    size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-12 w-12';
  const palette = unlocked
    ? TIER_PALETTE[tier]
    : {
        rim: '#334155',
        bgFrom: '#0f172a',
        bgTo: '#1e293b',
        ink: '#64748b',
        accent: '#475569',
      };

  const gradId = `ach-grad-${id}-${unlocked ? tier : 'locked'}-${size}`;

  return (
    <svg
      viewBox="0 0 48 48"
      className={`${dimClass} shrink-0 transition-transform duration-150 ${
        unlocked ? 'drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]' : 'opacity-70'
      }`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={palette.bgFrom} />
          <stop offset="100%" stopColor={palette.bgTo} />
        </linearGradient>
      </defs>
      {/* Outer beveled hexagon medal */}
      <polygon
        points="24,2.5 42.5,13 42.5,35 24,45.5 5.5,35 5.5,13"
        fill={`url(#${gradId})`}
        stroke={palette.rim}
        strokeWidth={unlocked ? '2.4' : '1.6'}
      />
      <polygon
        points="24,5.8 39.5,14.6 39.5,33.4 24,42.2 8.5,33.4 8.5,14.6"
        fill="none"
        stroke={palette.rim}
        strokeOpacity={unlocked ? '0.42' : '0.18'}
        strokeWidth="1"
      />
      {renderMotif(id, palette.ink, palette.accent)}
    </svg>
  );
}
