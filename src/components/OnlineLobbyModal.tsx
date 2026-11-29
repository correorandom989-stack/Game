import { Check, Copy, Globe, RefreshCw, Users, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { OnlineRoomLobby, OnlineRoomSummary } from '../game/onlineProtocol';

interface OnlineLobbyModalProps {
  open: boolean;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  lobby: OnlineRoomLobby | null;
  errorMsg: string | null;
  onClose: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onStartOnlineMatch: () => void;
  onOpenSquadModal: () => void;
}

export function OnlineLobbyModal({
  open,
  playerName,
  onChangePlayerName,
  lobby,
  errorMsg,
  onClose,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartOnlineMatch,
  onOpenSquadModal,
}: OnlineLobbyModalProps) {
  const [joinCode, setJoinCode] = useState('');
  const [rooms, setRooms] = useState<OnlineRoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [copied, setCopied] = useState(false);

  const fetchRooms = useCallback(async () => {
    setLoadingRooms(true);
    try {
      const res = await fetch('/api/rooms');
      if (res.ok) {
        const data = (await res.json()) as { rooms: OnlineRoomSummary[] };
        setRooms(data.rooms || []);
      }
    } catch {
      // Ignore network hiccup
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  useEffect(() => {
    if (!open || lobby) return;
    fetchRooms();
    const timer = setInterval(fetchRooms, 4000);
    return () => clearInterval(timer);
  }, [open, lobby, fetchRooms]);

  if (!open) return null;

  const handleCopyCode = () => {
    if (!lobby) return;
    navigator.clipboard?.writeText(lobby.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/84 p-4">
      <div className="flex w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-white/15 bg-slate-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Globe className="h-5 w-5 text-emerald-400" />
            <h2 className="font-display text-2xl font-extrabold tracking-wide text-white">
              MULTIJUGADOR ONLINE 1V1
            </h2>
          </div>
          <button
            type="button"
            onClick={lobby ? onLeaveRoom : onClose}
            aria-label="Cerrar sala online"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-slate-900 text-slate-200 hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="border-b border-rose-500/30 bg-rose-950/60 px-5 py-2 text-xs font-semibold text-rose-200">
            {errorMsg}
          </div>
        )}

        {!lobby ? (
          <div className="space-y-4 p-5">
            {/* Nickname & Actions */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">Tu Nombre / Club</label>
                <input
                  type="text"
                  value={playerName}
                  maxLength={16}
                  onChange={(e) => onChangePlayerName(e.target.value)}
                  placeholder="Tu nombre"
                  className="h-10 rounded-lg border border-white/15 bg-slate-900 px-3 text-sm font-semibold text-white focus:border-sky-400 focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-300">Unirse con Código</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={joinCode}
                    maxLength={6}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="EJ. A4K9"
                    className="h-10 flex-1 rounded-lg border border-white/15 bg-slate-900 px-3 font-mono text-sm font-bold tracking-widest text-white uppercase focus:border-sky-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={!joinCode.trim()}
                    onClick={() => onJoinRoom(joinCode)}
                    className="h-10 rounded-lg bg-sky-500 px-4 font-display text-base font-bold tracking-wider text-slate-950 hover:bg-sky-400 disabled:opacity-45 cursor-pointer"
                  >
                    ENTRAR
                  </button>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onCreateRoom}
                className="flex-1 rounded-lg bg-emerald-500 px-5 py-2.5 font-display text-lg font-bold tracking-wider text-slate-950 hover:bg-emerald-400 cursor-pointer whitespace-nowrap"
              >
                CREAR SALA ONLINE
              </button>
              <button
                type="button"
                onClick={onOpenSquadModal}
                className="flex items-center gap-2 rounded-lg border border-white/15 bg-slate-900 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <Users className="h-4 w-4 text-sky-400" />
                <span>Editar Mi Plantilla</span>
              </button>
            </div>

            {/* Active Public Rooms */}
            <div className="rounded-lg border border-white/10 bg-slate-900/60 p-3.5">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-xs font-bold tracking-wider text-slate-300 uppercase">
                  Salas Públicas Activas ({rooms.length})
                </span>
                <button
                  type="button"
                  onClick={fetchRooms}
                  disabled={loadingRooms}
                  className="flex items-center gap-1 text-xs font-semibold text-sky-400 hover:text-sky-300 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loadingRooms ? 'animate-spin' : ''}`} />
                  <span>Actualizar</span>
                </button>
              </div>

              {rooms.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No hay salas esperando ahora. Crea una y comparte el código de sala con otro jugador.
                </p>
              ) : (
                <div className="max-h-44 space-y-2 overflow-y-auto">
                  {rooms.map((r) => (
                    <div
                      key={r.code}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-950/90 px-3 py-2"
                    >
                      <div className="flex items-center gap-3">
                        <span className="rounded bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-sky-300">
                          {r.code}
                        </span>
                        <div>
                          <div className="text-xs font-bold text-white">
                            {r.hostName} {r.guestName ? `vs ${r.guestName}` : '(esperando rival)'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {Math.floor(r.durationSeconds / 60)} min · Clima {r.weatherMode}
                          </div>
                        </div>
                      </div>

                      {r.status === 'WAITING' && !r.guestName ? (
                        <button
                          type="button"
                          onClick={() => onJoinRoom(r.code)}
                          className="rounded-md bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 cursor-pointer"
                        >
                          Unirse
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-amber-300">En juego</span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          /* Inside Lobby */
          <div className="space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-400/25 bg-emerald-950/25 px-4 py-3">
              <div>
                <div className="text-[11px] font-semibold tracking-wider text-emerald-300 uppercase">
                  Código de Sala
                </div>
                <div className="font-mono text-2xl font-extrabold tracking-widest text-white">
                  {lobby.code}
                </div>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Copiado' : 'Copiar código'}</span>
              </button>
            </div>

            {/* Both Squads Preview */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-sky-400/30 bg-slate-900/75 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-400">EQUIPO AZUL (LOCAL)</span>
                  {lobby.myTeam === 'HOME' && (
                    <span className="text-[11px] font-bold text-emerald-400">Tú</span>
                  )}
                </div>
                <div className="mt-1 text-base font-bold text-white">{lobby.hostName}</div>
                <div className="mt-2 space-y-1 text-xs text-slate-300">
                  {lobby.homeRoster.starters.map((m) => (
                    <div key={m.id} className="flex justify-between">
                      <span>
                        #{m.number} {m.name}
                      </span>
                      <span className="text-slate-400">{m.positionLabel}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-rose-400/30 bg-slate-900/75 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-rose-400">EQUIPO ROJO (VISITANTE)</span>
                  {lobby.myTeam === 'AWAY' && (
                    <span className="text-[11px] font-bold text-emerald-400">Tú</span>
                  )}
                </div>
                <div className="mt-1 text-base font-bold text-white">
                  {lobby.guestName ?? 'Esperando rival...'}
                </div>
                <div className="mt-2 space-y-1 text-xs text-slate-300">
                  {lobby.awayRoster.starters.map((m) => (
                    <div key={m.id} className="flex justify-between">
                      <span>
                        #{m.number} {m.name}
                      </span>
                      <span className="text-slate-400">{m.positionLabel}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenSquadModal}
                  className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-900 px-3.5 py-2.5 text-xs font-bold text-slate-200 hover:bg-slate-800 cursor-pointer"
                >
                  <Users className="h-4 w-4 text-sky-400" />
                  <span>Plantilla y Nombres</span>
                </button>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="rounded-lg border border-rose-500/30 bg-rose-950/30 px-3.5 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-900/40 cursor-pointer"
                >
                  Salir
                </button>
              </div>

              {lobby.myTeam === 'HOME' ? (
                <button
                  type="button"
                  onClick={onStartOnlineMatch}
                  className="rounded-lg bg-emerald-500 px-6 py-2.5 font-display text-lg font-bold tracking-wider text-slate-950 hover:bg-emerald-400 cursor-pointer"
                >
                  {lobby.guestName ? 'INICIAR 1V1 ONLINE' : 'INICIAR SALA (RIVAL PUEDE UNIRSE)'}
                </button>
              ) : (
                <span className="text-xs font-semibold text-amber-300">
                  Esperando a que el anfitrión inicie el partido...
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
