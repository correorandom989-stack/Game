import type { RankTierId } from '../game/ranked';

interface RankBadgeProps {
  tierId: RankTierId;
  division?: 'III' | 'II' | 'I' | 'ÉLITE';
  size?: 'xs' | 'sm' | 'md' | 'lg';
}

const SIZE_CLASS: Record<NonNullable<RankBadgeProps['size']>, string> = {
  xs: 'h-6 w-6',
  sm: 'h-9 w-9',
  md: 'h-14 w-14',
  lg: 'h-20 w-20',
};

const TIER_STYLES: Record<
  RankTierId,
  {
    outerA: string;
    outerB: string;
    inner: string;
    stroke: string;
    detail: string;
  }
> = {
  AFICIONADO: {
    outerA: '#d97706',
    outerB: '#78350f',
    inner: '#1c1917',
    stroke: '#fbbf24',
    detail: '#f59e0b',
  },
  PRO: {
    outerA: '#38bdf8',
    outerB: '#0f172a',
    inner: '#0c1b2e',
    stroke: '#bae6fd',
    detail: '#38bdf8',
  },
  CLASE_MUNDIAL: {
    outerA: '#10b981',
    outerB: '#064e3b',
    inner: '#022c22',
    stroke: '#6ee7b7',
    detail: '#34d399',
  },
  LEGENDARIO: {
    outerA: '#f43f5e',
    outerB: '#4c0519',
    inner: '#1e0914',
    stroke: '#fda4af',
    detail: '#fbbf24',
  },
  CAMPEON_FC: {
    outerA: '#fde047',
    outerB: '#a16207',
    inner: '#111827',
    stroke: '#fef9c3',
    detail: '#facc15',
  },
};

export function RankBadge({ tierId, division, size = 'md' }: RankBadgeProps) {
  const palette = TIER_STYLES[tierId];
  const gradId = `rankGrad_${tierId}`;
  const starCount =
    tierId === 'CAMPEON_FC'
      ? 0
      : division === 'I'
        ? 3
        : division === 'II'
          ? 2
          : division === 'III'
            ? 1
            : 0;

  return (
    <svg
      viewBox="0 0 64 64"
      className={`${SIZE_CLASS[size]} shrink-0 drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]`}
      role="img"
      aria-label={`Emblema ${tierId}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={palette.outerA} />
          <stop offset="100%" stopColor={palette.outerB} />
        </linearGradient>
      </defs>

      {/* Outer FC Hex Shield */}
      <polygon
        points="32,3 56,15 52,44 32,60 12,44 8,15"
        fill={`url(#${gradId})`}
        stroke={palette.stroke}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <polygon
        points="32,8 50,18 47,41 32,54 17,41 14,18"
        fill={palette.inner}
        stroke={palette.detail}
        strokeWidth="1.2"
        strokeOpacity="0.65"
        strokeLinejoin="round"
      />

      {/* Center Tier Motif */}
      {tierId === 'AFICIONADO' && (
        <>
          <polygon points="32,18 41,28 32,39 23,28" fill="none" stroke={palette.detail} strokeWidth="2.2" />
          <circle cx="32" cy="28.5" r="3.6" fill={palette.stroke} />
        </>
      )}

      {tierId === 'PRO' && (
        <>
          <path d="M22 33 L32 19 L42 33 L32 39 Z" fill={palette.detail} fillOpacity="0.25" stroke={palette.stroke} strokeWidth="2" />
          <path d="M26 29 L32 23 L38 29" fill="none" stroke={palette.stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}

      {tierId === 'CLASE_MUNDIAL' && (
        <>
          <circle cx="32" cy="29" r="10.5" fill="none" stroke={palette.detail} strokeWidth="1.8" />
          <ellipse cx="32" cy="29" rx="5" ry="10.5" fill="none" stroke={palette.stroke} strokeWidth="1.3" />
          <line x1="21.5" y1="29" x2="42.5" y2="29" stroke={palette.stroke} strokeWidth="1.3" />
        </>
      )}

      {tierId === 'LEGENDARIO' && (
        <>
          <polygon
            points="32,16 36,24 45,25 38,31 40,39 32,35 24,39 26,31 19,25 28,24"
            fill={palette.detail}
            stroke={palette.stroke}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </>
      )}

      {tierId === 'CAMPEON_FC' && (
        <>
          <path
            d="M19 36 L22 21 L28 28 L32 17 L36 28 L42 21 L45 36 Z"
            fill={palette.detail}
            stroke={palette.stroke}
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          <rect x="20" y="38" width="24" height="4" rx="1.5" fill={palette.stroke} />
        </>
      )}

      {/* Division Pips (I, II, III) */}
      {starCount > 0 && (
        <g>
          {Array.from({ length: starCount }).map((_, idx) => {
            const cx = 32 + (idx - (starCount - 1) / 2) * 8;
            return (
              <polygon
                key={idx}
                points={`${cx},43 ${cx + 2.4},46.5 ${cx},50 ${cx - 2.4},46.5`}
                fill={palette.stroke}
              />
            );
          })}
        </g>
      )}
    </svg>
  );
}
