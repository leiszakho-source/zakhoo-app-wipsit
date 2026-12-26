import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  ActiveLightMode,
  ClientMessage,
  LightMode,
  LiveEventEntry,
  PresenceStats,
  ScheduleConfig,
  ServerMessage,
  ServerShowState,
} from './src/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_HISTORY_ENTRIES = 20;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;

const VALID_ACTIVE_MODES: ReadonlySet<ActiveLightMode> = new Set([
  'white',
  'red',
  'alternate',
  'strobe_white',
  'strobe_red',
  'pulse_rw',
  'sos',
]);

// --- Admin Credential Storage (no hardcoded plaintext passcodes) ---
interface ScryptCredential {
  salt: string;
  hash: string;
}

let claimedCredential: ScryptCredential | null = null;
const activeSessions = new Map<string, number>(); // token -> expiresAt
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE ?? '').trim();
}

function isAdminConfigured(): boolean {
  return getEnvPasscode().length > 0 || claimedCredential !== null;
}

function hashPasscodeWithSalt(passcode: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(passcode, Buffer.from(saltHex, 'hex'), 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

async function verifyAdminPasscode(candidate: string): Promise<boolean> {
  const trimmed = candidate.trim();
  if (!trimmed) return false;

  const envCode = getEnvPasscode();
  if (envCode.length > 0) {
    return timingSafeEqualStrings(trimmed, envCode);
  }

  if (claimedCredential) {
    const derived = await hashPasscodeWithSalt(trimmed, claimedCredential.salt);
    const stored = Buffer.from(claimedCredential.hash, 'hex');
    if (derived.length !== stored.length) return false;
    return crypto.timingSafeEqual(derived, stored);
  }

  return false;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 0 ? token : null;
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const expiresAt = activeSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

function createSession(): { token: string; expiresAt: number } {
  const now = Date.now();
  // Prune expired sessions opportunistically
  for (const [key, exp] of activeSessions.entries()) {
    if (now > exp) activeSessions.delete(key);
  }
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = now + SESSION_TTL_MS;
  activeSessions.set(token, expiresAt);
  return { token, expiresAt };
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({ error: 'پاسپۆرد نەهاتییە پشتڕاستکرن یان دەمێ وێ ب دوماهیک هاتییە.' });
    return;
  }
  next();
}

function getClientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const entry = loginAttempts.get(ip);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    loginAttempts.delete(ip);
    return false;
  }
  return entry.count >= MAX_LOGIN_ATTEMPTS;
}

function recordFailedLogin(ip: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip: string): void {
  loginAttempts.delete(ip);
}

// --- Input Sanitization Helpers ---
function sanitizeMessage(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, 120);
}

function sanitizeSpeedMs(input: unknown): number {
  const num = Number(input);
  if (!Number.isFinite(num)) return 400;
  return Math.round(Math.min(2000, Math.max(80, num)));
}

function sanitizeDurationSec(input: unknown): number {
  const num = Number(input);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(Math.min(3600, Math.max(1, num)));
}

function sanitizeActiveMode(input: unknown): ActiveLightMode {
  if (typeof input === 'string' && VALID_ACTIVE_MODES.has(input as ActiveLightMode)) {
    return input as ActiveLightMode;
  }
  return 'alternate';
}

// --- Server-Authoritative Live Show State ---
const showState: ServerShowState = {
  active: false,
  mode: 'off',
  torchEnabled: true,
  speedMs: 400,
  startedAt: null,
  endsAt: null,
  message: '',
  schedule: null,
  revision: 1,
  history: [],
};

let scheduleTimer: ReturnType<typeof setTimeout> | null = null;
let autoStopTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimers(): void {
  if (scheduleTimer) {
    clearTimeout(scheduleTimer);
    scheduleTimer = null;
  }
  if (autoStopTimer) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
}

function clearScheduleTimer(): void {
  if (scheduleTimer) {
    clearTimeout(scheduleTimer);
    scheduleTimer = null;
  }
}

function clearAutoStopTimer(): void {
  if (autoStopTimer) {
    clearTimeout(autoStopTimer);
    autoStopTimer = null;
  }
}

function pushHistory(
  type: LiveEventEntry['type'],
  mode: LightMode,
  torchEnabled: boolean,
  message: string
): void {
  showState.history.unshift({
    id: crypto.randomUUID(),
    type,
    mode,
    torchEnabled,
    message,
    timestamp: Date.now(),
  });
  if (showState.history.length > MAX_HISTORY_ENTRIES) {
    showState.history.length = MAX_HISTORY_ENTRIES;
  }
}

function bumpRevision(): void {
  showState.revision += 1;
}

// --- WebSocket Presence Registry ---
interface ClientMeta {
  ready: boolean;
  torchCapable: boolean;
}

const clients = new Map<WebSocket, ClientMeta>();
let wss: WebSocketServer | null = null;

function getPresenceStats(): PresenceStats {
  let onlineCount = 0;
  let readyCount = 0;
  let torchCapableCount = 0;
  for (const [ws, meta] of clients.entries()) {
    if (ws.readyState === WebSocket.OPEN) {
      onlineCount += 1;
      if (meta.ready) readyCount += 1;
      if (meta.torchCapable) torchCapableCount += 1;
    }
  }
  return { onlineCount, readyCount, torchCapableCount };
}

function broadcastJson(payload: ServerMessage): void {
  const encoded = JSON.stringify(payload);
  for (const ws of clients.keys()) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
    }
  }
}

function broadcastState(): void {
  broadcastJson({
    type: 'state:updated',
    state: showState,
    serverTime: Date.now(),
  });
}

function broadcastPresence(): void {
  broadcastJson({
    type: 'presence:updated',
    presence: getPresenceStats(),
  });
}

function activateShow(options: {
  mode: ActiveLightMode;
  torchEnabled: boolean;
  speedMs: number;
  durationSec: number;
  message: string;
  source: 'trigger' | 'schedule';
  exactStartAt?: number;
}): void {
  clearAutoStopTimer();
  const now = Date.now();
  const startedAt = options.exactStartAt ?? now;
  const endsAt = options.durationSec > 0 ? startedAt + options.durationSec * 1000 : null;

  showState.active = true;
  showState.mode = options.mode;
  showState.torchEnabled = options.torchEnabled;
  showState.speedMs = options.speedMs;
  showState.startedAt = startedAt;
  showState.endsAt = endsAt;
  showState.message = options.message;
  if (options.source === 'schedule') {
    showState.schedule = null;
  }

  pushHistory(options.source, options.mode, options.torchEnabled, options.message);
  bumpRevision();
  broadcastState();

  if (endsAt !== null) {
    const remaining = Math.max(0, endsAt - Date.now());
    autoStopTimer = setTimeout(() => {
      stopShow('complete');
    }, remaining);
  }
}

function stopShow(reason: 'stop' | 'complete' = 'stop'): void {
  clearAutoStopTimer();
  const prevMode = showState.mode;
  const prevTorch = showState.torchEnabled;

  showState.active = false;
  showState.mode = 'off';
  showState.startedAt = null;
  showState.endsAt = null;
  showState.message = '';

  pushHistory(reason, prevMode, prevTorch, reason === 'complete' ? 'Auto completed' : '');
  bumpRevision();
  broadcastState();
}

function armSchedule(schedule: ScheduleConfig): void {
  clearScheduleTimer();
  showState.schedule = schedule;
  pushHistory('schedule', schedule.mode, schedule.torchEnabled, schedule.message);
  bumpRevision();
  broadcastState();

  const delayMs = schedule.targetTimestamp - Date.now();
  // Node.js setTimeout overflows above ~2^31 - 1 (~24.8 days)
  const MAX_TIMEOUT_MS = 2_147_000_000;

  const tickSchedule = () => {
    const active = showState.schedule;
    if (!active || active.id !== schedule.id) return;
    const remaining = active.targetTimestamp - Date.now();
    if (remaining <= 20) {
      activateShow({
        mode: active.mode,
        torchEnabled: active.torchEnabled,
        speedMs: active.speedMs,
        durationSec: active.durationSec,
        message: active.message,
        source: 'schedule',
        exactStartAt: active.targetTimestamp,
      });
    } else {
      scheduleTimer = setTimeout(tickSchedule, Math.min(remaining, MAX_TIMEOUT_MS));
    }
  };

  scheduleTimer = setTimeout(tickSchedule, Math.min(Math.max(0, delayMs), MAX_TIMEOUT_MS));
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // --- Public Time & State Endpoints ---
  app.get('/api/time', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ serverTime: Date.now() });
  });

  app.get('/api/state', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      state: showState,
      presence: getPresenceStats(),
      serverTime: Date.now(),
    });
  });

  // --- Admin Auth Endpoints ---
  app.get('/api/admin/status', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const configured = isAdminConfigured();
    const token = extractBearerToken(req);
    res.json({
      configured,
      needsSetup: !configured,
      authenticated: isTokenValid(token),
    });
  });

  app.post('/api/admin/setup', async (req: Request, res: Response) => {
    if (isAdminConfigured()) {
      res.status(403).json({ error: 'پاسپۆردێ ئەدمینی بەری نوکە هاتییە دانان.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 4 || passcode.length > 64) {
      res.status(400).json({ error: 'پاسپۆرد پێدڤییە ل ناڤبەرا ٤ هەتا ٦٤ پیت یان ژماران بیت.' });
      return;
    }

    try {
      const salt = crypto.randomBytes(16).toString('hex');
      const derived = await hashPasscodeWithSalt(passcode, salt);
      claimedCredential = { salt, hash: derived.toString('hex') };
      const session = createSession();
      res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
    } catch {
      res.status(500).json({ error: 'خەلەتی د تۆمارکرنا پاسپۆردێ دا چێبوو.' });
    }
  });

  app.post('/api/admin/login', async (req: Request, res: Response) => {
    const ip = getClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ error: 'گەلەک هەوڵدانێن شاش هاتنە کرن. تکایە چەند خولەکان چاڤەڕێ بە.' });
      return;
    }

    if (!isAdminConfigured()) {
      res.status(400).json({ error: 'پاسپۆردێ ئەدمینی هێشتا نەهاتییە دانان.', needsSetup: true });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    try {
      const valid = await verifyAdminPasscode(passcode);
      if (!valid) {
        recordFailedLogin(ip);
        res.status(401).json({ error: 'پاسپۆرد شاشە! تکایە دووبارە هەولبدە.' });
        return;
      }
      clearLoginAttempts(ip);
      const session = createSession();
      res.json({ ok: true, token: session.token, expiresAt: session.expiresAt });
    } catch {
      res.status(500).json({ error: 'خەلەتی د چوونەژوورێ دا چێبوو.' });
    }
  });

  app.post('/api/admin/logout', (req: Request, res: Response) => {
    const token = extractBearerToken(req);
    if (token) {
      activeSessions.delete(token);
    }
    res.json({ ok: true });
  });

  // --- Protected Admin Broadcast Routes ---
  app.post('/api/admin/trigger', requireAdminAuth, (req: Request, res: Response) => {
    const mode = sanitizeActiveMode(req.body?.mode);
    const torchEnabled = Boolean(req.body?.torchEnabled ?? true);
    const speedMs = sanitizeSpeedMs(req.body?.speedMs);
    const durationSec = sanitizeDurationSec(req.body?.durationSec);
    const message = sanitizeMessage(req.body?.message);

    // Optional: clear pending schedule if requested
    if (req.body?.clearSchedule === true && showState.schedule) {
      clearScheduleTimer();
      showState.schedule = null;
    }

    activateShow({
      mode,
      torchEnabled,
      speedMs,
      durationSec,
      message,
      source: 'trigger',
    });

    res.json({ ok: true, state: showState, serverTime: Date.now() });
  });

  app.post('/api/admin/stop', requireAdminAuth, (req: Request, res: Response) => {
    if (req.body?.clearSchedule === true) {
      clearScheduleTimer();
      showState.schedule = null;
    }
    stopShow('stop');
    res.json({ ok: true, state: showState, serverTime: Date.now() });
  });

  app.post('/api/admin/schedule', requireAdminAuth, (req: Request, res: Response) => {
    const rawTarget = Number(req.body?.targetTimestamp);
    const now = Date.now();
    const maxFuture = now + 366 * 24 * 60 * 60 * 1000;

    if (!Number.isFinite(rawTarget) || rawTarget <= now + 1000 || rawTarget > maxFuture) {
      res.status(400).json({ error: 'دەمێ دیارکری پێدڤییە ل پاشەرۆژێ بیت (هەرە کێم ٢ چرکە ژ نوکە پاشتر).' });
      return;
    }

    const schedule: ScheduleConfig = {
      id: crypto.randomUUID(),
      targetTimestamp: Math.round(rawTarget),
      mode: sanitizeActiveMode(req.body?.mode),
      torchEnabled: Boolean(req.body?.torchEnabled ?? true),
      speedMs: sanitizeSpeedMs(req.body?.speedMs),
      durationSec: sanitizeDurationSec(req.body?.durationSec),
      message: sanitizeMessage(req.body?.message),
      createdAt: now,
    };

    armSchedule(schedule);
    res.json({ ok: true, state: showState, serverTime: Date.now() });
  });

  app.delete('/api/admin/schedule', requireAdminAuth, (_req: Request, res: Response) => {
    clearScheduleTimer();
    showState.schedule = null;
    bumpRevision();
    broadcastState();
    res.json({ ok: true, state: showState, serverTime: Date.now() });
  });

  // --- Attach Vite Dev Middleware or Static Production Build ---
  const server = http.createServer(app);

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  // --- WebSocket Server for Real-Time Synchronization ---
  wss = new WebSocketServer({ server, path: '/ws' });

  const heartbeatInterval = setInterval(() => {
    for (const ws of clients.keys()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.ping();
      }
    }
  }, 25000);

  wss.on('connection', (ws: WebSocket) => {
    clients.set(ws, { ready: false, torchCapable: false });

    const initMsg: ServerMessage = {
      type: 'init',
      state: showState,
      presence: getPresenceStats(),
      serverTime: Date.now(),
    };
    ws.send(JSON.stringify(initMsg));
    broadcastPresence();

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as ClientMessage;
        if (parsed.type === 'ping' && typeof parsed.clientSentAt === 'number') {
          const pong: ServerMessage = {
            type: 'pong',
            clientSentAt: parsed.clientSentAt,
            serverTime: Date.now(),
          };
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(pong));
          }
        } else if (parsed.type === 'presence:update') {
          const meta = clients.get(ws);
          if (meta) {
            meta.ready = Boolean(parsed.ready);
            meta.torchCapable = Boolean(parsed.torchCapable);
            broadcastPresence();
          }
        }
      } catch {
        // Ignore malformed client frames
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcastPresence();
    });

    ws.on('error', () => {
      clients.delete(ws);
      broadcastPresence();
    });
  });

  server.on('close', () => {
    clearInterval(heartbeatInterval);
    clearTimers();
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ronahiya Live server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
