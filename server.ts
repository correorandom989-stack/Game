import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import type { ClientWsMessage } from './src/game/onlineProtocol.ts';
import { sanitizeHighlightReplay, type HighlightReplay } from './src/game/replay.ts';
import type { TeamRoster } from './src/game/squad.ts';
import { OnlineRoomManager } from './src/server/roomManager.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SQUAD_STORE_PATH = path.join(__dirname, '.online-squads.json');
const REPLAY_STORE_PATH = path.join(__dirname, '.online-replays.json');

const savedSquads = new Map<string, { code: string; roster: TeamRoster; updatedAt: number }>();
const savedReplays = new Map<string, { code: string; replay: HighlightReplay; createdAt: number }>();

function loadSavedSquads(): void {
  try {
    if (fs.existsSync(SQUAD_STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(SQUAD_STORE_PATH, 'utf-8')) as Array<{
        code: string;
        roster: TeamRoster;
        updatedAt: number;
      }>;
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (item && item.code && item.roster) {
            savedSquads.set(item.code.toUpperCase(), item);
          }
        }
      }
    }
  } catch {
    // Start with empty saved squad cache
  }
}

function persistSavedSquads(): void {
  try {
    const list = Array.from(savedSquads.values()).slice(-200);
    fs.writeFileSync(SQUAD_STORE_PATH, JSON.stringify(list), 'utf-8');
  } catch {
    // Non-fatal persistence error
  }
}

function loadSavedReplays(): void {
  try {
    if (fs.existsSync(REPLAY_STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(REPLAY_STORE_PATH, 'utf-8')) as Array<{
        code: string;
        replay: HighlightReplay;
        createdAt: number;
      }>;
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (item && item.code && item.replay) {
            savedReplays.set(item.code.toUpperCase(), item);
          }
        }
      }
    }
  } catch {
    // Start with empty replay cache
  }
}

function persistSavedReplays(): void {
  try {
    const list = Array.from(savedReplays.values()).slice(-150);
    fs.writeFileSync(REPLAY_STORE_PATH, JSON.stringify(list), 'utf-8');
  } catch {
    // Non-fatal persistence error
  }
}

loadSavedSquads();
loadSavedReplays();

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  const roomManager = new OnlineRoomManager();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: roomManager.listRooms() });
  });

  app.get('/api/squads/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const found = savedSquads.get(code);
    if (!found) {
      res.status(404).json({ error: 'No se encontró ninguna plantilla con ese código.' });
      return;
    }
    res.json({ code: found.code, roster: found.roster });
  });

  app.post('/api/squads', (req, res) => {
    const body = req.body as { code?: string; roster?: TeamRoster };
    if (!body?.roster || !Array.isArray(body.roster.starters) || !Array.isArray(body.roster.bench)) {
      res.status(400).json({ error: 'Plantilla inválida.' });
      return;
    }
    const cleanCode =
      (body.code || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 12) || `CLUB-${Math.floor(100 + Math.random() * 900)}`;

    const entry = { code: cleanCode, roster: body.roster, updatedAt: Date.now() };
    savedSquads.set(cleanCode, entry);
    persistSavedSquads();
    res.json({ code: cleanCode, roster: entry.roster });
  });

  app.get('/api/replays/:code', (req, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const found = savedReplays.get(code);
    if (!found) {
      res.status(404).json({ error: 'No se encontró ninguna repetición con ese código.' });
      return;
    }
    res.json({ code: found.code, replay: found.replay });
  });

  app.post('/api/replays', (req, res) => {
    const body = req.body as { replay?: unknown };
    const cleanReplay = sanitizeHighlightReplay(body?.replay);
    if (!cleanReplay) {
      res.status(400).json({ error: 'Repetición inválida.' });
      return;
    }
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    cleanReplay.shareCode = code;
    savedReplays.set(code, { code, replay: cleanReplay, createdAt: Date.now() });
    persistSavedReplays();
    res.json({ code, replay: cleanReplay });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as ClientWsMessage;
        roomManager.handleMessage(ws, msg);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      roomManager.handleDisconnect(ws);
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Estadio Pro 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
