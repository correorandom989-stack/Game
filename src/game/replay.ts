import type { KitColors } from './squad';
import type { TeamId } from './types';

export interface ReplayPlayerPose {
  id: string;
  x: number;
  z: number;
  facing: number;
  kick: number;
  dribble: number;
  tackle: number;
  dive: number;
}

export interface ReplayFrame {
  t: number;
  ball: {
    x: number;
    y: number;
    z: number;
  };
  players: ReplayPlayerPose[];
}

export interface HighlightReplay {
  id: string;
  shareCode?: string;
  title: string;
  scorerName: string;
  scorerNumber: number;
  scoringTeam: TeamId;
  homeTeamName: string;
  awayTeamName: string;
  homeScore: number;
  awayScore: number;
  homeKit: KitColors;
  awayKit: KitColors;
  matchClockLabel: string;
  createdAt: number;
  frames: ReplayFrame[];
}

export function sanitizeHighlightReplay(raw: unknown): HighlightReplay | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<HighlightReplay>;
  if (!Array.isArray(r.frames) || r.frames.length < 4 || r.frames.length > 360) return null;
  const validFrames: ReplayFrame[] = [];
  for (let i = 0; i < r.frames.length; i++) {
    const f = r.frames[i];
    if (!f || typeof f.t !== 'number' || !f.ball || !Array.isArray(f.players)) continue;
    validFrames.push({
      t: Number(f.t) || 0,
      ball: {
        x: Number(f.ball.x) || 0,
        y: Number(f.ball.y) || 0.36,
        z: Number(f.ball.z) || 0,
      },
      players: f.players.slice(0, 12).map((p) => ({
        id: String(p.id || ''),
        x: Number(p.x) || 0,
        z: Number(p.z) || 0,
        facing: Number(p.facing) || 0,
        kick: Number(p.kick) || 0,
        dribble: Number(p.dribble) || 0,
        tackle: Number(p.tackle) || 0,
        dive: Number(p.dive) || 0,
      })),
    });
  }
  if (validFrames.length < 4) return null;
  return {
    id: String(r.id || `rep-${Date.now()}`).slice(0, 32),
    shareCode: typeof r.shareCode === 'string' ? r.shareCode.slice(0, 16) : undefined,
    title: String(r.title || 'Gol destacado').slice(0, 64),
    scorerName: String(r.scorerName || 'Jugador').slice(0, 20),
    scorerNumber: Number(r.scorerNumber) || 9,
    scoringTeam: r.scoringTeam === 'AWAY' ? 'AWAY' : 'HOME',
    homeTeamName: String(r.homeTeamName || 'Equipo Azul').slice(0, 20),
    awayTeamName: String(r.awayTeamName || 'Equipo Rojo').slice(0, 20),
    homeScore: Number(r.homeScore) || 0,
    awayScore: Number(r.awayScore) || 0,
    homeKit: {
      primary: typeof r.homeKit?.primary === 'string' ? r.homeKit.primary : '#1d6ff2',
      secondary: typeof r.homeKit?.secondary === 'string' ? r.homeKit.secondary : '#ffffff',
    },
    awayKit: {
      primary: typeof r.awayKit?.primary === 'string' ? r.awayKit.primary : '#e11d48',
      secondary: typeof r.awayKit?.secondary === 'string' ? r.awayKit.secondary : '#f8fafc',
    },
    matchClockLabel: String(r.matchClockLabel || '00:00').slice(0, 12),
    createdAt: Number(r.createdAt) || Date.now(),
    frames: validFrames,
  };
}
