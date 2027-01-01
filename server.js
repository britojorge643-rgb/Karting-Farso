import express from 'express';
import http from 'http';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});
app.use(express.json({ limit: '2mb' }));

// Persistent JSON data files (with safe initialization)
const DATA_DIR = path.join(__dirname, 'data');
const TRACKS_FILE = path.join(DATA_DIR, 'custom-tracks.json');
const RECORDS_FILE = path.join(DATA_DIR, 'records.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJson(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  try {
    ensureDataDir();
    const payload = JSON.stringify(data, null, 2);
    fs.writeFileSync(tmpPath, payload, 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    console.warn('Could not persist file:', filePath, err.message);
  }
}

// Creator authentication (server-side only; salted scrypt hash fallback)
const CREATOR_EMAIL = (process.env.CREATOR_EMAIL || 'britojorge643@gmail.com').trim().toLowerCase();
const FALLBACK_SALT = '357210b63f6c994b144a721da9fb5664';
const FALLBACK_HASH = 'ed5f934e423e3d71ad9b45e8bb95720d793dcdfbc726858956b964cd864bb7656ec2af0487737256f3bd73554908380544f0890acaccb1774e0093df8868d535';
const creatorSessions = new Map();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

function verifyCreatorPassword(password) {
  if (typeof password !== 'string' || !password.length) return false;
  if (process.env.CREATOR_PASSWORD && process.env.CREATOR_PASSWORD.length > 0) {
    const a = Buffer.from(password, 'utf8');
    const b = Buffer.from(process.env.CREATOR_PASSWORD, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const derived = crypto.scryptSync(password, FALLBACK_SALT, 64);
  const expected = Buffer.from(FALLBACK_HASH, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function getCreatorSession(req) {
  const authHeader = req.headers.authorization || '';
  let token = '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  }
  if (!token) {
    token = parseCookies(req.headers.cookie).apex_creator_token || '';
  }
  if (!token) return null;
  const session = creatorSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    creatorSessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function requireCreator(req, res, next) {
  const session = getCreatorSession(req);
  if (!session) {
    return res.status(401).json({ error: 'Debes iniciar sesión como creador.' });
  }
  req.creatorSession = session;
  return next();
}

function safeColor(c, fallback) {
  return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c.trim()) ? c.trim() : fallback;
}

function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizePilotName(name) {
  const cleaned = String(name ?? '').replace(/[^\p{L}\p{N}\s._-]/gu, '').trim().slice(0, 18);
  return cleaned || 'Piloto';
}

function sanitizeRoomCode(code) {
  const cleaned = String(code ?? '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
  return cleaned || 'PUBLICA';
}

const LIVERY_PRESETS = {
  scuderia: { primary: '#c81d25', secondary: '#14171f', accent: '#f5b700', number: '07' },
  silver: { primary: '#cbd5e1', secondary: '#1e293b', accent: '#38bdf8', number: '44' },
  papaya: { primary: '#f97316', secondary: '#0f172a', accent: '#38bdf8', number: '04' },
  azure: { primary: '#1d4ed8', secondary: '#0f172a', accent: '#facc15', number: '01' },
  emerald: { primary: '#15803d', secondary: '#0f172a', accent: '#a3e635', number: '14' },
};

function sanitizeLivery(raw) {
  if (raw && typeof raw === 'object') {
    const num = String(raw.number ?? '07').replace(/\D/g, '').slice(0, 2) || '07';
    return {
      id: typeof raw.id === 'string' ? raw.id.slice(0, 24) : 'custom',
      primary: safeColor(raw.primary, '#c81d25'),
      secondary: safeColor(raw.secondary, '#14171f'),
      accent: safeColor(raw.accent, '#f5b700'),
      number: num.padStart(2, '0'),
    };
  }
  const key = typeof raw === 'string' ? raw.trim().toLowerCase() : 'scuderia';
  const preset = LIVERY_PRESETS[key] || LIVERY_PRESETS.scuderia;
  return { id: key || 'scuderia', ...preset };
}

function normalizeCustomTrack(body, idOverride) {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 28) : '';
  if (!name) return { error: 'Nombre de pista requerido.' };

  const rawPts = Array.isArray(body.points) ? body.points : [];
  if (rawPts.length < 6 || rawPts.length > 260) {
    return { error: 'La pista debe tener entre 6 y 260 puntos.' };
  }
  const points = rawPts.map((pt) => {
    const x = clampNum(Array.isArray(pt) ? pt[0] : pt?.x, -180, 180, 0);
    const z = clampNum(Array.isArray(pt) ? pt[1] : pt?.z, -180, 180, 0);
    return [Number(x.toFixed(1)), Number(z.toFixed(1))];
  });

  // Compute approximate length
  let len = 0;
  for (let i = 0; i < points.length; i++) {
    const p0 = points[i];
    const p1 = points[(i + 1) % points.length];
    len += Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
  }
  if (len < 120) {
    return { error: 'El trazado es demasiado corto. Dibuja una pista más grande.' };
  }

  const maxIdx = points.length - 1;
  const cleanIdxList = (arr) =>
    Array.isArray(arr)
      ? [...new Set(arr.map((n) => Math.round(Number(n))).filter((n) => Number.isInteger(n) && n >= 0 && n <= maxIdx))]
      : [];

  const bridgeIndices = cleanIdxList(body.bridgeIndices);
  const tunnelIndices = cleanIdxList(body.tunnelIndices);
  const tireIndices = cleanIdxList(body.tireIndices);

  const rawLevels = Array.isArray(body.pointLevels) ? body.pointLevels : [];
  const pointLevels = points.map((_pt, i) => {
    const lv = rawLevels.length === points.length ? Math.round(Number(rawLevels[i])) : 0;
    return Number.isFinite(lv) ? Math.max(-1, Math.min(2, lv)) : 0;
  });
  const minLevel = Math.min(0, ...pointLevels);
  const maxLevel = Math.max(0, ...pointLevels);
  const hasMultiFloor = pointLevels.some((lv) => lv !== 0);
  const hasTunnel = tunnelIndices.length > 0 || pointLevels.some((lv) => lv < 0);

  const rawProps = Array.isArray(body.props) ? body.props.slice(0, 160) : [];
  const allowedPropTypes = new Set(['tree', 'grandstand', 'light', 'tireStack']);
  const props = rawProps
    .filter((p) => p && allowedPropTypes.has(p.type))
    .map((p) => ({
      type: p.type,
      x: Number(clampNum(p.x, -210, 210, 0).toFixed(1)),
      z: Number(clampNum(p.z, -210, 210, 0).toFixed(1)),
      rotY: Number(clampNum(p.rotY, -Math.PI * 2, Math.PI * 2, 0).toFixed(2)),
    }));

  // Compute normalized SVG path inside viewBox "12 0 68 62"
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [x, z] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const span = Math.max(1, maxX - minX, maxZ - minZ);
  const svgScale = 54 / span;
  const sx0 = 46 - (minX + maxX) * 0.5 * svgScale;
  const sz0 = 31 - (minZ + maxZ) * 0.5 * svgScale;
  const svgPath =
    'M' +
    points
      .map(([x, z]) => `${(x * svgScale + sx0).toFixed(1)} ${(z * svgScale + sz0).toFixed(1)}`)
      .join(' L') +
    ' Z';

  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 18);
  const id = idOverride || `custom-${slug || 'pista'}-${Date.now().toString(36).slice(-4)}`;

  return {
    track: {
      id,
      level: 7,
      isF1: false,
      isCustom: true,
      shortName: name.slice(0, 14),
      name,
      location: hasMultiFloor
        ? `Pista Oficial del Creador · ${1 + maxLevel - minLevel} Niveles`
        : 'Pista Oficial del Creador',
      lengthMeters: Math.round(len),
      corners: Math.max(4, Math.min(28, Math.round(points.length * 0.6))),
      defaultLaps: clampNum(body.defaultLaps, 1, 12, 3),
      description:
        typeof body.description === 'string' && body.description.trim()
          ? body.description.trim().slice(0, 140)
          : hasMultiFloor
            ? 'Pista multinivel con subidas, rampas y túnel subterráneo creada en el editor.'
            : 'Pista personalizada creada en el editor oficial de Apex Karting 3D.',
      storyGoal: 'Domina el trazado creado por el diseñador y supera tu récord.',
      targetLapMs: Math.round(len * 42),
      rewardCredits: 350,
      trackWidth: clampNum(body.trackWidth, 7.6, 12.0, 9.0),
      barrierColorA: safeColor(body.barrierColorA, '#e11d48'),
      barrierColorB: safeColor(body.barrierColorB, '#f8fafc'),
      kerbColorA: safeColor(body.kerbColorA, '#e11d48'),
      kerbColorB: safeColor(body.kerbColorB, '#f8fafc'),
      terrainTint: safeColor(body.terrainTint, '#cbe0bc'),
      hasBridge: bridgeIndices.length > 0 || tunnelIndices.length > 0 || hasMultiFloor,
      hasTunnel,
      minLevel,
      maxLevel,
      points,
      pointLevels,
      bridgeIndices,
      tunnelIndices,
      tireIndices,
      props,
      svgPath,
      createdAt: Date.now(),
    },
  };
}

let customTracks = readJson(TRACKS_FILE, []);
if (!Array.isArray(customTracks)) customTracks = [];

let recordsStore = readJson(RECORDS_FILE, { pilots: {}, circuits: {} });
if (!recordsStore || typeof recordsStore !== 'object') {
  recordsStore = { pilots: {}, circuits: {} };
}
if (!recordsStore.pilots) recordsStore.pilots = {};
if (!recordsStore.circuits) recordsStore.circuits = {};

// API routes
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 10;

function getClientIp(req) {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

app.post('/api/creator/login', (req, res) => {
  const ip = getClientIp(req);
  const now = Date.now();
  const bucket = loginAttempts.get(ip);
  if (bucket && now - bucket.firstAt < LOGIN_WINDOW_MS && bucket.count >= LOGIN_MAX_FAILS) {
    return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' });
  }
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (email !== CREATOR_EMAIL || !verifyCreatorPassword(password)) {
    if (!bucket || now - bucket.firstAt >= LOGIN_WINDOW_MS) {
      loginAttempts.set(ip, { count: 1, firstAt: now });
    } else {
      bucket.count += 1;
    }
    return res.status(401).json({ error: 'Correo o contraseña de creador incorrectos.' });
  }
  loginAttempts.delete(ip);
  const token = crypto.randomBytes(32).toString('hex');
  creatorSessions.set(token, { email, expiresAt: now + SESSION_TTL_MS });
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `apex_creator_token=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=${isHttps ? 'None; Secure' : 'Lax'}; Max-Age=${SESSION_TTL_MS / 1000}`
  );
  return res.json({ authenticated: true, email, token });
});

app.post('/api/creator/logout', (req, res) => {
  const session = getCreatorSession(req);
  if (session) creatorSessions.delete(session.token);
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `apex_creator_token=; Path=/; HttpOnly; SameSite=${isHttps ? 'None; Secure' : 'Lax'}; Max-Age=0`
  );
  return res.json({ ok: true });
});

app.get('/api/creator/me', (req, res) => {
  const session = getCreatorSession(req);
  if (!session) return res.json({ authenticated: false });
  return res.json({ authenticated: true, email: session.email });
});

app.get('/api/tracks', (_req, res) => {
  return res.json({ tracks: customTracks });
});

app.post('/api/tracks', requireCreator, (req, res) => {
  const { track, error } = normalizeCustomTrack(req.body || {});
  if (error) return res.status(400).json({ error });
  customTracks.push(track);
  writeJson(TRACKS_FILE, customTracks);
  broadcastAll({ type: 'tracks_updated', tracks: customTracks });
  return res.status(201).json({ track, tracks: customTracks });
});

app.delete('/api/tracks/:id', requireCreator, (req, res) => {
  const id = String(req.params.id || '');
  const idx = customTracks.findIndex((t) => t.id === id);
  if (idx === -1) return res.status(404).json({ error: 'Pista no encontrada.' });
  customTracks.splice(idx, 1);
  writeJson(TRACKS_FILE, customTracks);
  broadcastAll({ type: 'tracks_updated', tracks: customTracks });
  return res.json({ ok: true, tracks: customTracks });
});

function requireCreatorDownload(req, res, next) {
  let session = getCreatorSession(req);
  if (!session && typeof req.query?.token === 'string' && req.query.token.trim()) {
    const token = req.query.token.trim();
    const s = creatorSessions.get(token);
    if (s && Date.now() <= s.expiresAt) {
      session = { token, ...s };
    } else if (s) {
      creatorSessions.delete(token);
    }
  }
  if (!session) {
    return res.status(401).json({ error: 'Debes iniciar sesión como creador.' });
  }
  req.creatorSession = session;
  return next();
}

app.get('/api/download-game', requireCreatorDownload, (_req, res) => {
  try {
    let html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    // Safely bundle current creator custom tracks inside the exported HTML snapshot
    const serialized = JSON.stringify(customTracks).replace(/</g, '\\u003c');
    const bundleTag = `<script>window.__APEX_CUSTOM_TRACKS_SEED__=${serialized};</script>\n  </head>`;
    if (html.includes('</head>')) {
      html = html.replace('</head>', bundleTag);
    }
    const buf = Buffer.from(html, 'utf8');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="apex-karting-3d.html"');
    res.setHeader('Content-Length', String(buf.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    return res.end(buf);
  } catch (err) {
    return res.status(500).json({ error: 'No se pudo generar el archivo HTML.' });
  }
});

const ALLOWED_LEADERBOARD_LIVERIES = new Set(['scuderia', 'birel', 'tony', 'papaya', 'custom']);
const ALLOWED_LEADERBOARD_MODES = new Set(['race', 'timeTrial', 'story', 'online']);
const UNSAFE_RECORD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeRecordKey(k) {
  return typeof k === 'string' && k.length > 0 && !UNSAFE_RECORD_KEYS.has(k);
}

function sanitizeRecordCircuitId(raw) {
  const cleaned = String(raw ?? 'valencia').trim().replace(/[^a-zA-Z0-9_\-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  return cleaned && isSafeRecordKey(cleaned) ? cleaned : 'valencia';
}

function buildGlobalLeaderboard() {
  return Object.entries(recordsStore.pilots)
    .filter(([k, p]) => isSafeRecordKey(k) && p && typeof p === 'object' && (p.races > 0 || Number.isFinite(p.bestLapMs)))
    .map(([, p]) => ({
      name: String(p.name || 'Piloto'),
      races: clampNum(p.races, 0, 100000, 0),
      wins: clampNum(p.wins, 0, 100000, 0),
      bestLapMs: Number.isFinite(p.bestLapMs) && p.bestLapMs >= 5000 ? Math.round(p.bestLapMs) : null,
    }))
    .sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      const aLap = a.bestLapMs ?? Number.POSITIVE_INFINITY;
      const bLap = b.bestLapMs ?? Number.POSITIVE_INFINITY;
      if (aLap !== bLap) return aLap - bLap;
      return b.races - a.races;
    })
    .slice(0, 30);
}

app.get('/api/records', (req, res) => {
  const pilotName = sanitizePilotName(String(req.query.pilotName || ''));
  const pilotKey = pilotName.toLowerCase();
  const pilot = (isSafeRecordKey(pilotKey) && Object.prototype.hasOwnProperty.call(recordsStore.pilots, pilotKey) ? recordsStore.pilots[pilotKey] : null) || {
    name: pilotName,
    races: 0,
    wins: 0,
    bestLapMs: null,
    bestByCircuit: {},
  };
  const requestedCircuit = req.query.circuitId ? sanitizeRecordCircuitId(req.query.circuitId) : '';
  const leaderboard = requestedCircuit && Object.prototype.hasOwnProperty.call(recordsStore.circuits, requestedCircuit)
    ? (Array.isArray(recordsStore.circuits[requestedCircuit]) ? recordsStore.circuits[requestedCircuit] : []).slice(0, 25)
    : [];
  return res.json({
    pilot,
    circuits: recordsStore.circuits,
    leaderboard,
    global: buildGlobalLeaderboard(),
  });
});

// Pit crew Spanish TTS proxy with in-memory LRU cache (reliable across WebViews/iframes/APKs)
const ALLOWED_TTS_LANGS = new Set(['es-MX', 'es-ES', 'es-US', 'es-AR', 'es-CL', 'es-CO']);
const ttsCache = new Map();
const TTS_CACHE_MAX = 180;

app.get('/api/tts', async (req, res) => {
  try {
    const rawText = typeof req.query.text === 'string' ? req.query.text : '';
    const text = rawText.replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);
    if (!text) return res.status(400).json({ error: 'Texto requerido' });

    const rawLang = typeof req.query.lang === 'string' ? req.query.lang.trim() : 'es-MX';
    const lang = ALLOWED_TTS_LANGS.has(rawLang) ? rawLang : 'es-MX';
    const cacheKey = `${lang}::${text}`;

    if (ttsCache.has(cacheKey)) {
      const cached = ttsCache.get(cacheKey);
      ttsCache.delete(cacheKey);
      ttsCache.set(cacheKey, cached);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('Content-Length', cached.length);
      return res.end(cached);
    }

    const upstream = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=${encodeURIComponent(lang)}&client=tw-ob`;
    const r = await fetch(upstream, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        Accept: 'audio/mpeg,*/*',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return res.status(502).json({ error: 'Servicio de voz no disponible' });

    const buf = Buffer.from(await r.arrayBuffer());
    if (!buf.length || buf.length < 256) return res.status(502).json({ error: 'Audio vacío' });

    if (ttsCache.size >= TTS_CACHE_MAX) {
      const oldestKey = ttsCache.keys().next().value;
      if (oldestKey) ttsCache.delete(oldestKey);
    }
    ttsCache.set(cacheKey, buf);

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Content-Length', buf.length);
    return res.end(buf);
  } catch {
    return res.status(502).json({ error: 'Error generando voz' });
  }
});

app.post('/api/records', (req, res) => {
  const pilotName = sanitizePilotName(req.body?.pilotName);
  const pilotKey = pilotName.toLowerCase();
  if (!isSafeRecordKey(pilotKey)) {
    return res.status(400).json({ error: 'Nombre de piloto inválido.' });
  }
  const circuitId = sanitizeRecordCircuitId(req.body?.circuitId);
  const lapMs = Number(req.body?.lapMs);
  const isRace = Boolean(req.body?.isRace);
  const position = clampNum(req.body?.position, 1, 30, 0);
  const rawLivery = typeof req.body?.liveryId === 'string' ? req.body.liveryId.trim() : 'custom';
  const liveryId = ALLOWED_LEADERBOARD_LIVERIES.has(rawLivery) ? rawLivery : 'custom';
  const rawMode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'race';
  const mode = ALLOWED_LEADERBOARD_MODES.has(rawMode) ? rawMode : 'race';
  const rawNum = String(req.body?.kartNumber ?? '07').replace(/\D/g, '').slice(0, 2);
  const kartNumber = rawNum.length >= 1 ? rawNum : '07';

  if (!Object.prototype.hasOwnProperty.call(recordsStore.pilots, pilotKey)) {
    recordsStore.pilots[pilotKey] = {
      name: pilotName,
      races: 0,
      wins: 0,
      bestLapMs: null,
      bestByCircuit: {},
    };
  }
  const pilot = recordsStore.pilots[pilotKey];
  if (!pilot.bestByCircuit || typeof pilot.bestByCircuit !== 'object') {
    pilot.bestByCircuit = {};
  }
  pilot.name = pilotName;
  if (isRace) {
    pilot.races = clampNum((pilot.races || 0) + 1, 0, 100000, 1);
    if (position === 1) pilot.wins = clampNum((pilot.wins || 0) + 1, 0, pilot.races, 1);
  }
  if (Number.isFinite(lapMs) && lapMs >= 5000 && lapMs <= 600000) {
    const rounded = Math.round(lapMs);
    if (pilot.bestLapMs === null || rounded < pilot.bestLapMs) {
      pilot.bestLapMs = rounded;
    }
    const prevCircuit = pilot.bestByCircuit[circuitId];
    if (prevCircuit === undefined || rounded < prevCircuit) {
      pilot.bestByCircuit[circuitId] = rounded;
    }
    if (!Object.prototype.hasOwnProperty.call(recordsStore.circuits, circuitId) || !Array.isArray(recordsStore.circuits[circuitId])) {
      recordsStore.circuits[circuitId] = [];
    }
    const board = recordsStore.circuits[circuitId];
    const existing = board.find((e) => String(e.pilotName || '').toLowerCase() === pilotKey);
    if (existing) {
      if (rounded < existing.lapMs) {
        existing.lapMs = rounded;
        existing.pilotName = pilotName;
        existing.liveryId = liveryId;
        existing.kartNumber = kartNumber;
        existing.mode = mode;
        existing.updatedAt = Date.now();
      }
    } else {
      board.push({ pilotName, lapMs: rounded, liveryId, kartNumber, mode, updatedAt: Date.now() });
    }
    board.sort((a, b) => a.lapMs - b.lapMs);
    if (board.length > 25) board.length = 25;
  }
  writeJson(RECORDS_FILE, recordsStore);
  return res.json({ pilot, circuits: recordsStore.circuits, global: buildGlobalLeaderboard() });
});

// Static assets
const staticFiles = new Map([
  ['/index.html', 'index.html'],
  ['/icon-512.png', 'icon-512.png'],
  ['/favicon.ico', 'favicon.ico'],
  ['/firebase-applet-config.json', 'firebase-applet-config.json'],
  ['/apex-firebase.js', path.join('public', 'apex-firebase.js')],
  ['/apex-ui-sfx.js', path.join('public', 'apex-ui-sfx.js')],
  ['/apex-gamepad.js', path.join('public', 'apex-gamepad.js')],
  ['/apex-enhancements.js', path.join('public', 'apex-enhancements.js')],
  ['/apex-story-globe.js', path.join('public', 'apex-story-globe.js')],
  ['/apex-quality.js', path.join('public', 'apex-quality.js')],
  ['/fondo-menu.jpg', path.join('public', 'fondo-menu.jpg')],
]);

app.get('/', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/manifest.webmanifest', (_req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'manifest.webmanifest'));
});

app.get('/manifest.json', (_req, res) => {
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(__dirname, 'manifest.json'));
});

app.get('/sw.js', (_req, res) => {
  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Service-Worker-Allowed', '/');
  res.sendFile(path.join(__dirname, 'sw.js'));
});

app.use('/assets', express.static(path.join(__dirname, 'public', 'assets')));
app.use('/icons', express.static(path.join(__dirname, 'public', 'icons')));

for (const [route, relPath] of staticFiles.entries()) {
  app.get(route, (_req, res) => {
    res.sendFile(path.join(__dirname, relPath));
  });
}

// Online Multiplayer Rooms (WebSocket on /ws/online, same port 3000)
const rooms = new Map();

function getPublicRoomSummary() {
  const list = [];
  const seen = new Set();
  for (const [code, room] of legacyRooms.entries()) {
    if (room.clients.size === 0) continue;
    seen.add(code);
    list.push({
      code,
      circuitId: room.circuitId,
      cityId: room.cityId,
      worldMode: room.worldMode,
      mode: room.worldMode,
      laps: room.laps,
      lighting: room.lighting,
      status: room.status,
      playerCount: room.clients.size,
      players: [...room.clients.values()].map((c) => ({
        id: c.id,
        name: c.name,
        livery: c.livery,
        isHost: c.id === room.hostId,
        voiceEnabled: !!c.voiceEnabled,
      })),
    });
  }
  for (const [code, room] of rooms.entries()) {
    if (room.clients.size === 0 || seen.has(code)) continue;
    list.push({
      code,
      circuitId: room.circuitId,
      cityId: 'san_felipe',
      worldMode: room.mode,
      mode: room.mode,
      laps: room.laps,
      lighting: 'day',
      status: room.status,
      playerCount: room.clients.size,
      players: [...room.clients.values()].map((c) => ({
        id: c.id,
        name: c.name,
        livery: c.livery,
        isHost: c.id === room.hostId,
        voiceEnabled: !!c.voiceEnabled,
      })),
    });
  }
  return list;
}

app.get('/api/online/rooms', (_req, res) => {
  res.json({ rooms: getPublicRoomSummary() });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const wssLegacy = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  let pathname = '';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    socket.destroy();
    return;
  }
  if (pathname === '/ws/online') {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  } else if (pathname === '/ws') {
    wssLegacy.handleUpgrade(req, socket, head, (ws) => {
      wssLegacy.emit('connection', ws, req);
    });
  } else {
    socket.destroy();
  }
});

function safeSend(ws, obj) {
  if (ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {}
  }
}

function broadcastAll(obj) {
  const raw = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      try {
        client.send(raw);
      } catch {}
    }
  }
  for (const client of wssLegacy.clients) {
    if (client.readyState === 1) {
      try {
        client.send(raw);
      } catch {}
    }
  }
}

function broadcastRoom(room, obj, excludeWs = null) {
  const raw = JSON.stringify(obj);
  for (const c of room.clients.values()) {
    if (c.ws !== excludeWs && c.ws.readyState === 1) {
      try {
        c.ws.send(raw);
      } catch {}
    }
  }
}

function serializeRoom(room) {
  return {
    code: room.code,
    circuitId: room.circuitId,
    mode: room.mode,
    status: room.status,
    hostId: room.hostId,
    laps: room.laps,
    players: [...room.clients.values()].map((c, idx) => ({
      id: c.id,
      slotIndex: idx,
      name: c.name,
      livery: c.livery,
      color: c.color,
      number: c.number,
      isHost: c.id === room.hostId,
      lap: c.lastState?.lap || 1,
      totalProgress: c.lastState?.totalProgress || 0,
      bestLapMs: c.lastState?.bestLapMs ?? null,
      finished: !!c.lastState?.finished,
      finishTimeMs: c.lastState?.finishTimeMs ?? null,
      voiceEnabled: !!c.voiceEnabled,
    })),
  };
}

function leaveCurrentRoom(clientInfo) {
  if (!clientInfo.roomCode) return;
  const room = rooms.get(clientInfo.roomCode);
  clientInfo.roomCode = null;
  if (!room) return;
  room.clients.delete(clientInfo.id);
  if (room.clients.size === 0) {
    rooms.delete(room.code);
    return;
  }
  if (room.hostId === clientInfo.id) {
    const next = room.clients.values().next().value;
    room.hostId = next ? next.id : null;
  }
  broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
}

wss.on('connection', (ws) => {
  const clientInfo = {
    ws,
    id: 'p-' + crypto.randomBytes(4).toString('hex'),
    name: 'Piloto',
    livery: sanitizeLivery('scuderia'),
    color: '#dc2626',
    number: Math.floor(1 + Math.random() * 98),
    roomCode: null,
    lastState: null,
    voiceEnabled: false,
  };

  safeSend(ws, { type: 'welcome', id: clientInfo.id, tracks: customTracks });

  ws.on('message', (buf) => {
    let msg;
    try {
      msg = JSON.parse(String(buf));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'join') {
      leaveCurrentRoom(clientInfo);
      const code = sanitizeRoomCode(msg.roomCode || 'PUBLICA');
      clientInfo.name = sanitizePilotName(msg.pilotName);
      clientInfo.livery = sanitizeLivery(msg.livery);
      clientInfo.color = safeColor(msg.color || clientInfo.livery.primary, '#dc2626');
      clientInfo.lastState = null;

      let room = rooms.get(code);
      if (!room) {
        const mode = msg.mode === 'race' || msg.mode === 'openWorld' ? msg.mode : 'practice';
        room = {
          code,
          circuitId: typeof msg.circuitId === 'string' && msg.circuitId.trim() ? msg.circuitId.slice(0, 48) : 'valencia',
          mode,
          laps: clampNum(msg.laps, 1, 10, 3),
          status: mode === 'race' ? 'lobby' : 'active',
          hostId: clientInfo.id,
          clients: new Map(),
        };
        rooms.set(code, room);
      }
      clientInfo.roomCode = code;
      room.clients.set(clientInfo.id, clientInfo);

      safeSend(ws, { type: 'joined', selfId: clientInfo.id, room: serializeRoom(room) });
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) }, ws);
      return;
    }

    if (msg.type === 'leave') {
      leaveCurrentRoom(clientInfo);
      return;
    }

    if (!clientInfo.roomCode) return;
    const room = rooms.get(clientInfo.roomCode);
    if (!room) return;

    if (msg.type === 'update_room' && clientInfo.id === room.hostId) {
      if (typeof msg.circuitId === 'string' && msg.circuitId.trim()) room.circuitId = msg.circuitId.slice(0, 48);
      if (msg.mode === 'race' || msg.mode === 'practice' || msg.mode === 'openWorld') {
        room.mode = msg.mode;
        room.status = msg.mode === 'race' ? 'lobby' : 'active';
      }
      if (msg.laps !== undefined) room.laps = clampNum(msg.laps, 1, 10, 3);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      return;
    }

    if (msg.type === 'start_session') {
      if (room.mode === 'practice' || room.mode === 'openWorld' || clientInfo.id === room.hostId) {
        room.status = room.mode === 'race' ? 'racing' : 'active';
        broadcastRoom(room, {
          type: 'session_start',
          room: serializeRoom(room),
          startAt: Date.now() + 300,
        });
      }
      return;
    }

    if (msg.type === 'state') {
      const s = {
        id: clientInfo.id,
        name: clientInfo.name,
        number: clientInfo.number,
        color: clientInfo.color,
        livery: clientInfo.livery,
        x: clampNum(msg.x, -500, 500, 0),
        y: clampNum(msg.y, -20, 40, 0),
        z: clampNum(msg.z, -500, 500, 0),
        heading: clampNum(msg.heading, -Math.PI * 4, Math.PI * 4, 0),
        speedMs: clampNum(msg.speedMs, -20, 60, 0),
        steerAngle: clampNum(msg.steerAngle, -1, 1, 0),
        throttle: clampNum(msg.throttle, 0, 1, 0),
        brake: clampNum(msg.brake, 0, 1, 0),
        gear: clampNum(msg.gear, 1, 6, 1),
        rpm: clampNum(msg.rpm, 0, 20000, 5000),
        wheelSpinRad: clampNum(msg.wheelSpinRad, -1e6, 1e6, 0),
        chassisPitch: clampNum(msg.chassisPitch, -1, 1, 0),
        chassisRoll: clampNum(msg.chassisRoll, -1, 1, 0),
        lap: clampNum(msg.lap, 1, 99, 1),
        totalProgress: clampNum(msg.totalProgress, -1, 99, 0),
        bestLapMs: Number.isFinite(Number(msg.bestLapMs)) ? Math.round(Number(msg.bestLapMs)) : null,
        finished: Boolean(msg.finished),
        finishTimeMs: Number.isFinite(Number(msg.finishTimeMs)) ? Math.round(Number(msg.finishTimeMs)) : null,
      };
      clientInfo.lastState = s;
      broadcastRoom(room, { type: 'remote_state', state: s }, ws);
      return;
    }

    if (msg.type === 'voice_status') {
      clientInfo.voiceEnabled = Boolean(msg.enabled);
      broadcastRoom(room, { type: 'room_state', room: serializeRoom(room) });
      return;
    }

    if (msg.type === 'voice_signal' && typeof msg.targetId === 'string' && msg.signal) {
      const target = room.clients.get(msg.targetId);
      if (target) {
        safeSend(target.ws, {
          type: 'voice_signal',
          fromId: clientInfo.id,
          fromName: clientInfo.name,
          signal: msg.signal,
        });
      }
      return;
    }
  });

  ws.on('close', () => leaveCurrentRoom(clientInfo));
  ws.on('error', () => leaveCurrentRoom(clientInfo));
});

// Built-in React Online tab protocol (/ws)
const legacyRooms = new Map();
const LEGACY_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function genLegacyCode() {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) code += LEGACY_CODE_CHARS[bytes[i] % LEGACY_CODE_CHARS.length];
    if (!legacyRooms.has(code)) return code;
  }
  return 'K' + crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 5);
}

function cleanText(val, maxLen, fallback = '') {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\r\n\t]/g, ' ').trim().slice(0, maxLen) || fallback;
}

function serializeLegacyRoom(room) {
  const players = [...room.clients.values()].map((c, idx) => ({
    id: c.id,
    slotIndex: idx,
    name: c.name,
    isHost: c.id === room.hostId,
    ready: c.id === room.hostId ? true : !!c.ready,
    voiceEnabled: !!c.voiceEnabled,
    teamName: c.teamName,
    teamColor: c.teamColor,
    livery: c.livery,
  }));
  const teamMap = new Map();
  for (const p of players) {
    if (!p.teamName) continue;
    const key = p.teamName.toLowerCase();
    let t = teamMap.get(key);
    if (!t) {
      t = { teamName: p.teamName, teamColor: p.teamColor, members: 0 };
      teamMap.set(key, t);
    }
    t.members += 1;
  }
  return {
    code: room.code,
    status: room.status,
    circuitId: room.circuitId,
    cityId: room.cityId,
    worldMode: room.worldMode,
    laps: room.laps,
    lighting: room.lighting,
    players,
    teamStandings: [...teamMap.values()],
  };
}

function broadcastLegacyRoom(room, obj, excludeWs = null) {
  const raw = JSON.stringify(obj);
  for (const c of room.clients.values()) {
    if (c.ws !== excludeWs && c.ws.readyState === 1) {
      try {
        c.ws.send(raw);
      } catch {}
    }
  }
}

function leaveLegacyRoom(client) {
  if (!client.roomCode) return;
  const room = legacyRooms.get(client.roomCode);
  client.roomCode = null;
  if (!room) return;
  room.clients.delete(client.id);
  if (room.clients.size === 0) {
    legacyRooms.delete(room.code);
    return;
  }
  if (room.hostId === client.id) {
    const next = room.clients.values().next().value;
    room.hostId = next ? next.id : null;
  }
  broadcastLegacyRoom(room, { type: 'room:state', room: serializeLegacyRoom(room) });
}

wssLegacy.on('connection', (ws) => {
  const client = {
    ws,
    id: 'u-' + crypto.randomBytes(4).toString('hex'),
    name: 'Piloto',
    livery: sanitizeLivery('scuderia'),
    teamName: '',
    teamColor: '#dc2626',
    ready: false,
    voiceEnabled: false,
    roomCode: null,
  };

  safeSend(ws, { type: 'connected', playerId: client.id });

  ws.on('message', (buf) => {
    let msg;
    try {
      msg = JSON.parse(String(buf));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const type = String(msg.type || '');

    try {
      if (type === 'room:create') {
        leaveLegacyRoom(client);
        client.name = sanitizePilotName(msg.name);
        client.livery = sanitizeLivery(msg.livery);
        client.teamName = cleanText(msg.teamName, 24, '');
        client.teamColor = safeColor(msg.teamColor, '#dc2626');
        client.ready = true;
        client.voiceEnabled = false;

        const code = genLegacyCode();
        const allowedWorld = msg.worldMode === 'openWorld' || msg.worldMode === 'practice' || msg.worldMode === 'race';
        const room = {
          code,
          status: 'lobby',
          circuitId: cleanText(msg.circuitId, 48, 'valencia'),
          cityId: cleanText(msg.cityId, 32, 'san_felipe'),
          worldMode: allowedWorld ? msg.worldMode : 'race',
          laps: clampNum(msg.laps, 1, 10, 3),
          lighting: cleanText(msg.lighting, 24, 'day'),
          hostId: client.id,
          clients: new Map([[client.id, client]]),
        };
        client.roomCode = code;
        legacyRooms.set(code, room);
        safeSend(ws, { type: 'room:state', room: serializeLegacyRoom(room) });
        return;
      }

      if (type === 'room:join') {
        const code = cleanText(msg.code, 12, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (!code) {
          safeSend(ws, { type: 'room:error', message: 'Ingresa un código de sala válido o déjalo vacío para crear una nueva.' });
          return;
        }
        const room = legacyRooms.get(code);
        if (!room) {
          safeSend(ws, { type: 'room:error', message: `No se encontró la sala "${code}". Verifica el código.` });
          return;
        }
        if (room.clients.size >= 12) {
          safeSend(ws, { type: 'room:error', message: 'La sala está llena (máximo 12 pilotos).' });
          return;
        }
        if (room.status === 'racing' && room.worldMode === 'race') {
          safeSend(ws, { type: 'room:error', message: 'La carrera ya comenzó en esta sala. Espera a que termine o crea una nueva.' });
          return;
        }
        leaveLegacyRoom(client);
        client.name = sanitizePilotName(msg.name);
        client.livery = sanitizeLivery(msg.livery);
        client.teamName = cleanText(msg.teamName, 24, '');
        client.teamColor = safeColor(msg.teamColor, '#dc2626');
        client.ready = false;
        client.voiceEnabled = false;
        client.roomCode = code;
        room.clients.set(client.id, client);
        const serialized = serializeLegacyRoom(room);
        broadcastLegacyRoom(room, { type: 'room:state', room: serialized });
        if (room.status === 'racing') {
          safeSend(ws, { type: 'room:start', room: serialized });
        }
        return;
      }

      if (type === 'room:leave') {
        leaveLegacyRoom(client);
        safeSend(ws, { type: 'room:left' });
        return;
      }

      if (!client.roomCode) return;
      const room = legacyRooms.get(client.roomCode);
      if (!room) return;

      if (type === 'room:updatePlayer') {
        if (msg.ready !== undefined) client.ready = Boolean(msg.ready);
        if (msg.name !== undefined) client.name = sanitizePilotName(msg.name);
        if (msg.livery !== undefined) client.livery = sanitizeLivery(msg.livery);
        if (msg.teamName !== undefined) client.teamName = cleanText(msg.teamName, 24, '');
        if (msg.teamColor !== undefined) client.teamColor = safeColor(msg.teamColor, client.teamColor);
        if (msg.voiceEnabled !== undefined) client.voiceEnabled = Boolean(msg.voiceEnabled);
        broadcastLegacyRoom(room, { type: 'room:state', room: serializeLegacyRoom(room) });
        return;
      }

      if (type === 'room:updateSettings' && client.id === room.hostId) {
        if (msg.circuitId !== undefined) room.circuitId = cleanText(msg.circuitId, 48, room.circuitId);
        if (msg.cityId !== undefined) room.cityId = cleanText(msg.cityId, 32, room.cityId);
        if (msg.worldMode === 'openWorld' || msg.worldMode === 'practice' || msg.worldMode === 'race') {
          room.worldMode = msg.worldMode;
        }
        if (msg.laps !== undefined) room.laps = clampNum(msg.laps, 1, 10, room.laps);
        if (msg.lighting !== undefined) room.lighting = cleanText(msg.lighting, 24, room.lighting);
        broadcastLegacyRoom(room, { type: 'room:state', room: serializeLegacyRoom(room) });
        return;
      }

      if (type === 'room:regenerateCode' && client.id === room.hostId) {
        const nextCode = genLegacyCode();
        legacyRooms.delete(room.code);
        room.code = nextCode;
        legacyRooms.set(nextCode, room);
        for (const c of room.clients.values()) c.roomCode = nextCode;
        broadcastLegacyRoom(room, { type: 'room:state', room: serializeLegacyRoom(room) });
        return;
      }

      if (type === 'room:start') {
        if (client.id !== room.hostId) {
          safeSend(ws, { type: 'room:error', message: 'Solo el creador de la sala puede iniciar la carrera.' });
          return;
        }
        if (room.clients.size < 2) {
          safeSend(ws, { type: 'room:error', message: 'Se necesitan al menos 2 corredores para iniciar la carrera.' });
          return;
        }
        room.status = 'racing';
        broadcastLegacyRoom(room, { type: 'room:start', room: serializeLegacyRoom(room) });
        return;
      }

      if (type === 'room:backToLobby' && client.id === room.hostId) {
        room.status = 'lobby';
        broadcastLegacyRoom(room, { type: 'room:state', room: serializeLegacyRoom(room) });
        return;
      }

      if (type === 'race:frame' && msg.frame && typeof msg.frame === 'object') {
        const frame = { ...msg.frame, id: client.id };
        broadcastLegacyRoom(room, { type: 'race:frame', frame }, ws);
        return;
      }

      if (type === 'voice:signal' && typeof msg.targetId === 'string' && msg.signal) {
        const target = room.clients.get(msg.targetId);
        if (target) {
          safeSend(target.ws, { type: 'voice:signal', fromId: client.id, signal: msg.signal });
        }
        return;
      }

      if (type === 'team:callout') {
        const text = cleanText(msg.text, 120, '');
        if (!text) return;
        const myTeam = client.teamName.toLowerCase();
        for (const c of room.clients.values()) {
          if (c.ws === ws) continue;
          if (myTeam && c.teamName.toLowerCase() !== myTeam) continue;
          safeSend(c.ws, {
            type: 'team:callout',
            fromId: client.id,
            fromName: client.name,
            teamName: client.teamName,
            text,
          });
        }
      }
    } catch (err) {
      console.error('Error en sala /ws:', err);
      safeSend(ws, { type: 'room:error', message: 'Error interno al procesar la solicitud de sala. Intenta de nuevo.' });
    }
  });

  ws.on('close', () => leaveLegacyRoom(client));
  ws.on('error', () => leaveLegacyRoom(client));
});

app.use((err, _req, res, next) => {
  if (!err) return next();
  if (err.type === 'entity.parse.failed' || err instanceof SyntaxError) {
    return res.status(400).json({ error: 'JSON inválido en la solicitud.' });
  }
  console.error('Error en servidor Express:', err);
  return res.status(500).json({ error: 'Error interno del servidor.' });
});

app.use((req, res) => {
  if (req.method === 'GET' && !path.extname(req.path)) {
    return res.sendFile(path.join(__dirname, 'index.html'));
  }
  return res.status(404).send('Not found');
});

// Track WebSocket liveness for both endpoints so zombie mobile connections are reaped cleanly
function attachWsHeartbeat(wsServer) {
  wsServer.on('connection', (ws) => {
    ws.isAlive = true;
    ws.on('pong', () => {
      ws.isAlive = true;
    });
  });
}
attachWsHeartbeat(wss);
attachWsHeartbeat(wssLegacy);

const maintenanceTimer = setInterval(() => {
  const now = Date.now();
  // Sweep dead WebSockets
  for (const wsServer of [wss, wssLegacy]) {
    for (const ws of wsServer.clients) {
      if (ws.isAlive === false) {
        try { ws.terminate(); } catch {}
        continue;
      }
      ws.isAlive = false;
      try { ws.ping(); } catch {}
    }
  }
  // Sweep expired creator sessions
  for (const [token, session] of creatorSessions.entries()) {
    if (!session || now > session.expiresAt) {
      creatorSessions.delete(token);
    }
  }
  // Sweep stale login throttle buckets
  for (const [ip, bucket] of loginAttempts.entries()) {
    if (!bucket || now - bucket.firstAt >= LOGIN_WINDOW_MS) {
      loginAttempts.delete(ip);
    }
  }
}, 30000);
if (typeof maintenanceTimer.unref === 'function') {
  maintenanceTimer.unref();
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

function gracefulShutdown(signal) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  clearInterval(maintenanceTimer);
  for (const wsServer of [wss, wssLegacy]) {
    for (const ws of wsServer.clients) {
      try { ws.close(1001, 'Server shutting down'); } catch {}
    }
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

server.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});
