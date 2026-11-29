import { Check, Copy, Film, Gauge, Share2, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type { HighlightReplay } from '../game/replay';
import { getContrastTextColor } from '../game/squad';

interface ActiveReplayHudProps {
  replay: HighlightReplay;
  progress: number;
  slowMo: boolean;
  onToggleSlowMo: () => void;
  onStop: () => void;
}

export function ActiveReplayHud({
  replay,
  progress,
  slowMo,
  onToggleSlowMo,
  onStop,
}: ActiveReplayHudProps) {
  const [sharing, setSharing] = useState(false);
  const [shareCode, setShareCode] = useState<string | null>(replay.shareCode ?? null);
  const [copied, setCopied] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);

  const homeText = getContrastTextColor(replay.homeKit.primary);
  const awayText = getContrastTextColor(replay.awayKit.primary);

  const handleShare = async () => {
    if (sharing) return;
    setSharing(true);
    setShareError(null);
    try {
      let code = shareCode;
      if (!code) {
        const res = await fetch('/api/replays', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ replay }),
        });
        const data = (await res.json()) as { code?: string; error?: string };
        if (!res.ok || !data.code) {
          setShareError(data.error || 'No se pudo generar el enlace.');
          setSharing(false);
          return;
        }
        code = data.code;
        replay.shareCode = code;
        setShareCode(code);
      }

      const url = `${window.location.origin}/?replay=${encodeURIComponent(code)}`;
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: `Estadio Pro 3D · ${replay.title}`,
            text: `Mira este gol en Estadio Pro 3D (Código: ${code})`,
            url,
          });
          setCopied(true);
          setTimeout(() => setCopied(false), 2400);
          return;
        } catch {
          // Fallback to clipboard copy if user cancels native share sheet
        }
      }

      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2400);
      }
    } catch {
      setShareError('Error de conexión al compartir.');
    } finally {
      setSharing(false);
    }
  };

  const shareUrl = shareCode ? `${window.location.origin}/?replay=${shareCode}` : null;

  return (
    <div className="pointer-events-none absolute inset-0 z-35 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Broadcast Replay Bar */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300/35 bg-slate-950/92 px-3.5 py-2 shadow-2xl">
        <div className="flex items-center gap-2.5">
          <span className="flex items-center gap-1 rounded bg-amber-400 px-2 py-0.5 font-display text-xs font-extrabold tracking-wider text-slate-950">
            <Film className="h-3.5 w-3.5" />
            REPETICIÓN 3D
          </span>
          <span className="text-xs sm:text-sm font-bold text-white">{replay.title}</span>
          <span className="font-mono text-[11px] text-slate-400">{replay.matchClockLabel}</span>
        </div>

        <div className="flex items-center overflow-hidden rounded-md border border-white/15 text-xs font-bold">
          <span
            className="px-2 py-0.5"
            style={{ backgroundColor: replay.homeKit.primary, color: homeText }}
          >
            {replay.homeTeamName.slice(0, 8)} {replay.homeScore}
          </span>
          <span
            className="px-2 py-0.5"
            style={{ backgroundColor: replay.awayKit.primary, color: awayText }}
          >
            {replay.awayScore} {replay.awayTeamName.slice(0, 8)}
          </span>
        </div>
      </div>

      {/* Bottom Scrubber & Share Controls */}
      <div className="pointer-events-auto mx-auto flex w-full max-w-xl flex-col gap-2 rounded-xl border border-white/15 bg-slate-950/92 p-3 shadow-2xl">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full bg-gradient-to-r from-sky-400 to-amber-400 transition-[width] duration-75"
            style={{ width: `${Math.round(progress * 100)}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleSlowMo}
              className={`flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-bold cursor-pointer ${
                slowMo
                  ? 'border-amber-300/60 bg-amber-500/20 text-amber-200'
                  : 'border-white/15 bg-slate-900 text-slate-200'
              }`}
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>{slowMo ? 'Cámara Lenta 0.5x' : 'Velocidad 1.0x'}</span>
            </button>

            <button
              type="button"
              onClick={handleShare}
              disabled={sharing}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/20 px-3 text-xs font-bold text-sky-200 hover:bg-sky-500/30 cursor-pointer disabled:opacity-50"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Share2 className="h-3.5 w-3.5" />}
              <span>{sharing ? 'Generando...' : copied ? 'Enlace Copiado' : 'Compartir'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onStop}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>Cerrar Repetición</span>
          </button>
        </div>

        {(shareUrl || shareError) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/90 px-3 py-1.5 text-[11px]">
            {shareError ? (
              <span className="text-rose-300">{shareError}</span>
            ) : (
              <>
                <span className="truncate font-mono text-sky-300">{shareUrl}</span>
                <button
                  type="button"
                  onClick={() => {
                    if (shareUrl && navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(shareUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }
                  }}
                  className="flex shrink-0 items-center gap-1 rounded border border-white/15 bg-slate-950 px-2 py-0.5 font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Copy className="h-3 w-3" />
                  <span>Código {shareCode}</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface ReplayVaultModalProps {
  open: boolean;
  replays: HighlightReplay[];
  onClose: () => void;
  onPlayReplay: (replay: HighlightReplay) => void;
}

export function ReplayVaultModal({ open, replays, onClose, onPlayReplay }: ReplayVaultModalProps) {
  const [codeInput, setCodeInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleLoadCode = async () => {
    const clean = codeInput.trim().toUpperCase();
    if (!clean || loading) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/replays/${encodeURIComponent(clean)}`);
      const data = (await res.json()) as { replay?: HighlightReplay; error?: string };
      if (!res.ok || !data.replay) {
        setErrorMsg(data.error || 'Código de repetición no encontrado.');
      } else {
        onClose();
        onPlayReplay(data.replay);
      }
    } catch {
      setErrorMsg('Error al buscar repetición.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/82 p-4">
      <div className="w-full max-w-lg overflow-hidden rounded-xl border border-white/15 bg-slate-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Film className="h-5 w-5 text-amber-400" />
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-white">
              REPETICIONES COMPARTIBLES
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar repeticiones"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Open Shared Code */}
          <div className="rounded-lg border border-white/10 bg-slate-900/65 p-3">
            <label className="mb-1.5 block text-xs font-bold tracking-wider text-slate-300 uppercase">
              Abrir repetición por código compartido
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Ej. A7K9P2"
                maxLength={12}
                className="h-9 flex-1 rounded-lg border border-white/15 bg-slate-950 px-3 font-mono text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleLoadCode}
                disabled={loading || !codeInput.trim()}
                className="h-9 rounded-lg bg-sky-500 px-4 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-45 cursor-pointer"
              >
                {loading ? 'Buscando...' : 'Ver 3D'}
              </button>
            </div>
            {errorMsg && <p className="mt-1.5 text-xs text-rose-400">{errorMsg}</p>}
          </div>

          {/* Local Match Highlights */}
          <div>
            <div className="mb-2 text-xs font-bold tracking-wider text-slate-400 uppercase">
              Goles Recientes ({replays.length})
            </div>
            {replays.length === 0 ? (
              <div className="rounded-lg border border-white/10 bg-slate-900/40 p-4 text-center text-xs text-slate-400">
                Anota un gol en cualquier partido para guardar automáticamente su repetición 3D compartible.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {replays.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-slate-900/80 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-white">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                        <span className="truncate">{rep.title}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {rep.homeTeamName} {rep.homeScore} - {rep.awayScore} {rep.awayTeamName} · Min {rep.matchClockLabel}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onPlayReplay(rep);
                      }}
                      className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-300 cursor-pointer"
                    >
                      Reproducir
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
