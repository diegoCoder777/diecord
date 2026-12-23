/*
 * Diecord — servidor de sinalização
 * - Serve os arquivos do app (index.html, app.js, fonte, manifest, sw.js, ícones), já comprimidos na memória
 * - WebSocket em /ws: salas, troca de sinais WebRTC (offer/answer/ICE), chat, estado e eventos
 * - Acesso: ninguém usa nada sem o nome e a senha de um servidor; só o administrador cria servidores
 * - Servidores: canais de texto e de voz, anexos, fixadas e quem está online
 *   (com DATABASE_URL o histórico é permanente; sem ela, fica só na memória)
 * O áudio e o vídeo NÃO passam por aqui: vão direto entre os navegadores (WebRTC).
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const db = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = __dirname;
// Só estes arquivos são servidos ao navegador
const PUBLIC_FILES = new Set(['index.html', 'app.js', 'inter.woff2', 'manifest.webmanifest', 'sw.js', 'icon-192.png', 'icon-512.png']);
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
  '.png': 'image/png', '.woff2': 'font/woff2'
};

// Cada arquivo é lido uma vez, comprimido uma vez e fica na memória; só volta ao disco se mudar.
// A página aponta para app.js?v=<versão>: o navegador guarda para sempre e só baixa de novo quando o conteúdo muda.
const assets = new Map(), VERSIONED = ['app.js', 'inter.woff2'];
const stamp = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
async function asset(rel) {
  const file = path.join(PUBLIC_DIR, rel), parts = rel === 'index.html' ? await Promise.all(VERSIONED.map(asset)) : [];
  const key = [(await fs.promises.stat(file)).mtimeMs, ...parts.map((x) => x.hash)].join();
  const old = assets.get(rel);
  if (old && old.key === key) return old;
  let buf = await fs.promises.readFile(file);
  if (parts.length) buf = Buffer.from(parts.reduce((t, x, i) => t.split(`"${VERSIONED[i]}"`).join(`"${VERSIONED[i]}?v=${x.hash}"`).split(`url(${VERSIONED[i]})`).join(`url(${VERSIONED[i]}?v=${x.hash})`), buf.toString('utf8')));
  const a = { key, buf, hash: stamp(buf), type: MIME[path.extname(rel)] || 'application/octet-stream', br: null, gzip: null };
  assets.set(rel, a);
  if (/^text|json/.test(a.type)) {   // fora do caminho das conexões: até ficar pronto, vai sem compressão
    zlib.brotliCompress(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }, (e, z) => { if (!e) a.br = z; });
    zlib.gzip(buf, { level: 8 }, (e, z) => { if (!e) a.gzip = z; });
  }
  return a;
}

function corsHeaders(req) {
  const origin = req.headers.origin;
  if (origin && (ALLOWED_ORIGINS.includes('*') || ALLOWED_ORIGINS.includes(origin))) {
    return { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  }
  return {};
}

const server = http.createServer(async (req, res) => {
  let url;
  // Endereço malformado (ex.: "//") não pode derrubar o servidor
  try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400); return res.end(); }
  const base = {
    'X-Content-Type-Options': 'nosniff',
    // O YouTube recusa o player (erro 153) se o site esconder a origem; só o domínio é enviado, nunca o link da sala
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), microphone=(self), display-capture=(self)'
  };

  if (url.pathname === '/health') {
    res.writeHead(200, { ...base, 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, rooms: rooms.size, clients: wss.clients.size, turn: meteredIce.length > 0 || Boolean(process.env.TURN_URLS), historico: db.on ? 'permanente' : 'memoria' }));
  }
  if (url.pathname === '/upload') return handleUpload(req, res, url, base);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, base); return res.end(); }

  const av = /^\/avatar\/([a-f0-9]{20})$/.exec(url.pathname);
  if (av) {
    const buf = await avatarData(av[1]);
    if (!buf) { res.writeHead(404, base); return res.end(); }
    res.writeHead(200, { ...base, 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=86400, immutable' });
    return res.end(req.method === 'HEAD' ? undefined : buf);
  }
  const fl = /^\/file\/([a-f0-9]{32})$/.exec(url.pathname);
  if (fl) {
    const f = files.get(fl[1]), buf = f && await fileData(fl[1], f);
    if (!buf) { res.writeHead(404, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Este arquivo não está mais disponível.'); }
    res.writeHead(200, {
      ...base, 'Content-Type': f.image || 'application/octet-stream', 'Content-Length': buf.length,
      // Nada enviado por usuários pode rodar como página do site
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': `${f.image && !url.searchParams.has('dl') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}`,
      'Cache-Control': 'private, max-age=3600'
    });
    return res.end(req.method === 'HEAD' ? undefined : buf);
  }

  let rel = url.pathname.replace(/^\/+/, '');
  if (rel === '') rel = 'index.html';
  if (!PUBLIC_FILES.has(rel)) { res.writeHead(404, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
  let f;
  try { f = await asset(rel); } catch { res.writeHead(404, { ...base, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Não encontrado'); }
  const accept = String(req.headers['accept-encoding'] || ''), enc = f.br && /\bbr\b/.test(accept) ? 'br' : f.gzip && /\bgzip\b/.test(accept) ? 'gzip' : '';
  const tag = `"${f.hash}"`, head = {
    ...base, ETag: tag, Vary: 'Accept-Encoding',
    'Cache-Control': url.searchParams.get('v') === f.hash ? 'public, max-age=31536000, immutable' : rel.endsWith('.png') ? 'public, max-age=86400' : 'no-cache'
  };
  // O proxy da hospedagem pode devolver a etiqueta com W/ na frente
  if (String(req.headers['if-none-match'] || '').replace(/W\//g, '').split(/\s*,\s*/).includes(tag)) { res.writeHead(304, head); return res.end(); }
  const body = enc ? f[enc] : f.buf;
  res.writeHead(200, { ...head, 'Content-Type': f.type, 'Content-Length': body.length, ...(enc ? { 'Content-Encoding': enc } : {}) });
  return res.end(req.method === 'HEAD' ? undefined : body);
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
// Foto de perfil: só JPEG pequeno em base64 (o app já envia cortado e comprimido)
const AVATAR_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
function cleanAvatar(a) {
  return typeof a === 'string' && a.length <= 45000 && AVATAR_RE.test(a) ? a : '';
}
function cleanState(st) {
  st = st && typeof st === 'object' ? st : {};
  return {
    micOn: Boolean(st.micOn), camOn: Boolean(st.camOn), screenOn: Boolean(st.screenOn),
    handRaised: Boolean(st.handRaised), deafened: Boolean(st.deafened), noVideo: Boolean(st.noVideo)
  };
}
function publicInfo(c) {
  return { id: c.id, name: c.name, color: c.color, avatar: c.avatar, state: c.state, ...(c.admin ? { adm: true } : {}) };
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
    if (!room.size) { rooms.delete(c.room); cines.delete(c.room); }
    else cineHostLeft(c.room, c.id);
    voiceChanged(c.room);
  }
  c.room = null; c.code = null;
}

/* ---------- Assistir juntos ----------
 * O servidor guarda o estado (vídeo, posição, velocidade, fila) e é o relógio de todos.
 * O vídeo em si vem direto do YouTube ou do TikTok para cada pessoa. */
const cines = new Map();   // código da sala -> { host, hostOnly, cur, queue, playing, pos, at, rate }
const CINE_QUALITY = ['auto', 480, 720, 1080, 1440], CINE_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2], MAX_QUEUE = 50, MAX_POS = 172800;
const cinePos = (x) => Math.min(MAX_POS, x.playing ? x.pos + ((Date.now() - x.at) / 1000) * x.rate : x.pos);
function cineView(code) {
  const x = cines.get(code);
  return x ? { host: x.host, hostOnly: x.hostOnly, cur: x.cur, queue: x.queue, playing: x.playing, pos: cinePos(x), rate: x.rate, quality: x.quality } : null;
}
const cineSend = (code, act, by) => broadcast(code, { type: 'cine', cine: cineView(code), act, by });
function cineHostLeft(code, id) {
  const x = cines.get(code);
  if (x && x.host === id) { x.host = rooms.get(code).keys().next().value; cineSend(code, 'host'); }
}
function parseVideo(raw) {
  const txt = String(raw || '').trim().slice(0, 500);
  if (/^[\w-]{11}$/.test(txt)) return { kind: 'youtube', vid: txt, start: 0 };
  let u; try { u = new URL(/^https?:\/\//i.test(txt) ? txt : `https://${txt}`); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  if (['youtube.com', 'youtube-nocookie.com', 'youtu.be'].includes(host)) {
    const vid = host === 'youtu.be' ? u.pathname.split('/')[1] : u.pathname === '/watch' ? u.searchParams.get('v') : (/^\/(?:embed|shorts|live|v)\/([^/]+)/.exec(u.pathname) || [])[1];
    if (!/^[\w-]{11}$/.test(vid || '')) return null;
    const t = String(u.searchParams.get('t') || u.searchParams.get('start') || ''), n = (k) => Number((new RegExp(`(\\d+)${k}`).exec(t) || [])[1] || 0);
    return { kind: 'youtube', vid, start: Math.min(MAX_POS, /^\d+$/.test(t) ? Number(t) : n('h') * 3600 + n('m') * 60 + n('s')) };
  }
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const m = /\/(?:video|photo|v|embed|embed\/v2|player\/v1)\/(\d{5,25})/.exec(u.pathname);
    if (m) return { kind: 'tiktok', vid: m[1], start: 0, who: (/^\/@([\w.]{1,30})\//.exec(u.pathname) || [])[1] || '' };
    if (/^v[mt]\.tiktok\.com$/.test(host) || u.pathname.startsWith('/t/')) return { short: `https://${u.hostname}${u.pathname}` };
  }
  return null;
}
// Link curto do TikTok: segue o redirecionamento, sem nunca sair de tiktok.com
async function resolveVideo(raw) {
  let v = parseVideo(raw);
  for (let i = 0; v && v.short && i < 4; i++) {
    const r = await fetch(v.short, { redirect: 'manual', signal: AbortSignal.timeout(6000), headers: { 'User-Agent': 'Mozilla/5.0' } });
    const loc = r.headers.get('location'); if (!loc) return null;
    v = parseVideo(new URL(loc, v.short).href);
  }
  return v && !v.short ? v : null;
}
async function videoTitle(v) {
  const page = v.kind === 'youtube' ? `https://www.youtube.com/watch?v=${v.vid}` : `https://www.tiktok.com/@tiktok/video/${v.vid}`;
  const r = await fetch(`https://www.${v.kind}.com/oembed?format=json&url=${encodeURIComponent(page)}`, { signal: AbortSignal.timeout(6000) });
  const d = r.ok ? await r.json() : null;
  return d ? cleanTitle(d.title || d.author_name, 140) : '';
}
async function cineAction(c, m) {
  const code = c.room; if (!code) return;
  const now = Date.now(), op = String(m.op || '');
  if (now - c.cineWindow > 5000) { c.cineWindow = now; c.cineCount = 0; }
  if (++c.cineCount > 40) return;
  const fail = (message) => send(c.ws, { type: 'cine-err', message });
  let x = cines.get(code);
  const locked = () => { const y = cines.get(code); return Boolean(y && y.hostOnly && y.host !== c.id); };
  if (locked() && op !== 'ended' && op !== 'add') { send(c.ws, { type: 'cine', cine: cineView(code), act: 'locked' }); return; }
  const pos = Number.isFinite(Number(m.pos)) ? Math.max(0, Math.min(MAX_POS, Number(m.pos))) : null;
  const setPos = (p) => { x.pos = p; x.at = Date.now(); };
  const start = (item) => { x.cur = item; x.playing = true; x.rate = 1; setPos(item.start); };

  if (op === 'load' || op === 'add') {
    let v = null; try { v = await resolveVideo(m.url); } catch {}
    if (c.room !== code) return;
    if (!v) return fail('Não reconheci esse link. Use o endereço de um vídeo do YouTube ou do TikTok.');
    if (op === 'load' && locked()) return;
    x = cines.get(code);
    if (!x) { x = { host: c.id, hostOnly: false, cur: null, queue: [], playing: false, pos: 0, at: now, rate: 1, quality: 'auto' }; cines.set(code, x); }
    let item = op === 'load' ? x.queue.find((q) => q.kind === v.kind && q.vid === v.vid) : null;
    if (!item) {
      if (x.queue.length >= MAX_QUEUE) return fail(`A fila comporta até ${MAX_QUEUE} vídeos.`);
      item = { id: rid(6), kind: v.kind, vid: v.vid, start: v.start, who: v.who || '', title: v.kind === 'youtube' ? 'Vídeo do YouTube' : v.who ? `TikTok de @${v.who}` : 'Vídeo do TikTok', by: c.name };
      x.queue.push(item);
      videoTitle(v).then((t) => { if (t && cines.get(code) === x) { item.title = t; cineSend(code, 'title'); } }).catch(() => {});
    }
    if (op === 'load' || !x.cur) { start({ ...item, start: v.start }); x.cur = item; cineSend(code, 'load', c.name); } else cineSend(code, 'add', c.name);
    return;
  }
  if (!x) return;
  const idx = x.cur ? x.queue.findIndex((q) => q.id === x.cur.id) : -1;
  switch (op) {
    case 'play': if (!x.cur) return; setPos(pos ?? cinePos(x)); x.playing = true; break;
    case 'pause': if (!x.cur) return; setPos(pos ?? cinePos(x)); x.playing = false; break;
    case 'seek': if (!x.cur || pos === null) return; setPos(pos); break;
    case 'rate': if (!x.cur || x.cur.kind !== 'youtube' || !CINE_RATES.includes(m.rate) || m.rate === x.rate) return; setPos(cinePos(x)); x.rate = m.rate; break;
    case 'quality': if (!CINE_QUALITY.includes(m.quality) || m.quality === x.quality) return; setPos(cinePos(x)); x.quality = m.quality; break;
    case 'jump': { const q = x.queue.find((y) => y.id === m.id); if (!q) return; start(q); break; }
    case 'next': case 'prev': { if (!x.queue.length) return; const n = x.queue.length; start(x.queue[op === 'next' ? (idx + 1) % n : (idx <= 0 ? n : idx) - 1]); break; }
    // Todos avisam quando o vídeo acaba; só o primeiro aviso conta
    case 'ended': if (!x.cur || x.cur.id !== m.id || !x.playing) return; if (idx >= 0 && x.queue[idx + 1]) start(x.queue[idx + 1]); else { x.playing = false; setPos(0); } break;
    case 'remove': if (!x.queue.some((q) => q.id === m.id)) return; x.queue = x.queue.filter((q) => q.id !== m.id); break;
    case 'clear': x.queue = x.queue.filter((q) => x.cur && q.id === x.cur.id); break;
    case 'lock': if (x.host !== c.id) return; x.hostOnly = Boolean(m.on); break;
    case 'end': cines.delete(code); break;
    default: return;
  }
  cineSend(code, op, c.name);
}

/* ---------- Servidores ---------- */
const MAX_PINS = 20, MAX_FILE = 5 * 1024 * 1024, MAX_FILES_MEM = 60 * 1024 * 1024, MAX_FILES_DB = 400 * 1024 * 1024;
const MAX_SPACES = 50, MAX_MEMBERS = 500, MIN_PASS = 6, MAX_TEXT = 15, MAX_VOICE = 20;
const maxHistory = () => (db.on ? 300 : 100);
const spaces = new Map();      // id -> { id, name, color, pass, text:[{id,name}], voice:[{code,name}], members:Map, msgs:Map }
const codeSpace = new Map();   // código da sala de voz -> servidor
const files = new Map();       // id -> { name, size, image, buf?, saved }
const avatars = new Map();     // hash -> JPEG
const savedAvatars = new Set();
const uploadTokens = new Map();
const hubClients = new Set();
let filesMem = 0;
const rid = (n) => crypto.randomBytes(n).toString('hex');
function addSpace(d) {
  const sp = { id: d.id, name: d.name, color: d.color, pass: d.pass || null, text: d.text, voice: d.voice, members: new Map(), msgs: new Map(d.text.map((t) => [t.id, []])) };
  spaces.set(sp.id, sp);
  sp.voice.forEach((v) => codeSpace.set(v.code, sp));
  return sp;
}
const saveSpace = (sp) => db.saveSpace(sp.id, { name: sp.name, color: sp.color, pass: sp.pass, text: sp.text, voice: sp.voice });

// Símbolos aceitos nas salas de áudio e no selo do administrador (a mesma lista está no app)
const ROOM_ICONS = new Set(['🎮', '🎧', '🎵', '💬', '🎬', '📚', '💼', '⚽', '🏆', '🔥', '⚡', '🚀', '👑', '⭐', '🌙', '☕', '🍕', '🐺', '🛠️', '🔒']);
const PATCH_ICONS = new Set(['👑', '🛡️', '⚡', '🔥', '💎', '⭐', '🚀', '🎮', '🏆', '🐺', '🦁', '🐉', '⚖️', '😎', '💀', '🎧', '🛠️', '🌙', '🍀', '❤️']);
const PATCH_STYLES = new Set(['cheio', 'contorno', 'neon']);
// Selo que aparece ao lado do nome do administrador. Quem recebe o selo é decidido aqui, nunca pelo app.
let patch = { text: 'ADM', icon: '👑', color: '#ff2a3c', style: 'cheio' };
function cleanPatch(p) {
  p = p && typeof p === 'object' ? p : {};
  return { text: cleanTitle(p.text, 16), icon: PATCH_ICONS.has(p.icon) ? p.icon : '', color: COLOR_RE.test(p.color || '') ? p.color : '#ff2a3c', style: PATCH_STYLES.has(p.style) ? p.style : 'cheio' };
}

let storeReady = false;
const storeLoading = db.init().then((d) => {
  if (d) {
    d.spaces.forEach((r) => { addSpace({ ...r.data, id: r.id }); });
    d.members.forEach((r) => { const sp = spaces.get(r.sp); if (sp) sp.members.set(r.uid, r.data); });
    d.files.forEach((r) => files.set(r.id, { name: r.name, size: r.size, image: r.image, buf: null, saved: true }));
    d.avatars.forEach((r) => savedAvatars.add(r.id));
    d.settings.forEach((r) => { if (r.id === 'patch') patch = cleanPatch(r.data); });
    d.messages.forEach((r) => { const l = spaces.get(r.sp)?.msgs.get(r.ch); if (l) l.push({ id: r.id, ...r.data, ts: Number(r.ts), pin: r.pin }); });
  }
}).catch((err) => console.warn('Falha ao carregar o banco:', err.message)).finally(() => { storeReady = true; });

// Cada conexão entra em um servidor (c.sp); o administrador (c.admin) alcança todos
const canSee = (c, sp) => Boolean(sp) && (c.admin || c.sp === sp.id);
// Salas avulsas ficam dentro do servidor de quem as abre: o mesmo código em outro servidor é outra sala
function roomKey(c, code, wanted) {
  if (code.startsWith('srv-')) return canSee(c, codeSpace.get(code)) ? code : '';
  const sp = c.admin ? spaces.get(String(wanted || '')) : spaces.get(c.sp);
  return sp ? `${sp.id}/${code}` : '';
}
const onlineOf = (sp) => [...hubClients].filter((c) => canSee(c, sp));
function spaceUsers(sp) {
  const by = new Map();   // a mesma pessoa em duas abas conta uma vez
  sp.members.forEach((d, uid) => by.set(uid, { uid, name: d.name, color: d.color, av: d.av, on: false }));
  for (const c of onlineOf(sp)) by.set(c.uid, { uid: c.uid, name: c.name, color: c.color, av: c.av, on: true, ...(c.admin ? { adm: true } : {}) });
  return [...by.values()].sort((a, b) => b.on - a.on);
}
function spaceView(sp, c, withMsgs) {
  return {
    id: sp.id, name: sp.name, color: sp.color, mine: c.admin, locked: Boolean(sp.pass),
    text: sp.text, voice: sp.voice, users: spaceUsers(sp), who: Object.fromEntries(sp.voice.map((v) => [v.code, voiceOf(v.code)])),
    ...(withMsgs ? { msgs: Object.fromEntries(sp.msgs) } : {})
  };
}
function spaceSend(sp, obj) {
  const data = JSON.stringify({ ...obj, sp: sp.id });
  for (const c of onlineOf(sp)) if (c.ws.readyState === 1) c.ws.send(data);
}
const spaceUpdated = (sp) => onlineOf(sp).forEach((c) => send(c.ws, { type: 'space', space: spaceView(sp, c) }));
// Tira o acesso de uma conexão na hora: chamada, mensagens e envio de arquivos
function dropAccess(c, text) {
  leaveRoom(c);
  if (c.token) uploadTokens.delete(c.token);
  const seen = hubClients.delete(c), sp = spaces.get(c.sp), admin = c.admin;
  Object.assign(c, { token: '', sp: '', admin: false });
  if (seen) (admin ? [...spaces.values()] : sp ? [sp] : []).forEach(touchPresence);
  send(c.ws, { type: 'gate', message: text || '' });
}
const expel = (sp, text, uid) => [...hubClients].forEach((c) => { if (c.sp === sp.id && (!uid || c.uid === uid)) dropAccess(c, text); });
function hashPass(pass, salt) {
  return new Promise((ok, no) => crypto.scrypt(pass, salt, 32, (e, k) => (e ? no(e) : ok(k.toString('hex')))));
}
async function makePass(raw) {
  const p = String(raw || '').slice(0, 64); if (!p) return null;
  const salt = rid(12); return { salt, hash: await hashPass(p, salt) };
}
const eq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const nameKey = (v) => cleanTitle(v, 40).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();   // "Squad" e "squád" são o mesmo nome

/* ---------- Entrada ---------- */
// O administrador é quem sabe a SENHA_ADMIN. Sem ela, uma senha nova é sorteada a cada início e aparece só no registro do servidor.
let adminPass = String(process.env.SENHA_ADMIN || '').trim();
if (adminPass.length < 8) {
  if (adminPass) console.warn('SENHA_ADMIN precisa de pelo menos 8 caracteres. A senha definida foi ignorada.');
  adminPass = `${rid(3)}-${rid(3)}`;
  console.log(`Senha do administrador (vale até reiniciar): ${adminPass}`);
}
const adminSalt = 'diecord-administrador', adminHash = crypto.scryptSync(adminPass.slice(0, 64), adminSalt, 32).toString('hex');
const noPass = { salt: rid(12), hash: rid(32) };   // servidor que não existe gasta o mesmo tempo de um que existe
// O passe evita digitar a senha a cada queda de conexão. Só vale no mesmo aparelho e morre quando a senha muda.
const ticketFor = (secret, id, uid) => crypto.createHmac('sha256', secret).update(`${id}|${uid}`).digest('hex');
const fails = new Map();   // endereço ou servidor -> horários das senhas erradas
setInterval(() => { const t = Date.now(); fails.forEach((l, k) => { if (t - l[l.length - 1] > 600000) fails.delete(k); }); }, 600000).unref();
function takeTry(key, max) {   // conta antes de conferir: tentativas simultâneas também contam
  const now = Date.now(), list = (fails.get(key) || []).filter((t) => now - t < 600000);
  if (list.length >= max) return false;
  list.push(now); fails.set(key, list); return true;
}
const giveBack = (key) => { const l = fails.get(key); if (l) { l.pop(); if (!l.length) fails.delete(key); } };

async function login(c, m) {
  const key = String(m.key || '');
  if (!/^[a-f0-9]{32}$/.test(key) || c.logging || c.sp || c.admin) return;
  const no = (message, extra) => send(c.ws, { type: 'gate', message, ...extra });
  const uid = crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);   // estável entre reconexões; a chave nunca é repassada
  let sp = null, admin = false;
  if (m.ticket) {
    const [kind, mac] = String(m.ticket).split('.');
    if (kind === 'adm') admin = eq(String(mac || ''), ticketFor(adminHash, 'adm', uid));
    else { const x = spaces.get(kind); if (x && x.pass && x.members.has(uid) && eq(String(mac || ''), ticketFor(x.pass.hash, x.id, uid))) sp = x; }
    if (!sp && !admin) return no('Entre de novo com a senha.', { expired: true });
  } else {
    const wanted = m.admin ? null : [...spaces.values()].find((x) => x.pass && nameKey(x.name) === nameKey(m.server));
    const target = m.admin ? 'alvo:adm' : `alvo:${nameKey(m.server)}`, from = `ip:${c.ip}`, slow = 'Muitas tentativas com senha errada. Espere 10 minutos e tente de novo.';
    if (!takeTry(from, 15)) return no(slow);
    if (!takeTry(target, 100)) { giveBack(from); return no(slow); }
    c.logging = true;
    let ok = false;
    try {
      const p = String(m.pass || '').slice(0, 64), ref = m.admin ? { salt: adminSalt, hash: adminHash } : wanted ? wanted.pass : noPass;
      ok = eq(await hashPass(p, ref.salt), ref.hash);
      if (wanted && (spaces.get(wanted.id) !== wanted || wanted.pass !== ref)) ok = false;   // apagado ou senha trocada durante a conferência
    } finally { c.logging = false; }
    if (!ok) return no(m.admin ? 'Senha do administrador incorreta.' : 'Servidor ou senha incorretos. Confira com quem administra o Diecord.');
    giveBack(from); giveBack(target);
    if (m.admin) admin = true; else sp = wanted;
    if (sp && !sp.members.has(uid) && sp.members.size >= MAX_MEMBERS) return no('Este servidor está cheio. Fale com quem administra o Diecord.');
  }
  if (c.ws.readyState !== 1) return;
  Object.assign(c, { uid, admin, sp: sp ? sp.id : '', name: cleanName(m.name) });
  if (COLOR_RE.test(m.color || '')) c.color = m.color;
  c.avatar = cleanAvatar(m.avatar); c.av = storeAvatar(c.avatar);
  c.token = crypto.randomBytes(16).toString('hex'); uploadTokens.set(c.token, c);
  hubClients.add(c);
  if (sp) addMember(sp, c);
  const list = [...spaces.values()].filter((x) => canSee(c, x)), first = list.find((x) => x.id === m.sp) || list[0];
  send(c.ws, {
    type: 'hub', uid, token: c.token, admin, patch, permanent: db.on,
    ticket: admin ? `adm.${ticketFor(adminHash, 'adm', uid)}` : `${sp.id}.${ticketFor(sp.pass.hash, sp.id, uid)}`,
    spaces: list.map((x) => spaceView(x, c, x === first))
  });
  presenceChanged(c);
}
const cleanTitle = (v, max) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const memberData = (c) => ({ name: c.name, color: c.color, av: c.av });
function addMember(sp, c) { sp.members.set(c.uid, memberData(c)); db.saveMember(sp.id, c.uid, '', memberData(c)); keepAvatar(c.av); }

const nameTaken = (n, except) => [...spaces.values()].some((x) => x !== except && nameKey(x.name) === nameKey(n));
// Limite da sala: o que o administrador definiu, sem passar do que a chamada aguenta. Ele próprio só esbarra no segundo.
function roomMax(c, at) {
  const v = codeSpace.get(at)?.voice.find((x) => x.code === at);
  return !c.admin && v && v.limit ? Math.min(v.limit, MAX_PER_ROOM) : MAX_PER_ROOM;
}
async function spaceAction(c, m) {
  const fail = (message, extra) => send(c.ws, { type: 'sp-err', op: m.type, message, ...extra });
  if (!c.admin) return;   // só o administrador cria e ajusta servidores
  const now = Date.now();
  if (now - c.spWindow > 10000) { c.spWindow = now; c.spCount = 0; }
  if (++c.spCount > 20) return fail('Muitas mudanças seguidas. Espere alguns segundos.');

  if (m.type === 'sp-create') {
    const name = cleanTitle(m.name, 40), raw = String(m.pass || '');
    if (name.length < 2) return fail('Escreva um nome com pelo menos 2 letras.');
    if (raw.length < MIN_PASS) return fail(`A senha precisa de pelo menos ${MIN_PASS} caracteres.`);
    if (spaces.size >= MAX_SPACES) return fail(`O Diecord comporta até ${MAX_SPACES} servidores.`);
    const pass = await makePass(raw);
    if (nameTaken(name)) return fail('Já existe um servidor com esse nome.');
    if (!c.admin) return;
    const sp = addSpace({ id: rid(6), name, color: COLOR_RE.test(m.color || '') ? m.color : c.color, pass, text: [{ id: rid(4), name: 'geral' }], voice: [{ code: `srv-${rid(7)}`, name: 'Geral' }] });
    saveSpace(sp);
    for (const x of hubClients) if (x.admin) send(x.ws, { type: 'space', space: spaceView(sp, x, true), open: x === c });
    return;
  }
  const sp = spaces.get(String(m.sp || ''));
  if (!sp) return;
  if (m.type === 'sp-delete') {
    expel(sp, `O servidor ${sp.name} foi apagado.`);
    for (const k of [...rooms.keys()]) if (k.startsWith(`${sp.id}/`) || codeSpace.get(k) === sp) [...rooms.get(k).values()].forEach((p) => { leaveRoom(p); send(p.ws, { type: 'error', code: 'no-access' }); });
    sp.msgs.forEach((l) => l.forEach((x) => x.file && dropFile(x.file.id)));
    sp.voice.forEach((v) => codeSpace.delete(v.code));
    spaces.delete(sp.id); db.dropSpace(sp.id);
    for (const x of hubClients) if (x.admin) send(x.ws, { type: 'space-gone', sp: sp.id, text: x === c ? '' : `O servidor ${sp.name} foi apagado.` });
    return;
  }
  if (m.type === 'sp-kick') {
    const uid = String(m.uid || '');
    if (!sp.members.has(uid)) return;
    sp.members.delete(uid); db.dropMember(sp.id, uid);   // o passe da pessoa deixa de valer
    expel(sp, 'O administrador removeu você deste servidor.', uid);
    spaceUpdated(sp);
    return;
  }
  if (m.type !== 'sp-edit') return;
  const kind = m.kind === 'voice' ? 'voice' : 'text', list = sp[kind], key = kind === 'voice' ? 'code' : 'id';
  const chan = () => (kind === 'text' ? cleanTitle(m.name, 24).toLowerCase().replace(/\s/g, '-') : cleanTitle(m.name, 24));
  switch (m.op) {
    case 'name': { const n = cleanTitle(m.name, 40); if (n.length < 2) return fail('Escreva um nome com pelo menos 2 letras.'); if (nameTaken(n, sp)) return fail('Já existe um servidor com esse nome.'); sp.name = n; break; }
    case 'pass': {
      const raw = String(m.pass || ''); if (raw.length < MIN_PASS) return fail(`A senha precisa de pelo menos ${MIN_PASS} caracteres.`);
      const pass = await makePass(raw); if (!spaces.has(sp.id) || !c.admin) return;
      sp.pass = pass; expel(sp, 'A senha deste servidor mudou. Peça a nova a quem administra o Diecord.'); break;
    }
    case 'room': {   // cria ou ajusta uma sala de áudio: nome, símbolo e limite de pessoas
      const n = cleanTitle(m.name, 24), old = m.id ? sp.voice.find((y) => y.code === m.id) : null;
      if (!n) return fail('Escreva o nome da sala.');
      if (m.id && !old) return fail('Esta sala foi apagada.');
      if (!old && sp.voice.length >= MAX_VOICE) return fail(`Cada servidor comporta até ${MAX_VOICE} salas de áudio.`);
      if (sp.voice.some((y) => y !== old && y.name.toLowerCase() === n.toLowerCase())) return fail('Já existe uma sala com esse nome.');
      const v = old || { code: `srv-${rid(7)}` }, limit = Math.floor(Number(m.limit) || 0);
      Object.assign(v, { name: n, icon: ROOM_ICONS.has(m.icon) ? m.icon : '', limit: limit >= 2 && limit < MAX_PER_ROOM ? limit : 0 });
      if (!old) { sp.voice.push(v); codeSpace.set(v.code, sp); }
      break;
    }
    case 'add': {
      const n = chan(); if (!n) return fail('Escreva o nome do canal.');
      if (list.length >= (kind === 'voice' ? MAX_VOICE : MAX_TEXT)) return fail('Este servidor chegou ao limite de canais.');
      if (list.some((x) => x.name === n)) return fail('Já existe um canal com esse nome.');
      if (kind === 'voice') { const v = { code: `srv-${rid(7)}`, name: n }; list.push(v); codeSpace.set(v.code, sp); }
      else { const t = { id: rid(4), name: n }; list.push(t); sp.msgs.set(t.id, []); }
      break;
    }
    case 'rename': { const x = list.find((y) => y[key] === m.id), n = chan(); if (!x || !n) return fail('Escreva o nome do canal.'); if (list.some((y) => y !== x && y.name === n)) return fail('Já existe um canal com esse nome.'); x.name = n; break; }
    case 'del': {
      const i = list.findIndex((y) => y[key] === m.id); if (i < 0) return;
      if (list.length === 1) return fail(kind === 'voice' ? 'O servidor precisa de pelo menos uma sala de áudio.' : 'O servidor precisa de pelo menos um canal de texto.');
      const [x] = list.splice(i, 1);
      if (kind === 'voice') {
        [...(rooms.get(x.code)?.values() || [])].forEach((p) => { leaveRoom(p); send(p.ws, { type: 'error', code: 'no-access' }); });
        codeSpace.delete(x.code);
      } else { sp.msgs.get(x.id).forEach((y) => y.file && dropFile(y.file.id)); sp.msgs.delete(x.id); db.dropChannel(sp.id, x.id); }
      break;
    }
    default: return;
  }
  if (!spaces.has(sp.id)) return;
  saveSpace(sp); spaceUpdated(sp);
  send(c.ws, { type: 'sp-ok', op: m.op });
}

/* Anexos e fotos: na memória, com cópia no banco quando ele existe */
function dropFile(id) {
  const f = files.get(id); if (!f) return;
  if (f.buf) filesMem -= f.size;
  if (f.saved) db.dropFile(id);
  files.delete(id);
}
function trimFiles() {
  for (const [id, f] of files) {
    if (filesMem <= MAX_FILES_MEM) break;
    if (!f.buf) continue;
    if (f.saved && db.on) { f.buf = null; filesMem -= f.size; } else dropFile(id);   // salvo no banco: só sai da memória
  }
  let total = 0; for (const f of files.values()) if (f.saved) total += f.size;
  for (const [id, f] of files) { if (total <= MAX_FILES_DB) break; if (f.saved) { total -= f.size; dropFile(id); } }
}
async function fileData(id, f) {
  if (f.buf) return f.buf;
  await db.flush();
  return db.read('files', id);
}
function keepFile(id) {
  const f = files.get(id);
  if (f && !f.saved && db.on && f.buf) { f.saved = true; db.saveFile(id, f); trimFiles(); }
}
function storeAvatar(data) {
  if (!data) return '';
  const h = crypto.createHash('sha256').update(data).digest('hex').slice(0, 20);
  avatars.delete(h);
  avatars.set(h, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
  if (avatars.size > 400) avatars.delete(avatars.keys().next().value);
  return h;
}
function keepAvatar(h) {
  if (h && db.on && !savedAvatars.has(h) && avatars.has(h)) { savedAvatars.add(h); db.saveAvatar(h, avatars.get(h)); }
}
async function avatarData(h) {
  return avatars.get(h) || (savedAvatars.has(h) ? db.read('avatars', h) : null);
}
// Confere pelos primeiros bytes se é mesmo uma imagem comum
function sniffImage(b) {
  if (b.length > 12) {
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.toString('latin1', 0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
    if (/^GIF8[79]a$/.test(b.toString('latin1', 0, 6))) return 'image/gif';
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  }
  return '';
}
function handleUpload(req, res, url, base) {
  const headers = { ...base, ...corsHeaders(req), 'Access-Control-Allow-Headers': 'x-upload-token, x-file-name', 'Content-Type': 'application/json; charset=utf-8' };
  if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end(); }
  const reply = (code, obj) => { if (!res.headersSent) { res.writeHead(code, headers); res.end(JSON.stringify(obj)); } };
  if (req.method !== 'POST') return reply(405, { error: 'Método inválido.' });
  const c = uploadTokens.get(String(req.headers['x-upload-token'] || ''));
  if (!c) return reply(403, { error: 'Conecte-se de novo para enviar arquivos.' });
  const now = Date.now();
  if (now - c.upWindow > 60000) { c.upWindow = now; c.upCount = 0; }
  if (++c.upCount > 10) return reply(429, { error: 'Muitos arquivos seguidos. Espere um minuto.' });
  if (Number(req.headers['content-length'] || 0) > MAX_FILE) { reply(413, { error: 'O arquivo passa de 5 MB.' }); return req.destroy(); }
  const parts = []; let size = 0;
  req.on('data', (d) => {
    size += d.length;
    if (size > MAX_FILE) { reply(413, { error: 'O arquivo passa de 5 MB.' }); req.destroy(); } else parts.push(d);
  });
  req.on('error', () => {});
  req.on('end', () => {
    if (!size || size > MAX_FILE) return reply(400, { error: 'O arquivo está vazio.' });
    const buf = Buffer.concat(parts), id = crypto.randomBytes(16).toString('hex');
    let raw = ''; try { raw = decodeURIComponent(String(req.headers['x-file-name'] || '')); } catch {}
    const name = (raw || 'arquivo').replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(0, 80) || 'arquivo';
    files.set(id, { name, size, image: sniffImage(buf), buf, saved: false }); filesMem += size;
    trimFiles();
    reply(200, fileInfo(id));
  });
}
function fileInfo(id) {
  const f = files.get(String(id || ''));
  return f ? { id: String(id), name: f.name, size: f.size, image: Boolean(f.image) } : null;
}
const dirty = new Set();
function touchPresence(sp) {   // junta várias mudanças em um envio só
  if (!dirty.size) setTimeout(() => { const l = [...dirty]; dirty.clear(); l.forEach((x) => { if (spaces.has(x.id)) spaceSend(x, { type: 'hub-users', users: spaceUsers(x) }); }); }, 150);
  dirty.add(sp);
}
function presenceChanged(c) { spaces.forEach((sp) => { if (canSee(c, sp)) touchPresence(sp); }); }
function voiceOf(code) {
  return [...(rooms.get(code)?.values() || [])].map((c) => ({ uid: c.uid, name: c.name, color: c.color, av: c.av, mic: c.state.micOn, screen: c.state.screenOn, ...(c.admin ? { adm: true } : {}) }));
}
function voiceChanged(code) {
  const sp = codeSpace.get(code);
  if (sp) spaceSend(sp, { type: 'hub-voice', code, users: voiceOf(code) });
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
    ws, room: null, name: 'Convidado', color: '#ffc145', avatar: '', state: cleanState(),
    alive: true, msgWindow: Date.now(), msgCount: 0, chatWindow: Date.now(), chatCount: 0, profileWindow: Date.now(), profileCount: 0,
    uid: '', av: '', token: '', sp: '', admin: false, logging: false, code: null,
    ip: String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '', upWindow: 0, upCount: 0, spWindow: 0, spCount: 0, cineWindow: 0, cineCount: 0
  };
  ws.client = c;
  ws.on('pong', () => { c.alive = true; });

  ws.on('message', async (raw) => {
    if (!storeReady) await storeLoading;   // o histórico ainda está carregando; a ordem das mensagens é mantida
    // limite simples de taxa
    const now = Date.now();
    if (now - c.msgWindow > 1000) { c.msgWindow = now; c.msgCount = 0; }
    if (++c.msgCount > 150) return;

    let m;
    try { m = JSON.parse(raw.toString()); } catch { return; }
    if (!m || typeof m.type !== 'string') return;

    if (m.type === 'login') return void login(c, m).catch((err) => console.warn('Entrada:', err.message));
    if (m.type === 'ping') return send(ws, { type: 'pong', t: now });
    if (!c.sp && !c.admin) return;   // sem entrar em um servidor, nada mais funciona

    switch (m.type) {
      case 'join': {
        const code = String(m.room || '').toLowerCase();
        if (!ROOM_RE.test(code)) return send(ws, { type: 'error', code: 'bad-room', message: 'Código de sala inválido.' });
        leaveRoom(c);
        const at = roomKey(c, code, m.sp);
        if (!at) return send(ws, { type: 'error', code: 'no-access' });
        let room = rooms.get(at);
        if (room && room.size >= roomMax(c, at)) return send(ws, { type: 'error', code: 'room-full', message: `Sala cheia (máx. ${roomMax(c, at)}).` });
        if (!room) { room = new Map(); rooms.set(at, room); }
        c.name = cleanName(m.name);
        c.color = COLOR_RE.test(m.color || '') ? m.color : '#ffc145';
        c.avatar = cleanAvatar(m.avatar); c.av = storeAvatar(c.avatar);
        c.state = cleanState(m.state);
        c.room = at; c.code = code;
        const peers = [...room.values()].map(publicInfo);
        room.set(c.id, c);
        send(ws, { type: 'joined', id: c.id, room: code, peers, iceServers: getIceServers(), cine: cineView(at) });
        broadcast(at, { type: 'peer-joined', peer: publicInfo(c) }, c.id);
        voiceChanged(at);
        break;
      }
      case 'leave':
        leaveRoom(c);
        break;
      case 'peek': {
        const code = String(m.room || '').toLowerCase();
        if (!ROOM_RE.test(code)) return;
        const at = roomKey(c, code, m.sp);
        if (!at) return send(ws, { type: 'error', code: 'no-access' });
        const room = rooms.get(at);
        const names = room ? [...room.values()].filter((x) => x.id !== c.id).map((x) => x.name) : [];
        send(ws, { type: 'peek-result', room: code, names, full: names.length >= roomMax(c, at) });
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
        voiceChanged(c.room);
        break;
      case 'logout':
        dropAccess(c, '');
        break;
      case 'open': {
        const sp = spaces.get(String(m.sp || ''));
        if (canSee(c, sp)) send(ws, { type: 'space-msgs', sp: sp.id, msgs: Object.fromEntries(sp.msgs) });
        break;
      }
      case 'sp-create': case 'sp-edit': case 'sp-kick': case 'sp-delete':
        spaceAction(c, m).catch((err) => console.warn('Servidor:', err.message));
        break;
      case 'patch':
        if (!c.admin) return;
        patch = cleanPatch(m.patch); db.saveSetting('patch', patch);
        hubClients.forEach((x) => send(x.ws, { type: 'patch', patch }));
        break;
      case 'tmsg': case 'tdel': case 'tpin': {
        const sp = spaces.get(String(m.sp || '')), list = canSee(c, sp) ? sp.msgs.get(String(m.ch || '')) : null;
        if (!list) return;
        if (m.type === 'tmsg') {
          if (now - c.chatWindow > 5000) { c.chatWindow = now; c.chatCount = 0; }
          if (++c.chatCount > 10) return send(ws, { type: 'error', code: 'slow-down', message: 'Calma! Muitas mensagens seguidas.' });
          const text = String(m.text || '').slice(0, 1000).trim(), file = fileInfo(m.file);
          if (!text && !file) return;
          const msg = { id: rid(8), uid: c.uid, name: c.name, color: c.color, av: c.av, text, file, ts: now, pin: false, ...(c.admin ? { adm: true } : {}) };
          list.push(msg);
          if (file) keepFile(file.id);
          keepAvatar(c.av); db.saveMessage(sp.id, m.ch, msg);
          while (list.length > maxHistory()) {
            const [old] = list.splice(Math.max(0, list.findIndex((x) => !x.pin)), 1);   // fixadas saem por último
            if (old.file) dropFile(old.file.id);
            db.dropMessage(old.id);
          }
          spaceSend(sp, { type: 'tmsg', ch: m.ch, msg });
          break;
        }
        const i = list.findIndex((x) => x.id === m.id), msg = list[i];
        if (!msg) return;
        if (m.type === 'tdel') {
          if (msg.uid !== c.uid && !c.admin) return;   // a própria, ou o administrador
          list.splice(i, 1);
          if (msg.file) dropFile(msg.file.id);
          db.dropMessage(msg.id);
          spaceSend(sp, { type: 'tdel', ch: m.ch, id: msg.id });
        } else {
          if (m.on && !msg.pin && list.filter((x) => x.pin).length >= MAX_PINS) return send(ws, { type: 'error', code: 'pins', message: `Cada canal guarda até ${MAX_PINS} fixadas. Solte uma antes.` });
          msg.pin = Boolean(m.on); db.pinMessage(msg.id, msg.pin);
          spaceSend(sp, { type: 'tpin', ch: m.ch, id: msg.id, on: msg.pin });
        }
        break;
      }
      case 'profile':
        if (now - c.profileWindow > 10000) { c.profileWindow = now; c.profileCount = 0; }
        if (++c.profileCount > 8) return send(ws, { type: 'error', code: 'slow-down', message: 'Muitas trocas de perfil seguidas. Espere alguns segundos.' });
        c.name = cleanName(m.name);
        if (COLOR_RE.test(m.color || '')) c.color = m.color;
        if ('avatar' in m) { c.avatar = cleanAvatar(m.avatar); c.av = storeAvatar(c.avatar); }
        { const sp = spaces.get(c.sp); if (sp) addMember(sp, c); presenceChanged(c); }
        if (!c.room) return;
        voiceChanged(c.room);
        broadcast(c.room, { type: 'peer-profile', id: c.id, name: c.name, color: c.color, ...('avatar' in m ? { avatar: c.avatar } : {}) }, c.id);
        break;
      case 'chat': {
        if (!c.room) return;
        if (now - c.chatWindow > 5000) { c.chatWindow = now; c.chatCount = 0; }
        if (++c.chatCount > 10) return send(ws, { type: 'error', code: 'slow-down', message: 'Calma! Muitas mensagens seguidas.' });
        const text = String(m.text || '').slice(0, 1000).trim(), file = fileInfo(m.file);
        if (!text && !file) return;
        broadcast(c.room, { type: 'chat', id: c.id, name: c.name, color: c.color, text, file, ts: now, ...(c.admin ? { adm: true } : {}) }, c.id);
        break;
      }
      case 'cine':
        cineAction(c, m).catch((err) => console.warn('Cinema:', err.message));
        break;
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

  ws.on('close', () => {
    leaveRoom(c);
    if (c.token) uploadTokens.delete(c.token);
    if (hubClients.delete(c)) presenceChanged(c);
  });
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

// Porta ocupada (outro Diecord aberto): fora da hospedagem, tenta a próxima em vez de parar com erro
let port = PORT;
wss.on('error', () => {});   // o mesmo erro chega aqui e em server; tratado abaixo
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && !process.env.PORT && port < PORT + 10) {
    console.log(`A porta ${port} já está em uso por outro programa (talvez um Diecord antigo aberto). Tentando a ${port + 1}...`);
    port += 1; server.listen(port); return;
  }
  console.error('Não deu para ligar o servidor:', err.message); process.exit(1);
});
server.on('listening', () => {
  const url = `http://localhost:${port}`;
  console.log(`Diecord rodando em ${url}`);
  asset('index.html').catch(() => {});   // já deixa tudo comprimido para o primeiro visitante
  // No Windows, ao ligar pela janela preta, já abre o navegador no endereço certo
  if (process.platform === 'win32' && process.stdout.isTTY && !process.env.PORT) require('child_process').spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore' }).on('error', () => {});
});
server.listen(port);

// O Render avisa antes de desligar: termina as gravações pendentes
process.on('SIGTERM', () => { Promise.race([db.flush(), new Promise((r) => setTimeout(r, 8000))]).finally(() => process.exit(0)); });
