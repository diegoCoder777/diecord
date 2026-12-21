/*
 * Diecord — servidor de sinalização
 * - Serve os arquivos do app (index.html, manifest, sw.js, ícones)
 * - WebSocket em /ws: salas, troca de sinais WebRTC (offer/answer/ICE), chat, estado e eventos
 * O áudio e o vídeo NÃO passam por aqui: vão direto entre os navegadores (WebRTC).
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = __dirname;
// Só estes arquivos são servidos ao navegador
const PUBLIC_FILES = new Set(['index.html', 'manifest.webmanifest', 'sw.js', 'icon-192.png', 'icon-512.png']);
const MAX_PER_ROOM = Number(process.env.MAX_PER_ROOM) || 8;   // malha WebRTC: até ~8 pessoas
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

/* ---------- ICE (STUN/TURN) ---------- */
// TURN gratuito da Metered/Open Relay: defina METERED_TURN_URL com o link de credenciais
// (ex.: https://SEUAPP.metered.live/api/v1/turn/credentials?apiKey=SUA_CHAVE)
// ou, separado: METERED_APP=SEUAPP e METERED_API_KEY=SUA_CHAVE
let meteredIce = [];
function meteredUrl() {
  if (process.env.METERED_TURN_URL) return process.env.METERED_TURN_URL;
  const app = (process.env.METERED_APP || '').trim().replace(/\.metered\.live$/, '');
  let key = (process.env.METERED_API_KEY || '').replace(/\s+/g, '').replace(/^["']|["']$/g, '');
  const m = key.match(/apiKey=([^&"'<>]+)/i); // aceita o link completo colado por engano
  if (m) { try { key = decodeURIComponent(m[1]); } catch { key = m[1]; } }
  if (key) console.log(`METERED_API_KEY: ${key.length} caracteres, app ${app}`);
  if (!app || !key || !/^[a-z0-9_-]+$/i.test(app)) return '';
  return `https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`;
}
async function refreshMeteredIce() {
  const url = meteredUrl();
  if (!url) return;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const list = await r.json();
    if (Array.isArray(list) && list.length) {
      meteredIce = list.filter((x) => x && x.urls);
      console.log(`TURN Metered carregado (${meteredIce.length} entradas)`);
    }
  } catch (err) {
    console.warn('Falha ao buscar TURN da Metered:', err.message);
    if (!meteredIce.length) setTimeout(refreshMeteredIce, 5 * 60 * 1000).unref();   // tenta de novo sem esperar 6 h
  }
}
refreshMeteredIce();
setInterval(refreshMeteredIce, 6 * 60 * 60 * 1000).unref();

function getIceServers() {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  list.push(...meteredIce);
  if (process.env.TURN_URLS) {
    list.push({
      urls: process.env.TURN_URLS.split(',').map((s) => s.trim()).filter(Boolean),
      username: process.env.TURN_USERNAME || '',
      credential: process.env.TURN_CREDENTIAL || ''
    });
  }
  return list;
}

/* ---------- HTTP estático ---------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};

function corsHeaders(req) {
  const origin = req.headers.origin;
  if (origin && (ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(origin))) {
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  }
  return {};
}

const server = http.createServer((req, res) => {
  let url;
  // Endereço malformado (ex.: "//") não pode derrubar o servidor
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
  const base = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self)'
  };

  if (url.pathname === '/health') {
    res.writeHead(200, { ...base, 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size, clients: wss.clients.size, turn: meteredIce.length > 0 || Boolean(process.env.TURN_URLS) }));
  }
  if (url.pathname === '/config') {
    res.writeHead(200, { ...base, ...corsHeaders(req), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ iceServers: getIceServers(), maxPerRoom: MAX_PER_ROOM }));
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, base); return res.end(); }

  let rel = url.pathname.replace(/^\/+/, '');
  if (rel === '') rel = 'index.html';
  if (!PUBLIC_FILES.has(rel)) { res.writeHead(404, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
  const file = path.join(PUBLIC_DIR, rel);

  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      ...base,
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' || file.endsWith('sw.js') ? 'no-cache' : 'public, max-age=3600'
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
});

/* ---------- Salas ---------- */
const rooms = new Map(); // code -> Map(id -> client)

const ROOM_RE = /^[a-z0-9-]{3,32}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const EMOJI_OK = new Set(['👍', '👏', '😂', '❤️', '🔥', '🎉', '😮', '🤔']);

function cleanName(n) {
  const s = String(n || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 28);
  return s.length >= 2 ? s : 'Convidado';
}
function cleanState(st) {
  st = st && typeof st === 'object' ? st : {};
  return {
    micOn: Boolean(st.micOn), camOn: Boolean(st.camOn), screenOn: Boolean(st.screenOn),
    handRaised: Boolean(st.handRaised), deafened: Boolean(st.deafened)
  };
}
function publicInfo(c) {
  return { id: c.id, name: c.name, color: c.color, state: c.state };
}
function send(ws, obj) {
  if (ws.readyState === 1) ws.send(JSON.stringify(obj));
}
function broadcast(code, obj, exceptId) {
  const room = rooms.get(code);
  if (!room) return;
  const data = JSON.stringify(obj);
  for (const c of room.values()) if (c.id !== exceptId && c.ws.readyState === 1) c.ws.send(data);
}
function leaveRoom(c) {
  if (!c.room) return;
  const room = rooms.get(c.room);
  if (room) {
    room.delete(c.id);
    broadcast(c.room, { type: 'peer-left', id: c.id });
    if (!room.size) rooms.delete(c.room);
  }
  c.room = null;
}

/* ---------- WebSocket ---------- */
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

wss.on('connection', (ws, req) => {
  const origin = req.headers.origin;
  const host = req.headers.host;
  const sameOrigin = origin && host && (origin === `http://${host}` || origin === `https://${host}`);
  if (origin && !sameOrigin && !ALLOWED_ORIGINS.includes('*') && !ALLOWED_ORIGINS.includes(origin)) {
    ws.close(1008, 'Origem não permitida');
    return;
  }

  const c = {
    id: crypto.randomBytes(6).toString('hex'),
    ws, room: null, name: 'Convidado', color: '#ffc145', state: cleanState(),
    alive: true, msgWindow: Date.now(), msgCount: 0, chatWindow: Date.now(), chatCount: 0
  };
  ws.on('pong', () => { c.alive = true; });

  ws.on('message', (raw) => {
    // limite simples de taxa
    const now = Date.now();
    if (now - c.msgWindow > 1000) { c.msgWindow = now; c.msgCount = 0; }
    if (++c.msgCount > 150) return;

    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m.type !== 'string') return;

    switch (m.type) {
      case 'join': {
        const code = String(m.room || '').toLowerCase();
        if (!ROOM_RE.test(code)) return send(ws, { type: 'error', code: 'bad-room', message: 'Código de sala inválido.' });
        leaveRoom(c);
        let room = rooms.get(code);
        if (room && room.size >= MAX_PER_ROOM) return send(ws, { type: 'error', code: 'room-full', message: `Sala cheia (máx. ${MAX_PER_ROOM}).` });
        if (!room) { room = new Map(); rooms.set(code, room); }
        c.name = cleanName(m.name);
        c.color = COLOR_RE.test(m.color || '') ? m.color : '#ffc145';
        c.state = cleanState(m.state);
        c.room = code;
        const peers = [...room.values()].map(publicInfo);
        room.set(c.id, c);
        send(ws, { type: 'joined', id: c.id, room: code, peers, iceServers: getIceServers() });
        broadcast(code, { type: 'peer-joined', peer: publicInfo(c) }, c.id);
        break;
      }
      case 'leave':
        leaveRoom(c);
        break;
      case 'ping':
        send(ws, { type: 'pong', t: now });
        break;
      case 'peek': {
        const code = String(m.room || '').toLowerCase();
        if (!ROOM_RE.test(code)) return;
        const room = rooms.get(code);
        const names = room ? [...room.values()].filter((x) => x.id !== c.id).map((x) => x.name) : [];
        send(ws, { type: 'peek-result', room: code, names, full: names.length >= MAX_PER_ROOM });
        break;
      }
      case 'signal': {
        if (!c.room) return;
        const target = rooms.get(c.room)?.get(String(m.to || ''));
        if (target) send(target.ws, { type: 'signal', from: c.id, data: m.data });
        break;
      }
      case 'state':
        if (!c.room) return;
        c.state = cleanState(m.state);
        broadcast(c.room, { type: 'peer-state', id: c.id, state: c.state }, c.id);
        break;
      case 'profile':
        if (!c.room) return;
        c.name = cleanName(m.name);
        if (COLOR_RE.test(m.color || '')) c.color = m.color;
        broadcast(c.room, { type: 'peer-profile', id: c.id, name: c.name, color: c.color }, c.id);
        break;
      case 'chat': {
        if (!c.room) return;
        if (now - c.chatWindow > 5000) { c.chatWindow = now; c.chatCount = 0; }
        if (++c.chatCount > 10) return send(ws, { type: 'error', code: 'slow-down', message: 'Calma! Muitas mensagens seguidas.' });
        const text = String(m.text || '').slice(0, 600).trim();
        if (!text) return;
        broadcast(c.room, { type: 'chat', id: c.id, name: c.name, color: c.color, text, ts: now }, c.id);
        break;
      }
      case 'event': {
        if (!c.room) return;
        if (m.kind === 'reaction' && EMOJI_OK.has(m.emoji)) {
          broadcast(c.room, { type: 'event', kind: 'reaction', id: c.id, name: c.name, emoji: m.emoji }, c.id);
        } else if (m.kind === 'sound') {
          const label = String(m.label || '').slice(0, 40);
          broadcast(c.room, { type: 'event', kind: 'sound', id: c.id, name: c.name, label }, c.id);
        }
        break;
      }
      default:
        break;
    }
  });

  ws.on('close', () => leaveRoom(c));
  ws.on('error', () => {});
});

// derruba conexões mortas
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.__dead) { ws.terminate(); continue; }
    ws.__dead = true;
    ws.once('pong', () => { ws.__dead = false; });
    try { ws.ping(); } catch {}
  }
}, 25000);
wss.on('close', () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`Diecord rodando em http://localhost:${PORT}`);
});
