
    (function () {
      'use strict';

      const PROFILE_KEY = 'diecord_user_profile';
      const MIXER_KEY = 'diecord_mixer_prefs';
      const DB_NAME = 'diecord_soundboard_db';
      const DB_VERSION = 1;
      const STORE_NAME = 'custom_sounds';
      const MAX_SOUND_BYTES = 5 * 1024 * 1024;
      const AVATAR_COLORS = ['#ff5c69', '#e9e9ee', '#f5b544', '#4ade80', '#6cb2ff', '#b79bff'], COLOR_NAMES = ['vermelha', 'branca', 'amarela', 'verde', 'azul', 'roxa'];
      const SOUND_EMOJIS = ['🔊', '🎉', '🔥', '😂', '🥁', '🎺', '⚡', '🚨', '👏', '🔔', '🏆', '🫧', '🎵', '💥', '✨', '😎'];
      const REACTION_EMOJIS = ['👍', '👏', '😂', '❤️', '🔥', '🎉', '😮', '🤔'];

      const BUILTIN_SOUNDS = [
        { id: 'bi-aplauso', builtin: true, hotkey: '1', name: 'Aplauso', emoji: '👏', color: '#58cf95', volume: 100, mode: 'builtin', synth: { preset: 'aplauso' } },
        { id: 'bi-sino', builtin: true, hotkey: '2', name: 'Sino', emoji: '🔔', color: '#f5b544', volume: 100, mode: 'builtin', synth: { preset: 'sino', wave: 'sine', freq: 880, dur: 0.65, pulses: 1 } },
        { id: 'bi-alerta', builtin: true, hotkey: '3', name: 'Alerta', emoji: '⚡', color: '#ff8a65', volume: 100, mode: 'builtin', synth: { preset: 'alerta', wave: 'triangle', freq: 660, dur: 0.4, pulses: 2 } },
        { id: 'bi-fanfarra', builtin: true, hotkey: '4', name: 'Fanfarra', emoji: '🎺', color: '#b99bff', volume: 100, mode: 'builtin', synth: { preset: 'fanfarra', wave: 'triangle', freq: 523, dur: 0.75, pulses: 3 } },
        { id: 'bi-buzina', builtin: true, hotkey: '5', name: 'Buzina', emoji: '📣', color: '#ff7466', volume: 100, mode: 'builtin', synth: { preset: 'buzzer', wave: 'sawtooth', freq: 220, dur: 0.45, pulses: 1 } },
        { id: 'bi-badum', builtin: true, hotkey: '6', name: 'Ba-Dum', emoji: '🥁', color: '#62b3ff', volume: 100, mode: 'builtin', synth: { preset: 'badum', wave: 'sine', freq: 170, dur: 0.55, pulses: 2 } },
        { id: 'bi-pop', builtin: true, hotkey: '7', name: 'Pop', emoji: '🫧', color: '#5fd6d0', volume: 100, mode: 'builtin', synth: { preset: 'pop', wave: 'sine', freq: 580, dur: 0.2, pulses: 1 } },
        { id: 'bi-vitoria', builtin: true, hotkey: '8', name: 'Vitória', emoji: '🏆', color: '#ff8fbd', volume: 100, mode: 'builtin', synth: { preset: 'vitoria', wave: 'sine', freq: 440, dur: 0.8, pulses: 4 } }
      ];

      const SYNTH_PRESETS = {
        sino: { wave: 'sine', freq: 880, dur: 0.65, pulses: 1 },
        buzzer: { wave: 'sawtooth', freq: 185, dur: 0.45, pulses: 1 },
        fanfarra: { wave: 'triangle', freq: 523, dur: 0.75, pulses: 3 },
        laser: { wave: 'sawtooth', freq: 1100, dur: 0.35, pulses: 1 },
        notificacao: { wave: 'sine', freq: 740, dur: 0.35, pulses: 2 },
        pop: { wave: 'sine', freq: 560, dur: 0.18, pulses: 1 }
      };

      const icon = (name, size = 22) => `<svg width="${size}" height="${size}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
      const VU = '<span class="vu" aria-label="Microfone ligado"><i></i><i></i><i></i><i></i></span>';

      const state = {
        profileConfirmed: false,
        editingProfile: false,
        selectedColor: AVATAR_COLORS[0],
        activeRoomId: '',
        page: 'inicio',          // inicio | chamada | salas | config
        gaming: false,
        activeView: 'idle',      // call | ended | idle
        unread: 0,
        pinnedId: null,
        rightPanelOpen: false,
        rightTab: 'chat',
        sidebarCollapsed: false,
        callSeconds: 0,
        callTimerId: null,

        local: {
          displayName: 'Você',
          initials: 'VC',
          avatarColor: AVATAR_COLORS[0],
          avatar: '',
          avatarUrl: '',
          micMuted: true,
          priorMicMuted: true,
          micBusy: false,
          camBusy: false,
          camOn: false,
          deafened: false,
          handRaised: false,
          speaking: false,
          noiseSuppression: true,
          echoCancellation: true,
          audioDeviceId: '',
          audioOutputId: '',
          audioVolume: 100,
          videoDeviceId: '',
          resolution: '720p',
          mirror: true,
          micLevel: 0,
          playingSoundName: ''
        },

        meetRooms: [],

        participants: [],

        net: {
          status: 'offline',      // offline | connecting | online
          ws: null,
          myId: null,
          room: null,             // código da sala desejada
          joinedRoom: null,
          iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }],
          retry: 0,
          retryTimer: null,
          lastStateJSON: '',
          everOnline: false,
          warnedOffline: false
        },

        mixer: {
          activeParticipantId: null,
          expandedRowId: null,
          soloId: null,
          prefs: {}
        },

        screen: {
          active: false,
          mode: 'none',
          audioEnabled: true,
          hasAudioTrack: false,
          activeLabel: '',
          busy: false
        },

        fx: {
          showNames: true,
          hideReactions: false,
          activeReactions: [],
          reactionCount: 0,
          sbFilter: 'all',
          sbVolume: 80,
          sbMuted: false,
          sbLogChat: true,
          customSounds: [],
          decodedCache: new Map(),
          undoTimerId: null,
          undoSnapshot: null
        },

        db: {
          instance: null,
          status: 'Memória (Fallback)'
        },

        soundEditor: {
          editingId: null,
          mode: 'file',
          emoji: '🔊',
          color: '#ff5c69',
          rawBuffer: null,
          decodedBuffer: null,
          fileName: '',
          duration: 0,
          trimStart: 0,
          trimEnd: 1,
          micRecorder: null,
          micStream: null,
          micChunks: [],
          micTimerId: null,
          micSecondsLeft: 15,
          micAnalyserRaf: null
        },

        rec: {
          source: 'room',
          quality: '720p',
          includeMic: true,
          includeRoom: true,
          includeScreen: true,
          state: 'inactive',
          mimeType: 'video/webm',
          ext: 'webm',
          mediaRecorder: null,
          chunks: [],
          bytes: 0,
          startTs: 0,
          pausedAccumMs: 0,
          pauseStartedTs: 0,
          timerId: null,
          bgIntervalId: null,
          compositorCanvas: null,
          compositorStream: null,
          compositorRaf: null,
          saved: [],
          previewId: null
        },

        streams: { audio: null, video: null, screen: null },
        audioGraph: {
          ctx: null,
          micSource: null,
          micAnalyser: null,
          recMicGain: null,
          recSbGain: null,
          recRoomGain: null,
          recScreenGain: null,
          sbMasterGain: null,
          outputBusGain: null,
          recDest: null,
          participantGains: {},
          activeNodes: new Set()
        },
        raf: { vad: null },
        mediaSession: 0,          // muda ao sair: descarta permissões que chegarem depois
        deviceDebounceId: null,
        messages: []
      };

      // Servidor aberto: canais de texto, quem está online e quem está em cada canal de voz
      const NOTIF_KEY = 'diecord_notif', KEY_KEY = 'diecord_key', GAMING_KEY = 'diecord_gaming';
      const MAX_FILE_BYTES = 5 * 1024 * 1024;
      const EMOJIS = Array.from('😀😂🤣😊😍😎🤔😅😭😡😱🥳😴🤯👀👍👎👏🙏💪🤝✌️🔥❤️💔✨🎉🚀🎮🏆⚽🎵📚✅❌⚡'.normalize()).filter((c) => c !== '\ufe0f');
      const LASTSP_KEY = 'diecord_servidor', PASS_KEY = 'diecord_acesso', NAME_KEY = 'diecord_servidor_nome';
      const NOSPACE = { id: '', name: '', text: [], voice: [], users: [], who: {}, msgs: {}, unread: {}, drafts: {}, ch: '' };
      const hub = {
        uid: '', token: '', ready: false, permanent: false, admin: false, patch: { text: 'ADM', icon: '👑', color: '#ff2a3c', style: 'cheio' }, sp: '', spaces: new Map(), notif: { mode: 'all', sound: true, push: false },
        get cur() { return hub.spaces.get(hub.sp) || NOSPACE; },
        get ch() { return hub.cur.ch; },
        get list() { return hub.cur.msgs[hub.cur.ch] || []; }
      };
      const composers = {};

      // Junta o que chegou do servidor com o que é só deste aparelho (não lidas, rascunhos, canal aberto)
      function putSpace(v) {
        const old = hub.spaces.get(v.id), sp = Object.assign(old || { msgs: {}, unread: {}, drafts: {}, ch: '', loaded: false }, v);
        if (v.msgs) sp.loaded = true;
        sp.text.forEach((t) => { sp.msgs[t.id] = sp.msgs[t.id] || []; sp.unread[t.id] = sp.unread[t.id] || 0; });
        if (!sp.text.some((t) => t.id === sp.ch)) sp.ch = sp.text[0].id;
        hub.spaces.set(sp.id, sp);
        return sp;
      }
      const unreadOf = (sp) => sp.text.reduce((n, t) => n + (sp.unread[t.id] || 0), 0);
      const voiceRooms = (sp) => sp.voice.map((v) => ({ id: v.code, name: v.name, code: v.code, icon: v.icon || '', limit: v.limit || 0 }));
      const ROOM_ICONS = ['🎮', '🎧', '🎵', '💬', '🎬', '📚', '💼', '⚽', '🏆', '🔥', '⚡', '🚀', '👑', '⭐', '🌙', '☕', '🍕', '🐺', '🛠️', '🔒'];
      const PATCH_ICONS = ['👑', '🛡️', '⚡', '🔥', '💎', '⭐', '🚀', '🎮', '🏆', '🐺', '🦁', '🐉', '⚖️', '😎', '💀', '🎧', '🛠️', '🌙', '🍀', '❤️'];
      const allRooms = () => [...Array.from(hub.spaces.values()).flatMap(voiceRooms), ...state.meetRooms];
      const myMeets = () => state.meetRooms.filter((r) => !r.sp || r.sp === hub.sp);   // salas avulsas pertencem a um servidor

      const $ = (id) => document.getElementById(id);

      /* Security & Helpers */
      function escapeHTML(str) {
        return String(str ?? '')
          .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
      }

      function sanitizeUrl(raw) {
        try {
          const u = new URL(String(raw));
          if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
        } catch (err) {}
        return null;
      }

      function formatChatText(text) {
        const parts = String(text ?? '').split(/(https?:\/\/[^\s<]+)/gi);
        return parts.map((part) => {
          if (/^https?:\/\//i.test(part)) {
            const safe = sanitizeUrl(part);
            if (safe) {
              return `<a href="${escapeHTML(safe)}" target="_blank" rel="noopener noreferrer">${escapeHTML(part)}</a>`;
            }
          }
          return escapeHTML(part).replace(/\n/g, '<br>');
        }).join('');
      }

      function getInitials(name) {
        const parts = String(name || '').trim().split(/\s+/).filter(Boolean).map((w) => Array.from(w)); // Array.from: não parte emojis ao meio
        if (!parts.length) return 'VC';
        return (parts.length === 1 ? parts[0].slice(0, 2).join('') : parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      }

      function paintAvatar(el, p) {
        el.innerHTML = escapeHTML(p.initials) + (p.avatarUrl ? `<img src="${escapeHTML(p.avatarUrl)}" alt="" />` : '');
        el.style.setProperty('--c', p.avatarColor);
      }
      const avatarHTML = (p, size = 'sm') => `<div class="avatar avatar-${size}" style="--c:${p.avatarColor}">${escapeHTML(p.initials)}${p.avatarUrl ? `<img src="${escapeHTML(p.avatarUrl)}" alt="" />` : ''}</div>`;
      const faceHTML = (p) => (p.avatarUrl ? `<img class="tile-photo" src="${p.avatarUrl}" alt="" draggable="false" />` : `<div class="tile-initials" aria-hidden="true" style="--c:${p.avatarColor}">${escapeHTML(p.initials)}</div>`);

      /* ===== Foto de perfil =====
       * Viaja como JPEG pequeno em base64; na página vira um endereço blob: curto, reaproveitado em todo lugar. */
      const AVATAR_MAX = 45000;
      const AVATAR_RE = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
      const avatarUrls = new Map();
      function avatarUrlFor(data) {
        if (typeof data !== 'string' || !data || data.length > AVATAR_MAX || !AVATAR_RE.test(data)) return '';
        if (!avatarUrls.has(data)) {
          try {
            const bytes = Uint8Array.from(atob(data.slice(data.indexOf(',') + 1)), (c) => c.charCodeAt(0));
            avatarUrls.set(data, URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })));
          } catch (err) { return ''; }
        }
        return avatarUrls.get(data);
      }
      function setAvatar(p, data) { p.avatarUrl = avatarUrlFor(data); p.avatar = p.avatarUrl ? data : ''; }

      const photo = { img: null, zoom: 1, x: 0.5, y: 0.5, changed: false };   // x,y: centro do corte (0 a 1)
      function drawPhoto() {
        const cv = $('photoCanvas'), has = Boolean(photo.img), S = cv.width;
        cv.classList.toggle('hidden', !has); $('welcomeAvatar').classList.toggle('hidden', has);
        $('photoAdjust').classList.toggle('hidden', !has); 
        ['title', 'aria-label'].forEach((k) => $('photoPickBtn').setAttribute(k, has ? 'Trocar foto' : 'Adicionar foto'));
        if (!has) return;
        const w = photo.img.naturalWidth, h = photo.img.naturalHeight, side = Math.min(w, h) / photo.zoom;
        photo.x = Math.max(side / 2 / w, Math.min(1 - side / 2 / w, photo.x));
        photo.y = Math.max(side / 2 / h, Math.min(1 - side / 2 / h, photo.y));
        const ctx = cv.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, S, S);   // PNG transparente não vira fundo preto
        ctx.drawImage(photo.img, photo.x * w - side / 2, photo.y * h - side / 2, side, side, 0, 0, S, S);
      }
      function loadPhoto(src, isNew) {
        return new Promise((resolve, reject) => {
          const img = new Image();
          img.onload = () => {
            if (!img.naturalWidth) { reject(new Error('vazia')); return; }
            Object.assign(photo, { img, zoom: 1, x: 0.5, y: 0.5, changed: isNew });
            $('photoZoom').value = '100'; drawPhoto(); resolve();
          };
          img.onerror = reject; img.src = src;
        });
      }
      function exportPhoto() {
        if (!photo.img) return '';
        for (let q = 0.86; q > 0.2; q -= 0.12) { const d = $('photoCanvas').toDataURL('image/jpeg', q); if (d.length <= AVATAR_MAX) return d; }
        return '';
      }

      function formatTimer(sec) {
        const s = Math.max(0, Math.floor(sec));
        const h = Math.floor(s / 3600);
        const mmss = `${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
        return h ? `${h}:${mmss}` : mmss;
      }

      function formatBytes(bytes) {
        if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
      }

      function formatTime() {
        return new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      }

      function generateCode() {
        const chars = 'abcdefghijklmnopqrstuvwxyz';
        const buf = new Uint8Array(10);
        try {
          if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(buf);
          else for (let i = 0; i < 10; i++) buf[i] = Math.floor(Math.random() * 256);
        } catch (err) {
          for (let i = 0; i < 10; i++) buf[i] = Math.floor(Math.random() * 256);
        }
        const pick = (start, len) => Array.from(buf.slice(start, start + len), (n) => chars[n % chars.length]).join('');
        return `${pick(0, 3)}-${pick(3, 4)}-${pick(7, 3)}`;
      }

      async function safeCopyText(text) {
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
        } catch (err) {}
        return fallbackExecCopy(text);
      }

      // Os links levam o nome do servidor, para a tela de entrada já abrir preenchida. A senha nunca vai no link.
      function roomLink(code) {
        return `${window.location.origin}${window.location.pathname}?servidor=${encodeURIComponent(hub.cur.name)}&room=${encodeURIComponent(code)}`;
      }

      async function copyRoomLink(code, okText = 'Link da sala copiado.') {
        const ok = await safeCopyText(roomLink(code));
        showToast(ok ? okText : `Não deu para copiar. O código da sala é ${code}`, ok ? 'success' : 'warning', [], ok ? 3400 : 7000);
      }

      function fallbackExecCopy(text) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
          document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove();
          return ok;
        } catch (err) { return false; }
      }

      function resizeCanvasHiDPI(canvas, w, h) {
        if (!canvas) return null;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.max(1, Math.floor(w * dpr));
        canvas.height = Math.max(1, Math.floor(h * dpr));
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return ctx;
      }

      function getActiveRoom() {
        return allRooms().find((r) => r.id === state.activeRoomId)
          || (/^srv-/.test(state.activeRoomId) ? { id: state.activeRoomId, name: 'Sala de voz', code: state.activeRoomId } : null)
          || voiceRooms(hub.cur)[0] || { id: '', name: 'Sala', code: '' };
      }

      function showToast(text, type = 'info', actions = [], durationMs = 3400) {
        const wrap = $('toastWrap');
        const el = document.createElement('div');
        el.className = `toast ${type}`;
        const msg = document.createElement('div');
        msg.textContent = text;
        el.appendChild(msg);
        if (actions.length) {
          const row = document.createElement('div');
          row.className = 'toast-actions';
          actions.forEach((act) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = `mini-action-btn ${act.primary ? 'primary' : ''}`;
            b.textContent = act.label;
            b.addEventListener('click', () => { act.onClick(); el.remove(); });
            row.appendChild(b);
          });
          el.appendChild(row);
        }
        wrap.appendChild(el);
        const timer = setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 220); }, durationMs);
        return { el, timer };
      }

      function addSystemMessage(text) {
        state.messages.push({ id: Date.now() + Math.random(), sys: true, text, time: formatTime() });
        renderChat();
      }

      function markUnread() {
        state.unread += 1;
        $('unreadDot').textContent = state.unread > 99 ? '99+' : String(state.unread);
        $('unreadDot').classList.remove('hidden');
      }

      function clearUnread() { state.unread = 0; $('unreadDot').classList.add('hidden'); }

      /* Safe decodeAudioData (handles Promise + Callback + detached ArrayBuffer) */
      function safeDecodeAudio(rawBuffer) {
        const g = ensureAudioCtx();
        if (!g || !rawBuffer) return Promise.reject(new Error('AudioContext indisponível'));
        const cloned = rawBuffer.slice(0);
        return new Promise((resolve, reject) => {
          try {
            const maybePromise = g.ctx.decodeAudioData(cloned, resolve, reject);
            if (maybePromise && typeof maybePromise.then === 'function') {
              maybePromise.then(resolve).catch(reject);
            }
          } catch (err) {
            reject(err);
          }
        });
      }

      /* IndexedDB with Graceful In-Memory Fallback */
      function initIndexedDB() {
        return new Promise((resolve) => {
          try {
            if (!window.indexedDB) {
              state.db.status = 'Memória (Fallback)';
              resolve();
              return;
            }
            const req = window.indexedDB.open(DB_NAME, DB_VERSION);
            req.onupgradeneeded = (e) => {
              const db = e.target.result;
              if (!db.objectStoreNames.contains(STORE_NAME)) {
                db.createObjectStore(STORE_NAME, { keyPath: 'id' });
              }
            };
            req.onblocked = () => {
              state.db.status = 'Memória (Bloqueado)';
              resolve();
            };
            req.onerror = () => {
              state.db.status = 'Memória (Fallback)';
              resolve();
            };
            req.onsuccess = (e) => {
              state.db.instance = e.target.result;
              state.db.status = 'IndexedDB OK';
              loadCustomSoundsFromDB().finally(resolve);
            };
          } catch (err) {
            state.db.status = 'Memória (Fallback)';
            resolve();
          }
        });
      }

      function loadCustomSoundsFromDB() {
        return new Promise((resolve) => {
          if (!state.db.instance) return resolve();
          try {
            const tx = state.db.instance.transaction(STORE_NAME, 'readonly');
            const req = tx.objectStore(STORE_NAME).getAll();
            req.onsuccess = () => {
              state.fx.customSounds = Array.isArray(req.result) ? req.result : [];
              renderSoundboard();
              renderTech();
              resolve();
            };
            req.onerror = () => resolve();
          } catch (err) { resolve(); }
        });
      }

      function persistCustomSound(record) {
        if (!state.db.instance) return;
        try {
          const cloned = { ...record, rawBuffer: record.rawBuffer ? record.rawBuffer.slice(0) : null };
          const tx = state.db.instance.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(cloned);
        } catch (err) {}
      }

      function removeCustomSoundFromDB(id) {
        if (!state.db.instance) return;
        try {
          const tx = state.db.instance.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).delete(id);
        } catch (err) {}
      }

      /* Web Audio API Graph (ZERO Microphone Feedback Loop) */
      function ensureAudioCtx() {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        const g = state.audioGraph;
        if (!g.ctx) {
          const ctx = new Ctx();
          const outputBusGain = ctx.createGain();
          const sbMasterGain = ctx.createGain();
          const recDest = ctx.createMediaStreamDestination();
          const recMicGain = ctx.createGain();
          const recSbGain = ctx.createGain();
          const recRoomGain = ctx.createGain();
          const recScreenGain = ctx.createGain();
          const sendDest = ctx.createMediaStreamDestination();
          const micSendGain = ctx.createGain();

          // Envio para a chamada: microfone + soundboard + áudio da tela (nunca volta para os seus alto-falantes)
          micSendGain.connect(sendDest);
          sbMasterGain.connect(sendDest);

          // Output bus goes to speakers ONLY (never mic!)
          outputBusGain.connect(ctx.destination);
          // Soundboard goes to both speakers (via outputBusGain) and recording
          sbMasterGain.connect(outputBusGain);
          sbMasterGain.connect(recSbGain);
          recSbGain.connect(recDest);
          // Recording mic/room/screen branches
          recMicGain.connect(recDest);
          recRoomGain.connect(recDest);
          recScreenGain.connect(recDest);

          g.ctx = ctx;
          g.outputBusGain = outputBusGain;
          g.sbMasterGain = sbMasterGain;
          g.recDest = recDest;
          g.recMicGain = recMicGain;
          g.recSbGain = recSbGain;
          g.recRoomGain = recRoomGain;
          g.recScreenGain = recScreenGain;
          g.sendDest = sendDest;
          g.micSendGain = micSendGain;
          syncAllAudioGains();
        }
        if (g.ctx.state === 'suspended') {
          g.ctx.resume().catch(() => {});
        }
        return g;
      }


      function getMixerPref(id) {
        if (!state.mixer.prefs[id]) state.mixer.prefs[id] = { volume: 100, prevVolume: 100, muted: false };
        return state.mixer.prefs[id];
      }

      function saveMixerPrefs() { /* preferências do mixer valem para a sessão atual */ }

      function loadMixerPrefs() {
        try {
          const raw = localStorage.getItem(MIXER_KEY);
          if (raw) state.mixer.prefs = JSON.parse(raw) || {};
        } catch (err) {}
      }

      function getEffectiveParticipantGain(id) {
        if (id === 'self-test') return 1;
        if (state.mixer.soloId && state.mixer.soloId !== id) return 0;
        const pref = getMixerPref(id);
        if (pref.muted) return 0;
        return Math.max(0, Math.min(2, pref.volume / 100));
      }

      function syncAllAudioGains() {
        const g = state.audioGraph;
        if (!g.ctx) return;
        const now = g.ctx.currentTime;
        const outVal = state.local.deafened ? 0 : (state.local.audioVolume / 100);
        g.outputBusGain.gain.setTargetAtTime(outVal, now, 0.02);

        const sbVal = state.fx.sbMuted ? 0 : (state.fx.sbVolume / 100);
        g.sbMasterGain.gain.setTargetAtTime(sbVal, now, 0.02);

        g.recMicGain.gain.setTargetAtTime((state.rec.includeMic && !state.local.micMuted) ? 1 : 0, now, 0.02);
        g.recSbGain.gain.setTargetAtTime(state.rec.includeRoom ? 1 : 0, now, 0.02);
        g.recRoomGain.gain.setTargetAtTime(state.rec.includeRoom ? 1 : 0, now, 0.02);
        g.recScreenGain.gain.setTargetAtTime(state.rec.includeScreen ? 1 : 0, now, 0.02);
        g.micSendGain.gain.setTargetAtTime(state.local.micMuted || state.local.deafened ? 0 : 1, now, 0.01);

        state.participants.forEach((p) => {
          const eff = getEffectiveParticipantGain(p.id);
          // Até 100%: toca pelo elemento <audio> (o cancelamento de eco do navegador funciona).
          // Acima de 100% (boost): toca pelo Web Audio.
          const boost = eff > 1;
          if (p.audioEl) {
            p.audioEl.muted = boost || outVal === 0 || eff === 0;
            p.audioEl.volume = Math.max(0, Math.min(1, eff * outVal));
          }
          if (p.boostGain) p.boostGain.gain.setTargetAtTime(boost ? eff : 0, now, 0.02);
          if (p.recGain) p.recGain.gain.setTargetAtTime(eff, now, 0.02);
        });
      }

      function registerActiveNode(node) {
        const g = state.audioGraph;
        g.activeNodes.add(node);
        node.onended = () => {
          try { node.disconnect(); } catch (err) {}
          g.activeNodes.delete(node);
        };
      }

      function stopAllSoundboardNodes() {
        const g = state.audioGraph;
        g.activeNodes.forEach((node) => {
          try { node.stop(); } catch (err) {}
          try { node.disconnect(); } catch (err) {}
        });
        g.activeNodes.clear();
        state.local.playingSoundName = '';
        renderStage();
      }

      function playParticipantTestTone(id) {
        const g = ensureAudioCtx();
        if (!g) return;
        syncAllAudioGains();
        // Vai só para o seu alto-falante (antes entrava na gravação e ignorava o volume escolhido)
        const eff = getEffectiveParticipantGain(id);
        const testGain = g.ctx.createGain();
        testGain.gain.value = eff; testGain.connect(g.outputBusGain);
        const now = g.ctx.currentTime;
        [293.66, 369.99, 440].forEach((freq, i) => {
          const osc = g.ctx.createOscillator();
          const env = g.ctx.createGain();
          osc.type = i === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          env.gain.setValueAtTime(0.001, now);
          env.gain.linearRampToValueAtTime(0.14, now + 0.04);
          env.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
          osc.connect(env); env.connect(testGain);
          osc.start(now); osc.stop(now + 0.48);
        });
        if (state.local.deafened) showToast('Você está sem ouvir a sala. Desligue "Não ouvir ninguém" para testar.', 'warning');
        else if (eff === 0) showToast('Esta pessoa está silenciada para você.', 'info');
        setTimeout(() => testGain.disconnect(), 700);
      }

      /* Synth & Custom Soundboard Playback */
      function playSynthConfig(cfg, destNode, padVol = 1) {
        const g = ensureAudioCtx();
        if (!g) return;
        const now = g.ctx.currentTime;
        const preset = cfg.preset || '';

        if (preset === 'aplauso') {
          for (let i = 0; i < 6; i++) {
            const len = Math.floor(g.ctx.sampleRate * 0.065);
            const buf = g.ctx.createBuffer(1, len, g.ctx.sampleRate);
            const d = buf.getChannelData(0);
            for (let s = 0; s < len; s++) d[s] = (Math.random() * 2 - 1) * Math.exp(-s / (len * 0.25));
            const src = g.ctx.createBufferSource(); src.buffer = buf;
            const filter = g.ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 1100 + i * 160;
            const env = g.ctx.createGain(); env.gain.setValueAtTime(0.28 * padVol, now + i * 0.075);
            src.connect(filter); filter.connect(env); env.connect(destNode);
            registerActiveNode(src); src.start(now + i * 0.075);
          }
          return;
        }

        const pulses = Math.max(1, Number(cfg.pulses || 1));
        const dur = Math.max(0.1, Number(cfg.dur || 0.45));
        const step = dur / pulses;
        for (let i = 0; i < pulses; i++) {
          const osc = g.ctx.createOscillator();
          const env = g.ctx.createGain();
          osc.type = cfg.wave || 'sine';
          const baseFreq = Number(cfg.freq || 660);
          const t0 = now + i * step;
          osc.frequency.setValueAtTime(baseFreq * (preset === 'fanfarra' || preset === 'vitoria' ? (1 + i * 0.16) : 1), t0);
          if (preset === 'laser' || preset === 'pop' || preset === 'badum') {
            osc.frequency.exponentialRampToValueAtTime(Math.max(55, baseFreq * 0.25), t0 + step);
          }
          env.gain.setValueAtTime(0.24 * padVol, t0);
          env.gain.exponentialRampToValueAtTime(0.001, t0 + step);
          osc.connect(env); env.connect(destNode);
          registerActiveNode(osc);
          osc.start(t0); osc.stop(t0 + step + 0.02);
        }
      }

      function getAllSounds() {
        return [...BUILTIN_SOUNDS, ...state.fx.customSounds];
      }

      async function playSoundItem(item) {
        const g = ensureAudioCtx();
        if (!g) return;
        syncAllAudioGains();

        const padGain = g.ctx.createGain();
        padGain.gain.value = Math.max(0, Math.min(1.5, (item.volume ?? 100) / 100));
        // Prévia do editor toca só para você; os pads vão para a sala toda
        padGain.connect(item.id === 'preview-temp' ? g.outputBusGain : g.sbMasterGain);

        if (item.mode === 'builtin' || item.mode === 'synth') {
          playSynthConfig(item.synth || {}, padGain, 1);
        } else if (item.rawBuffer) {
          try {
            let decoded = state.fx.decodedCache.get(item.id);
            if (!decoded) {
              decoded = await safeDecodeAudio(item.rawBuffer);
              state.fx.decodedCache.set(item.id, decoded);
            }
            const src = g.ctx.createBufferSource();
            src.buffer = decoded;
            src.connect(padGain);
            const start = Math.max(0, Math.min(decoded.duration - 0.05, Number(item.trimStart || 0)));
            const end = Math.max(start + 0.05, Math.min(decoded.duration, Number(item.trimEnd || decoded.duration)));
            registerActiveNode(src);
            src.start(0, start, end - start);
          } catch (err) {
            showToast('Erro ao reproduzir áudio salvo.', 'error');
            return;
          }
        }

        if (item.id === 'preview-temp') return;
        flashPad(item.id);
        if (state.fx.sbMuted) { showToast('Seus sons estão silenciados.', 'warning'); return; }
        state.local.playingSoundName = `${item.emoji} ${item.name}`;
        if (state.fx.sbLogChat && state.net.joinedRoom) addSystemMessage(`Você tocou ${item.emoji} ${item.name}`);
        netSend({ type: 'event', kind: 'sound', label: `${item.emoji} ${item.name}` });
        renderStage();

        clearTimeout(state.local._sbBadgeT);
        state.local._sbBadgeT = setTimeout(() => {
          state.local.playingSoundName = '';
          renderStage();
        }, 1400);
      }

      function flashPad(id) {
        document.querySelectorAll(`[data-play-sound="${CSS.escape(id)}"]`).forEach((pad) => { pad.classList.add('playing'); setTimeout(() => pad.classList.remove('playing'), 260); });
      }

      /* Media Errors Mapper */
      function describeMediaError(err, device) {
        const name = err && err.name ? err.name : '';
        const the = device === 'microfone' ? 'o microfone' : `a ${device}`;
        if (name === 'NotAllowedError' || name === 'SecurityError') return `O navegador bloqueou ${the}. Toque no cadeado ao lado do endereço e permita o acesso.`;
        if (name === 'NotFoundError') return `Nenhum${device === 'microfone' ? '' : 'a'} ${device} encontrad${device === 'microfone' ? 'o' : 'a'} neste aparelho.`;
        if (name === 'NotReadableError') return `Outro aplicativo está usando ${the}. Feche-o e tente de novo.`;
        return `Não foi possível abrir ${the}.`;
      }

      async function enumerateMediaDevices() {
        try {
          if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) throw new Error('N/A');
          const devs = await navigator.mediaDevices.enumerateDevices();
          const fill = (sel, items, fb) => {
            sel.innerHTML = items.length
              ? items.map((d, i) => `<option value="${escapeHTML(d.deviceId)}">${escapeHTML(d.label || `${fb} ${i + 1}`)}</option>`).join('')
              : `<option value="">${fb} padrão</option>`;
          };
          fill($('audioInputSelect'), devs.filter((d) => d.kind === 'audioinput'), 'Microfone');
          fill($('audioOutputSelect'), devs.filter((d) => d.kind === 'audiooutput'), 'Alto-falante');
          fill($('videoInputSelect'), devs.filter((d) => d.kind === 'videoinput'), 'Câmera');
          const keep = (sel, val) => { if (val && Array.from(sel.options).some((o) => o.value === val)) sel.value = val; };
          keep($('audioInputSelect'), state.local.audioDeviceId);
          keep($('audioOutputSelect'), state.local.audioOutputId);
          keep($('videoInputSelect'), state.local.videoDeviceId);
        } catch (err) {
          $('audioInputSelect').innerHTML = '<option value="">Microfone padrão</option>';
          $('audioOutputSelect').innerHTML = '<option value="">Alto-falante padrão</option>';
          $('videoInputSelect').innerHTML = '<option value="">Câmera padrão</option>';
        }
      }

      /* Microphone + Zero Feedback VAD */
      function audioConstraints() {
        const a = { noiseSuppression: state.local.noiseSuppression, echoCancellation: state.local.echoCancellation };
        if (state.local.audioDeviceId) a.deviceId = { exact: state.local.audioDeviceId };
        return a;
      }

      // Se o aparelho escolhido foi desconectado, usa o padrão
      async function getUserMediaSafe(kind, constraints) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new TypeError('getUserMedia indisponível');
        try { return await navigator.mediaDevices.getUserMedia({ [kind]: constraints }); }
        catch (err) {
          if (constraints.deviceId && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
            const c = { ...constraints }; delete c.deviceId;
            if (kind === 'audio') state.local.audioDeviceId = ''; else state.local.videoDeviceId = '';
            return navigator.mediaDevices.getUserMedia({ [kind]: c });
          }
          throw err;
        }
      }

      function useMicStream(s) {
        state.streams.audio = s;
        s.getAudioTracks().forEach((t) => t.addEventListener('ended', () => {
          if (state.streams.audio !== s) return;
          stopMicCompletely(); syncAllAudioGains(); renderAll();
          showToast('O microfone foi desconectado.', 'warning');
        }));
        connectMicGraph(s);
      }

      async function toggleMic() {
        ensureAudioCtx();
        if (state.local.micBusy) return;           // evita abrir o microfone duas vezes
        if (state.local.deafened) { setDeafened(false); return; }
        if (!state.local.micMuted) {
          state.local.micMuted = true;
          state.local.speaking = false;
          if (state.streams.audio) state.streams.audio.getAudioTracks().forEach((t) => { t.enabled = false; });
          updateMicMeters(0); syncAllAudioGains(); renderAll(); return;
        }
        if (state.streams.audio && state.streams.audio.getAudioTracks().some((t) => t.readyState === 'live')) {
          state.local.micMuted = false;
          state.streams.audio.getAudioTracks().forEach((t) => { t.enabled = true; });
          startVadLoop(); syncAllAudioGains(); renderAll(); return;
        }
        // Só marca como ligado depois que o microfone abriu de verdade
        state.local.micBusy = true;
        const session = state.mediaSession;
        try {
          const s = await getUserMediaSafe('audio', audioConstraints());
          if (session !== state.mediaSession) { s.getTracks().forEach((t) => t.stop()); return; } // saiu da sala enquanto o navegador perguntava
          state.local.micMuted = false;
          useMicStream(s);
          enumerateMediaDevices();
        } catch (err) {
          showToast(describeMediaError(err, 'microfone'), 'error', [], 6500);
        } finally { state.local.micBusy = false; }
        syncAllAudioGains(); renderAll();
      }


      function stopMicCompletely() {
                if (state.streams.audio) { const s = state.streams.audio; state.streams.audio = null; s.getTracks().forEach((t) => t.stop()); }
        const g = state.audioGraph;
        if (g.micSource) { try { g.micSource.disconnect(); } catch (err) {} g.micSource = null; }
        state.local.micMuted = true; state.local.speaking = false;
        updateMicMeters(0);
      }

      async function reacquireMic() {
        if (!state.streams.audio) return;
        try {
          const s = await getUserMediaSafe('audio', audioConstraints());
          const prev = state.streams.audio;
          if (!prev) { s.getTracks().forEach((t) => t.stop()); return; }
          useMicStream(s);
          prev.getTracks().forEach((t) => t.stop());
          s.getAudioTracks().forEach((t) => { t.enabled = !state.local.micMuted; });
          showToast('Microfone trocado.', 'success');
        } catch (err) {
          showToast(describeMediaError(err, 'microfone'), 'warning');
        }
        renderTech();
      }

      function connectMicGraph(stream) {
        const g = ensureAudioCtx();
        if (!g) return;
        try {
          if (g.micSource) g.micSource.disconnect();
          g.micSource = g.ctx.createMediaStreamSource(stream);
          g.micAnalyser = g.ctx.createAnalyser();
          g.micAnalyser.fftSize = 256;
          // CRITICAL: Mic connects ONLY to analyser & recordingMicGain — NEVER to audioCtx.destination!
          g.micSource.connect(g.micAnalyser);
          g.micSource.connect(g.recMicGain);
          g.micSource.connect(g.micSendGain);
          startVadLoop();
        } catch (err) {}
      }

      // Loop do detector de voz: pode ser reiniciado sem duplicar (corrige VAD "morto" após mutar/ensurdecer)
      // Um relógio só mede a voz de todos, 12 vezes por segundo, e só existe enquanto há o que medir
      const levelOf = (an, data) => { an.getByteFrequencyData(data); let sum = 0, peak = 0; for (let i = 0; i < data.length; i++) { sum += data[i]; if (data[i] > peak) peak = data[i]; } return [sum / data.length, peak]; };
      let micData = null;
      function startVadLoop() { if (!state.raf.vad) { state.raf.vad = setInterval(tickLevels, 80); tickLevels(); } }
      function tickLevels() {
        const g = state.audioGraph, micOn = Boolean(!state.local.micMuted && g.micAnalyser), remote = state.participants.filter((p) => p.analyser && (p.micOn || p.speaking));
        if (!micOn) { if (state.local.speaking) { state.local.speaking = false; updateSpeakingUI(); } if (state.local.micLevel) { state.local.micLevel = 0; updateMicMeters(0); } }
        if (!micOn && !remote.length) { clearInterval(state.raf.vad); state.raf.vad = null; return; }
        if (document.hidden) return;   // ninguém está vendo
        let changed = false;
        if (micOn) {
          if (!micData || micData.length !== g.micAnalyser.frequencyBinCount) micData = new Uint8Array(g.micAnalyser.frequencyBinCount);
          const [avg] = levelOf(g.micAnalyser, micData), lvl = Math.min(100, Math.round((avg / 50) * 100));
          state.local.micLevel = lvl; updateMicMeters(lvl); setTileLevel('local', lvl / 100);
          if ((avg > 14) !== state.local.speaking) { state.local.speaking = avg > 14; changed = true; }
        }
        const now = Date.now();
        remote.forEach((p) => {
          const [avg, peak] = levelOf(p.analyser, p.analyserData);
          if (avg > 8 || peak > 120) p.lastVoiceTs = now;
          const spk = p.micOn && now - (p.lastVoiceTs || 0) < 700;
          setTileLevel(p.id, p.micOn ? avg / 55 : 0);
          if (spk !== p.speaking) { p.speaking = spk; changed = true; }
        });
        if (changed) updateSpeakingUI();
      }
      function updateSpeakingUI() {
        document.querySelectorAll('#stageInner .tile[data-participant-card]').forEach((tile) => {
          const id = tile.dataset.participantCard;
          const spk = id === 'local' ? state.local.speaking : Boolean((state.participants.find((p) => p.id === id) || {}).speaking);
          tile.classList.toggle('speaking', spk);
        });
      }

      // VU de cada pessoa (tile e painel lateral)
      function setTileLevel(id, lvl) {
        const v = (Math.round(Math.min(1, lvl) * 12) / 12).toFixed(2);
        document.querySelectorAll(`[data-level="${CSS.escape(id)}"] .vu`).forEach((el) => { if (el._lvl !== v) { el._lvl = v; el.style.setProperty('--lvl', v); } });
        if (id === state.mixer.activeParticipantId && !$('mixerPopover').classList.contains('hidden')) $('mixerLevelBar').style.width = `${Math.min(100, lvl * 100 * getEffectiveParticipantGain(id))}%`;
      }

      function updateMicMeters(level) {
        if (level && $('audioPopover').classList.contains('hidden') && $('lobbyModal').classList.contains('hidden')) return;
        $('micMeterFill').style.width = `${level}%`;
        $('lobbyMeterFill').style.width = `${level}%`;
        $('micLevelValue').textContent = `${level}%`;
      }

      /* Deafen State Machine (preserves priorMicMuted!) */
      function setDeafened(nextDeafened) {
        if (nextDeafened && !state.local.deafened) {
          state.local.priorMicMuted = state.local.micMuted;
          state.local.deafened = true;
          state.local.micMuted = true;
          state.local.speaking = false;
          if (state.streams.audio) state.streams.audio.getAudioTracks().forEach((t) => { t.enabled = false; });
        } else if (!nextDeafened && state.local.deafened) {
          state.local.deafened = false;
          state.local.micMuted = state.local.priorMicMuted;
          if (state.streams.audio) state.streams.audio.getAudioTracks().forEach((t) => { t.enabled = !state.local.micMuted; });
          if (!state.local.micMuted) startVadLoop();
        }
        $('toggleDeafenBtn').classList.toggle('on', state.local.deafened);
        $('toggleDeafenBtn').setAttribute('aria-pressed', String(state.local.deafened));
        syncAllAudioGains();
        renderAll();
      }

      /* Camera */
      function useCamStream(s) {
        state.streams.video = s;
        s.getVideoTracks().forEach((t) => t.addEventListener('ended', () => {
          if (state.streams.video !== s) return;
          stopCamera(); renderAll(); refreshMiniPreview();
          showToast('A câmera foi desconectada.', 'warning');
        }));
      }

      function stopCamera() {
        const s = state.streams.video;
        state.streams.video = null; state.local.camOn = false;
        videoEls.delete('cam:local');
        if (s) s.getTracks().forEach((t) => t.stop());
      }

      async function toggleCamera() {
        if (state.local.camBusy) return;
        if (state.local.camOn) { stopCamera(); renderAll(); refreshMiniPreview(); return; }
        state.local.camBusy = true;
        const session = state.mediaSession;
        try {
          const s = await getUserMediaSafe('video', buildVideoConstraints());
          if (session !== state.mediaSession) { s.getTracks().forEach((t) => t.stop()); return; }
          useCamStream(s);
          state.local.camOn = true; enumerateMediaDevices();
        } catch (err) {
          showToast(describeMediaError(err, 'câmera'), 'error', [], 6500);
        } finally { state.local.camBusy = false; }
        renderAll(); refreshMiniPreview();
      }

      function buildVideoConstraints() {
        const v = state.local.resolution === '1080p' ? { width: { ideal: 1920 }, height: { ideal: 1080 } } : { width: { ideal: 1280 }, height: { ideal: 720 } };
        if (state.local.videoDeviceId) v.deviceId = { exact: state.local.videoDeviceId };
        return v;
      }

      async function restartCamera() {
        if (!state.local.camOn || !state.streams.video) return;
        try {
          const s = await getUserMediaSafe('video', buildVideoConstraints());
          const prev = state.streams.video;
          if (!prev) { s.getTracks().forEach((t) => t.stop()); return; }
          useCamStream(s);
          prev.getTracks().forEach((t) => t.stop());
          renderStage(); refreshMiniPreview(); netSyncMedia();
        } catch (err) { showToast(describeMediaError(err, 'câmera'), 'warning'); }
      }

      function refreshMiniPreview() {
        const mini = $('miniVideoPreview');
        if (!mini || $('videoPopover').classList.contains('hidden')) return;
        if (state.local.camOn && state.streams.video) {
          mini.innerHTML = '<video id="miniCamV" autoplay playsinline muted></video>';
          $('miniCamV').srcObject = state.streams.video; $('miniCamV').play().catch(() => {});
        } else mini.textContent = 'Câmera desligada';
      }

      /* Apresentar a tela: o próprio navegador mostra a lista de telas, janelas e guias */
      const canShareScreen = () => Boolean(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

      async function startRealScreen() {
        if (!canShareScreen()) { showToast('Este navegador não permite apresentar a tela. No computador, use Chrome, Edge ou Firefox.', 'warning', [], 6500); return; }
        if (state.screen.busy) return;
        state.screen.busy = true;
        const session = state.mediaSession;
        let stream = null;
        try {
          try { stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true, systemAudio: 'include' }); }
          catch (err) {
            if (err && (err.name === 'TypeError' || err.name === 'OverconstrainedError')) stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
            else throw err;
          }
        } catch (err) {
          // Cancelar a escolha não é erro
          if (!err || (err.name !== 'NotAllowedError' && err.name !== 'AbortError')) showToast(describeMediaError(err, 'tela'), 'warning');
          return;
        } finally { state.screen.busy = false; }
        if (session !== state.mediaSession) { stream.getTracks().forEach((t) => t.stop()); return; }
        stopScreenShare(false);   // a apresentação anterior só para depois que a nova deu certo
        const vt = stream.getVideoTracks()[0];
        const surface = vt && vt.getSettings ? vt.getSettings().displaySurface : '';
        state.streams.screen = stream;
        state.screen.active = true;
        state.screen.mode = 'real';
        state.screen.activeLabel = `Você está apresentando ${surface === 'browser' ? 'uma guia' : surface === 'window' ? 'uma janela' : 'a tela'}`;
        state.screen.hasAudioTrack = stream.getAudioTracks().length > 0;
        state.screen.audioEnabled = state.screen.hasAudioTrack;
        if (vt) vt.addEventListener('ended', () => { if (state.streams.screen === stream) stopScreenShare(true); });
        // Áudio da tela vai para a sala e para a gravação, nunca para os seus alto-falantes (evita eco)
        if (state.screen.hasAudioTrack) {
          const g = ensureAudioCtx();
          try {
            g.screenSource = g.ctx.createMediaStreamSource(stream);
            g.screenSource.connect(g.recScreenGain);
            g.screenSource.connect(g.sendDest);
          } catch (err) {}
        }
        renderAll();
      }

      function stopScreenShare(shouldRender = true) {
        const g = state.audioGraph;
        if (g.screenSource) { try { g.screenSource.disconnect(); } catch (err) {} g.screenSource = null; }
        if (state.streams.screen) {
          state.streams.screen.getTracks().forEach((t) => t.stop());
          state.streams.screen = null;
        }
        videoEls.delete('screen:local');
        state.screen.active = false;
        state.screen.mode = 'none';
        if (shouldRender) renderAll();
      }


      /* Floating Reactions */
      function spawnReaction(emoji, sender) {
        state.fx.reactionCount += 1;
        const xPct = 14 + Math.random() * 72;
        const sway = (Math.random() > 0.5 ? 1 : -1) * (14 + Math.random() * 24);
        state.fx.activeReactions.push({ emoji, sender, xPct, createdAt: Date.now(), dur: 2400 });
        if (state.fx.activeReactions.length > 25) state.fx.activeReactions.shift();

        if (!state.fx.hideReactions) {
          const layer = $('reactionsLayer');
          while (layer.children.length >= 25) layer.firstElementChild.remove();
          const el = document.createElement('div');
          el.className = 'floating-reaction';
          el.style.left = `${xPct}%`;
          el.style.setProperty('--sway', `${sway}px`);
          const em = document.createElement('span'); em.className = 'emoji'; em.textContent = emoji;
          el.appendChild(em);
          if (state.fx.showNames) {
            const sn = document.createElement('span'); sn.className = 'sender'; sn.textContent = sender;
            el.appendChild(sn);
          }
          layer.appendChild(el);
          setTimeout(() => el.remove(), 2450);
        }
        renderTech();
      }

      /* Local Recording (MediaRecorder + Dynamic MIME + Pause Tracking + Background Fallback) */
      function negotiateMime() {
        const list = [
          { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
          { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
          { mime: 'video/webm;codecs=vp8', ext: 'webm' },
          { mime: 'video/webm', ext: 'webm' },
          { mime: 'video/mp4', ext: 'mp4' }
        ];
        if (typeof MediaRecorder === 'undefined') return { mime: '', ext: 'webm' };
        const found = list.find((item) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(item.mime));
        return found || { mime: '', ext: 'webm' };
      }

      function getRecElapsedSec() {
        if (state.rec.state === 'inactive') return 0;
        const now = state.rec.state === 'paused' ? state.rec.pauseStartedTs : Date.now();
        return Math.max(0, Math.floor((now - state.rec.startTs - state.rec.pausedAccumMs) / 1000));
      }

      // Desenha um vídeo sem distorcer: 'cover' preenche cortando, 'contain' mostra inteiro
      function drawFit(ctx, vid, x, y, w, h, mode, flip) {
        const vw = vid.videoWidth, vh = vid.videoHeight;
        if (!vw || !vh || vid.readyState < 2) return false;
        const k = mode === 'cover' ? Math.max(w / vw, h / vh) : Math.min(w / vw, h / vh);
        const dw = vw * k, dh = vh * k;
        ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
        if (flip) { ctx.translate(2 * x + w, 0); ctx.scale(-1, 1); }
        try { ctx.drawImage(vid, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); } catch (err) {}
        ctx.restore();
        return true;
      }

      const recPics = new Map();
      function recPicture(url) {
        let img = recPics.get(url);
        if (!img) { img = new Image(); img.src = url; recPics.set(url, img); }
        return img.complete && img.naturalWidth ? img : null;
      }

      function getPresentedScreen() {
        if (state.screen.active) return { vid: videoEls.get('screen:local'), who: state.local.displayName };
        const p = state.participants.find((x) => x.screenOn && x.screenStream);
        return p ? { vid: videoEls.get(`screen:${p.id}`), who: p.displayName } : null;
      }

      function drawCompositorFrame() {
        const canvas = state.rec.compositorCanvas;
        if (!canvas) return;
        const w = canvas.width, h = canvas.height, s = w / 1280, top = 48 * s;
        const font = (wt, px) => `${wt} ${px * s}px Inter, system-ui, sans-serif`;
        const ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = '#070709'; ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#f5f5f7'; ctx.font = font(600, 18); ctx.textAlign = 'left';
        ctx.fillText(getActiveRoom().name, 24 * s, 31 * s);
        ctx.textAlign = 'right'; ctx.fillText(formatTimer(getRecElapsedSec()), w - 24 * s, 31 * s); ctx.textAlign = 'left';

        const drawPerson = (p, x, y, cw, ch) => {
          const isLocal = p === state.local;
          const vid = p.camOn ? videoEls.get(isLocal ? 'cam:local' : `cam:${p.id}`) : null;
          if (!vid || !drawFit(ctx, vid, x, y, cw, ch, 'cover', false)) {
            ctx.fillStyle = '#17181d'; ctx.fillRect(x, y, cw, ch);
            const pic = p.avatarUrl ? recPicture(p.avatarUrl) : null;
            if (pic) {
              const side = Math.min(cw * 0.52, ch * 0.62);
              ctx.save(); ctx.beginPath(); ctx.arc(x + cw / 2, y + ch / 2, side / 2, 0, Math.PI * 2); ctx.clip();
              ctx.drawImage(pic, x + (cw - side) / 2, y + (ch - side) / 2, side, side); ctx.restore();
            } else {
            const px = Math.min(cw, ch * 1.4) * 0.16;
            ctx.globalAlpha = 0.16; ctx.fillStyle = p.avatarColor; ctx.beginPath(); ctx.arc(x + cw / 2, y + ch / 2, px * 1.5, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
            ctx.textAlign = 'center';
            ctx.font = `650 ${px}px Inter, system-ui, sans-serif`;
            ctx.fillText(p.initials, x + cw / 2, y + ch / 2 + px * 0.35); ctx.textAlign = 'left';
            }
          }
          ctx.font = font(650, 14);
          const tw = ctx.measureText(p.displayName).width;
          ctx.fillStyle = 'rgba(10,10,13,.85)'; ctx.fillRect(x + 10 * s, y + ch - 38 * s, Math.min(tw + 20 * s, cw - 20 * s), 28 * s);
          ctx.fillStyle = '#f5f5f7'; ctx.fillText(p.displayName, x + 20 * s, y + ch - 19 * s, cw - 40 * s);
        };

        const screen = getPresentedScreen();
        if (state.rec.source === 'cam') { drawPerson(state.local, 0, top, w, h - top); return; }
        if (screen && screen.vid && state.rec.source === 'screen') { drawFit(ctx, screen.vid, 0, top, w, h - top, 'contain', false); return; }

        const list = [state.local, ...state.participants], pad = 16 * s;
        if (screen && screen.vid) {
          // Alguém apresentando: tela grande e as pessoas em coluna
          const side = 220 * s;
          drawFit(ctx, screen.vid, pad, top, w - side - pad * 3, h - top - pad, 'contain', false);
          const ch = Math.min(130 * s, (h - top - pad * list.length) / list.length);
          list.forEach((p, i) => drawPerson(p, w - side - pad, top + i * (ch + pad), side, ch));
          return;
        }
        const cols = list.length === 1 ? 1 : list.length <= 4 ? 2 : 3, rows = Math.ceil(list.length / cols);
        const cw = (w - pad * (cols + 1)) / cols, ch = (h - top - pad * rows) / rows;
        list.forEach((p, i) => drawPerson(p, pad + (i % cols) * (cw + pad), top + Math.floor(i / cols) * (ch + pad), cw, ch));
      }

      function startRecording() {
        if (typeof MediaRecorder === 'undefined') {
          showToast('Este navegador não grava chamadas. Use Chrome, Edge ou Firefox atualizado.', 'error');
          return;
        }
        const g = ensureAudioCtx();
        const { mime, ext } = negotiateMime();
        state.rec.mimeType = mime || 'video/webm';
        state.rec.ext = ext;
        state.rec.chunks = [];
        state.rec.bytes = 0;
        state.rec.pausedAccumMs = 0;
        state.rec.startTs = Date.now();
        state.rec.state = 'recording';

        const is1080 = state.rec.quality === '1080p';
        const canvas = state.rec.compositorCanvas || document.createElement('canvas');
        canvas.width = is1080 ? 1920 : 1280;
        canvas.height = is1080 ? 1080 : 720;
        state.rec.compositorCanvas = canvas;
        drawCompositorFrame();

        const loop = () => {
          if (state.rec.state === 'inactive') return;
          if (!document.hidden) drawCompositorFrame();
          state.rec.compositorRaf = requestAnimationFrame(loop);
        };
        loop();
        state.rec.bgIntervalId = setInterval(() => {
          if (state.rec.state !== 'inactive' && document.hidden) drawCompositorFrame();
        }, 250);

        const cStream = canvas.captureStream(30);
        state.rec.compositorStream = cStream;
        const tracks = [...cStream.getVideoTracks()];
        if (g && g.recDest && (state.rec.includeMic || state.rec.includeRoom || state.rec.includeScreen)) {
          g.recDest.stream.getAudioTracks().forEach((t) => tracks.push(t));
        }

        const mixed = new MediaStream(tracks);
        const bitrate = is1080 ? 5000000 : 2500000;
        const opts = mime ? { mimeType: mime, videoBitsPerSecond: bitrate } : { videoBitsPerSecond: bitrate };
        try {
          const mr = new MediaRecorder(mixed, opts);
          mr.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              state.rec.chunks.push(ev.data);
              state.rec.bytes += ev.data.size;
              updateRecUI();
            }
          };
          mr.onstop = finalizeRecording;
          mr.start(1000);
          state.rec.mediaRecorder = mr;
        } catch (err) {
          state.rec.state = 'inactive';   // antes ficava "gravando" para sempre
          cleanupRecordingResources(); updateRecUI();
          showToast('Não foi possível começar a gravação.', 'error');
          return;
        }
        state.rec.timerId = setInterval(updateRecUI, 500);
        syncAllAudioGains();
        showToast('Gravando neste aparelho.', 'success');
        updateRecUI(); renderTech();
      }

      function togglePauseRecording() {
        const mr = state.rec.mediaRecorder;
        if (!mr || state.rec.state === 'inactive') return;
        try {
          if (mr.state === 'recording') {
            mr.pause();
            state.rec.state = 'paused';
            state.rec.pauseStartedTs = Date.now();
          } else if (mr.state === 'paused') {
            mr.resume();
            state.rec.pausedAccumMs += Date.now() - state.rec.pauseStartedTs;
            state.rec.state = 'recording';
          }
        } catch (err) {}
        updateRecUI(); renderTech();
      }

      function stopRecording() {
        if (state.rec.state === 'inactive') return;
        const finalSec = getRecElapsedSec();
        state.rec.finalDuration = formatTimer(finalSec);
        const mr = state.rec.mediaRecorder;
        state.rec.state = 'inactive';
        if (state.rec.timerId) { clearInterval(state.rec.timerId); state.rec.timerId = null; }
        if (state.rec.bgIntervalId) { clearInterval(state.rec.bgIntervalId); state.rec.bgIntervalId = null; }
        if (state.rec.compositorRaf) { cancelAnimationFrame(state.rec.compositorRaf); state.rec.compositorRaf = null; }
        if (mr && mr.state !== 'inactive') {
          try { mr.stop(); } catch (err) { cleanupRecordingResources(); }
        } else {
          cleanupRecordingResources();
        }
        updateRecUI();
      }

      function cleanupRecordingResources() {
        if (state.rec.timerId) { clearInterval(state.rec.timerId); state.rec.timerId = null; }
        if (state.rec.bgIntervalId) { clearInterval(state.rec.bgIntervalId); state.rec.bgIntervalId = null; }
        if (state.rec.compositorRaf) { cancelAnimationFrame(state.rec.compositorRaf); state.rec.compositorRaf = null; }
        if (state.rec.compositorStream) {
          state.rec.compositorStream.getTracks().forEach((t) => t.stop());
          state.rec.compositorStream = null;
        }
      }

      function finalizeRecording() {
        cleanupRecordingResources();
        state.rec.mediaRecorder = null;
        const blob = new Blob(state.rec.chunks, { type: state.rec.mimeType || 'video/webm' });
        if (!state.rec.chunks.length || blob.size === 0) {
          showToast('A gravação ficou vazia e foi descartada.', 'warning');
          updateRecUI(); return;
        }
        const url = URL.createObjectURL(blob);
        const item = {
          id: `rec-${Date.now()}`,
          title: `${getActiveRoom().name} (${formatTime()})`,
          url, size: blob.size, duration: state.rec.finalDuration || '00:01',
          res: state.rec.quality, ext: state.rec.ext || 'webm'
        };
        state.rec.saved.unshift(item);
        showToast(`Gravação salva (${formatBytes(item.size)}).`, 'success', [
          { label: 'Assistir', primary: true, onClick: () => openPreviewModal(item.id) },
          { label: `Baixar .${item.ext}`, onClick: () => downloadRecording(item.id) }
        ]);
        updateRecUI(); renderTech();
      }

      function downloadRecording(id) {
        const item = state.rec.saved.find((r) => r.id === id);
        if (!item) return;
        const a = document.createElement('a');
        a.href = item.url;
        a.download = `diecord-${item.id}.${item.ext}`;
        document.body.appendChild(a); a.click(); a.remove();
      }

      function deleteRecording(id) {
        const idx = state.rec.saved.findIndex((r) => r.id === id);
        if (idx === -1) return;
        try { URL.revokeObjectURL(state.rec.saved[idx].url); } catch (err) {}
        state.rec.saved.splice(idx, 1);
        updateRecUI(); renderTech();
      }

      function openPreviewModal(id) {
        const item = state.rec.saved.find((r) => r.id === id);
        if (!item) return;
        state.rec.previewId = id;
        $('previewTitle').textContent = item.title;
        $('previewMeta').textContent = `${item.duration}, ${item.res}, ${formatBytes(item.size)}`;
        $('previewVideo').src = item.url;
        $('previewVideo').play().catch(() => {});
        $('previewDownloadBtn').textContent = `Baixar .${item.ext}`;
        $('previewModal').classList.remove('hidden');
      }

      function updateRecUI() {
        const active = state.rec.state !== 'inactive';
        const isPaused = state.rec.state === 'paused';
        const elapsed = formatTimer(getRecElapsedSec());

        $('headerRecPill').classList.toggle('hidden', !active);
        $('headerRecDot').classList.toggle('paused', isPaused);
        $('headerRecTimer').textContent = `${isPaused ? 'Pausado' : 'Gravando'} ${elapsed}`;
        $('headerRecPill').classList.toggle('paused', isPaused);
        $('headerRecPauseBtn').innerHTML = icon(isPaused ? 'play' : 'pause', 14);

        $('recBtnLabel').textContent = active ? 'Parar' : 'Gravar';
        $('recSplitPill').classList.toggle('is-rec', active);
        $('recLiveStats').classList.toggle('hidden', !active);
        $('recStatTime').textContent = elapsed;
        $('recStatSize').textContent = formatBytes(state.rec.bytes);

        $('recStartStopBtn').textContent = active ? 'Parar e salvar' : 'Começar a gravar';
        $('recStartStopBtn').className = active ? 'btn-danger' : 'btn-primary';
        $('recPauseBtn').classList.toggle('hidden', !active);
        $('recPauseBtn').textContent = isPaused ? 'Retomar' : 'Pausar';

        const count = state.rec.saved.length;
        $('recSavedCount').textContent = String(count);
        // Só refaz a lista quando ela muda (antes era recriada 2x por segundo e engolia cliques)
        const listKey = state.rec.saved.map((r) => r.id).join();
        if ($('recSavedList').dataset.key === listKey) return;
        $('recSavedList').dataset.key = listKey;
        $('recSavedList').innerHTML = count
          ? state.rec.saved.map((r) => `
              <div class="rec-item">
                <div class="row-between"><strong class="truncate">${escapeHTML(r.title)}</strong><span class="tabular-nums hint">${r.duration}</span></div>
                <div class="rec-item-actions">
                  <button type="button" class="mini-action-btn primary" data-rec-play="${r.id}">Assistir</button>
                  <button type="button" class="mini-action-btn" data-rec-dl="${r.id}">Baixar (${formatBytes(r.size)})</button>
                  <button type="button" class="mini-action-btn danger" data-rec-del="${r.id}">Excluir</button>
                </div>
              </div>`).join('')
          : '<div class="hint">Nenhuma ainda. Baixe antes de fechar a página: elas não ficam guardadas.</div>';
      }

      /* Add / Edit Sound Modal Logic */
      function cleanupSoundMicRecorder() {
        const se = state.soundEditor;
        if (se.micTimerId) { clearInterval(se.micTimerId); se.micTimerId = null; }
        if (se.micAnalyserRaf) { cancelAnimationFrame(se.micAnalyserRaf); se.micAnalyserRaf = null; }
        if (se.micRecorder && se.micRecorder.state !== 'inactive') {
          try { se.micRecorder.stop(); } catch (err) {}
        }
        if (se.micStream) {
          se.micStream.getTracks().forEach((t) => t.stop());
          se.micStream = null;
        }
        $('sndMicRecordBtn').textContent = 'Gravar';
        $('sndMicMeter').style.width = '0%';
      }

      function drawWaveform(canvas, audioBuffer, trimStartSec, trimEndSec) {
        if (!canvas || !audioBuffer) return;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(280, Math.floor(rect.width || 480));
        const h = 84;
        const ctx = resizeCanvasHiDPI(canvas, w, h);
        if (!ctx) return;

        ctx.fillStyle = '#070709'; ctx.fillRect(0, 0, w, h);
        const data = audioBuffer.getChannelData(0);
        const step = Math.max(1, Math.floor(data.length / w));
        ctx.strokeStyle = '#ff5c69'; ctx.lineWidth = 1.5; ctx.beginPath();
        for (let i = 0; i < w; i++) {
          let max = 0;
          for (let j = 0; j < step; j++) {
            const v = Math.abs(data[i * step + j] || 0);
            if (v > max) max = v;
          }
          const y = max * (h / 2 - 4);
          ctx.moveTo(i, h / 2 - y);
          ctx.lineTo(i, h / 2 + y);
        }
        ctx.stroke();

        const sx = (trimStartSec / audioBuffer.duration) * w;
        const ex = (trimEndSec / audioBuffer.duration) * w;
        ctx.fillStyle = 'rgba(14,39,39,0.78)';
        ctx.fillRect(0, 0, sx, h);
        ctx.fillRect(ex, 0, w - ex, h);
      }

      function drawSynthEnvelope() {
        const canvas = $('sndSynthCanvas');
        if (!canvas) return;
        const w = Math.max(280, Math.floor(canvas.getBoundingClientRect().width || 480));
        const h = 84;
        const ctx = resizeCanvasHiDPI(canvas, w, h);
        if (!ctx) return;
        ctx.fillStyle = '#070709'; ctx.fillRect(0, 0, w, h);
        const pulses = Number($('sndSynthPulses').value);
        const pw = w / pulses;
        ctx.strokeStyle = state.soundEditor.color || '#ff5c69';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let p = 0; p < pulses; p++) {
          const x0 = p * pw;
          ctx.moveTo(x0, h - 10);
          ctx.lineTo(x0 + pw * 0.08, 12);
          ctx.lineTo(x0 + pw, h - 10);
        }
        ctx.stroke();
      }

      function generateDemoWavBuffer() {
        const sr = 44100, dur = 0.85, len = Math.floor(sr * dur);
        const buf = new ArrayBuffer(44 + len * 2);
        const view = new DataView(buf);
        const writeStr = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
        writeStr(0, 'RIFF'); view.setUint32(4, 36 + len * 2, true); writeStr(8, 'WAVE');
        writeStr(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true);
        view.setUint16(22, 1, true); view.setUint32(24, sr, true); view.setUint32(28, sr * 2, true);
        view.setUint16(32, 2, true); view.setUint16(34, 16, true); writeStr(36, 'data'); view.setUint32(40, len * 2, true);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const env = Math.exp(-t * 3.2);
          const sample = Math.sin(2 * Math.PI * (440 + t * 220) * t) * 0.65 * env;
          view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, sample)) * 32767, true);
        }
        return buf;
      }

      function setSoundEditorMode(mode) {
        state.soundEditor.mode = mode;
        $('sndTabFile').classList.toggle('active', mode === 'file');
        $('sndTabMic').classList.toggle('active', mode === 'mic');
        $('sndTabSynth').classList.toggle('active', mode === 'synth');
        $('sndModeFile').classList.toggle('hidden', mode !== 'file');
        $('sndModeMic').classList.toggle('hidden', mode !== 'mic');
        $('sndModeSynth').classList.toggle('hidden', mode !== 'synth');
        if (mode === 'synth') drawSynthEnvelope();
        if (mode !== 'mic') cleanupSoundMicRecorder();
      }

      function openSoundModal(editItem = null) {
        const se = state.soundEditor;
        se.editingId = editItem ? editItem.id : null;
        se.rawBuffer = editItem && editItem.rawBuffer ? editItem.rawBuffer.slice(0) : null;
        se.decodedBuffer = null;
        se.fileName = editItem ? (editItem.fileName || '') : '';
        se.duration = editItem ? (editItem.duration || 0) : 0;
        se.trimStart = editItem ? (editItem.trimStart || 0) : 0;
        se.trimEnd = editItem ? (editItem.trimEnd || 0) : 0;
        se.emoji = editItem ? editItem.emoji : '🔊';
        se.color = editItem ? editItem.color : '#ff5c69';

        $('soundModalTitle').textContent = editItem ? 'Editar som' : 'Novo som';
        $('sndNameInput').value = editItem ? editItem.name : '';
        $('sndHotkeyInput').value = editItem ? (editItem.hotkey || '') : '';
        $('sndVolSlider').value = String(editItem ? editItem.volume : 100);
        $('sndVolVal').textContent = `${editItem ? editItem.volume : 100}%`;
        $('sndError').textContent = '';
        $('sndMicReadyNote').classList.add('hidden');
        $('sndFileInput').value = '';   // permite escolher o mesmo arquivo de novo
        $('sndFileInfo').classList.toggle('hidden', !editItem || !editItem.rawBuffer);

        $('sndEmojiGrid').innerHTML = SOUND_EMOJIS.map((em) => `<button type="button" class="emoji-pick ${se.emoji === em ? 'selected' : ''}" data-snd-emoji="${em}">${em}</button>`).join('');
        $('sndColorGrid').innerHTML = AVATAR_COLORS.map((c) => `<button type="button" class="swatch ${se.color === c ? 'selected' : ''}" data-snd-color="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('');

        if (editItem && editItem.mode === 'synth' && editItem.synth) {
          const sy = editItem.synth;
          if (SYNTH_PRESETS[sy.preset]) $('sndSynthPreset').value = sy.preset;
          $('sndSynthWave').value = sy.wave || 'sine';
          $('sndSynthFreq').value = String(sy.freq || 660); $('sndSynthFreqVal').textContent = `${sy.freq || 660} Hz`;
          $('sndSynthDur').value = String(sy.dur || 0.45); $('sndSynthDurVal').textContent = `${Number(sy.dur || 0.45).toFixed(2)}s`;
          $('sndSynthPulses').value = String(sy.pulses || 1); $('sndSynthPulsesVal').textContent = String(sy.pulses || 1);
        }
        setSoundEditorMode(editItem ? (editItem.mode === 'synth' ? 'synth' : 'file') : 'file');
        $('soundModal').classList.remove('hidden');
        if (editItem && editItem.rawBuffer) {
          safeDecodeAudio(editItem.rawBuffer).then((decoded) => {
            se.decodedBuffer = decoded;
            se.duration = decoded.duration;
            if (!se.trimEnd || se.trimEnd > decoded.duration) se.trimEnd = decoded.duration;
            $('sndFileName').textContent = se.fileName || 'Áudio gravado';
            $('sndFileDur').textContent = `${decoded.duration.toFixed(2)}s`;
            $('sndTrimStart').value = String((se.trimStart / decoded.duration) * 100);
            $('sndTrimEnd').value = String((se.trimEnd / decoded.duration) * 100);
            $('sndTrimStartVal').textContent = `${se.trimStart.toFixed(2)}s`;
            $('sndTrimEndVal').textContent = `${se.trimEnd.toFixed(2)}s`;
            drawWaveform($('sndWaveCanvas'), decoded, se.trimStart, se.trimEnd);
          }).catch(() => {});
        }
      }


      /* =========================================================
       * Rede: sinalização (WebSocket) + chamadas WebRTC em malha
       * Cada par de pessoas tem uma RTCPeerConnection com 3 "vagas":
       *   0 = áudio (mic + soundboard), 1 = câmera, 2 = tela.
       * Quem ENTRA na sala faz a oferta para quem já estava.
       * Ligar/desligar câmera ou tela só troca a faixa (replaceTrack), sem renegociar.
       * ========================================================= */

      // Se o app ficar no GitHub Pages e o servidor em outro lugar (ex.: Render),
      // coloque aqui o endereço do servidor, ex.: 'https://diecord.onrender.com'
      const DIECORD_SERVER = '';
      const COLOR_OK = /^#[0-9a-fA-F]{6}$/;
      const videoEls = new Map();

      function getServerBase() {
        // O endereço não vem do link: um link falso poderia mandar a senha para outro servidor
        if (DIECORD_SERVER) { try { const u = new URL(DIECORD_SERVER); if (/^https?:$/.test(u.protocol)) return u; } catch (err) {} }
        if (!/^https?:$/.test(location.protocol)) return null;
        return new URL(location.origin);
      }

      function netSend(obj) {
        const ws = state.net.ws;
        if (ws && ws.readyState === 1 && (['join', 'leave', 'ping', 'peek', 'login', 'logout', 'profile', 'tmsg', 'tdel', 'tpin', 'open', 'sp-create', 'sp-edit', 'sp-kick', 'sp-delete', 'patch'].includes(obj.type) || state.net.joinedRoom)) {
          try { ws.send(JSON.stringify(obj)); return true; } catch (err) {}
        }
        return false;
      }

      function setNetStatus(st) {
        if (state.net.status === st) return;
        state.net.status = st;
        renderNetPill(); renderStage(); renderTech(); renderSidebar(); renderHub();
      }

      function netConnect() {
        const base = getServerBase();
        if (!base) { setNetStatus('offline'); return; }
        if (state.net.ws && state.net.ws.readyState <= 1) return;
        clearTimeout(state.net.retryTimer);
        setNetStatus('connecting');
        let ws;
        try {
          ws = new WebSocket(`${base.protocol === 'https:' ? 'wss' : 'ws'}://${base.host}/ws`);
        } catch (err) { scheduleReconnect(); return; }
        state.net.ws = ws;
        const wake = setTimeout(() => { if (document.body.classList.contains('gate')) gateStatus('O servidor está acordando. Isso pode levar até 1 minuto.'); }, 3500);
        ws.onopen = () => {
          clearTimeout(wake); gateStatus('');
          if (state.net.everOnline && navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage('conferir');
          state.net.retry = 0;
          sendLogin();   // salas e mensagens só depois que o servidor aceitar (mensagem 'hub')
        };
        ws.onmessage = (ev) => {
          let m; try { m = JSON.parse(ev.data); } catch (err) { return; }
          handleNetMessage(m);
        };
        ws.onclose = () => {
          clearTimeout(wake);
          if (state.net.ws !== ws) return;
          state.net.ws = null;
          state.net.joinedRoom = null;
          Object.assign(hub, { ready: false, token: '' });
          removeAllPeers();
          setNetStatus('offline');
          if (!state.net.everOnline && !state.net.warnedOffline) {
            state.net.warnedOffline = true;
            if (!$('welcomeModal').classList.contains('hidden')) gateStatus('O servidor está acordando. Isso pode levar até 1 minuto.');
            else showToast('O servidor está acordando. Isso pode levar até 1 minuto.', 'warning', [], 6000);
          }
          renderAll();
          scheduleReconnect();
        };
        ws.onerror = () => {};
      }

      function scheduleReconnect() {
        if (!access.now) return;
        clearTimeout(state.net.retryTimer);
        const delay = Math.min(15000, 1000 * Math.pow(2, state.net.retry++));
        state.net.retryTimer = setTimeout(netConnect, delay);
      }

      // Identidade deste aparelho: o servidor só repassa um resumo dela, para você poder apagar as próprias mensagens
      function deviceKey() {
        try {
          let k = localStorage.getItem(KEY_KEY);
          if (!/^[a-f0-9]{32}$/.test(k || '')) {
            k = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
            localStorage.setItem(KEY_KEY, k);
          }
          return k;
        } catch (err) { return (deviceKey.tmp = deviceKey.tmp || Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('')); }
      }
      /* Entrada: { server, pass } ou { admin, pass } na primeira vez; depois, { ticket } dado pelo servidor.
         A senha fica só na memória até o servidor responder. */
      const access = { now: null, keep: false, admin: false };
      function savedTicket() {
        try { return JSON.parse(sessionStorage.getItem(PASS_KEY) || localStorage.getItem(PASS_KEY) || 'null'); } catch (err) { return null; }
      }
      function storeTicket(t) {
        try { sessionStorage.removeItem(PASS_KEY); localStorage.removeItem(PASS_KEY); if (t) (access.keep ? localStorage : sessionStorage).setItem(PASS_KEY, JSON.stringify(t)); } catch (err) {}
      }
      function sendLogin() {
        if (access.now) netSend({ type: 'login', key: deviceKey(), name: state.local.displayName, color: state.local.avatarColor, avatar: state.local.avatar, sp: hub.sp, ...access.now });
      }
      // Com a entrada na frente, o navegador nem desenha o resto do app
      let gateDirty = false;   // já digitou algo que se perderia ao recarregar
      function showGate(on) { gateDirty = false; $('welcomeModal').classList.toggle('hidden', !on); document.body.classList.toggle('gate', on && !state.editingProfile); }
      function gateError(id, text) {
        const input = id === 'accessServer' ? 'accessServer' : 'accessPass';
        ['accessServer', 'accessPass'].forEach((k) => $(k).toggleAttribute('aria-invalid', false));
        $('accessError').textContent = text || '';
        if (text) { $(input).setAttribute('aria-invalid', 'true'); $(input).focus(); }
      }
      function gateStatus(text) { $('gateStatus').textContent = text || ''; }
      function gateBusy(on) {
        $('welcomeSubmitBtn').disabled = on; $('welcomeSubmitBtn').textContent = on ? 'Entrando…' : 'Entrar'; $('welcomeModal').classList.toggle('gate-busy', on); if (!on) gateStatus('');
      }
      // O servidor recusou a entrada ou tirou o acesso: volta para a tela inicial
      function onGate(m) {
        const wasIn = hub.ready || state.net.everOnline, typed = access.now && access.now.pass;
        access.now = null; state.profileConfirmed = false; storeTicket(null);
        clearInterval(state.net.peekTimer); state.net.peekRoom = null;
        if (state.net.room || !$('lobbyModal').classList.contains('hidden')) leaveCall('idle');
        Object.assign(hub, { ready: false, token: '', admin: false }); hub.spaces.clear();
        Object.assign(state.net, { everOnline: false }); state.messages = [];
        document.querySelectorAll('.modal-overlay').forEach((el) => { if (el.id !== 'welcomeModal') el.classList.add('hidden'); });
        if (!typed) openWelcomeModal(false);
        gateBusy(false); setPage('inicio');
        if (typed) $('accessPass').value = '';
        gateError('accessPass', String(m.message || ''));
      }
      function logout() { if (!netSend({ type: 'logout' })) onGate({}); }

      function sendJoin() {
        state.net.lastStateJSON = '';
        const st = localNetState();
        state.net.lastStateJSON = JSON.stringify(st);
        netSend({ type: 'join', room: state.net.room, sp: state.net.sp, name: state.local.displayName, color: state.local.avatarColor, avatar: state.local.avatar, state: st });
      }

      function netJoinRoom(code) {
        if (!state.profileConfirmed) return;
        code = String(code || '').toLowerCase();
        if (state.net.room === code && state.net.joinedRoom === code) return;
        if (state.net.room !== code) startCallSession();
        state.net.room = code; state.net.sp = hub.sp;
        removeAllPeers();
        state.net.joinedRoom = null;
        if (hub.ready) sendJoin();
        else netConnect();
        renderAll();
      }

      // Sala nova: cronômetro do zero e chat limpo (antes misturava com a sala anterior)
      function startCallSession() {
        state.callSeconds = 0; $('callTimer').textContent = '00:00';
        state.messages = []; clearUnread();
        state.pinnedId = null;
        cine.st = null; cine.closed = false; dropCinePlayer();
        requestWakeLock();
        // No celular a chamada ocupa a tela; no computador ela abre ao lado
        if (isSmall() || state.page !== 'inicio') setPage('chamada');
      }

      // Impede o celular de apagar a tela durante a chamada
      let wakeLock = null;
      async function requestWakeLock() {
        try { if ('wakeLock' in navigator && !document.hidden) wakeLock = await navigator.wakeLock.request('screen'); } catch (err) {}
      }
      function releaseWakeLock() { if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; } }

      function netLeaveRoom() {
        releaseWakeLock();
        if (state.net.room) netSend({ type: 'leave' });
        removeAllPeers();
        state.net.room = null;
        state.net.joinedRoom = null;
        clearTimeout(state.net.retryTimer);
        renderAll();
      }

      function localNetState() {
        return {
          micOn: !state.local.micMuted && !state.local.deafened,
          camOn: Boolean(state.local.camOn && state.streams.video),
          screenOn: Boolean(state.screen.active && state.screen.mode === 'real' && state.streams.screen),
          handRaised: state.local.handRaised,
          deafened: state.local.deafened,
          noVideo: !needsVideo()
        };
      }

      function getSendTracks() {
        const g = ensureAudioCtx();
        return {
          audio: g ? g.sendDest.stream.getAudioTracks()[0] : (state.streams.audio ? state.streams.audio.getAudioTracks()[0] : null),
          cam: state.local.camOn && state.streams.video ? state.streams.video.getVideoTracks()[0] || null : null,
          screen: state.screen.active && state.streams.screen ? state.streams.screen.getVideoTracks()[0] || null : null
        };
      }

      // Chamado em todo renderAll: manda estado novo e troca faixas se mudou algo
      /* Qualidade do envio conforme a sala. Cada pessoa recebe uma cópia do seu vídeo, então o custo cresce com a sala:
       * [linhas, quadros por segundo, kb/s] para 1, 2, 3... pessoas recebendo. */
      const CAM_STEPS = [[720, 30, 1500], [720, 30, 1000], [540, 25, 650], [360, 24, 400], [360, 20, 300], [270, 15, 220], [270, 15, 200]];
      const SCREEN_STEPS = [[1080, 30, 4000], [1080, 30, 3000], [1080, 24, 2200], [900, 15, 1500], [720, 15, 1000], [720, 12, 800], [720, 12, 700]];
      const stepFor = (list, n) => list[Math.max(0, Math.min(list.length, n) - 1)];
      function sendPlan() {
        const n = state.participants.filter((p) => p.pc && !p.noVideo).length, sharing = Boolean(getSendTracks().screen);
        const cam = n < 2 && !sharing && state.local.resolution === '1080p' ? [1080, 30, 2500] : stepFor(CAM_STEPS, sharing ? n + 2 : n);   // com a tela no ar, a câmera cede espaço
        return { n, cam, screen: stepFor(SCREEN_STEPS, n) };
      }
      function tuneSender(sender, track, step, on) {
        if (!sender || !track || !sender.getParameters) return;
        const set = track.getSettings ? track.getSettings() : {}, lines = Math.min(set.width || Infinity, set.height || Infinity);
        const key = on ? `${track.id} ${step.join(' ')} ${lines}` : `${track.id} parado`;
        if (sender._tune === key) return;
        sender._tune = key;
        sender._tuning = (sender._tuning || Promise.resolve()).then(async () => {
          if (sender._tune !== key) return;   // já mudou de novo
          const pr = sender.getParameters(), e = pr.encodings && pr.encodings[0];
          if (!e) { sender._tune = ''; return; }   // ainda conectando: tenta na próxima volta
          e.active = on;
          if (on) { e.maxBitrate = step[2] * 1000; e.maxFramerate = step[1]; e.scaleResolutionDownBy = Number.isFinite(lines) ? Math.max(1, lines / step[0]) : 1; }
          await sender.setParameters(pr);
        }).catch(() => { if (sender._tune === key) sender._tune = ''; });
      }
      function tuneVideo() {
        const t = getSendTracks();
        if (!t.cam && !t.screen) return;
        const plan = sendPlan();
        state.participants.forEach((p) => {
          if (!p.pc || p.pc.signalingState === 'closed') return;
          const trs = p.pc.getTransceivers();
          if (trs.length < 3) return;
          if (trs[1].sender.track === t.cam) tuneSender(trs[1].sender, t.cam, plan.cam, !p.noVideo);
          if (trs[2].sender.track === t.screen) tuneSender(trs[2].sender, t.screen, plan.screen, !p.noVideo);
        });
      }
      // Com a janela escondida ou no Modo Gaming ninguém vê vídeo aqui: os outros param de mandar para este aparelho
      let awayTimer = null;
      function watchAway() {
        clearTimeout(awayTimer);
        if (!document.hidden) { state.net.away = false; netSyncMedia(); return; }
        awayTimer = setTimeout(() => { state.net.away = document.hidden; netSyncMedia(); }, 5000);   // trocar de janela rápido não corta
      }
      const needsVideo = () => state.rec.state !== 'inactive' || (!state.net.away && !gamingNow());

      function netSyncMedia() {
        if (!state.net.joinedRoom) return;
        const st = JSON.stringify(localNetState());
        if (st !== state.net.lastStateJSON) {
          state.net.lastStateJSON = st;
          netSend({ type: 'state', state: JSON.parse(st) });
        }
        const t = getSendTracks();
        state.participants.forEach((p) => {
          if (!p.pc || p.pc.signalingState === 'closed') return;
          const trs = p.pc.getTransceivers();
          if (trs.length < 3) return;
          [t.audio, t.cam, t.screen].forEach((track, i) => {
            const sender = trs[i].sender;
            if (sender && sender.track !== track) sender.replaceTrack(track || null).then(tuneVideo).catch(() => {});
          });
        });
        tuneVideo();
      }

      function applyPeerInfo(p, info) {
        if (info.name) {
          p.displayName = String(info.name).slice(0, 28); if ('adm' in info) p.adm = Boolean(info.adm);
          p.initials = getInitials(p.displayName);
        }
        if (info.color && COLOR_OK.test(info.color)) p.avatarColor = info.color;
        if (typeof info.avatar === 'string') setAvatar(p, info.avatar);
        if (info.state) {
          const s2 = info.state;
          p.micOn = Boolean(s2.micOn); p.camOn = Boolean(s2.camOn); p.screenOn = Boolean(s2.screenOn);
          p.handRaised = Boolean(s2.handRaised); p.deafened = Boolean(s2.deafened); p.noVideo = Boolean(s2.noVideo);
        }
      }

      function addPeer(info) {
        if (!info || !info.id || info.id === state.net.myId) return null;
        let p = state.participants.find((x) => x.id === info.id);
        if (!p) {
          p = {
            id: String(info.id), displayName: 'Convidado', initials: 'CO', avatarColor: '#8e929b',
            micOn: false, camOn: false, screenOn: false, handRaised: false, deafened: false, speaking: false,
            pc: null, pending: [], queue: Promise.resolve(), makingOffer: false
          };
          state.participants.push(p);
        }
        applyPeerInfo(p, info);
        return p;
      }

      function removePeer(id) {
        const idx = state.participants.findIndex((x) => x.id === id);
        if (idx === -1) return null;
        const p = state.participants[idx];
        p.removed = true;
        try { if (p.pc) p.pc.close(); } catch (err) {}
        [p.audioSource, p.boostGain, p.recGain, p.analyser].forEach((node) => { try { if (node) node.disconnect(); } catch (err) {} });
        if (p.audioEl) { try { p.audioEl.pause(); p.audioEl.srcObject = null; } catch (err) {} }
        videoEls.delete(`cam:${id}`); videoEls.delete(`screen:${id}`);
        state.participants.splice(idx, 1);
        if (state.mixer.soloId === id) state.mixer.soloId = null;
        if (state.mixer.activeParticipantId === id) { state.mixer.activeParticipantId = null; $('mixerPopover').classList.add('hidden'); }
        if (state.pinnedId === id) state.pinnedId = null;
        return p;
      }

      function removeAllPeers() {
        state.participants.slice().forEach((p) => removePeer(p.id));
      }

      function sendSignal(to, data) {
        netSend({ type: 'signal', to, data });
      }

      function createPeerConnection(p, isOfferer) {
        const pc = new RTCPeerConnection({ iceServers: state.net.iceServers });
        p.pc = pc;
        p.isOfferer = isOfferer;
        pc.onicecandidate = (e) => { if (e.candidate) sendSignal(p.id, { candidate: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
        pc.ontrack = (e) => onRemoteTrack(p, e);
        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' && p.isOfferer && pc.restartIce) pc.restartIce();
          renderTech();
        };
        if (isOfferer) {
          const t = getSendTracks();
          pc.addTransceiver(t.audio || 'audio', { direction: 'sendrecv' });
          pc.addTransceiver(t.cam || 'video', { direction: 'sendrecv' });
          pc.addTransceiver(t.screen || 'video', { direction: 'sendrecv' });
          pc.onnegotiationneeded = async () => {
            if (pc.signalingState !== 'stable') return;
            try {
              p.makingOffer = true;
              await pc.setLocalDescription();
              sendSignal(p.id, { description: pc.localDescription });
            } catch (err) {
            } finally { p.makingOffer = false; }
          };
        }
        return pc;
      }

      function onRemoteTrack(p, e) {
        const idx = p.pc.getTransceivers().indexOf(e.transceiver);
        const track = e.track;
        if (idx === 0 || track.kind === 'audio') {
          setupRemoteAudio(p, track);
        } else if (idx === 1) {
          p.camStream = new MediaStream([track]);
          videoEls.delete(`cam:${p.id}`);
          renderStage();
        } else if (idx === 2) {
          p.screenStream = new MediaStream([track]);
          videoEls.delete(`screen:${p.id}`);
          renderStage();
        }
      }

      function setupRemoteAudio(p, track) {
        const stream = new MediaStream([track]);
        if (!p.audioEl) {
          p.audioEl = new Audio();
          p.audioEl.autoplay = true;
          p.audioEl.playsInline = true;
        }
        p.audioEl.srcObject = stream;
        if (state.local.audioOutputId && p.audioEl.setSinkId) p.audioEl.setSinkId(state.local.audioOutputId).catch(() => {});
        p.audioEl.play().catch(() => {});
        const g = ensureAudioCtx();
        if (g) {
          try {
            [p.audioSource, p.boostGain, p.recGain, p.analyser].forEach((node) => { try { if (node) node.disconnect(); } catch (err) {} });
            p.audioSource = g.ctx.createMediaStreamSource(stream);
            p.boostGain = g.ctx.createGain(); p.boostGain.gain.value = 0;
            p.recGain = g.ctx.createGain();
            p.analyser = g.ctx.createAnalyser(); p.analyser.fftSize = 256;
            p.analyserData = new Uint8Array(p.analyser.frequencyBinCount); startVadLoop();
            p.audioSource.connect(p.analyser);
            p.audioSource.connect(p.boostGain); p.boostGain.connect(g.outputBusGain);
            p.audioSource.connect(p.recGain); p.recGain.connect(g.recRoomGain);
          } catch (err) {}
        }
        syncAllAudioGains();
      }

      async function prepareAnswererTransceivers(pc) {
        const t = getSendTracks();
        const trs = pc.getTransceivers();
        const want = [t.audio, t.cam, t.screen];
        for (let i = 0; i < trs.length && i < 3; i++) {
          try {
            trs[i].direction = 'sendrecv';
            if (trs[i].sender.track !== want[i]) await trs[i].sender.replaceTrack(want[i] || null);
          } catch (err) {}
        }
      }

      async function flushCandidates(p) {
        const list = p.pending.splice(0);
        for (const c of list) { try { await p.pc.addIceCandidate(c); } catch (err) {} }
      }

      function handleSignal(p, data) {
        p.queue = p.queue.then(async () => {
          if (!data || p.removed) return;
          if (data.description) {
            const desc = data.description;
            if (desc.type === 'offer') {
              if (!p.pc) createPeerConnection(p, false);
              await p.pc.setRemoteDescription(desc);
              await prepareAnswererTransceivers(p.pc);
              await p.pc.setLocalDescription();
              sendSignal(p.id, { description: p.pc.localDescription });
              await flushCandidates(p);
            } else if (desc.type === 'answer' && p.pc && p.pc.signalingState === 'have-local-offer') {
              await p.pc.setRemoteDescription(desc);
              await flushCandidates(p);
            }
          } else if (data.candidate) {
            if (p.pc && p.pc.remoteDescription) { try { await p.pc.addIceCandidate(data.candidate); } catch (err) {} }
            else p.pending.push(data.candidate);
          }
        }).catch(() => {});
      }

      function handleNetMessage(m) {
        switch (m.type) {
          case 'joined': {
            if (m.room !== state.net.room) break;   // resposta atrasada de uma sala que você já deixou
            const isRejoin = state.net.lastJoined === m.room && state.messages.length > 0;
            state.net.lastJoined = m.room;
            state.net.myId = m.id;
            state.net.joinedRoom = m.room;
            state.net.everOnline = true;
            if (Array.isArray(m.iceServers) && m.iceServers.length) state.net.iceServers = m.iceServers;
            removeAllPeers();
            (m.peers || []).forEach((info) => {
              const p = addPeer(info);
              if (p) createPeerConnection(p, true);   // eu cheguei: eu ofereço
            });
            if (m.cine) { const again = cine.st && cine.st.cur && m.cine.cur && cine.st.cur.id === m.cine.cur.id; if (!again) dropCinePlayer(); cine.st = m.cine; cine.recv = performance.now(); if (again) syncCine(true); if (!again) showToast('A sala está assistindo a um vídeo.', 'info'); } else if (cine.st) { cine.st = null; dropCinePlayer(); }
            setNetStatus('online');
            addSystemMessage(isRejoin ? 'Conexão restabelecida.' : 'Você entrou na sala.');
            renderAll();
            break;
          }
          case 'peer-joined': {
            const p = addPeer(m.peer);
            if (p) { addSystemMessage(`${p.displayName} entrou na sala.`); renderAll(); }
            break;
          }
          case 'peer-left': {
            const p = removePeer(m.id);
            if (p) { addSystemMessage(`${p.displayName} saiu da sala.`); renderAll(); }
            break;
          }
          case 'signal': {
            const p = state.participants.find((x) => x.id === m.from);
            if (p) handleSignal(p, m.data);
            break;
          }
          case 'peer-state': {
            const p = state.participants.find((x) => x.id === m.id);
            if (!p) break;
            const hadHand = p.handRaised;
            const hadScreen = p.screenOn;
            applyPeerInfo(p, { state: m.state });
            if (!hadHand && p.handRaised) { addSystemMessage(`${p.displayName} levantou a mão.`); showToast(`✋ ${p.displayName} levantou a mão`, 'info'); }
            if (!hadScreen && p.screenOn) addSystemMessage(`${p.displayName} começou a apresentar a tela.`);
            renderAll();
            break;
          }
          case 'peer-profile': {
            const p = state.participants.find((x) => x.id === m.id);
            if (p) { applyPeerInfo(p, { name: m.name, color: m.color, avatar: m.avatar }); renderAll(); }
            break;
          }
          case 'chat': {
            const color = COLOR_OK.test(m.color || '') ? m.color : '#8e929b';
            state.messages.push({ id: Date.now() + Math.random(), sys: false, author: String(m.name || 'Convidado'), initials: getInitials(m.name), color, avatarUrl: (state.participants.find((x) => x.id === m.id) || {}).avatarUrl || '', text: String(m.text || ''), file: m.file || null, adm: Boolean(m.adm), time: formatTime() });
            { const seen = state.page === 'chamada' && state.rightPanelOpen && state.rightTab === 'chat' && !document.hidden;
              if (!seen) markUnread();
              notify(`${m.name} na sala`, m.text || (m.file ? m.file.name : ''), seen, true); }
            renderChat();
            break;
          }
          case 'event': {
            if (m.kind === 'reaction' && REACTION_EMOJIS.includes(m.emoji)) spawnReaction(m.emoji, String(m.name || ''));
            else if (m.kind === 'sound' && state.fx.sbLogChat) addSystemMessage(`${m.name} tocou ${m.label}`);
            break;
          }
          case 'hub': {
            hub.uid = String(m.uid || ''); hub.token = String(m.token || ''); hub.ready = true; hub.permanent = Boolean(m.permanent); hub.admin = Boolean(m.admin); if (m.patch) hub.patch = m.patch;
            const first = !$('welcomeModal').classList.contains('hidden') && !state.editingProfile;
            const list = Array.isArray(m.spaces) ? m.spaces : [];
            Array.from(hub.spaces.keys()).forEach((id) => { if (!list.some((x) => x.id === id)) hub.spaces.delete(id); });
            hub.spaces.forEach((sp) => { sp.loaded = false; });
            list.forEach(putSpace);
            if (!hub.spaces.has(hub.sp)) hub.sp = list.length ? list[0].id : '';
            access.now = { ticket: m.ticket }; access.admin = hub.admin; state.profileConfirmed = true;
            storeTicket({ ticket: m.ticket, server: hub.admin ? '' : hub.cur.name, admin: hub.admin });
            state.net.everOnline = true;
            if (hub.spaces.has(hub.sp) && !hub.cur.loaded) netSend({ type: 'open', sp: hub.sp });
            if (!$('lobbyModal').classList.contains('hidden')) $('lobbyTitle').textContent = getActiveRoom().name;
            if (first) { showGate(false); gateBusy(false); $('accessPass').value = ''; if (hub.admin && !list.length) state.page = 'servidores'; }
            if (state.net.room) sendJoin(); else setNetStatus('online');
            if (state.net.peekRoom) netSend({ type: 'peek', room: state.net.peekRoom, sp: hub.sp });
            renderAll(); renderHub(true);
            if (first && state.fromLink && hub.cur.id) { state.fromLink = false; state.meetRooms.forEach((r) => { if (r.link) { r.sp = hub.sp; delete r.link; } }); saveRooms(); openLobby(getActiveRoom().code); }
            break;
          }
          case 'gate': onGate(m); break;
          case 'patch': hub.patch = m.patch; renderAll(); renderHub(); renderChat(); renderSpaceSettings(); break;
          case 'space': {
            const isNew = !hub.spaces.has(m.space.id), sp = putSpace(m.space);
            if (m.open) { $('spaceNewModal').classList.add('hidden'); openSpace(sp.id); if (isNew) showToast(`Servidor ${sp.name} criado. Passe o nome e a senha para o pessoal.`, 'success', [], 6000); }
            renderAll(); renderSpaceSettings();
            break;
          }
          case 'space-msgs': { const sp = hub.spaces.get(m.sp); if (sp) { Object.assign(sp.msgs, m.msgs); sp.loaded = true; renderHub(true); } break; }
          case 'space-gone': {
            if (!hub.spaces.delete(m.sp)) break;
            if (m.text) showToast(m.text, 'warning', [], 6000);
            if (state.editSpace === m.sp) $('spaceModal').classList.add('hidden');
            if (hub.sp === m.sp) { hub.sp = [...hub.spaces.keys()][0] || ''; if (hub.cur.id && !hub.cur.loaded) netSend({ type: 'open', sp: hub.sp }); if (!hub.cur.id) setPage('servidores'); }
            renderAll(); renderHub(true);
            break;
          }
          case 'sp-err': onSpaceError(m); break;
          case 'sp-ok': if (m.op === 'room') { $('voiceModal').classList.add('hidden'); showToast(state.editVoice ? 'Sala atualizada.' : 'Sala de áudio criada.', 'success'); } else if (m.op === 'pass') showToast('Senha trocada. Passe a nova para o pessoal.', 'success', [], 5000); break;
          case 'hub-users': { const sp = hub.spaces.get(m.sp); if (sp) { sp.users = m.users; renderHub(); renderSpaceSettings(); } break; }
          case 'hub-voice': { const sp = hub.spaces.get(m.sp); if (sp) { sp.who[m.code] = m.users; renderHub(); } break; }
          case 'tmsg': {
            const sp = hub.spaces.get(m.sp), list = sp && sp.msgs[m.ch]; if (!list || !m.msg) break;
            list.push(m.msg); if (list.length > 320) list.shift();
            const mine = m.msg.uid === hub.uid, here = m.sp === hub.sp && m.ch === hub.ch;
            const watching = here && state.page === 'inicio' && !document.hidden && !anyModalOpen();
            if (!mine && !watching) sp.unread[m.ch] += 1;
            const chName = (sp.text.find((t) => t.id === m.ch) || {}).name;
            if (!mine) notify(`${m.msg.name} em #${chName}`, m.msg.text || (m.msg.file ? m.msg.file.name : ''), watching, mentionsMe(m.msg.text), m.ch);
            renderHub(mine && here);
            break;
          }
          case 'tdel': { const sp = hub.spaces.get(m.sp); if (sp && sp.msgs[m.ch]) { sp.msgs[m.ch] = sp.msgs[m.ch].filter((x) => x.id !== m.id); renderHub(); } break; }
          case 'tpin': {
            const sp = hub.spaces.get(m.sp), msg = sp && (sp.msgs[m.ch] || []).find((x) => x.id === m.id);
            if (msg) { msg.pin = Boolean(m.on); renderHub(); }
            break;
          }
          case 'cine': onCine(m.cine, m.act, m.by); break;
          case 'cine-err': if (!$('watchModal').classList.contains('hidden')) $('watchError').textContent = m.message; else showToast(m.message, 'warning'); break;
          case 'peek-result':
            if (m.room === state.net.peekRoom) renderLobbyWho(Array.isArray(m.names) ? m.names : [], m.full);
            break;
          case 'pong':
            break;
          case 'error':
            if (m.code === 'no-access') { leaveCall('idle', 'Esta sala não está neste servidor', 'Ela é de outro servidor ou foi apagada.'); break; }
            if (m.code === 'room-full' || m.code === 'bad-room') {
              // Antes a pessoa ficava "dentro" de uma sala em que não entrou
              if (m.code === 'room-full') fullRoom = state.net.room;
              leaveCall('idle', m.code === 'room-full' ? 'Sala cheia' : 'Código inválido', m.code === 'room-full' ? 'Esta sala já atingiu o limite de pessoas. Tente daqui a pouco ou crie outra.' : 'O código desta sala não é válido.');
              break;
            }
            showToast(String(m.message || 'Erro no servidor.'), 'error');
            break;
          default: break;
        }
      }

      /* Vídeos persistentes: o mesmo <video> é reaproveitado entre renders (sem piscar) */
      function streamForKey(key) {
        if (key === 'cam:local') return state.streams.video;
        if (key === 'screen:local') return state.streams.screen;
        const [kind, id] = key.split(':');
        const p = state.participants.find((x) => x.id === id);
        if (!p) return null;
        return kind === 'cam' ? p.camStream : p.screenStream;
      }

      function mountVideoSlots(root) {
        root.querySelectorAll('[data-vslot]').forEach((slot) => {
          const key = slot.dataset.vslot;
          const stream = streamForKey(key);
          if (!stream) { slot.remove(); return; }
          let v = videoEls.get(key);
          if (!v) {
            v = document.createElement('video');
            v.autoplay = true; v.playsInline = true; v.muted = true;
            videoEls.set(key, v);
          }
          if (v.srcObject !== stream) v.srcObject = stream;
          if (key === 'cam:local') {
            v.id = 'localCamVideo';
            v.className = state.local.mirror ? 'mirror' : '';
          } else if (key === 'screen:local') v.id = 'localScreenVideo';
          slot.replaceWith(v);
          v.play().catch(() => {});
        });
      }


      /* ===== Salas salvas neste aparelho ===== */
      const ROOMS_KEY = 'diecord_rooms';
      function saveRooms() {
        state.meetRooms = state.meetRooms.slice(0, 20);
        try { localStorage.setItem(ROOMS_KEY, JSON.stringify(state.meetRooms)); } catch (err) {}
      }
      function loadRooms() {
        try {
          const list = JSON.parse(localStorage.getItem(ROOMS_KEY) || '[]');
          if (Array.isArray(list)) state.meetRooms = list.filter((r) => r && r.id && r.name && /^[a-z0-9-]{3,32}$/.test(r.code)).slice(0, 20)
            .map((r) => ({ id: String(r.id), name: String(r.name).slice(0, 40), code: r.code, ...(r.sp ? { sp: String(r.sp) } : {}) }));
        } catch (err) {}
      }

      /* ===== Entrar com código ===== */
      function parseRoomInput(raw) {
        let txt = String(raw || '').trim();
        if (!txt) return null;
        try {
          if (/^https?:\/\//i.test(txt)) {
            const u = new URL(txt);
            txt = u.searchParams.get('room') || '';
          }
        } catch (err) { return null; }
        txt = txt.toLowerCase().replace(/\s+/g, '');
        return /^[a-z0-9-]{3,32}$/.test(txt) ? txt : null;
      }

      function joinRoomByCode(code) {
        let room = allRooms().find((r) => r.code === code);
        if (!room && code.startsWith('srv-')) room = { id: code };
        if (!room) {
          room = { id: `meet-${Date.now()}`, name: `Sala ${code}`, code };
          state.meetRooms.unshift(room); saveRooms();
        }
        state.activeRoomId = room.id;
        state.activeView = 'call';
        try { window.history.replaceState({}, '', roomLink(code)); } catch (err) {}
        enterRoom(code);
        renderAll();
      }

      // A sala de espera aparece na primeira vez, ao abrir um convite e para quem desligou a entrada direta
      const ENTRY_KEY = 'diecord_entrada', entry = { direct: true, seen: false, mic: false };
      try { const e = JSON.parse(localStorage.getItem(ENTRY_KEY) || '{}'); ['direct', 'seen', 'mic'].forEach((k) => { if (typeof e[k] === 'boolean') entry[k] = e[k]; }); } catch (err) {}
      function saveEntry(change) { Object.assign(entry, change); try { localStorage.setItem(ENTRY_KEY, JSON.stringify(entry)); } catch (err) {} }
      let fullRoom = '';
      function enterRoom(code) {
        if (state.net.room) netJoinRoom(code);
        else if (entry.direct && entry.seen && state.profileConfirmed && fullRoom !== code) enterDirect(code);
        else openLobby(code);   // sala cheia: a espera mostra quando liberar
        fullRoom = '';
      }
      async function enterDirect(code) {
        ensureAudioCtx();
        netJoinRoom(code);
        if (!entry.mic || !state.local.micMuted) return;
        await toggleMic();
        if (inCall() && !state.local.micMuted) showToast('Você entrou com o microfone ligado.', 'info', [], 2600);
      }

      /* ===== Sala de espera (lobby) ===== */
      function openLobby(code) {
        if (!state.profileConfirmed) return;
        state.lobbyRoom = String(code || '').toLowerCase();
        const room = getActiveRoom();
        $('lobbyTitle').textContent = room.name;
        const named = state.lobbyRoom.startsWith('srv-') || room.name.toLowerCase().includes(state.lobbyRoom);
        $('lobbyRoomLine').textContent = named ? '' : `Código ${state.lobbyRoom}`;
        $('lobbyRoomLine').classList.toggle('hidden', named);
        $('lobbyHint').classList.toggle('hidden', !entry.direct);
        $('lobbyModal').classList.remove('hidden');
        renderLobby();
        renderLobbyWho(null);
        state.net.peekRoom = state.lobbyRoom;
        if (hub.ready) netSend({ type: 'peek', room: state.lobbyRoom, sp: hub.sp });
        else netConnect();
        // Mantém a lista de quem está na sala atualizada enquanto você espera
        clearInterval(state.net.peekTimer);
        state.net.peekTimer = setInterval(() => netSend({ type: 'peek', room: state.lobbyRoom, sp: hub.sp }), 4000);
        setTimeout(() => { if (!$('lobbyModal').classList.contains('hidden')) $('lobbyEnterBtn').focus({ preventScroll: true }); }, 60);
      }

      function closeLobby() {
        $('lobbyModal').classList.add('hidden');
        clearInterval(state.net.peekTimer); state.net.peekRoom = null;
      }

      function renderLobbyWho(names, full) {
        const el = $('lobbyWho');
        $('lobbyEnterBtn').disabled = Boolean(full);
        if (names === null) { el.textContent = 'Conectando… Se o servidor estava parado, pode levar até 1 minuto.'; return; }
        if (full) { el.textContent = 'Esta sala está cheia. Ela libera assim que alguém sair.'; return; }
        el.textContent = names.length
          ? `Já estão na sala: ${names.slice(0, 6).join(', ')}${names.length > 6 ? ` e mais ${names.length - 6}` : ''}.`
          : 'Ninguém na sala ainda.';
      }

      function renderLobby() {
        const micOn = !state.local.micMuted && !state.local.deafened;
        const camOn = state.local.camOn;
        const key = (btn, on, name, off, label) => {
          btn.innerHTML = `${icon(on ? name : off)}<span>${label}</span>`;
          btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on));
        };
        key($('lobbyMicBtn'), micOn, 'mic', 'micoff', micOn ? 'Microfone ligado' : 'Ligar microfone');
        key($('lobbyCamBtn'), camOn, 'cam', 'camoff', camOn ? 'Câmera ligada' : 'Ligar câmera');
        const box = $('lobbyPreview');
        if (camOn && state.streams.video) {
          box.innerHTML = `<video id="lobbyCamV" autoplay playsinline muted class="${state.local.mirror ? 'mirror' : ''}"></video>`;
          $('lobbyCamV').srcObject = state.streams.video; $('lobbyCamV').play().catch(() => {});
        } else box.innerHTML = faceHTML(state.local);
        if (!micOn) $('lobbyMeterFill').style.width = '0%';
      }

      // Para tudo e volta para a tela fora da sala
      function leaveCall(view, title, text) {
        if (state.net.joinedRoom) saveEntry({ mic: state.local.deafened ? !state.local.priorMicMuted : !state.local.micMuted });   // lembra como você usou
        state.mediaSession += 1;
        stopRecording(); stopScreenShare(false); stopAllSoundboardNodes();
        if (state.local.deafened) { state.local.deafened = false; $('toggleDeafenBtn').classList.remove('on'); $('toggleDeafenBtn').setAttribute('aria-pressed', 'false'); }
        stopMicCompletely(); stopCamera();
        state.local.handRaised = false;
        const wasIn = Boolean(state.net.joinedRoom);
        netLeaveRoom();
        state.activeView = view;
        clearRoomFromUrl();
        $('endedTitle').textContent = title || 'Nenhuma chamada agora'; $('endedText').textContent = text || 'Entre em uma sala de áudio, crie uma sala nova ou use um código que recebeu.';
        $('rejoinBtn').textContent = view === 'ended' ? 'Voltar à sala' : `Entrar em ${getActiveRoom().name}`;
        closePopovers(); closeLobby();
        if (state.rightPanelOpen) { state.rightPanelOpen = false; $('rightPanel').classList.add('hidden'); }
        if (view === 'idle' && title) setPage('chamada');   // tem algo a explicar
        else if (view === 'ended' && wasIn && state.page !== 'chamada') showToast('Você saiu da sala.', 'info', [{ label: 'Voltar', primary: true, onClick: () => $('rejoinBtn').click() }], 5000);
        renderAll();
      }

      function clearRoomFromUrl() {
        try { const u = new URL(location.href); u.searchParams.delete('room'); u.searchParams.delete('servidor'); window.history.replaceState({}, '', u.pathname + u.search); } catch (err) {}
      }

      /* ===== Assistir juntos (YouTube e TikTok) =====
       * Baseado no Modo Cinema do Diego. O servidor é a referência de tempo; aqui o player segue o que ele diz
       * e avisa quando alguém mexe, tanto nos nossos botões quanto dentro do próprio player. */
      const CINE_DRIFT = 1.3, CINE_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
      const cine = { st: null, recv: 0, player: null, curId: '', closed: false, volume: 70, muted: false, queueOpen: false, seeking: false, note: '', started: false, blocked: false, selfUntil: 0, lastFix: 0, last: null, evT: 0, cmd: null, fitT: 0 };

      // O YouTube não aceita ordem de qualidade, mas escolhe pelo tamanho com que o player é aberto.
      // Então o player abre no tamanho da qualidade pedida e é ampliado ou reduzido para caber na tela.
      const CINE_Q = { 480: [640, 360], 720: [1280, 720], 1080: [1920, 1080], 1440: [2560, 1440] };
      const Q_FROM = { tiny: 480, small: 480, medium: 480, large: 480, hd720: 720, hd1080: 1080, hd1440: 1440, hd2160: 1440, highres: 1440 };
      function fitCine() {
        const f = $('cineHost').firstElementChild, st = $('cineStage'), q = cine.st && cine.st.cur && cine.st.cur.kind === 'youtube' ? CINE_Q[cine.st.quality] : null;
        cine.fitT = performance.now();
        if (!f) return;
        if (!q) { f.style.cssText = ''; return; }
        const r = window.devicePixelRatio || 1, w = q[0] / r, h = q[1] / r, k = Math.min(st.clientWidth / w, st.clientHeight / h) || 1;
        f.style.cssText = `position:absolute;left:50%;top:50%;width:${w}px;height:${h}px;max-width:none;transform:translate(-50%,-50%) scale(${k.toFixed(4)})`;
      }

      const cineSuspended = () => gamingNow() || (isSmall() && state.page !== 'chamada') || cine.closed;
      const cineCan = () => cine.st && (!cine.st.hostOnly || cine.st.host === state.net.myId);
      const cineSend = (op, extra) => netSend({ type: 'cine', op, ...extra });
      function cineExpected() {
        const s = cine.st; if (!s) return 0;
        return s.playing ? s.pos + ((performance.now() - cine.recv) / 1000) * s.rate : s.pos;
      }
      const clock = (sec) => { const s = Math.max(0, Math.floor(sec || 0)), h = Math.floor(s / 3600), p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`; };

      let ytApi = null;
      function loadYouTubeApi() {
        if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
        if (!ytApi) ytApi = new Promise((ok, no) => {
          const fail = () => { ytApi = null; no(new Error('O player do YouTube não carregou. Confira a internet ou o bloqueador de anúncios.')); };
          const t = setTimeout(fail, 15000);
          window.onYouTubeIframeAPIReady = () => { clearTimeout(t); ok(window.YT); };
          const tag = document.createElement('script'); tag.src = 'https://www.youtube.com/iframe_api'; tag.onerror = () => { clearTimeout(t); tag.remove(); fail(); };
          document.head.appendChild(tag);
        });
        return ytApi;
      }

      // Os dois players com a mesma cara: estados 1 tocando, 2 pausado, 3 carregando, 0 fim, -1 parado
      function youtubePlayer(host, item, start, on) {
        const p = { dead: false, ready: false, yt: null };
        const slot = document.createElement('div'); host.replaceChildren(slot); fitCine();
        loadYouTubeApi().then((YT) => {
          if (p.dead) return;
          p.yt = new YT.Player(slot, {
            videoId: item.vid, width: '100%', height: '100%',
            playerVars: { autoplay: 0, controls: 1, rel: 0, playsinline: 1, fs: 0, hl: 'pt', start: Math.floor(start), origin: location.origin },
            events: {
              onReady: () => { if (p.dead) return; p.ready = true; fitCine(); on.ready(); },
              onPlaybackQualityChange: (e) => { if (!p.dead) on.quality(e.data); },
              onStateChange: (e) => { if (!p.dead) on.state(e.data); },
              onPlaybackRateChange: (e) => { if (!p.dead) on.rate(e.data); },
              onAutoplayBlocked: () => { if (!p.dead) on.blocked(); },
              onError: (e) => { if (!p.dead) on.error(e.data === 101 || e.data === 150 ? 'O dono deste vídeo não permite assistir fora do YouTube.' : e.data === 100 ? 'Este vídeo não existe mais ou é privado.' : 'O YouTube não conseguiu tocar este vídeo.'); }
            }
          });
          fitCine();   // a API troca o elemento pelo iframe
        }).catch((err) => { if (!p.dead) on.error(err.message); });
        const call = (name, ...a) => { try { return p.yt && p.ready && p.yt[name] ? p.yt[name](...a) : undefined; } catch (err) { return undefined; } };
        return Object.assign(p, {
          play: () => call('playVideo'), pause: () => call('pauseVideo'), seek: (t) => call('seekTo', t, true), setRate: (r) => call('setPlaybackRate', r), getRate: () => call('getPlaybackRate') || 1,
          time: () => Number(call('getCurrentTime')) || 0, duration: () => Number(call('getDuration')) || 0, state: () => { const s = call('getPlayerState'); return s === undefined ? -1 : s; },
          live: () => { const d = call('getVideoData'); return Boolean(d && d.isLive); }, quality: () => call('getPlaybackQuality') || '',
          audio: (v, m) => { if (m || !v) call('mute'); else { call('unMute'); call('setVolume', v); } },
          destroy: () => { p.dead = true; try { if (p.yt) p.yt.destroy(); } catch (err) {} }
        });
      }

      function tiktokPlayer(host, item, start, on) {
        const ORIGIN = 'https://www.tiktok.com', p = { dead: false, ready: false, t: start, at: performance.now(), d: 0, s: -1 };
        const f = document.createElement('iframe');
        f.src = `${ORIGIN}/player/v1/${item.vid}?autoplay=1&rel=0&description=1&music_info=1&loop=0&fullscreen_button=0`;   // sem autoplay=1 o player ignora os comandos até alguém clicar nele
        f.title = item.title; f.allow = 'autoplay; encrypted-media; fullscreen'; f.referrerPolicy = 'strict-origin-when-cross-origin';
        const send = (type, value) => { try { f.contentWindow.postMessage({ type, value, 'x-tiktok-player': true }, ORIGIN); } catch (err) {} };
        const hear = (e) => {
          if (e.origin !== ORIGIN || e.source !== f.contentWindow) return;
          let m = e.data; if (typeof m === 'string') { try { m = JSON.parse(m); } catch (err) { return; } }
          if (!m || !m['x-tiktok-player']) return;
          if (m.type === 'onPlayerReady' && !p.ready) { p.ready = true; on.ready(); }
          else if (m.type === 'onStateChange') { p.t = p.time(); p.at = performance.now(); p.s = Number(m.value); on.state(p.s); }
          else if (m.type === 'onMute') { p.m = Boolean(m.value); if (p.m && !cine.muted && cine.volume && (p.tries = (p.tries || 0) + 1) < 4) setTimeout(() => { if (!p.dead && p.m) send('unMute'); }, 600); }   // nasce sem som
          else if (m.type === 'onCurrentTime' && m.value) { p.t = Number(m.value.currentTime) || 0; p.at = performance.now(); p.d = Number(m.value.duration) || p.d; }
          else if (m.type === 'onPlayerError' && m.value) { if (Number(m.value.errorCode) === 3002) on.blocked(); else on.error(Number(m.value.errorCode) === 1001 ? 'Este TikTok não existe mais ou é privado.' : Number(m.value.errorCode) === 1002 ? 'O dono deste vídeo não permite assistir fora do TikTok.' : 'O TikTok não conseguiu tocar este vídeo.', [2001, 3001].includes(Number(m.value.errorCode))); }
        };
        window.addEventListener('message', hear);
        host.replaceChildren(f);
        const slow = setTimeout(() => { if (!p.ready && !p.dead) on.error('O player do TikTok não carregou. Confira a internet ou o bloqueador de anúncios.'); }, 15000);
        return Object.assign(p, {
          play: () => send('play'), pause: () => send('pause'), seek: (t) => { p.t = t; p.at = performance.now(); send('seekTo', t); }, setRate: () => {}, getRate: () => 1,
          time: () => (p.s === 1 ? Math.min(p.d || Infinity, p.t + Math.min(1.5, (performance.now() - p.at) / 1000)) : p.t), duration: () => p.d, state: () => p.s, live: () => false, quality: () => '',
          audio: (v, m) => send(m || !v ? 'mute' : 'unMute'),
          destroy: () => { p.dead = true; clearTimeout(slow); window.removeEventListener('message', hear); }
        });
      }

      function onCine(st, act, by) {
        const had = cine.st; cine.st = st; cine.recv = performance.now();
        const newVideo = st && st.cur && st.cur.id !== cine.curId;
        const mineAct = by && by === state.local.displayName;
        const did = { load: 'escolheu o vídeo', play: 'deu play', pause: 'pausou', seek: 'mudou o ponto do vídeo', rate: st ? `pôs em ${String(st.rate).replace('.', ',')}x` : '', next: 'passou para o próximo', prev: 'voltou um vídeo', jump: 'escolheu da fila', add: 'pôs um vídeo na fila', quality: st ? (st.quality === 'auto' ? 'pôs a qualidade no automático' : `pôs em ${st.quality}p`) : '', remove: 'tirou um vídeo da fila', clear: 'limpou a fila' }[act];
        if (did && by) cine.note = `${mineAct ? 'Você' : by} ${did}`;
        if (!st) {
          dropCinePlayer(); cine.closed = false; cine.note = ''; cine.queueOpen = false;
          if (had && act === 'end') addSystemMessage(`${mineAct ? 'Você encerrou' : `${by || 'Alguém'} encerrou`} o vídeo.`);
          renderAll(); return;
        }
        if (!had && act === 'load') {
          addSystemMessage(`${mineAct ? 'Você abriu' : `${by} abriu`} um vídeo para a sala.`);
          if (mineAct) { cine.closed = false; if (state.page !== 'chamada') setPage('chamada'); } else if (state.page !== 'chamada') showToast(`${by} abriu um vídeo para a sala.`, 'info', [{ label: 'Assistir', primary: true, onClick: () => setPage('chamada') }], 7000);
        }
        if ((act === 'load' || act === 'add') && mineAct) { cine.closed = false; $('cineUrl').value = ''; $('watchModal').classList.add('hidden'); }
        if (act === 'locked') showToast('Quem abriu o vídeo deixou o controle só para si.', 'info');
        const newQ = st.cur && st.cur.kind === 'youtube' && cine.player && String(st.quality) !== String(cine.q);
        if (newQ && cine.ownQ && String(cine.ownQ) === String(st.quality)) { cine.q = st.quality; cine.ownQ = 0; cine.fitT = performance.now(); }   // eu já troquei na engrenagem
        else if (newQ) { dropCinePlayer(); mountCine(); }   // reabre no mesmo ponto, na qualidade nova
        else if (newVideo || !st.cur) { dropCinePlayer(); mountCine(); } else syncCine(true);
        renderAll();
      }

      function dropCinePlayer() {
        if (cine.player) cine.player.destroy();
        Object.assign(cine, { player: null, curId: '', started: false, blocked: false, last: null, seeking: false, error: '' });
        $('cineHost').replaceChildren();
      }

      function mountCine() {
        const s = cine.st;
        if (!s || !s.cur || cine.closed || cine.player) return;
        cine.curId = s.cur.id; cine.error = ''; cine.mountT = performance.now(); cine.cmd = null; cine.q = s.quality || 'auto';
        const item = s.cur, start = cineExpected(), guard = (fn) => (...a) => { if (cine.curId === item.id) fn(...a); };
        cine.player = (item.kind === 'tiktok' ? tiktokPlayer : youtubePlayer)($('cineHost'), item, start, {
          ready: guard(() => {
            cine.selfUntil = performance.now() + 2500;
            cine.player.audio(cine.volume, cine.muted);
            if (item.kind === 'youtube' && Math.abs(cineExpected() - start) > 0.8 && cineExpected() > 1) cine.player.seek(cineExpected());
            syncCine(true);
            // Navegador que barra o início automático nem sempre avisa
            setTimeout(guard(() => { if (cine.st && cine.st.playing && !cine.started && !cineSuspended() && ![1, 3].includes(cine.player.state())) { cine.blocked = true; renderCine(); } }), 4500);
          }),
          state: guard(onCineState),
          rate: guard((r) => {
            if (performance.now() < cine.selfUntil || !cine.st || r === cine.st.rate) return;
            if (cineCan() && CINE_RATES.includes(r)) cineSend('rate', { rate: r }); else syncCine(true);
          }),
          quality: guard((q) => {
            // Trocou pela engrenagem do player (e não o ajuste automático do YouTube): vale para a sala
            const want = Q_FROM[q], now = performance.now(), room = cine.st.quality, before = cine.lastQ; cine.lastQ = want;
            const hands = document.activeElement === $('cineHost').firstElementChild;   // a pessoa clicou dentro do player por último
            // Queda por internet fraca não pode rebaixar a sala: só aceita baixar se a sala estiver no automático e o vídeo não tiver travado
            const drop = want < (before || want) && (room !== 'auto' || now - (cine.bufT || 0) < 10000);
            if (want && hands && !drop && cine.started && now - cine.mountT > 9000 && now - cine.fitT > 5000 && String(want) !== String(room) && cineCan()) { cine.ownQ = want; cineSend('quality', { quality: want }); }
            renderCineControls();
          }),
          blocked: guard(() => { if (cine.st && cine.st.playing) { cine.blocked = true; renderCine(); } }),
          error: guard((text, canRetry) => {
            // Falha passageira ao baixar: tenta de novo sozinho, até duas vezes
            if (canRetry && (cine.retry = cine.retryId === item.id ? cine.retry + 1 : 1) <= 3) { cine.retryId = item.id; setTimeout(guard(() => { dropCinePlayer(); renderCine(); }), 1200); return; }
            cine.error = text; renderCine();
          })
        });
      }

      // Alguém mexeu dentro do player (e não nos nossos botões)
      function onCineState(code) {
        cine.evT = performance.now();
        if (cine.cmd && cine.cmd.code === code) cine.cmd = null;   // o player obedeceu: daqui em diante, mudança é da pessoa
        if (code === 3) cine.bufT = cine.evT;
        if (code === 1) { const first = !cine.started; cine.started = true; if (first && cine.st && cine.st.cur && cine.st.cur.kind === 'tiktok') syncCine(true); if (cine.error) { cine.error = ''; renderCine(); } if (cine.blocked) { cine.blocked = false; syncCine(true); } }
        if (code === 0) { if (cine.st && cine.st.playing && cine.started) cineSend('ended', { id: cine.curId }); return; }
        renderCineControls();
        const id = cine.curId;
        clearTimeout(cine.stateT);
        cine.stateT = setTimeout(() => {   // espera assentar: arrastar a barra passa por "pausado" no caminho
          const p = cine.player, s = cine.st;
          if (!p || !s || id !== cine.curId || cineSuspended() || cine.blocked || !cine.started || document.hidden) return;
          if (cine.cmd && performance.now() - cine.cmd.at < 2500) return;   // ainda cumprindo o que a sala pediu
          const now = p.state(), t = p.time(), d = p.duration();
          if (now === 2 && s.playing && !(d && t > d - 1)) { if (cineCan()) cineSend('pause', { pos: t }); else syncCine(true); }
          else if (now === 1 && !s.playing) { if (cineCan()) cineSend('play', { pos: t }); else syncCine(true); }
        }, 450);
      }

      // Põe o player no estado da sala
      function syncCine(force) {
        const p = cine.player, s = cine.st;
        if (!p || !p.ready || !s || !s.cur) return;
        const mark = (ms = 700) => { cine.selfUntil = Math.max(cine.selfUntil, performance.now() + ms); cine.last = null; };
        const now = p.state();
        if (cineSuspended()) { if (now === 1 || now === 3) { mark(); p.pause(); } return; }
        if (p.getRate() !== s.rate) { mark(); p.setRate(s.rate); }
        const want = cineExpected(), off = Math.abs(p.time() - want);
        if (!p.live() && (cine.started || s.cur.kind === 'youtube') && off >   // o TikTok pode falhar se pular enquanto ainda carrega
          (force ? 0.9 : CINE_DRIFT) && now !== 3 && (force || performance.now() - cine.lastFix > 6000) && !(p.duration() && want > p.duration())) { cine.lastFix = performance.now(); mark(1200); p.seek(want); }
        if (s.playing && now !== 1 && now !== 3 && !cine.blocked) { mark(); cine.cmd = { code: 1, at: performance.now() }; p.play(); }
        if (!s.playing && (now === 1 || now === 3)) { mark(); cine.cmd = { code: 2, at: performance.now() }; p.pause(); }
      }

      setInterval(() => {
        const p = cine.player, s = cine.st;
        if (!p || !p.ready || !s) return;
        const now = performance.now(), t = p.time(), code = p.state(), l = cine.last;
        const free = now > cine.selfUntil && cine.started && !cine.blocked && !cineSuspended() && !p.live() && (!l || !p.duration() || !l.d || Math.abs(l.d - p.duration()) < 1.5);   // a duração muda durante anúncios
        if (free && l && !document.hidden && now - l.now < 15000 && code !== 3) {
          // Pulo que não fomos nós que fizemos: usaram a barra ou as setas do próprio player.
          // Entre as duas leituras o vídeo só poderia ter ficado parado (carregando) ou andado normalmente.
          const top = l.t + (l.code === 1 || code === 1 ? ((now - l.now) / 1000) * s.rate : 0);
          if (t < l.t - 1.4 || t > top + 1.4) { if (cineCan()) { cine.last = null; cine.selfUntil = now + 800; cineSend('seek', { pos: t }); return; } syncCine(true); }
        }
        if (code !== 3) cine.last = { t, now, code, d: p.duration() };
        if (now > cine.selfUntil && !cine.blocked && code === 1 && now - cine.evT > 1000) syncCine(false);   // recém-mexido: deixa a mudança chegar à sala antes de corrigir
        // Ficou para trás (ex.: a tela do celular apagou): retoma junto com a sala
        else if (s.playing && !cine.blocked && !document.hidden && [2, 5, -1].includes(code) && now - cine.evT > 3000 && now > cine.selfUntil + 1500 && !(p.duration() && cineExpected() > p.duration())) syncCine(true);
        renderCineControls();
      }, 500);

      function renderCine() {
        const s = cine.st, on = Boolean(s && inCall()), show = on && !cine.closed && !gamingNow();
        $('callPanel').classList.toggle('cine-on', show);
        $('cineBox').classList.toggle('hidden', !show);
        $('watchBtn').classList.toggle('active-accent', on); $('watchLbl').textContent = on && cine.closed ? 'Voltar' : 'Assistir';
        $('watchBtn').title = on ? (cine.closed ? 'Voltar a assistir com a sala' : 'Escolher outro vídeo') : 'Assistir a um vídeo juntos';
        if (!on) { if (!inCall() && (cine.player || cine.st)) { cine.st = null; dropCinePlayer(); } return; }
        const sus = cineSuspended();
        if (!sus && !cine.player) mountCine(); else if (sus || cine.wasSus) syncCine(true);
        cine.wasSus = sus;
        if (!show) return;
        const host = s.host === state.net.myId, hostP = state.participants.find((p) => p.id === s.host);
        $('cineTitle').textContent = s.cur ? s.cur.title : 'Escolha um vídeo'; $('cineTitle').title = $('cineTitle').textContent;
        $('cineNote').textContent = s.hostOnly && !host ? `Só ${hostP ? hostP.displayName : 'quem abriu'} controla` : cine.note;
        $('cineLockBtn').classList.toggle('hidden', !host); $('cineLockBtn').classList.toggle('active', s.hostOnly); $('cineLockBtn').setAttribute('aria-pressed', String(s.hostOnly));
        $('cineLockBtn').title = s.hostOnly ? 'Deixar todos controlarem' : 'Só eu controlo';
        $('cineEndBtn').classList.toggle('hidden', !cineCan());
        $('cineQueueBtn').lastChild.textContent = ` Fila (${s.queue.length})`; $('cineQueueBtn').classList.toggle('on', cine.queueOpen); $('cineQueueBtn').setAttribute('aria-expanded', String(cine.queueOpen));
        $('cineQueue').classList.toggle('hidden', !cine.queueOpen);
        $('cineStage').classList.toggle('tall', Boolean(s.cur && s.cur.kind === 'tiktok'));
        $('cineBlocked').classList.toggle('hidden', !cine.blocked || Boolean(cine.error));
        $('cineError').classList.toggle('hidden', !cine.error); $('cineErrorText').textContent = cine.error || '';
        const html = s.queue.map((q) => `<div class="cq ${s.cur && q.id === s.cur.id ? 'on' : ''}"><button type="button" data-cine-jump="${escapeHTML(q.id)}">${q.kind === 'youtube' ? `<img src="https://i.ytimg.com/vi/${escapeHTML(q.vid)}/default.jpg" alt="" loading="lazy" />` : `<i>${icon('playo', 18)}</i>`}<span><span class="cq-t">${escapeHTML(q.title)}</span><small class="truncate">${q.kind === 'youtube' ? 'YouTube' : 'TikTok'}, por ${escapeHTML(q.by)}</small></span></button><button type="button" class="icon-btn" data-cine-del="${escapeHTML(q.id)}" title="Tirar da fila" aria-label="Tirar ${escapeHTML(q.title)} da fila">${icon('x', 15)}</button></div>`).join('') || '<div class="hint">A fila está vazia.</div>';
        if ($('cineQueueList')._html !== html) { $('cineQueueList')._html = html; $('cineQueueList').innerHTML = html; }
        renderCineControls();
      }

      function renderCineControls() {
        const s = cine.st, p = cine.player;
        if (!s || $('cineBox').classList.contains('hidden')) return;
        const can = cineCan(), yt = s.cur && s.cur.kind === 'youtube', d = p ? p.duration() : 0, live = Boolean(p && p.ready && p.live()), t = p && p.ready ? p.time() : cineExpected();
        const setIcon = (id, name, size, label) => { const b = $(id); if (b._i !== name) { b._i = name; b.innerHTML = icon(name, size); } b.title = label; b.setAttribute('aria-label', label); };
        setIcon('cinePlay', s.playing ? 'pause' : 'play', 20, s.playing ? 'Pausar para todos' : 'Tocar para todos');
        setIcon('cineMute', cine.muted || !cine.volume ? 'mute' : 'speaker', 19, cine.muted ? 'Ligar o som do vídeo (só para você)' : 'Tirar o som do vídeo (só para você)');
        ['cinePlay', 'cineRate'].forEach((id) => { $(id).disabled = !can || !s.cur; }); $('cineRate').disabled = !can || !yt || live; $('cineRate').title = yt ? 'Velocidade para todos' : 'O TikTok não permite mudar a velocidade';
        ['cinePrev', 'cineNext'].forEach((id) => { $(id).disabled = !can || s.queue.length < 2; });
        if (document.activeElement !== $('cineRate')) $('cineRate').value = String(s.rate);
        $('cineSeek').disabled = !can || !d || live; $('cineSeek').max = String(Math.max(1, Math.floor(d)));
        if (!cine.seeking) { $('cineSeek').value = String(Math.floor(t)); $('cineTime').textContent = clock(t); }
        $('cineDur').textContent = live ? 'ao vivo' : d ? clock(d) : '--:--';
        $('cineSeek').style.setProperty('--p', `${d ? Math.min(100, (Number($('cineSeek').value) / d) * 100) : 0}%`);
        const Q = { tiny: '144p', small: '240p', medium: '360p', large: '480p', hd720: '720p', hd1080: '1080p', hd1440: '1440p', hd2160: '4K', highres: '4K+' }, q = p && p.ready ? Q[p.quality()] : '';
        const qs = $('cineQuality'), auto = `Auto${q && s.quality === 'auto' ? ` (${q})` : ''}`;
        qs.classList.toggle('hidden', !yt); qs.disabled = !can || live; if (qs.options[0].textContent !== auto) qs.options[0].textContent = auto;
        if (document.activeElement !== qs) qs.value = String(s.quality || 'auto');
        qs.title = `Qualidade para todos${q ? `. Agora: ${q}` : ''}`;
        $('cineComBtn').classList.toggle('hidden', !s.cur || yt);
        $('cineVol').classList.toggle('hidden', !yt);
      }

      function openWatch() {
        if (cine.st && cine.closed) { cine.closed = false; if (state.page !== 'chamada' && isSmall()) setPage('chamada'); mountCine(); renderAll(); return; }
        $('watchError').textContent = ''; $('watchUrl').value = ''; $('watchAdd').classList.toggle('hidden', !cine.st);
        $('watchModal').classList.remove('hidden'); setTimeout(() => $('watchUrl').focus(), 40);
      }
      function cineToggle() {
        const s = cine.st; if (!s || !s.cur) return;
        const pos = cine.player && cine.player.ready && cine.started ? cine.player.time() : cineExpected();
        if (!cineSend(s.playing ? 'pause' : 'play', { pos }) || !cineCan()) return;
        Object.assign(s, { playing: !s.playing, pos }); cine.recv = performance.now();   // responde na hora, sem esperar a volta do servidor
        syncCine(false); renderCineControls();
      }
      const cineSkip = (n) => { const p = cine.player; if (p && p.ready) cineSend('seek', { pos: Math.max(0, Math.min(p.duration() || 1e6, cineExpected() + n)) }); };
      function cineFullscreen() {
        const el = $('cineStage');
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); else showToast('Neste aparelho, gire a tela para ver maior.', 'info');
      }

      function bindCine() {
        $('cineRate').innerHTML = CINE_RATES.map((r) => `<option value="${r}">${String(r).replace('.', ',')}x</option>`).join('');
        try { const v = JSON.parse(localStorage.getItem('diecord_cine') || '{}'); if (Number.isFinite(v.v)) cine.volume = Math.max(0, Math.min(100, v.v)); } catch (err) {}
        $('cineVol').value = String(cine.volume);
        $('watchBtn').addEventListener('click', openWatch);
        const send = (op, raw, err) => { const url = raw.trim(); if (!url) { err('Cole o link de um vídeo.'); return; } if (!cineSend(op, { url })) err('Sem conexão com a sala. Tente de novo em instantes.'); };
        $('watchForm').addEventListener('submit', (e) => { e.preventDefault(); $('watchError').textContent = ''; send('load', $('watchUrl').value, (t) => { $('watchError').textContent = t; }); });
        $('watchAdd').addEventListener('click', () => { $('watchError').textContent = ''; send('add', $('watchUrl').value, (t) => { $('watchError').textContent = t; }); });
        $('cineForm').addEventListener('submit', (e) => { e.preventDefault(); send('add', $('cineUrl').value, (t) => showToast(t, 'warning')); });
        $('cinePlay').addEventListener('click', cineToggle);
        $('cinePrev').addEventListener('click', () => cineSend('prev')); $('cineNext').addEventListener('click', () => cineSend('next'));
        $('cineRate').addEventListener('change', (e) => { cineSend('rate', { rate: Number(e.target.value) }); e.target.blur(); });
        $('cineSeek').addEventListener('input', (e) => { cine.seeking = true; $('cineTime').textContent = clock(e.target.value); renderCineControls(); });
        $('cineSeek').addEventListener('change', (e) => { cineSend('seek', { pos: Number(e.target.value) }); cine.seeking = false; e.target.blur(); });
        const audio = () => { if (cine.player) cine.player.audio(cine.volume, cine.muted); try { localStorage.setItem('diecord_cine', JSON.stringify({ v: cine.volume })); } catch (err) {} renderCineControls(); };
        $('cineMute').addEventListener('click', () => { cine.muted = !cine.muted; if (!cine.muted && !cine.volume) { cine.volume = 50; $('cineVol').value = '50'; } audio(); });
        $('cineVol').addEventListener('input', (e) => { cine.volume = Number(e.target.value); cine.muted = cine.volume === 0; audio(); });
        $('cineQuality').innerHTML = `<option value="auto">Auto</option>${Object.keys(CINE_Q).map((k) => `<option value="${k}">${k}p</option>`).join('')}`;
        $('cineQuality').addEventListener('change', (e) => { cineSend('quality', { quality: e.target.value === 'auto' ? 'auto' : Number(e.target.value) }); e.target.blur(); });
        // Comentários: o TikTok só os mostra na página dele, então ela abre em uma janela ao lado
        $('cineComBtn').addEventListener('click', () => {
          const c = cine.st && cine.st.cur; if (!c) return;
          const url = `https://www.tiktok.com/@${encodeURIComponent(c.who || 'tiktok')}/video/${c.vid}`, w = 520, h = Math.min(900, screen.availHeight || 800);
          if (isSmall()) window.open(url, '_blank', 'noopener');
          else window.open(url, 'diecord_tiktok', `popup,noreferrer,width=${w},height=${h},left=${(screen.availLeft || 0) + (screen.availWidth || 1200) - w},top=${screen.availTop || 0}`);
        });
        new ResizeObserver(() => { if (cine.st && CINE_Q[cine.st.quality]) fitCine(); else cine.fitT = performance.now(); }).observe($('cineStage'));
        $('cineFull').addEventListener('click', cineFullscreen);
        $('cineQueueBtn').addEventListener('click', () => { cine.queueOpen = !cine.queueOpen; renderCine(); });
        $('cineLockBtn').addEventListener('click', () => cineSend('lock', { on: !cine.st.hostOnly }));
        $('cineOtherBtn').addEventListener('click', openWatch);
        $('cineLeaveBtn').addEventListener('click', () => { cine.closed = true; dropCinePlayer(); renderAll(); showToast('Você parou de assistir. A sala continua.', 'info', [{ label: 'Voltar', primary: true, onClick: openWatch }], 5000); });
        $('cineEndBtn').addEventListener('click', () => cineSend('end'));
        $('cineStart').addEventListener('click', () => { cine.blocked = false; cine.selfUntil = performance.now() + 1500; const p = cine.player; if (p) { p.audio(cine.volume, cine.muted); p.seek(cineExpected()); p.play(); } renderCine(); });
        $('cineRetry').addEventListener('click', () => { cine.retry = 0; dropCinePlayer(); renderCine(); });
        $('cineSkipErr').addEventListener('click', () => { if (cine.st && cine.st.queue.length > 1) cineSend('next'); else openWatch(); });
        $('cineQueueList').addEventListener('click', (e) => {
          const j = e.target.closest('[data-cine-jump]'), d = e.target.closest('[data-cine-del]');
          if (d) cineSend('remove', { id: d.dataset.cineDel }); else if (j) cineSend('jump', { id: j.dataset.cineJump });
        });
        $('cineClear').addEventListener('click', () => cineSend('clear'));
      }
      // Atalhos do vídeo; o M continua sendo do microfone
      function cineKey(e, k) {
        if (!cine.st || cine.closed || state.page !== 'chamada' || gamingNow()) return false;
        if (document.activeElement && document.activeElement.tagName === 'BUTTON' && (k === ' ')) return false;
        const act = { ' ': cineToggle, k: cineToggle, arrowleft: () => cineSkip(-5), arrowright: () => cineSkip(5), j: () => cineSkip(-10), l: () => cineSkip(10), f: cineFullscreen }[k];
        if (!act) return false;
        e.preventDefault(); act(); return true;
      }

      /* ===== Qualidade da conexão (getStats) ===== */
      const QUALITY_LABEL = { good: 'Conexão boa', medium: 'Conexão instável', bad: 'Conexão ruim', connecting: 'Conectando…' };
      function qualityHTML(p) {
        const q = p.quality || 'connecting';
        const extra = p.rttMs != null ? `, ${p.rttMs} ms${p.lossPct ? `, ${p.lossPct}% de perda` : ''}` : '';
        return `<span class="q-ind" data-q-for="${escapeHTML(p.id)}" data-q="${q}" title="${QUALITY_LABEL[q]}${extra}" aria-label="${QUALITY_LABEL[q]}"><i></i><i></i><i></i></span>`;
      }

      let badStreak = 0, lastBadToast = 0;
      async function updateConnectionQuality() {
        const peers = state.participants.filter((p) => p.pc);
        for (const p of peers) {
          const pc = p.pc;
          let q = 'connecting';
          if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') q = 'bad';
          else if (pc.connectionState === 'connected') {
            try {
              const stats = await pc.getStats();
              let rtt = null, lost = 0, recv = 0, pairId = null;
              stats.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) pairId = r.selectedCandidatePairId; });
              stats.forEach((r) => {
                if (r.type === 'candidate-pair' && (r.id === pairId || (!pairId && r.nominated && r.state === 'succeeded')) && r.currentRoundTripTime != null) rtt = r.currentRoundTripTime;
                if (r.type === 'inbound-rtp') { lost += r.packetsLost || 0; recv += r.packetsReceived || 0; }
              });
              const dLost = Math.max(0, lost - (p._lost || 0));
              const dRecv = Math.max(0, recv - (p._recv || 0));
              p._lost = lost; p._recv = recv;
              const loss = dLost + dRecv > 0 ? (dLost / (dLost + dRecv)) * 100 : 0;
              p.rttMs = rtt != null ? Math.round(rtt * 1000) : null;
              p.lossPct = Math.round(loss);
              const r = rtt != null ? rtt : 0;
              q = r < 0.25 && loss < 3 ? 'good' : (r < 0.6 && loss < 10 ? 'medium' : 'bad');
            } catch (err) { q = p.quality || 'connecting'; }
          }
          p.quality = q;
          document.querySelectorAll(`.q-ind[data-q-for="${CSS.escape(p.id)}"]`).forEach((el) => {
            el.dataset.q = q;
            const extra = p.rttMs != null ? `, ${p.rttMs} ms${p.lossPct ? `, ${p.lossPct}% de perda` : ''}` : '';
            el.title = `${QUALITY_LABEL[q]}${extra}`;
          });
        }
        // Se a conexão com TODOS estiver ruim, o problema provavelmente é a sua internet
        const connected = peers.filter((p) => p.quality && p.quality !== 'connecting');
        if (connected.length && connected.every((p) => p.quality === 'bad')) badStreak += 1; else badStreak = 0;
        if (peers.length && state.rightPanelOpen && state.rightTab === 'tech') renderTech();
        if (badStreak >= 3 && Date.now() - lastBadToast > 60000) {
          lastBadToast = Date.now();
          showToast('Sua conexão parece instável. Tente se aproximar do Wi-Fi ou desligar a câmera.', 'warning', [], 6000);
        }
      }

      /* Rendering */
      function renderAll() {
        renderSidebar();
        renderTopBar();
        renderStage();
        renderDock();
        renderPeople();
        renderChat();
        renderSoundboard();
        renderTech();
        updateRecUI();
        renderMixerPopover();
        renderHub();
        renderCine();
        netSyncMedia();
      }

      const isSmall = () => window.innerWidth <= 900;
      const inCall = () => Boolean(state.net.room);
      const gamingNow = () => state.gaming && inCall();

      function setPage(page) {
        state.page = page;
        closePopovers(); closeMobileSidebar();
        if (page === 'inicio') hub.cur.unread[hub.ch] = 0;
        renderAll();
        if (page === 'inicio') { const f = $('feed'); f.scrollTop = f.scrollHeight; }
      }

      function applyLayout() {
        const sh = $('appShell');
        sh.dataset.page = state.page; sh.dataset.call = inCall() ? 'on' : 'off';
        document.body.classList.toggle('gaming', state.gaming);
        document.querySelectorAll('#nav [data-nav]').forEach((b) => {
          const on = b.dataset.nav === state.page;
          b.classList.toggle('active', on);
          if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
        });
        $('navLive').classList.toggle('hidden', !inCall());
        const big = state.page === 'chamada';
        $('expandCallBtn').innerHTML = icon(big ? 'shrink' : 'expand', 19);
        $('expandCallBtn').title = big ? 'Reduzir chamada' : 'Ampliar chamada'; $('expandCallBtn').setAttribute('aria-label', $('expandCallBtn').title);
        $('callMini').classList.toggle('hidden', !inCall());
        const n = state.participants.length + 1;
        $('callMiniText').textContent = `${getActiveRoom().name}, ${n === 1 ? 'só você' : `${n} pessoas`}`;
        $('gamingBtn').classList.toggle('on', state.gaming); $('gamingBtn').setAttribute('aria-pressed', String(state.gaming));
        $('chanGamingLbl').textContent = state.gaming ? 'Desligar Modo Gaming' : 'Ligar Modo Gaming';
      }

      function setGaming(on) {
        state.gaming = on;
        try { localStorage.setItem(GAMING_KEY, on ? '1' : ''); } catch (err) {}
        // Sem vídeo na tela não há por que decodificar
        videoEls.forEach((v) => { if (gamingNow()) v.pause(); });
        closePopovers(); renderAll();
        if (on) showToast(inCall() ? 'Modo Gaming ligado.' : 'Modo Gaming ligado. A tela fica compacta quando você entrar em uma sala.', 'success');
      }

      /* ===== Servidor aberto ===== */
      const HASH_OK = /^[a-f0-9]{20}$/, FILE_OK = /^[a-f0-9]{32}$/;
      const srvURL = (path) => { const b = getServerBase(); return b ? new URL(path, b).href : ''; };
      const person = (u) => ({ initials: getInitials(u.name), avatarColor: COLOR_OK.test(u.color || '') ? u.color : '#8e929b', avatarUrl: HASH_OK.test(u.av || '') ? srvURL(`/avatar/${u.av}`) : '' });
      // Selo do administrador. A cor do texto se ajusta para continuar legível
      function patchHTML(p = hub.patch, short = false) {   // short: onde o espaço é curto, só o símbolo
        if (!p || (!p.text && !p.icon)) return '';
        const hex = COLOR_OK.test(p.color) ? p.color : '#ff2a3c';
        const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        return `<b class="patch ${['contorno', 'neon'].includes(p.style) ? p.style : ''}" style="--pc:${hex};--pi:${lum > 0.3 ? '#0a0a0d' : '#fff'};--pt:${lum < 0.22 ? `color-mix(in srgb, ${hex} 55%, #fff)` : hex}" title="${escapeHTML(p.text || 'Administrador')}, administrador">${PATCH_ICONS.includes(p.icon) ? `<i>${p.icon}</i>` : ''}${short && p.icon ? '' : escapeHTML(p.text || '')}</b>`;
      }
      const admPatch = (x) => (x && x.adm ? patchHTML() : '');
      const mentionsMe = (t) => String(t || '').toLowerCase().includes(`@${state.local.displayName.split(' ')[0].toLowerCase()}`);

      function whenLabel(ts) {
        const d = new Date(ts), hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 864e5);
        return days === 0 ? `Hoje às ${hm}` : days === 1 ? `Ontem às ${hm}` : `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hm}`;
      }

      function fileHTML(f) {
        if (!f || !FILE_OK.test(f.id || '')) return '';
        const url = escapeHTML(srvURL(`/file/${f.id}`)), name = escapeHTML(f.name);
        return `${f.image ? `<a href="${url}" target="_blank" rel="noopener"><img class="file-img" src="${url}" alt="${name}" loading="lazy" /></a>` : ''}<a class="file-card" href="${url}?dl" download="${name}" title="Baixar ${name}">${icon(f.image ? 'img' : 'file', 34)}<span><span class="truncate" style="display:block">${name}</span><small>${formatBytes(Number(f.size) || 0)}</small></span>${icon('down', 22)}</a>`;
      }

      function renderHub(forceBottom = false) {
        applyLayout();
        const cur = hub.cur, online = state.net.status === 'online' && hub.ready, spaces = Array.from(hub.spaces.values());
        const onN = (sp) => sp.users.filter((u) => u.on).length;
        const people = (sp) => `${onN(sp)} online • ${sp.users.length} ${sp.users.length === 1 ? 'pessoa' : 'pessoas'}`;
        $('srvName').textContent = cur.name || 'Diecord';
        $('srvCount').textContent = !online ? 'Conectando…' : !cur.id ? 'Nenhum servidor' : people(cur);
        const set = (id, html) => { if ($(id)._html !== html) { $(id)._html = html; $(id).innerHTML = html; return true; } return false; };
        const emblem = (sp) => (!sp.id ? icon('logo', 26) : `<b style="--c:${COLOR_OK.test(sp.color) ? sp.color : '#8e929b'}">${escapeHTML(getInitials(sp.name))}</b>`);
        set('srvIco', emblem(cur));
        document.querySelectorAll('.admin-only').forEach((el) => el.classList.toggle('hidden', !hub.admin));
        $('logoutLabel').firstChild.textContent = hub.admin ? 'Você é o administrador' : `Servidor ${cur.name}`;
        ['bellBtn', 'pinsBtn', 'membersBtn', 'chanBtn'].forEach((id) => $(id).classList.toggle('hidden', online && !cur.id));
        $('feedForm').classList.toggle('hidden', online && !cur.id);

        set('textChannels', cur.text.map((c) => {
          const un = cur.unread[c.id], on = c.id === cur.ch;
          return `<button type="button" class="chan ${on ? 'active' : ''} ${un ? 'unread' : ''}" data-ch="${escapeHTML(c.id)}" ${on ? 'aria-current="true"' : ''}>${icon('hash', 19)}<span class="truncate">${escapeHTML(c.name)}</span>${un ? `<b class="count">${un > 99 ? '99+' : un}</b>` : on ? `<i class="go">${icon('right', 14)}</i>` : ''}</button>`;
        }).join(''));
        const who = (code, sp = cur) => sp.who[code] || [];
        const voiceRow = (r) => `<div class="voice-row"><button type="button" class="chan ${inCall() && state.activeRoomId === r.id ? 'active' : ''}" data-room="${escapeHTML(r.id)}">${r.icon ? `<i class="room-ico">${r.icon}</i>` : icon('speaker', 18)}<span class="truncate">${escapeHTML(r.name)}</span>${r.limit ? `<small class="room-n tabular-nums" title="Limite de ${r.limit} pessoas">${who(r.code).length}/${r.limit}</small>` : ''}</button>${hub.admin ? `<button type="button" class="room-edit" data-edit-voice="${escapeHTML(r.code)}" title="Ajustar sala" aria-label="Ajustar ${escapeHTML(r.name)}">${icon('gear', 15)}</button>` : ''}${who(r.code).length ? `<div class="chan-who">${who(r.code).map((u) => `<div class="w">${avatarHTML(person(u), 'xs')}<span class="truncate">${escapeHTML(u.name)}</span>${u.adm ? patchHTML(hub.patch, true) : ''}${u.screen ? icon('screen', 13) : ''}${u.mic ? '' : icon('micoff', 13)}</div>`).join('')}</div>` : ''}</div>`;
        set('voiceChannelsList', voiceRooms(cur).map(voiceRow).join(''));
        $('chanVoice').classList.toggle('hidden', !cur.voice.length && !hub.admin); $('addVoiceBtn').classList.toggle('hidden', !hub.admin || !cur.id);
        set('patchPreview', `${avatarHTML(state.local, 'sm')}<strong class="truncate">${escapeHTML(state.local.displayName)}</strong>${patchHTML() || '<small>sem patch</small>'}`);

        // Troca de servidor: menu do topo e página Servidores
        set('srvList', spaces.map((sp) => `<button type="button" data-open-space="${escapeHTML(sp.id)}" class="${sp.id === hub.sp ? 'on' : ''}"><span class="srv-ico s">${emblem(sp)}</span><span class="truncate">${escapeHTML(sp.name)}</span>${unreadOf(sp) ? `<b class="count">${unreadOf(sp)}</b>` : ''}</button>`).join(''));
        ['srvInviteBtn', 'srvCfgBtn'].forEach((id) => $(id).classList.toggle('hidden', !cur.id)); $('srvCfgBtn').lastChild.textContent = cur.mine ? 'Ajustar servidor' : 'Sobre o servidor';
        $('srvList').classList.toggle('hidden', !hub.admin);
        set('spacesList', (online ? '' : '<div class="hint">Conectando ao servidor…</div>') + spaces.map((sp) => `<div class="nav-row"><button type="button" class="space-card ${sp.id === hub.sp ? 'active' : ''}" data-open-space="${escapeHTML(sp.id)}"><span class="srv-ico">${emblem(sp)}</span><span><strong class="truncate">${escapeHTML(sp.name)}</strong><small class="truncate">${people(sp)}</small></span>${unreadOf(sp) ? `<b class="count">${unreadOf(sp)}</b>` : !sp.locked ? '<i title="Sem senha, ninguém entra">sem senha</i>' : ''}</button><button type="button" class="nav-remove" data-space-cfg="${escapeHTML(sp.id)}" title="${sp.mine ? 'Ajustar' : 'Detalhes'}" aria-label="${sp.mine ? 'Ajustar' : 'Detalhes de'} ${escapeHTML(sp.name)}">${icon('gear', 18)}</button></div>`).join('') + (online && !spaces.length ? '<div class="hint">Nenhum servidor ainda. Crie o primeiro para liberar a entrada do pessoal.</div>' : ''));
        $('histNote').textContent = !online ? '' : hub.permanent ? 'As mensagens ficam guardadas no banco de dados do Diecord.' : 'Atenção: por enquanto, servidores e mensagens somem quando o servidor do Diecord reinicia.';
        const card = (r, sub) => `<button type="button" class="room-card ${inCall() && state.activeRoomId === r.id ? 'active' : ''}" data-room="${escapeHTML(r.id)}">${r.icon ? `<i class="room-ico">${r.icon}</i>` : icon('speaker', 21)}<span><span class="truncate" style="display:block">${escapeHTML(r.name)}</span><small class="truncate">${escapeHTML(sub)}</small></span></button>`;
        set('openRoomsList', spaces.flatMap((sp) => voiceRooms(sp).map((r) => card(r, `${hub.admin && spaces.length > 1 ? `${sp.name}: ` : ''}${who(r.code, sp).length ? who(r.code, sp).map((u) => u.name).join(', ') : 'ninguém agora'}`))).join('') || '<div class="hint">Nenhuma sala de áudio disponível.</div>');
        const meets = myMeets();
        $('meetCountLabel').textContent = meets.length ? String(meets.length) : '';
        set('meetRoomsList', meets.length
          ? meets.map((r) => `<div class="nav-row">${card(r, r.code)}<button type="button" class="nav-remove" data-forget="${escapeHTML(r.id)}" title="Tirar da lista" aria-label="Tirar ${escapeHTML(r.name)} da lista">${icon('x', 15)}</button></div>`).join('')
          : '<div class="hint">As salas que você criar ou visitar aparecem aqui.</div>');

        const total = spaces.reduce((n, sp) => n + unreadOf(sp), 0);
        $('navUnread').textContent = total > 99 ? '99+' : String(total); $('navUnread').classList.toggle('hidden', !total);
        const base = inCall() && state.profileConfirmed ? `${getActiveRoom().name} | Diecord` : 'Diecord';
        document.title = total + state.unread ? `(${total + state.unread}) ${base}` : base;

        renderFeed(forceBottom);
        const pins = hub.list.filter((m) => m.pin);
        $('pinsTitle').textContent = `Fixadas em #${chName()}`;
        $('pinsBtn').classList.toggle('active', pins.length > 0);
        set('pinsList', pins.length ? pins.map((m) => `<div class="pin-row"><strong>${escapeHTML(m.name)}</strong> <small>${whenLabel(m.ts)}</small><p>${m.text ? formatChatText(m.text) : ''}${m.file ? ` ${escapeHTML(m.file.name)}` : ''}</p><div><button type="button" class="mini-action-btn" data-goto="${escapeHTML(m.id)}">Ver no canal</button><button type="button" class="mini-action-btn" data-unpin="${escapeHTML(m.id)}">Soltar</button></div></div>`).join('') : '<div class="hint">Nada fixado neste canal. Passe o mouse em uma mensagem, ou toque nela, e use o alfinete.</div>');
        $('membersCount').textContent = String(onN(cur));
        const where = (u) => { const v = cur.voice.find((c) => who(c.code).some((x) => x.uid && x.uid === u.uid)); return v ? `Na sala ${v.name}` : u.on ? 'Online' : 'Fora'; };
        set('membersList', cur.users.length ? cur.users.map((u) => `<div class="mini-row ${u.on ? '' : 'away'}"><div class="av-wrap">${avatarHTML(person(u))}</div><span><span class="truncate" style="display:block">${escapeHTML(u.name)}${u.uid === hub.uid ? ' (você)' : ''} ${admPatch(u)}</span><small class="truncate">${u.adm ? 'Administrador, ' : ''}${escapeHTML(u.adm ? where(u).toLowerCase() : where(u))}</small></span></div>`).join('') : '<div class="hint">Conectando ao servidor…</div>');
        $('notifMode').querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('active', b.dataset.mode === hub.notif.mode));
        [['notifSoundBtn', hub.notif.sound], ['notifPushBtn', hub.notif.push]].forEach(([id, on]) => { $(id).classList.toggle('on', on); $(id).setAttribute('aria-pressed', String(on)); });
        $('bellBtn').innerHTML = icon(hub.notif.mode === 'none' ? 'belloff' : 'bell', 21);
      }

      function renderFeed(forceBottom) {
        const box = $('feed'), list = hub.list, chKey = `${hub.sp}/${hub.ch}`;
        const near = forceBottom || box._ch !== chKey || box.scrollHeight - box.scrollTop - box.clientHeight < 90;
        let prev = null;
        const html = list.map((m, i) => {
          const mine = m.uid === hub.uid, cont = prev && prev.uid === m.uid && prev.name === m.name && m.ts - prev.ts < 3e5 && !m.pin;
          prev = m;
          const id = escapeHTML(m.id);
          const acts = `<div class="msg-acts"><button type="button" data-pin-msg="${id}" title="${m.pin ? 'Soltar' : 'Fixar'}" aria-label="${m.pin ? 'Soltar' : 'Fixar'} mensagem">${icon('pin', 16)}</button>${m.text ? `<button type="button" data-copy-msg="${id}" title="Copiar" aria-label="Copiar texto">${icon('copy', 16)}</button>` : ''}${mine || hub.cur.mine ? `<button type="button" data-del-msg="${id}" title="Apagar" aria-label="Apagar mensagem">${icon('trash', 16)}</button>` : ''}</div>`;
          const body = (m.text ? formatChatText(m.text) : '') + fileHTML(m.file);
          const cls = `msg ${cont ? 'cont' : ''} ${i === 0 ? 'first' : ''} ${!mine && mentionsMe(m.text) ? 'mention' : ''}`;
          return cont
            ? `<div class="${cls}" data-msg="${id}" tabindex="-1"><div class="msg-body">${body}</div>${acts}</div>`
            : `<div class="${cls}" data-msg="${id}" tabindex="-1">${avatarHTML(person(m), 'md')}<div class="msg-body"><div class="msg-head ${mine ? 'me' : ''}"><strong>${escapeHTML(m.name)}</strong>${admPatch(m)}<time>${whenLabel(m.ts)}</time>${m.pin ? icon('pin', 13) : ''}</div>${body}</div>${acts}</div>`;
        }).join('') || (hub.ready && !hub.cur.id
          ? '<div class="empty"><strong>Nenhum servidor ainda</strong>Crie o primeiro e passe o nome e a senha para o pessoal.<div class="empty-acts"><button type="button" class="btn-primary" data-new-space>Criar servidor</button></div></div>'
          : hub.ready && !hub.cur.loaded ? '<div class="empty">Carregando mensagens…</div>'
          : hub.ready
          ? `<div class="empty"><strong>Comece a conversa em #${escapeHTML(chName())}</strong>${hub.permanent ? 'As mensagens ficam guardadas.' : 'As mensagens ficam aqui enquanto o servidor estiver ligado.'}</div>`
          : '<div class="empty"><strong>Conectando ao servidor…</strong>Se ele estava parado, pode levar até 1 minuto.</div>');
        if (box._html !== html) { box._html = html; box.innerHTML = html; }
        box._ch = chKey;
        if (near) box.scrollTop = box.scrollHeight;
      }

      const chName = () => (hub.cur.text.find((t) => t.id === hub.ch) || { name: '' }).name;
      function selectChannel(ch) {
        const cur = hub.cur; if (!cur.msgs[ch]) return;
        cur.drafts[cur.ch] = $('feedInput').value;
        cur.ch = ch; cur.unread[ch] = 0;
        $('feedInput').value = cur.drafts[ch] || ''; composers.hub.fit();
        renderHub(true);
      }

      /* ===== Servidores próprios ===== */
      function openSpace(id) {
        const next = hub.spaces.get(id); if (!next) return;
        if (hub.cur.id) hub.cur.drafts[hub.ch] = $('feedInput').value;
        hub.sp = id;
        try { localStorage.setItem(LASTSP_KEY, id); } catch (err) {}
        $('feedInput').value = next.drafts[next.ch] || ''; composers.hub.fit();
        if (!next.loaded) netSend({ type: 'open', sp: id });
        setPage('inicio');
      }
      const inviteLink = (sp) => `${location.origin}${location.pathname}?servidor=${encodeURIComponent(sp.name)}`;
      function copyInvite(sp) {
        safeCopyText(inviteLink(sp)).then((ok) => showToast(ok ? 'Link copiado. Mande a senha separada.' : 'Não deu para copiar o link.', ok ? 'success' : 'warning'));
      }
      function onSpaceError(m) {
        const text = String(m.message || '');
        if (!$('voiceModal').classList.contains('hidden')) $('voiceError').textContent = text;
        else if (m.op === 'sp-create') $('spaceNewError').textContent = text;
        else if (!$('spaceModal').classList.contains('hidden')) { $('spaceError').textContent = text; renderSpaceSettings(true); }
        else showToast(text, 'warning');
      }
      /* Salas de áudio do servidor (só o administrador) */
      const pick = (box, list, sel, none) => { $(box).innerHTML = `<button type="button" data-ico="" class="${sel ? '' : 'on'}" aria-pressed="${!sel}">${none}</button>` + list.map((x) => `<button type="button" data-ico="${x}" class="${x === sel ? 'on' : ''}" aria-pressed="${x === sel}" aria-label="${x}">${x}</button>`).join(''); };
      function openVoiceEditor(code) {
        const sp = [...hub.spaces.values()].find((x) => (code ? x.voice.some((v) => v.code === code) : x.id === (!$('spaceModal').classList.contains('hidden') ? state.editSpace : hub.sp)));
        if (!sp || !hub.admin) return;
        const v = code ? sp.voice.find((x) => x.code === code) : { name: '', icon: '', limit: 0 };
        state.editVoice = code || ''; state.voiceSpace = sp.id; state.voiceIcon = v.icon || '';
        $('voiceTitle').textContent = code ? 'Ajustar sala de áudio' : 'Nova sala de áudio'; $('voiceSub').textContent = `No servidor ${sp.name}`;
        $('voiceName').value = v.name; $('voiceLimit').value = String(v.limit || 0); $('voiceError').textContent = '';
        pick('voiceIcons', ROOM_ICONS, state.voiceIcon, icon('speaker', 19));
        $('voiceSubmit').textContent = code ? 'Salvar' : 'Criar sala';
        $('voiceDel').classList.toggle('hidden', !code || sp.voice.length < 2); $('voiceDel')._sure = false; $('voiceDel').textContent = 'Apagar sala';
        $('voiceModal').classList.remove('hidden'); setTimeout(() => $('voiceName').focus(), 40);
      }

      /* Selo do administrador */
      const PATCH_COLORS = ['#ff2a3c', '#f5b544', '#4ade80', '#6cb2ff', '#b79bff', '#ff8fbd', '#e9e9ee'];
      function openPatch() {
        if (!hub.admin) return;
        state.patch = { ...hub.patch }; $('patchText').value = state.patch.text; $('patchColor').value = state.patch.color;
        paintPatch(); $('patchModal').classList.remove('hidden'); setTimeout(() => $('patchText').focus(), 40);
      }
      function paintPatch() {
        const p = state.patch;
        $('patchLive').innerHTML = `${avatarHTML(state.local, 'md')}<div class="msg-body"><div class="msg-head me"><strong>${escapeHTML(state.local.displayName)}</strong>${patchHTML(p)}<time>agora</time></div>É assim que os outros vão ver.</div>`;
        pick('patchIcons', PATCH_ICONS, p.icon, 'Sem');
        $('patchColors').innerHTML = PATCH_COLORS.map((c) => `<button type="button" class="swatch ${c === p.color ? 'selected' : ''}" data-pc="${c}" style="background:${c}" aria-label="Cor ${c}"></button>`).join('');
        $('patchStyle').querySelectorAll('[data-ps]').forEach((b) => b.classList.toggle('active', b.dataset.ps === p.style));
      }

      function openSpaceSettings(id) {
        if (!hub.spaces.has(id)) return;
        state.editSpace = id; $('spaceError').textContent = ''; $('spacePassInput').value = '';
        $('spaceModal').classList.remove('hidden'); renderSpaceSettings(true);
      }
      function renderSpaceSettings(force) {
        const sp = hub.spaces.get(state.editSpace);
        if (!sp || $('spaceModal').classList.contains('hidden')) return;
        $('spaceTitle').textContent = sp.name;
        $('spaceInviteText').value = inviteLink(sp);
        document.querySelectorAll('.owner-only').forEach((el) => el.classList.toggle('hidden', !sp.mine));
        if (force || document.activeElement !== $('spaceNameInput')) $('spaceNameInput').value = sp.name;
        $('spacePassState').textContent = sp.locked ? 'Ao trocar, todos saem na hora e entram com a senha nova.' : 'Sem senha: ninguém consegue entrar. Defina uma.';
        const rows = (kind, list, key) => list.map((c) => `<div class="ch-edit"><span>${icon(kind === 'voice' ? 'speaker' : 'hash', 17)}</span><input class="text-input" data-ren="${kind}" data-id="${escapeHTML(c[key])}" value="${escapeHTML(c.name)}" maxlength="24" aria-label="Nome do canal" ${sp.mine ? '' : 'readonly'} />${sp.mine && list.length > 1 ? `<button type="button" class="icon-btn" data-del-ch="${kind}" data-id="${escapeHTML(c[key])}" title="Apagar canal" aria-label="Apagar ${escapeHTML(c.name)}">${icon('trash', 17)}</button>` : ''}</div>`).join('');
        [['spaceText', rows('text', sp.text, 'id')], ['spaceVoice', voiceRooms(sp).map((r) => `<div class="ch-edit"><span>${r.icon ? `<i class="room-ico">${r.icon}</i>` : icon('speaker', 17)}</span><div class="ch-name"><span class="truncate">${escapeHTML(r.name)}</span>${r.limit ? `<small>até ${r.limit}</small>` : ''}</div>${sp.mine ? `<button type="button" class="icon-btn" data-edit-voice="${escapeHTML(r.code)}" title="Ajustar sala" aria-label="Ajustar ${escapeHTML(r.name)}">${icon('edit', 17)}</button>` : ''}</div>`).join('')]].forEach(([id, html]) => { if (force || $(id)._html !== html) { $(id)._html = html; $(id).innerHTML = html; } });
        const people = sp.users.map((u) => `<div class="mini-row ${u.on ? '' : 'away'}">${avatarHTML(person(u))}<span class="truncate">${escapeHTML(u.name)}${u.uid === hub.uid ? ' (você)' : ''}</span>${admPatch(u)}${sp.mine && !u.adm ? `<button type="button" class="mini-action-btn" data-kick="${escapeHTML(u.uid)}">Remover</button>` : ''}</div>`).join('');
        if (force || $('spacePeople')._html !== people) { $('spacePeople')._html = people; $('spacePeople').innerHTML = people; }
        $('spaceDangerBtn').classList.toggle('hidden', !sp.mine); $('spaceDangerBtn').textContent = 'Apagar servidor'; $('spaceDangerBtn')._sure = false;
      }

      /* Avisos de mensagem nova */
      function saveNotif() { try { localStorage.setItem(NOTIF_KEY, JSON.stringify(hub.notif)); } catch (err) {} renderHub(); }
      function notify(title, body, watching, isMention, ch) {
        const n = hub.notif;
        if (watching || n.mode === 'none' || (n.mode === 'mention' && !isMention)) return;
        const g = state.audioGraph.ctx;
        if (n.sound && !state.local.deafened && g && g.state === 'running' && Date.now() - (notify.last || 0) > 1500) {
          notify.last = Date.now();
          const gain = g.createGain(); gain.gain.value = 0.3; gain.connect(state.audioGraph.outputBusGain);
          playSynthConfig({ wave: 'sine', freq: 740, dur: 0.18, pulses: 2 }, gain, 1);
        }
        if (n.push && document.hidden && 'Notification' in window && Notification.permission === 'granted') {
          const opt = { body: String(body).slice(0, 140), icon: 'icon-192.png', tag: ch ? `ch-${ch}` : 'sala' };
          (navigator.serviceWorker ? navigator.serviceWorker.getRegistration() : Promise.resolve(null))
            .then((r) => { if (r) return r.showNotification(title, opt); const x = new Notification(title, opt); x.onclick = () => { window.focus(); x.close(); }; return null; }).catch(() => {});
        }
      }

      /* Campo de mensagem com anexo: usado no canal e no chat da sala */
      function setupComposer(name, ids, send) {
        const c = { file: null, busy: false }, input = $(ids.input), chip = $(ids.chip); composers[name] = c;
        const fit = () => { input.style.height = 'auto'; input.style.height = `${Math.max(42, Math.min(120, input.scrollHeight))}px`; };
        const paint = () => {
          chip.classList.toggle('hidden', !c.file);
          if (c.file) chip.innerHTML = `${icon('clip', 17)}<span class="truncate">${escapeHTML(c.file.name)} <span class="hint">${c.busy ? 'Enviando…' : formatBytes(c.file.size)}</span></span><button type="button" class="icon-btn" aria-label="Tirar anexo" ${c.busy ? 'disabled' : ''}>${icon('x', 16)}</button>`;
        };
        c.attach = (f) => {
          if (!f || c.busy) return;
          if (f.size > MAX_FILE_BYTES) { showToast('O arquivo passa de 5 MB. Escolha um menor.', 'warning'); return; }
          if (!f.size) { showToast('Esse arquivo está vazio.', 'warning'); return; }
          c.file = f; paint(); input.focus();
        };
        c.pick = () => $(ids.file).click(); c.fit = fit;
        $(ids.file).addEventListener('change', (e) => { c.attach(e.target.files[0]); e.target.value = ''; });
        chip.addEventListener('click', (e) => { if (e.target.closest('button')) { c.file = null; paint(); } });
        input.addEventListener('input', fit);
        input.addEventListener('paste', (e) => { const f = e.clipboardData && e.clipboardData.files[0]; if (f) { e.preventDefault(); c.attach(f); } });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $(ids.form).requestSubmit(); }
        });
        $(ids.form).addEventListener('submit', async (e) => {
          e.preventDefault();
          const text = input.value.trim(); if ((!text && !c.file) || c.busy) return;
          let file = null;
          if (c.file) {
            c.busy = true; paint();
            try { file = await uploadFile(c.file); }
            catch (err) { showToast(err.message || 'Não foi possível enviar o arquivo.', 'error'); return; }
            finally { c.busy = false; paint(); }
          }
          // Sem conexão a mensagem não sai: avisa e guarda o texto
          if (!send(text, file)) { showToast('Sem conexão. Sua mensagem não foi enviada.', 'error'); return; }
          input.value = ''; c.file = null; paint(); fit();
        });
      }

      async function uploadFile(f) {
        if (!hub.token) throw new Error('Sem conexão com o servidor. Tente de novo em instantes.');
        let r, j;
        try {
          r = await fetch(srvURL('/upload'), { method: 'POST', headers: { 'x-upload-token': hub.token, 'x-file-name': encodeURIComponent(f.name.slice(0, 80)) }, body: f });
          j = await r.json();
        } catch (err) { throw new Error('O envio do arquivo falhou. Tente de novo.'); }
        if (!r.ok) throw new Error(j.error || 'O envio do arquivo falhou.');
        return j;
      }

      function shareFromAnywhere() {
        if (!inCall()) { setPage('salas'); showToast('Entre em uma sala para compartilhar a tela.', 'info'); return; }
        if (!canShareScreen()) { showToast('Este aparelho não permite compartilhar a tela pelo navegador.', 'warning'); return; }
        if (!state.screen.active) startRealScreen();
      }

      function renderSidebar() {
        paintAvatar($('sidebarAvatar'), state.local);
        $('sidebarUserName').textContent = state.local.displayName;
        const st = state.net.status;
        $('meDot').className = `dot ${st === 'online' ? 'on' : st === 'connecting' ? 'wait' : ''}`;
        $('sidebarStatusText').textContent = st === 'connecting' ? 'Conectando…' : st !== 'online' ? 'Sem conexão' : !inCall() ? 'Online' : state.local.deafened ? 'Sem ouvir a sala' : state.local.micMuted ? 'Mudo na sala' : 'Em chamada';
      }

      function renderNetPill() {
        // Só aparece quando há algo a dizer: conectado é o normal
        const st = state.net.status, pill = $('netPill');
        pill.className = `emblem net-pill ${st === 'connecting' ? 'emblem-deafened' : 'emblem-muted'}`;
        pill.classList.toggle('hidden', st === 'online' || !state.net.room);
        pill.textContent = st === 'connecting' ? 'Conectando…' : 'Sem conexão';
        $('callDot').className = `dot ${st === 'online' ? 'on' : 'wait'}`;
      }

      function renderTopBar() {
        renderNetPill();
        const room = getActiveRoom();
        $('activeRoomTitle').textContent = room.name;
        $('activeRoomCode').textContent = room.code;
        const n = state.participants.length + 1;
        $('participantCountPill').textContent = n === 1 ? 'Só você' : `${n} pessoas`;
        $('callCount').textContent = String(n);
        $('rejoinBtn').textContent = state.activeView === 'ended' ? 'Voltar à sala' : `Entrar em ${room.name}`;
        ['people', 'chat', 'tech'].forEach((t) => $(`top${t[0].toUpperCase()}${t.slice(1)}Btn`).classList.toggle('active', state.rightPanelOpen && state.rightTab === t));
      }

      function buildTileHTML(p, isLocal) {
        const id = isLocal ? 'local' : escapeHTML(p.id);
        const pref = !isLocal ? getMixerPref(p.id) : null;
        const isSolo = !isLocal && state.mixer.soloId === p.id;
        const isPinned = state.pinnedId === (isLocal ? 'local' : p.id);
        const stream = isLocal ? state.streams.video : p.camStream;
        const media = p.camOn && stream && !gamingNow()
          ? `<div data-vslot="cam:${id}" data-sid="${escapeHTML(stream.id)}"></div>`
          : faceHTML(p);
        const micOn = isLocal ? (!state.local.micMuted && !state.local.deafened) : p.micOn;
        const badges = [
          p.handRaised ? '<span class="emblem emblem-deafened">✋ Mão levantada</span>' : '',
          p.deafened ? `<span class="emblem emblem-deafened">${icon('deaf', 14)} Sem ouvir</span>` : '',
          isLocal && state.local.playingSoundName ? `<span class="emblem emblem-accent">${escapeHTML(state.local.playingSoundName)}</span>` : '',
          !isLocal && p.screenOn ? '<span class="emblem emblem-accent">Apresentando</span>' : '',
          pref && pref.muted ? '<span class="emblem emblem-local-muted">Mudo para você</span>' : '',
          pref && !pref.muted && pref.volume !== 100 ? `<span class="emblem tabular-nums">${pref.volume}%</span>` : '',
          isSolo ? '<span class="emblem emblem-local-muted">Só esta pessoa</span>' : ''
        ].join('');
        return `
          <div class="tile ${p.speaking ? 'speaking' : ''} ${isSolo ? 'solo-focus' : ''}" data-participant-card="${id}" style="--c:${p.avatarColor}">
            ${media}
            <div class="tile-badge-top">
              <div class="tile-badges-left">${badges}</div>
              <div class="tile-actions-right">
                ${state.participants.length && state.page === 'chamada' ? `<button type="button" class="tile-menu-btn ${isPinned ? 'active' : ''}" data-pin="${id}" title="${isPinned ? 'Soltar' : 'Destacar'}" aria-label="${isPinned ? 'Soltar' : 'Destacar'} ${escapeHTML(p.displayName)}" aria-pressed="${isPinned}">${icon('pin', 18)}</button>` : ''}
                ${!isLocal ? `<button type="button" class="tile-menu-btn" data-open-mixer="${id}" title="Volume" aria-label="Volume de ${escapeHTML(p.displayName)}">${icon('fader', 18)}</button>` : ''}
              </div>
            </div>
            <div class="tile-footer" data-level="${id}">
              ${micOn ? VU : `<span class="mic-off" title="Microfone desligado">${icon('micoff', 16)}</span>`}
              <span class="truncate">${escapeHTML(p.displayName)}${isLocal ? ' (você)' : ''}</span>${(isLocal ? hub.admin : p.adm) ? patchHTML(hub.patch, state.page !== 'chamada' || Boolean(state.screen.active || (cine.st && !cine.closed)) || state.participants.some((x) => x.screenOn)) : ''}
              ${isLocal ? '' : `<span data-q-slot="${id}"></span>`}
            </div>
          </div>`;
      }

      function renderStage() {
        startVadLoop();   // alguém pode ter ligado o microfone
        const box = $('stageInner');
        const all = [{ p: state.local, isLocal: true }, ...state.participants.map((p) => ({ p, isLocal: false }))];
        const tiles = all.map((x) => buildTileHTML(x.p, x.isLocal));
        const compact = state.page !== 'chamada' || gamingNow();
        if (compact) {
          if (state.participants.length < 3) tiles.push(`<button type="button" class="slot-add" data-copy-link title="Convidar para a sala">${icon('plus', 26)}<span>Convidar</span></button>`);
        } else if (!state.participants.length && !(cine.st && !cine.closed)) {
          const online = state.net.status === 'online', code = getActiveRoom().code;
          tiles.push(`
            <div class="tile invite-tile">
              <p>${online ? 'Chame alguém. O código da sala é' : 'Reconectando para você poder chamar alguém. Sala'}</p>
              <div class="invite-code tabular-nums">${escapeHTML(code)}</div>
              ${online ? `<div class="invite-actions"><button type="button" class="btn-primary" data-copy-link>Copiar link</button>${navigator.share ? '<button type="button" class="btn-secondary" data-share-link>Enviar</button>' : ''}</div>` : ''}
            </div>`);
        }
        const remote = gamingNow() ? null : state.participants.find((p) => p.screenOn && p.screenStream);
        const slot = (key, stream) => `<div data-vslot="${escapeHTML(key)}" data-sid="${escapeHTML(stream ? stream.id : '')}"></div>`;
        const stageHTML = (video, bar) => `<div class="spotlight-wrap"><div class="screen-stage">${video}<div class="screen-floating-bar">${bar}</div></div><div class="thumb-strip">${tiles.join('')}</div></div>`;
        const full = compact ? '<button type="button" class="screen-bar-btn" data-watch>Assistir</button>' : '<button id="barFullscreenBtn" type="button" class="screen-bar-btn">Tela cheia</button>';
        let html;
        const cineOn = Boolean(cine.st && !cine.closed && !gamingNow());
        if (cineOn && !remote && !state.screen.active) {
          html = compact ? `<div class="video-grid">${tiles.join('')}</div>` : `<div class="thumb-strip">${tiles.join('')}</div>`;
        } else if (state.screen.active && compact) {
          html = gamingNow() ? `<div class="video-grid">${tiles.join('')}</div>` : stageHTML(slot('screen:local', state.streams.screen), '<span class="truncate">Sua tela</span><button id="barStopShareBtn" type="button" class="screen-bar-btn danger">Parar</button>');
        } else if (state.screen.active) {
          const audOn = state.screen.audioEnabled && state.screen.hasAudioTrack;
          html = stageHTML(slot('screen:local', state.streams.screen), `
            <span class="truncate">${escapeHTML(state.screen.activeLabel)}</span>
            ${state.screen.hasAudioTrack ? `<button id="barToggleAudioBtn" type="button" class="screen-bar-btn">${audOn ? 'Tirar o som' : 'Ligar o som'}</button>` : ''}
            <button id="barChangeSourceBtn" type="button" class="screen-bar-btn">Trocar</button>
            <button id="barStopShareBtn" type="button" class="screen-bar-btn danger">Parar</button>`);
        } else if (remote) {
          html = stageHTML(slot(`screen:${remote.id}`, remote.screenStream), `<span class="truncate">${escapeHTML(remote.displayName)} está apresentando</span>${full}`);
        } else {
          const main = state.pinnedId && !compact && state.participants.length ? all.findIndex((x) => (x.isLocal ? 'local' : x.p.id) === state.pinnedId) : -1;
          html = main >= 0
            ? `<div class="spotlight-wrap"><div class="spotlight-main">${tiles[main]}</div><div class="thumb-strip">${tiles.filter((t, i) => i !== main).join('')}</div></div>`
            : `<div class="video-grid" data-n="${tiles.length}">${tiles.join('')}</div>`;
        }
        // Nada mudou? Não mexe: preserva vídeo, foco e botões sob o mouse
        const key = html.replace(/class="tile speaking /g, 'class="tile  ') + (state.local.mirror ? 'm' : '');
        if (box._key !== key) {
          box._key = key;
          box.innerHTML = html;
          mountVideoSlots(box);
        }
        updateSpeakingUI();
        state.participants.forEach((p) => box.querySelectorAll(`[data-q-slot="${CSS.escape(p.id)}"]`).forEach((el) => { if (!el.firstChild) el.innerHTML = qualityHTML(p); }));
      }

      function renderDock() {
        const micOn = !state.local.micMuted && !state.local.deafened;
        $('micSplitPill').className = `split-pill main-key ${state.local.deafened ? 'is-deafened' : micOn ? 'is-active' : 'is-muted'}`;
        $('micIconWrap').innerHTML = icon(state.local.deafened ? 'deaf' : micOn ? 'mic' : 'micoff');
        $('deafIconWrap').innerHTML = icon(state.local.deafened ? 'deaf' : 'phones');
        $('deafBtn').classList.toggle('off', state.local.deafened); $('deafBtn').setAttribute('aria-pressed', String(!state.local.deafened));
        $('deafBtn').title = state.local.deafened ? 'Voltar a ouvir a sala' : 'Parar de ouvir a sala'; $('deafBtn').setAttribute('aria-label', $('deafBtn').title);
        $('micLabel').textContent = state.local.deafened ? 'Sem ouvir' : micOn ? 'Microfone' : 'Mudo';
        $('micToggleBtn').setAttribute('aria-pressed', String(micOn));
        $('micToggleBtn').setAttribute('aria-label', state.local.deafened ? 'Voltar a ouvir a sala' : micOn ? 'Desligar microfone' : 'Ligar microfone');

        const camOn = state.local.camOn;
        $('camSplitPill').className = `split-pill ${camOn ? 'is-active' : 'is-muted'}`;
        $('camIconWrap').innerHTML = icon(camOn ? 'cam' : 'camoff');
        $('camToggleBtn').setAttribute('aria-pressed', String(camOn));
        $('camToggleBtn').setAttribute('aria-label', camOn ? 'Desligar câmera' : 'Ligar câmera');

        $('screenShareBtn').classList.toggle('active-accent', state.screen.active);
        $('screenShareBtn').setAttribute('aria-pressed', String(state.screen.active));
        $('raiseHandBtn').classList.toggle('active-amber', state.local.handRaised);
        $('raiseHandBtn').setAttribute('aria-pressed', String(state.local.handRaised));
        $('soundboardBtn').classList.toggle('off', state.fx.sbMuted);
        $('sbTitle').textContent = state.fx.sbMuted ? 'Sons (silenciados)' : 'Sons';
        $('moreGrid').querySelector('[data-more="screenShareBtn"]').classList.toggle('hidden', !canShareScreen());
        $('moreGrid').querySelector('[data-more="raiseHandBtn"]').classList.toggle('on', state.local.handRaised);
      }

      function renderSoundboard() {
        const all = getAllSounds();
        const custom = state.fx.customSounds;
        $('sbCountAll').textContent = String(all.length);
        $('sbCountCustom').textContent = String(custom.length);
        $('sbFilterAllBtn').classList.toggle('active', state.fx.sbFilter === 'all');
        $('sbFilterCustomBtn').classList.toggle('active', state.fx.sbFilter === 'custom');

        const items = state.fx.sbFilter === 'custom' ? custom : all;
        const cards = items.map((s) => `
          <div class="sound-pad-wrap">
            <button type="button" class="sound-pad" data-play-sound="${escapeHTML(s.id)}">
              <div class="sound-pad-top">
                <span class="em">${escapeHTML(s.emoji)}</span>
                ${s.hotkey ? `<span class="sound-key">${escapeHTML(s.hotkey.toUpperCase())}</span>` : ''}
              </div>
              <span class="sound-name truncate">${escapeHTML(s.name)}</span>
            </button>
            ${!s.builtin ? `
              <div class="sound-pad-actions">
                <button type="button" class="pad-mini-btn" data-edit-sound="${escapeHTML(s.id)}" aria-label="Editar ${escapeHTML(s.name)}">${icon('edit', 15)}</button>
                <button type="button" class="pad-mini-btn del" data-del-sound="${escapeHTML(s.id)}" aria-label="Excluir ${escapeHTML(s.name)}">${icon('x', 15)}</button>
              </div>` : ''}
          </div>`);

        cards.push(`<button type="button" class="sound-pad add-card" id="sbAddCardBtn">Novo som</button>`);
        const html = cards.join('');
        if ($('soundGrid')._html !== html) { $('soundGrid')._html = html; $('soundGrid').innerHTML = html; }
      }

      function renderPeople() {
        // Não recria a lista enquanto você arrasta um volume
        const act = document.activeElement;
        if (act && act.matches && act.matches('[data-inline-slider]') && state.dragging) return;
        const micMark = (on) => (on ? VU : `<span style="color:var(--rose)" title="Microfone desligado">${icon('micoff', 18)}</span>`);
        const rows = [`
          <div class="person-card" data-level="local">
            <div class="row-between"><div class="person-id">${avatarHTML(state.local)}<span class="truncate">${escapeHTML(state.local.displayName)} (você)</span></div>${micMark(!state.local.micMuted && !state.local.deafened)}</div>
          </div>`];
        state.participants.forEach((p) => {
          const pref = getMixerPref(p.id), id = escapeHTML(p.id);
          const expanded = state.mixer.expandedRowId === p.id;
          rows.push(`
            <div class="person-card" data-level="${id}">
              <div class="row-between">
                <div class="person-id">${avatarHTML(p)}<span class="truncate">${escapeHTML(p.displayName)}</span>${admPatch(p)}${micMark(p.micOn)}${qualityHTML(p)}</div>
                <button type="button" class="vol-pill tabular-nums ${pref.muted ? 'muted' : pref.volume > 100 ? 'boost' : ''}" data-toggle-inline="${id}" aria-expanded="${expanded}" aria-label="Volume de ${escapeHTML(p.displayName)}">${pref.muted ? 'Mudo' : `${pref.volume}%`}</button>
              </div>
              ${expanded ? `
                <div class="inline-mixer">
                  <input type="range" min="0" max="200" value="${pref.muted ? 0 : pref.volume}" class="range-input ${pref.volume > 160 ? 'max-boost' : pref.volume > 100 ? 'boost' : ''}" data-inline-slider="${id}" aria-label="Volume de ${escapeHTML(p.displayName)}" />
                  <div style="display:flex;gap:6px;flex-wrap:wrap">
                    <button type="button" class="mini-action-btn" data-inline-mute="${id}">${pref.muted ? 'Voltar a ouvir' : 'Silenciar para mim'}</button>
                    <button type="button" class="mini-action-btn" data-inline-solo="${id}">${state.mixer.soloId === p.id ? 'Ouvir todos' : 'Ouvir só esta'}</button>
                  </div>
                </div>` : ''}
            </div>`);
        });
        const html = rows.join('');
        if ($('peopleList')._html !== html) { $('peopleList')._html = html; $('peopleList').innerHTML = html; }
      }

      function renderChat(forceBottom = false) {
        const box = $('chatList');
        if (state.messages.length > 300) state.messages = state.messages.slice(-300);
        const nearBottom = forceBottom || box.scrollHeight - box.scrollTop - box.clientHeight < 80;
        const html = state.messages.map((m, i) => {
          if (m.sys) return `<div class="chat-sys">${escapeHTML(m.text)} <time>${escapeHTML(m.time)}</time></div>`;
          const prev = state.messages[i - 1];
          if (prev && !prev.sys && prev.author === m.author && prev.color === m.color && prev.avatarUrl === m.avatarUrl && prev.time === m.time) return `<div class="chat-msg cont"><div class="chat-body">${formatChatText(m.text)}${fileHTML(m.file)}</div></div>`;
          return `<div class="chat-msg">${avatarHTML({ avatarColor: m.color, initials: m.initials, avatarUrl: m.avatarUrl })}<div class="chat-body"><div class="chat-head"><strong>${escapeHTML(m.author)}</strong>${admPatch(m)}<span>${escapeHTML(m.time)}</span></div>${formatChatText(m.text)}${fileHTML(m.file)}</div></div>`;
        }).join('') || '<div class="chat-empty">Nada por aqui ainda. As mensagens somem quando você sai da sala.</div>';
        // Só redesenha se mudou (não perde o texto que você estava selecionando)
        if (box._html !== html) { box._html = html; box.innerHTML = html; }
        if (nearBottom) box.scrollTop = box.scrollHeight;
      }

      function buildTelemetryJSON() {
        const tracks = [];
        ['audio', 'video', 'screen'].forEach((k) => {
          if (state.streams[k]) {
            state.streams[k].getTracks().forEach((t) => tracks.push({ source: k, kind: t.kind, enabled: t.enabled, readyState: t.readyState }));
          }
        });
        return JSON.stringify({
          displayName: state.local.displayName,
          avatarColor: state.local.avatarColor,
          roomCode: getActiveRoom().code,
          micMuted: state.local.micMuted,
          deafened: state.local.deafened,
          priorMicMuted: state.local.priorMicMuted,
          activeMediaTracks: tracks,
          audioContext: {
            state: state.audioGraph.ctx ? state.audioGraph.ctx.state : 'idle',
            sampleRate: state.audioGraph.ctx ? state.audioGraph.ctx.sampleRate : null
          },
          recording: {
            state: state.rec.state,
            mimeType: state.rec.mimeType,
            activeObjectUrls: state.rec.saved.length
          },
          sending: (() => { const x = sendPlan(); return { receivers: x.n, cam: x.cam.join(' '), screen: x.screen.join(' ') }; })(),
          network: {
            status: state.net.status,
            myId: state.net.myId,
            room: state.net.joinedRoom,
            peers: state.participants.map((p) => ({
              id: p.id, name: p.displayName,
              connection: p.pc ? p.pc.connectionState : 'aguardando',
              ice: p.pc ? p.pc.iceConnectionState : null,
              micOn: p.micOn, camOn: p.camOn, screenOn: p.screenOn,
              quality: p.quality || null, rttMs: p.rttMs ?? null, lossPct: p.lossPct ?? null
            }))
          },
          soundboard: {
            indexedDB: state.db.status,
            customPads: state.fx.customSounds.length,
            muted: state.fx.sbMuted
          }
        }, null, 2);
      }

      function renderTech() {
        $('techTelemetryBox').textContent = buildTelemetryJSON();
        const st = state.net.status;
        const line = (k, v) => `<div class="stat-line"><span>${k}</span><b class="tabular-nums">${v}</b></div>`;
        const peers = state.participants.map((p) => `
          <div class="person-card"><div class="person-id">${avatarHTML(p)}<span class="truncate">${escapeHTML(p.displayName)}</span></div>
            <div>${line('Conexão', (QUALITY_LABEL[p.quality || 'connecting'] || '').replace('Conexão ', ''))}${line('Atraso', p.rttMs != null ? `${p.rttMs} ms` : 'medindo')}${line('Perda de dados', p.lossPct != null ? `${p.lossPct}%` : 'medindo')}</div>
          </div>`).join('');
        const html = `<div class="person-card">${line('Servidor', st === 'online' ? 'conectado' : st === 'connecting' ? 'conectando' : 'sem conexão')}</div>${peers || '<div class="hint">Quando alguém entrar, a qualidade da conexão com cada pessoa aparece aqui.</div>'}`;
        if ($('connSummary')._html !== html) { $('connSummary')._html = html; $('connSummary').innerHTML = html; }
      }

      function renderMixerPopover() {
        const id = state.mixer.activeParticipantId;
        const p = state.participants.find((x) => x.id === id);
        if (!p) return;
        const pref = getMixerPref(id);
        paintAvatar($('mixerAvatar'), p);
        $('mixerName').textContent = p.displayName;
        $('mixerStatus').textContent = state.mixer.soloId === id ? 'Você ouve só esta pessoa' : pref.muted ? 'Mudo para você' : p.micOn ? 'Microfone ligado' : 'Microfone desligado';
        $('mixerPercent').textContent = pref.muted ? 'Mudo' : `${pref.volume}%`;
        $('mixerSlider').value = String(pref.muted ? 0 : pref.volume);
        $('mixerSlider').className = `range-input ${pref.volume > 160 ? 'max-boost' : pref.volume > 100 ? 'boost' : ''}`;
        $('mixerMuteBtn').classList.toggle('on', pref.muted);
        $('mixerMuteBtn').setAttribute('aria-pressed', String(pref.muted));
        $('mixerSoloBtn').classList.toggle('on', state.mixer.soloId === id);
        $('mixerSoloBtn').setAttribute('aria-pressed', String(state.mixer.soloId === id));
        $('mixerDeafenNote').classList.toggle('hidden', !state.local.deafened);
      }

      function openMixerPopover(participantId, x, y) {
        if (!state.participants.find((p) => p.id === participantId)) return;
        closePopovers();
        state.mixer.activeParticipantId = participantId;
        const pop = $('mixerPopover');
        pop.classList.remove('hidden');
        renderMixerPopover();
        const left = Math.max(12, Math.min(window.innerWidth - pop.offsetWidth - 12, x));
        const top = Math.max(12, Math.min(window.innerHeight - pop.offsetHeight - 12, y));
        pop.style.left = `${left}px`;
        pop.style.top = `${top}px`;
      }

      function closePopovers() { document.querySelectorAll('.popover').forEach((el) => el.classList.add('hidden')); }

      function togglePopover(id, anchorId, onOpen) {
        const el = $(id);
        const willOpen = el.classList.contains('hidden');
        closePopovers();
        if (!willOpen) return;
        el.classList.remove('hidden');
        if (onOpen) onOpen();
        // Abre para o lado que tem mais espaço
        const r = $(anchorId).getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, up = r.top > H - r.bottom;
        el.style.maxHeight = `${Math.max(200, (up ? r.top : H - r.bottom) - 20)}px`;
        el.style.top = up ? 'auto' : `${r.bottom + 8}px`; el.style.bottom = up ? `${H - r.top + 8}px` : 'auto';
        el.style.left = `${Math.max(10, Math.min(W - el.offsetWidth - 10, r.left + r.width / 2 - el.offsetWidth / 2))}px`;
      }

      function openRightPanel(tab) {
        if (state.rightPanelOpen && state.rightTab === tab && state.page === 'chamada') {
          state.rightPanelOpen = false; $('rightPanel').classList.add('hidden'); renderTopBar(); return;
        }
        if (state.page !== 'chamada') state.page = 'chamada';
        state.rightPanelOpen = true; state.rightTab = tab;
        $('rightPanel').classList.remove('hidden');
        $('panelPeople').classList.toggle('hidden', tab !== 'people');
        $('panelChat').classList.toggle('hidden', tab !== 'chat');
        $('panelTech').classList.toggle('hidden', tab !== 'tech');
        $('tabPeople').classList.toggle('active', tab === 'people');
        $('tabChat').classList.toggle('active', tab === 'chat');
        $('tabTech').classList.toggle('active', tab === 'tech');
        if (tab === 'chat') clearUnread();
        renderAll();
        if (tab === 'chat') { renderChat(true); if (window.innerWidth > 900) $('chatInput').focus(); }
      }

      function paintWelcome() {
        ['welcomeSwatch', 'welcomeAvatar'].forEach((id) => $(id).style.setProperty('--c', state.selectedColor));
      }

      function openWelcomeModal(isEdit) {
        state.editingProfile = Boolean(isEdit);
                $('welcomeSubmitBtn').textContent = isEdit ? 'Salvar' : 'Entrar'; $('welcomeSubmitBtn').disabled = false; gateStatus('');
        $('welcomeModal').classList.toggle('solid', !isEdit);
        document.querySelectorAll('.first-only').forEach((el) => el.classList.toggle('hidden', Boolean(isEdit)));
        const known = isEdit || state.local.known;
        $('welcomeNamePreview').textContent = known ? state.local.displayName : 'Seu nome';
        if (isEdit) gateTitle(); else { setGateMode(access.admin); gateError(); $('accessPass').value = ''; showPass(false); }
        $('welcomeCancelBtn').classList.toggle('hidden', !isEdit);
        $('welcomeNameInput').value = known ? state.local.displayName : '';
        $('welcomeError').textContent = '';
        state.selectedColor = known ? state.local.avatarColor : AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
        $('colorSwatches').innerHTML = AVATAR_COLORS.map((c, i) => `<button type="button" data-color="${c}" class="swatch ${state.selectedColor === c ? 'selected' : ''}" style="background:${c}" aria-label="Cor ${COLOR_NAMES[i]}" aria-pressed="${state.selectedColor === c}"></button>`).join('');
        $('welcomeAvatar').textContent = getInitials($('welcomeNameInput').value);
        paintWelcome();
        showGate(true);
        Object.assign(photo, { img: null, zoom: 1, x: 0.5, y: 0.5, changed: false }); drawPhoto();
        if (known && state.local.avatarUrl) loadPhoto(state.local.avatarUrl, false).catch(() => {});
        setTimeout(() => $(isEdit || !known ? 'welcomeNameInput' : !access.admin && !$('accessServer').value ? 'accessServer' : 'accessPass').focus(), 40);
      }
      function setGateMode(admin) {
        access.admin = Boolean(admin);
        $('accessServerRow').classList.toggle('hidden', access.admin);
        $('accessPassLabel').textContent = access.admin ? 'Senha do administrador' : 'Senha do servidor';
        $('accessModeBtn').firstElementChild.textContent = access.admin ? 'Acessar sala' : 'Sou o administrador';
        $('accessModeBtn').classList.toggle('back', access.admin);
        gateTitle();
      }
      // O nome do servidor digitado (ou vindo do convite) aparece logo abaixo do título
      function gateTitle() {
        const server = $('accessServer').value.trim(), edit = state.editingProfile;
        $('welcomeTitle').textContent = edit ? 'Seu perfil' : access.admin ? 'Administração' : 'Acessar sala';
        $('welcomeSubtitle').textContent = edit ? 'É assim que os outros veem você.' : access.admin ? 'Crie servidores e cuide das salas.' : server || 'Entre com o nome e a senha do servidor.';
      }
      function showPass(on) {
        const b = $('accessShow');
        $('accessPass').type = on ? 'text' : 'password'; b.lastElementChild.textContent = on ? 'Ocultar' : 'Mostrar';
        b.setAttribute('aria-label', on ? 'Ocultar a senha' : 'Mostrar a senha'); b.querySelector('use').setAttribute('href', on ? '#i-eyeoff' : '#i-eye');
      }

      function handleCloseTopmostOverlay() {
        if (!$('lobbyModal').classList.contains('hidden')) return;
        const sm = ['watchModal', 'voiceModal', 'patchModal', 'spaceNewModal', 'spaceModal'].find((id) => !$(id).classList.contains('hidden')); if (sm) { $(sm).classList.add('hidden'); return; }
        if (!$('joinCodeModal').classList.contains('hidden')) { $('joinCodeModal').classList.add('hidden'); return; }
        if (!$('previewModal').classList.contains('hidden')) { $('previewVideo').pause(); $('previewModal').classList.add('hidden'); return; }
        if (!$('soundModal').classList.contains('hidden')) { cleanupSoundMicRecorder(); $('soundModal').classList.add('hidden'); return; }
        if (!$('newRoomModal').classList.contains('hidden')) { $('newRoomModal').classList.add('hidden'); return; }
        if (!$('welcomeModal').classList.contains('hidden')) { if (state.editingProfile) $('welcomeModal').classList.add('hidden'); return; }
        if (!$('mixerPopover').classList.contains('hidden')) { $('mixerPopover').classList.add('hidden'); return; }
        if (document.querySelector('.popover:not(.hidden)')) { closePopovers(); return; }
        if ($('sidebar').classList.contains('mobile-open')) { closeMobileSidebar(); return; }
        if (state.rightPanelOpen && state.page === 'chamada') $('closeRightPanelBtn').click();
      }

      function closeMobileSidebar() {
        $('sidebar').classList.remove('mobile-open');
        $('mobileBackdrop').classList.add('hidden');
        $('closeSidebarMobileBtn').classList.add('hidden');
      }

      /* Instalação PWA */
      let deferredInstallPrompt = null;
      function isStandalone() {
        return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
      }
      // Recarrega sozinho se não houver nada a perder; no meio de algo, só avisa
      function newVersion() {
        const busy = inCall() || gateDirty || state.rec.state !== 'inactive' || $('accessPass').value || $('welcomeModal').classList.contains('gate-busy') || Array.from(document.querySelectorAll('textarea')).some((t) => t.value.trim()) || document.querySelector('.modal-overlay:not(.hidden):not(#welcomeModal)');
        if (!busy) { location.reload(); return; }
        showToast('Há uma versão nova do Diecord.', 'info', [{ label: 'Atualizar', primary: true, onClick: () => location.reload() }], 30000);
      }
      function setupInstall() {
        const btn = $('installAppBtn');
        if (isStandalone()) btn.classList.add('hidden');
        window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstallPrompt = e; btn.classList.remove('hidden'); });
        window.addEventListener('appinstalled', () => { deferredInstallPrompt = null; btn.classList.add('hidden'); showToast('Diecord instalado.', 'success'); });
        btn.addEventListener('click', async () => {
          if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            try { await deferredInstallPrompt.userChoice; } catch (err) {}
            deferredInstallPrompt = null;
            return;
          }
          const ua = navigator.userAgent || '';
          const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
          const msg = isIOS
            ? 'No iPhone ou iPad: abra no Safari, toque em Compartilhar e em "Adicionar à Tela de Início".'
            : 'No celular: abra o menu do navegador e toque em "Instalar app". No computador: clique no ícone de instalar na barra de endereço.';
          showToast(msg, 'info', [], 7000);
        });
        if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
          navigator.serviceWorker.register('sw.js').catch(() => {});
          navigator.serviceWorker.addEventListener('message', (e) => { if (e.data === 'nova-versao') newVersion(); });
        }
      }

      function anyModalOpen() {
        return ['welcomeModal', 'newRoomModal', 'soundModal', 'previewModal', 'joinCodeModal', 'lobbyModal', 'spaceNewModal', 'spaceModal', 'voiceModal', 'patchModal', 'watchModal'].some((id) => !$(id).classList.contains('hidden'));
      }

      function bindEvents() {
        $('mobileBackdrop').addEventListener('click', closeMobileSidebar);
        $('closeSidebarMobileBtn').addEventListener('click', closeMobileSidebar);

        $('newRoomBtn').addEventListener('click', () => { $('newRoomNameInput').value = ''; $('newRoomCodeInput').value = generateCode(); $('newRoomModal').classList.remove('hidden'); closeMobileSidebar(); setTimeout(() => $('newRoomNameInput').focus(), 40); });
        $('endedNewRoomBtn').addEventListener('click', () => $('newRoomBtn').click());
        $('closeNewRoomBtn').addEventListener('click', () => $('newRoomModal').classList.add('hidden'));
        $('cancelNewRoomBtn').addEventListener('click', () => $('newRoomModal').classList.add('hidden'));
        $('regenCodeBtn').addEventListener('click', () => { $('newRoomCodeInput').value = generateCode(); });
        $('newRoomForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const name = $('newRoomNameInput').value.trim() || 'Nova sala';
          const code = $('newRoomCodeInput').value;
          const room = { id: `meet-${Date.now()}`, name, code, sp: hub.sp };
          state.meetRooms.unshift(room); saveRooms(); state.activeRoomId = room.id; state.activeView = 'call';
          $('newRoomModal').classList.add('hidden');
          enterRoom(code);
          try { window.history.replaceState({}, '', roomLink(code)); } catch (err) {}
          copyRoomLink(code, 'Sala criada. O link já está copiado.');
          renderAll();
        });

        ['voiceChannelsList', 'openRoomsList', 'meetRoomsList'].forEach((id) => {
          $(id).addEventListener('click', (e) => {
            const forget = e.target.closest('button[data-forget]');
            if (forget) {
              const r = state.meetRooms.find((x) => x.id === forget.dataset.forget);
              if (r && inCall() && r.id === state.activeRoomId) { showToast('Saia da sala antes de tirá-la da lista.', 'info'); return; }
              state.meetRooms = state.meetRooms.filter((x) => x !== r); saveRooms();
              if (r && r.id === state.activeRoomId) state.activeRoomId = '';
              renderAll(); return;
            }
            const btn = e.target.closest('button[data-room]'); if (!btn) return;
            if (inCall() && btn.dataset.room === state.activeRoomId) { setPage('chamada'); return; }
            state.activeRoomId = btn.dataset.room; state.activeView = 'call';
            if (window.innerWidth <= 900) closeMobileSidebar();
            const code = getActiveRoom().code;
            try { window.history.replaceState({}, '', roomLink(code)); } catch (err) {}
            enterRoom(code);
            renderAll();
          });
        });
        $('copyRoomCodeBtn').addEventListener('click', () => copyRoomLink(getActiveRoom().code));
        $('endedJoinBtn').addEventListener('click', () => $('joinCodeBtn').click());

        $('editProfileBtn').addEventListener('click', () => openWelcomeModal(true));

        /* Entrar com código */
        const openJoinCode = () => {
          $('joinCodeInput').value = ''; $('joinCodeError').textContent = '';
          $('joinCodeModal').classList.remove('hidden');
          if (window.innerWidth <= 900) closeMobileSidebar();
          setTimeout(() => $('joinCodeInput').focus(), 40);
        };
        $('joinCodeBtn').addEventListener('click', openJoinCode);
        $('closeJoinCodeBtn').addEventListener('click', () => $('joinCodeModal').classList.add('hidden'));
        $('cancelJoinCodeBtn').addEventListener('click', () => $('joinCodeModal').classList.add('hidden'));
        $('joinCodeForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const code = parseRoomInput($('joinCodeInput').value);
          if (!code) { $('joinCodeError').textContent = 'Código inválido. Use letras, números e hífen (ex.: abc-defg-hij).'; return; }
          $('joinCodeModal').classList.add('hidden');
          joinRoomByCode(code);
        });

        /* Lobby */
        $('lobbyMicBtn').addEventListener('click', async () => { await toggleMic(); renderLobby(); });
        $('lobbyCamBtn').addEventListener('click', async () => { await toggleCamera(); renderLobby(); });
        $('lobbyEnterBtn').addEventListener('click', () => {
          const code = state.lobbyRoom;
          closeLobby();
          saveEntry({ seen: true, mic: !state.local.micMuted && !state.local.deafened });
          ensureAudioCtx();
          if (code) netJoinRoom(code);
        });
        $('lobbyCancelBtn').addEventListener('click', () => leaveCall('idle'));
        $('welcomeCancelBtn').addEventListener('click', () => $('welcomeModal').classList.add('hidden'));
        $('welcomeNameInput').addEventListener('input', () => {
          const v = $('welcomeNameInput').value.trim();
          $('welcomeAvatar').textContent = getInitials(v);
          $('welcomeNamePreview').textContent = v || 'Seu nome';
        });
        /* Foto */
        const choosePhoto = async (file) => {
          $('welcomeError').textContent = '';
          if (!file) return;
          const url = URL.createObjectURL(file);
          try { await loadPhoto(url, true); }
          catch (err) { $('welcomeError').textContent = 'Não deu para abrir essa imagem. Use uma foto em JPG, PNG ou WebP.'; }
          finally { URL.revokeObjectURL(url); $('photoInput').value = ''; }
        };
        $('photoPickBtn').addEventListener('click', () => $('photoInput').click());
        $('photoInput').addEventListener('change', (e) => choosePhoto(e.target.files[0]));
        $('photoRemoveBtn').addEventListener('click', () => { photo.img = null; photo.changed = true; drawPhoto(); $('photoPickBtn').focus(); });
        $('photoZoom').addEventListener('input', (e) => { photo.zoom = Number(e.target.value) / 100; photo.changed = true; drawPhoto(); });
        const movePhoto = (dx, dy) => {   // dx, dy em fração do quadro
          const w = photo.img.naturalWidth, h = photo.img.naturalHeight, side = Math.min(w, h) / photo.zoom;
          photo.x -= dx * side / w; photo.y -= dy * side / h; photo.changed = true; drawPhoto();
        };
        const pc = $('photoCanvas');
        pc.addEventListener('pointerdown', (e) => { pc.setPointerCapture(e.pointerId); photo.drag = [e.clientX, e.clientY]; });
        pc.addEventListener('pointermove', (e) => {
          if (!photo.drag || !photo.img) return;
          movePhoto((e.clientX - photo.drag[0]) / pc.clientWidth, (e.clientY - photo.drag[1]) / pc.clientHeight);
          photo.drag = [e.clientX, e.clientY];
        });
        ['pointerup', 'pointercancel'].forEach((ev) => pc.addEventListener(ev, () => { photo.drag = null; }));
        pc.addEventListener('keydown', (e) => {
          const d = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, -0.05], ArrowDown: [0, 0.05] }[e.key];
          if (d && photo.img) { e.preventDefault(); movePhoto(d[0], d[1]); }
        });
        $('colorSwatches').addEventListener('click', (e) => {
          const b = e.target.closest('button[data-color]'); if (!b) return;
          state.selectedColor = b.dataset.color;
          paintWelcome();
          Array.from($('colorSwatches').children).forEach((el) => { const on = el.dataset.color === state.selectedColor; el.classList.toggle('selected', on); el.setAttribute('aria-pressed', String(on)); });
        });
        $('welcomeForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const name = $('welcomeNameInput').value.trim();
          if (name.length < 2 || name.length > 28) { $('welcomeError').textContent = 'Escreva um nome com pelo menos 2 letras.'; return; }
          const server = $('accessServer').value.trim(), pass = $('accessPass').value;
          if (!state.editingProfile) {
            $('welcomeError').textContent = ''; gateError();
            if (!access.admin && !server) { gateError('accessServer', 'Escreva o nome do servidor.'); return; }
            if (!pass) { gateError('accessPass', 'Escreva a senha.'); return; }
          }
          state.local.displayName = name; state.local.initials = getInitials(name);
          state.local.avatarColor = state.selectedColor; state.local.known = true;
          if (photo.changed) setAvatar(state.local, exportPhoto());
          try { localStorage.setItem(PROFILE_KEY, JSON.stringify({ displayName: name, avatarColor: state.selectedColor, avatar: state.local.avatar })); } catch (err) {}
          ensureAudioCtx();
          if (state.editingProfile) {
            $('welcomeModal').classList.add('hidden');
            netSend({ type: 'profile', name, color: state.selectedColor, ...(photo.changed ? { avatar: state.local.avatar } : {}) });
          } else {
            access.keep = $('accessKeep').checked;
            access.now = access.admin ? { admin: true, pass } : { server, pass };
            if (!access.admin) try { localStorage.setItem(NAME_KEY, server); } catch (err) {}
            gateBusy(true);
            if (state.net.ws && state.net.ws.readyState === 1) sendLogin(); else { state.net.warnedOffline = false; state.net.retry = 0; netConnect(); }
          }
          renderAll();
        });
        $('accessModeBtn').addEventListener('click', () => { setGateMode(!access.admin); gateError(); $('accessPass').value = ''; $(access.admin || $('accessServer').value ? 'accessPass' : 'accessServer').focus(); });
        $('accessShow').addEventListener('click', () => { showPass($('accessPass').type === 'password'); $('accessPass').focus(); });
        $('accessServer').addEventListener('input', gateTitle);
        $('welcomeModal').addEventListener('input', (e) => {
          gateDirty = true;
          if (e.target.id === 'welcomeNameInput') $('welcomeError').textContent = '';
          if ($('accessError').textContent && (e.target.id === 'accessServer' || e.target.id === 'accessPass')) { $('accessError').textContent = ''; e.target.removeAttribute('aria-invalid'); }
        });

        $('topPeopleBtn').addEventListener('click', () => openRightPanel('people'));
        $('topChatBtn').addEventListener('click', () => openRightPanel('chat'));
        $('topTechBtn').addEventListener('click', () => openRightPanel('tech'));
        $('tabPeople').addEventListener('click', () => { state.rightTab = ''; openRightPanel('people'); });
        $('tabChat').addEventListener('click', () => { state.rightTab = ''; openRightPanel('chat'); });
        $('tabTech').addEventListener('click', () => { state.rightTab = ''; openRightPanel('tech'); });
        $('closeRightPanelBtn').addEventListener('click', () => { state.rightPanelOpen = false; $('rightPanel').classList.add('hidden'); renderTopBar(); });
        $('copyTechJsonBtn').addEventListener('click', () => { safeCopyText(buildTelemetryJSON()); showToast('Dados copiados.', 'success'); });

        setupComposer('room', { form: 'chatForm', input: 'chatInput', file: 'chatFile', chip: 'chatChip' }, (text, file) => {
          if (!state.net.joinedRoom || !netSend({ type: 'chat', text, file: file ? file.id : undefined })) return false;
          state.messages.push({ id: Date.now(), sys: false, author: state.local.displayName, initials: state.local.initials, color: state.local.avatarColor, avatarUrl: state.local.avatarUrl, text, file, adm: hub.admin, time: formatTime() });
          renderChat(true);
          return true;
        });
        setupComposer('hub', { form: 'feedForm', input: 'feedInput', file: 'feedFile', chip: 'feedChip' }, (text, file) => hub.ready && netSend({ type: 'tmsg', sp: hub.sp, ch: hub.ch, text, file: file ? file.id : undefined }));
        $('chatClipBtn').addEventListener('click', () => composers.room.pick());
        $('clipBtn').addEventListener('click', () => composers.hub.pick());

        /* Navegação */
        document.addEventListener('click', (e) => {
          const nav = e.target.closest('[data-nav]');
          if (nav) {
            const to = nav.dataset.nav;
            if (to === 'sons') { e.stopPropagation(); closeMobileSidebar(); togglePopover('soundboardPopover', isSmall() ? 'menuBtn' : 'navSounds'); return; }
            if (to === 'tela') { closeMobileSidebar(); shareFromAnywhere(); return; }
            setPage(to); return;
          }
          if (e.target.closest('[data-menu]')) { $('sidebar').classList.add('mobile-open'); $('mobileBackdrop').classList.remove('hidden'); $('closeSidebarMobileBtn').classList.remove('hidden'); }
        }, true);
        $('expandCallBtn').addEventListener('click', () => setPage(state.page === 'chamada' ? 'inicio' : 'chamada'));
        $('callMini').addEventListener('click', () => setPage('chamada'));
        const paintEntry = () => { $('directBtn').classList.toggle('on', entry.direct); $('directBtn').setAttribute('aria-pressed', String(entry.direct)); };
        $('directBtn').addEventListener('click', () => { saveEntry({ direct: !entry.direct }); paintEntry(); }); paintEntry();
        $('gamingBtn').addEventListener('click', () => setGaming(!state.gaming));
        $('gamingExitBtn').addEventListener('click', () => setGaming(false));

        /* Canal */
        $('textChannels').addEventListener('click', (e) => { const b = e.target.closest('[data-ch]'); if (b) selectChannel(b.dataset.ch); });
        const msgById = (id) => hub.list.find((x) => x.id === id);
        $('feed').addEventListener('click', (e) => {
          const b = e.target.closest('.msg-acts button');
          if (!b) { const row = e.target.closest('.msg'); if (row && !e.target.closest('a') && window.matchMedia('(hover: none)').matches) row.focus({ preventScroll: true }); return; }
          const d = b.dataset;
          if (d.pinMsg) { const m = msgById(d.pinMsg); if (m) netSend({ type: 'tpin', sp: hub.sp, ch: hub.ch, id: m.id, on: !m.pin }); }
          else if (d.copyMsg) { const m = msgById(d.copyMsg); if (m) safeCopyText(m.text).then((ok) => showToast(ok ? 'Texto copiado.' : 'Não deu para copiar.', ok ? 'success' : 'warning')); }
          else if (d.delMsg) netSend({ type: 'tdel', sp: hub.sp, ch: hub.ch, id: d.delMsg });
        });
        $('pinsList').addEventListener('click', (e) => {
          const go = e.target.closest('[data-goto]'), un = e.target.closest('[data-unpin]');
          if (un) netSend({ type: 'tpin', sp: hub.sp, ch: hub.ch, id: un.dataset.unpin, on: false });
          if (go) {
            closePopovers();
            const el = $('feed').querySelector(`[data-msg="${CSS.escape(go.dataset.goto)}"]`);
            if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1200); }
          }
        });
        [['srvBtn', 'srvPopover'], ['bellBtn', 'bellPopover'], ['pinsBtn', 'pinsPopover'], ['membersBtn', 'membersPopover'], ['chanBtn', 'chanPopover'], ['plusBtn', 'plusPopover'], ['emojiBtn', 'emojiPopover']].forEach(([btn, pop]) => {
          $(btn).addEventListener('click', (e) => { e.stopPropagation(); togglePopover(pop, btn); });
        });
        $('emojiGrid').innerHTML = EMOJIS.map((x) => `<button type="button" aria-label="${x}">${x}</button>`).join('');
        $('emojiGrid').addEventListener('click', (e) => {
          const b = e.target.closest('button'); if (!b) return;
          const t = $('feedInput'); t.setRangeText(b.textContent, t.selectionStart, t.selectionEnd, 'end'); t.focus();
        });
        const acts = {
          invite: () => copyInvite(hub.cur), srvcfg: () => openSpaceSettings(hub.sp), newspace: () => $('newSpaceBtn').click(), logout: () => logout(),
          newroom: () => $('newRoomBtn').click(), joincode: () => $('joinCodeBtn').click(),
          read: () => { hub.cur.text.forEach((c) => { hub.cur.unread[c.id] = 0; }); renderHub(); },
          gaming: () => setGaming(!state.gaming), config: () => setPage('config'), file: () => composers.hub.pick(),
          roomlink: () => { const r = getActiveRoom(), t = $('feedInput'); t.value = `${t.value ? `${t.value} ` : ''}Bora para a sala ${r.name}: ${roomLink(r.code)}`; composers.hub.fit(); t.focus(); }
        };
        ['srvPopover', 'chanPopover', 'plusPopover'].forEach((id) => $(id).addEventListener('click', (e) => {
          const b = e.target.closest('[data-act]'); if (!b) return;
          e.stopPropagation(); closePopovers(); acts[b.dataset.act]();
        }));
        /* Servidores */
        document.addEventListener('click', (e) => {
          const op = e.target.closest('[data-open-space]'); if (op) { closePopovers(); openSpace(op.dataset.openSpace); return; }
          const cf = e.target.closest('[data-space-cfg]'); if (cf) { openSpaceSettings(cf.dataset.spaceCfg); return; }
          if (e.target.closest('[data-new-space]')) $('newSpaceBtn').click();
          const ev = e.target.closest('[data-edit-voice]'); if (ev) { openVoiceEditor(ev.dataset.editVoice); return; }
          if (e.target.closest('[data-new-voice]')) { openVoiceEditor(''); return; }
          const cl = e.target.closest('[data-close]'); if (cl) $(cl.dataset.close).classList.add('hidden');
        });
        $('newSpaceBtn').addEventListener('click', () => { $('spaceNewName').value = ''; $('spaceNewPass').value = ''; $('spaceNewError').textContent = ''; $('spaceNewModal').classList.remove('hidden'); setTimeout(() => $('spaceNewName').focus(), 40); });
        $('spaceNewForm').addEventListener('submit', (e) => {
          e.preventDefault(); $('spaceNewError').textContent = '';
          if (!netSend({ type: 'sp-create', name: $('spaceNewName').value, pass: $('spaceNewPass').value, color: state.local.avatarColor })) $('spaceNewError').textContent = 'Sem conexão com o servidor. Tente de novo em instantes.';
        });
        const edit = (o) => { $('spaceError').textContent = ''; if (!netSend({ type: 'sp-edit', sp: state.editSpace, ...o })) $('spaceError').textContent = 'Sem conexão com o servidor.'; };
        $('spaceInviteCopy').addEventListener('click', () => copyInvite(hub.spaces.get(state.editSpace)));
        $('spaceNameInput').addEventListener('change', (e) => edit({ op: 'name', name: e.target.value }));
        $('spacePassSave').addEventListener('click', () => { const p = $('spacePassInput').value; if (!p) { $('spaceError').textContent = 'Escreva a senha nova.'; return; } edit({ op: 'pass', pass: p }); $('spacePassInput').value = ''; });
        $('spaceModal').addEventListener('change', (e) => { const i = e.target.closest('[data-ren]'); if (i) edit({ op: 'rename', kind: i.dataset.ren, id: i.dataset.id, name: i.value }); });
        $('spaceModal').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-ren], #spaceNameInput')) { e.preventDefault(); e.target.blur(); } });
        // Ações sem volta pedem um segundo toque
        const sure = (b, text) => { if (b._sure) return true; const old = b.textContent; b._sure = true; b.textContent = text; setTimeout(() => { if (b._sure && b.isConnected) { b._sure = false; b.textContent = old; } }, 4000); return false; };
        $('spaceModal').addEventListener('click', (e) => {
          const add = e.target.closest('[data-add-ch]'), del = e.target.closest('[data-del-ch]'), kick = e.target.closest('[data-kick]');
          if (add) { const k = add.dataset.addCh, i = $(k === 'voice' ? 'spaceAddVoice' : 'spaceAddText'); edit({ op: 'add', kind: k, name: i.value }); i.value = ''; }
          if (del) { if (!del._sure) { del._sure = true; del.classList.add('active'); showToast('Toque de novo na lixeira para apagar o canal e as mensagens dele.', 'warning'); setTimeout(() => { del._sure = false; del.classList.remove('active'); }, 4000); } else edit({ op: 'del', kind: del.dataset.delCh, id: del.dataset.id }); }
          if (kick && sure(kick, 'Remover mesmo?')) netSend({ type: 'sp-kick', sp: state.editSpace, uid: kick.dataset.kick });
        });
        $('voiceIcons').addEventListener('click', (e) => { const b = e.target.closest('[data-ico]'); if (b) { state.voiceIcon = b.dataset.ico; pick('voiceIcons', ROOM_ICONS, state.voiceIcon, icon('speaker', 19)); } });
        const voiceSend = (o) => { $('voiceError').textContent = ''; if (!netSend({ type: 'sp-edit', sp: state.voiceSpace, ...o })) $('voiceError').textContent = 'Sem conexão com o servidor. Tente de novo em instantes.'; };
        $('voiceForm').addEventListener('submit', (e) => { e.preventDefault(); voiceSend({ op: 'room', id: state.editVoice, name: $('voiceName').value, icon: state.voiceIcon, limit: Number($('voiceLimit').value) }); });
        $('voiceDel').addEventListener('click', (e) => { if (!sure(e.target, 'Apagar mesmo?')) return; voiceSend({ op: 'del', kind: 'voice', id: state.editVoice }); $('voiceModal').classList.add('hidden'); });
        $('patchBtn').addEventListener('click', openPatch);
        $('patchText').addEventListener('input', (e) => { state.patch.text = e.target.value.trim(); paintPatch(); });
        $('patchColor').addEventListener('input', (e) => { state.patch.color = e.target.value; paintPatch(); });
        $('patchModal').addEventListener('click', (e) => {
          const i = e.target.closest('[data-ico]'), c = e.target.closest('[data-pc]'), s = e.target.closest('[data-ps]');
          if (i) state.patch.icon = i.dataset.ico; if (c) { state.patch.color = c.dataset.pc; $('patchColor').value = c.dataset.pc; } if (s) state.patch.style = s.dataset.ps;
          if (i || c || s) paintPatch();
        });
        $('patchForm').addEventListener('submit', (e) => {
          e.preventDefault();
          if (netSend({ type: 'patch', patch: state.patch })) { $('patchModal').classList.add('hidden'); showToast('Patch atualizado.', 'success'); } else showToast('Sem conexão com o servidor. Tente de novo em instantes.', 'warning');
        });
        $('spaceDangerBtn').addEventListener('click', (e) => {
          const sp = hub.spaces.get(state.editSpace); if (!sp || !sure(e.target, 'Apagar tudo mesmo?')) return;
          netSend({ type: 'sp-delete', sp: sp.id }); $('spaceModal').classList.add('hidden');
        });

        $('notifMode').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) { hub.notif.mode = b.dataset.mode; saveNotif(); } });
        $('notifSoundBtn').addEventListener('click', () => { hub.notif.sound = !hub.notif.sound; saveNotif(); });
        $('notifPushBtn').addEventListener('click', async () => {
          if (hub.notif.push) { hub.notif.push = false; saveNotif(); return; }
          if (!('Notification' in window)) { showToast('Este navegador não tem avisos. No iPhone, instale o Diecord na Tela de Início primeiro.', 'warning', [], 6000); return; }
          let p = Notification.permission; try { if (p === 'default') p = await Notification.requestPermission(); } catch (err) {}
          if (p !== 'granted') { showToast('Os avisos estão bloqueados. Libere no cadeado ao lado do endereço do site.', 'warning', [], 6000); return; }
          hub.notif.push = true; saveNotif();
        });
        const fw = $('feedWrap'); let depth = 0;
        const hasFile = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
        fw.addEventListener('dragenter', (e) => { if (hasFile(e)) { depth += 1; fw.classList.add('dropping'); } });
        fw.addEventListener('dragleave', (e) => { if (hasFile(e) && --depth <= 0) { depth = 0; fw.classList.remove('dropping'); } });
        fw.addEventListener('dragover', (e) => { if (hasFile(e)) e.preventDefault(); });
        fw.addEventListener('drop', (e) => { if (!hasFile(e)) return; e.preventDefault(); depth = 0; fw.classList.remove('dropping'); composers.hub.attach(e.dataTransfer.files[0]); });

        /* Configurações */
        $('pageConfig').addEventListener('click', (e) => {
          const b = e.target.closest('[data-cfg]'); if (!b) return;
          e.stopPropagation();
          const c = b.dataset.cfg;
          if (c === 'logout') { logout(); return; }
          if (c === 'profile') openWelcomeModal(true);
          else if (c === 'install') $('installAppBtn').click();
          else togglePopover(c, b.id, c === 'recPopover' ? updateRecUI : c === 'bellPopover' ? null : () => { enumerateMediaDevices(); if (c === 'videoPopover') refreshMiniPreview(); });
        });

        // Foto que o servidor já não tem: mostra as iniciais que estão atrás dela
        document.addEventListener('error', (e) => { if (e.target.matches && e.target.matches('.avatar img, .file-img, .cq img')) e.target.remove(); }, true);
        // Imagem que termina de carregar empurra a conversa: continua no fim se você estava no fim
        document.addEventListener('load', (e) => {
          if (!e.target.matches || !e.target.matches('.file-img')) return;
          const box = e.target.closest('.feed, .panel-scroll');
          if (box && box.scrollHeight - box.scrollTop - box.clientHeight < e.target.offsetHeight + 120) box.scrollTop = box.scrollHeight;
        }, true);
        document.addEventListener('visibilitychange', () => { if (!document.hidden && state.page === 'inicio') { hub.cur.unread[hub.ch] = 0; renderHub(); } });
        window.addEventListener('resize', () => { closePopovers(); const f = $('feed'); f.scrollTop = f.scrollHeight; });

        /* Dock */
        $('micToggleBtn').addEventListener('click', toggleMic);
        $('camToggleBtn').addEventListener('click', toggleCamera);
        $('deafBtn').addEventListener('click', () => setDeafened(!state.local.deafened));
        $('screenShareBtn').addEventListener('click', () => { closePopovers(); if (state.screen.active) stopScreenShare(true); else startRealScreen(); });
        $('raiseHandBtn').addEventListener('click', () => { state.local.handRaised = !state.local.handRaised; renderAll(); });
        $('reactionsBtn').addEventListener('click', (e) => { e.stopPropagation(); togglePopover('reactionsPopover', 'reactionsBtn'); });
        $('soundboardBtn').addEventListener('click', (e) => { e.stopPropagation(); togglePopover('soundboardPopover', 'soundboardBtn'); });
        $('recToggleBtn').addEventListener('click', () => { if (state.rec.state === 'inactive') startRecording(); else stopRecording(); });
        $('recMenuBtn').addEventListener('click', (e) => { e.stopPropagation(); togglePopover('recPopover', 'recSplitPill', updateRecUI); });
        $('audioMenuBtn').addEventListener('click', (e) => { e.stopPropagation(); togglePopover('audioPopover', 'micSplitPill', enumerateMediaDevices); });
        $('videoMenuBtn').addEventListener('click', (e) => {
          e.stopPropagation();
          togglePopover('videoPopover', 'camSplitPill', () => { enumerateMediaDevices(); refreshMiniPreview(); });
        });
        $('leaveBtn').addEventListener('click', () => leaveCall('ended', 'Você saiu da sala', 'Microfone, câmera e tela foram desligados.'));
        $('moreBtn').addEventListener('click', (e) => { e.stopPropagation(); togglePopover('morePopover', 'moreBtn'); });
        $('moreGrid').addEventListener('click', (e) => {
          const b = e.target.closest('[data-more]'); if (!b) return;
          e.stopPropagation(); closePopovers(); $(b.dataset.more).click();
        });
        document.addEventListener('pointerdown', (e) => { state.dragging = Boolean(e.target.closest && e.target.closest('input[type=range]')); });
        document.addEventListener('pointerup', () => { if (state.dragging) { state.dragging = false; renderPeople(); } });
        $('rejoinBtn').addEventListener('click', () => { state.activeView = 'call'; renderAll(); enterRoom(getActiveRoom().code); });

        /* Audio Popover */
        $('volumeSlider').addEventListener('input', (e) => { state.local.audioVolume = Number(e.target.value); $('volumeValue').textContent = `${state.local.audioVolume}%`; syncAllAudioGains(); renderTech(); });
        $('testAudioBtn').addEventListener('click', () => playParticipantTestTone('self-test'));
        const applyMicProcessing = () => {
          if (!state.streams.audio) return;
          state.streams.audio.getAudioTracks().forEach((t) => {
            if (t.applyConstraints) t.applyConstraints({ noiseSuppression: state.local.noiseSuppression, echoCancellation: state.local.echoCancellation }).catch(() => {});
          });
        };
        $('toggleNoiseBtn').addEventListener('click', () => { state.local.noiseSuppression = !state.local.noiseSuppression; $('toggleNoiseBtn').classList.toggle('on', state.local.noiseSuppression); $('toggleNoiseBtn').setAttribute('aria-pressed', String(state.local.noiseSuppression)); applyMicProcessing(); });
        $('toggleEchoBtn').addEventListener('click', () => { state.local.echoCancellation = !state.local.echoCancellation; $('toggleEchoBtn').classList.toggle('on', state.local.echoCancellation); $('toggleEchoBtn').setAttribute('aria-pressed', String(state.local.echoCancellation)); applyMicProcessing(); });
        $('audioInputSelect').addEventListener('change', (e) => { state.local.audioDeviceId = e.target.value; reacquireMic(); });
        $('audioOutputSelect').addEventListener('change', async (e) => {
          state.local.audioOutputId = e.target.value;
          const g = ensureAudioCtx();
          try {
            state.participants.forEach((p) => { if (p.audioEl && p.audioEl.setSinkId) p.audioEl.setSinkId(e.target.value || '').catch(() => {}); });
            if (g && typeof g.ctx.setSinkId === 'function') { await g.ctx.setSinkId(e.target.value || ''); showToast('Alto-falante trocado.', 'success'); }
            else showToast('Este navegador não permite trocar a saída de áudio.', 'warning');
          } catch (err) { showToast('Não foi possível usar essa saída de áudio.', 'warning'); }
        });
        $('videoInputSelect').addEventListener('change', (e) => { state.local.videoDeviceId = e.target.value; restartCamera(); });
        $('toggleDeafenBtn').addEventListener('click', () => setDeafened(!state.local.deafened));

        /* Video Popover */
        const applyResolution = () => {
          const vt = state.streams.video && state.streams.video.getVideoTracks()[0];
          if (vt && vt.applyConstraints) {
            const c = buildVideoConstraints(); delete c.deviceId;
            vt.applyConstraints(c).catch(() => restartCamera());
          }
        };
        $('res720Btn').addEventListener('click', () => { state.local.resolution = '720p'; $('res720Btn').classList.add('active'); $('res1080Btn').classList.remove('active'); applyResolution(); });
        $('res1080Btn').addEventListener('click', () => { state.local.resolution = '1080p'; $('res1080Btn').classList.add('active'); $('res720Btn').classList.remove('active'); applyResolution(); });
        $('toggleMirrorBtn').addEventListener('click', () => { state.local.mirror = !state.local.mirror; $('toggleMirrorBtn').classList.toggle('on', state.local.mirror); renderStage(); });

        /* Stage Delegation */
        $('stageInner').addEventListener('click', (e) => {
          if (e.target.closest('button[data-copy-link]')) { $('copyRoomCodeBtn').click(); return; }
          if (e.target.closest('button[data-share-link]')) {
            navigator.share({ title: 'Diecord', text: `Entre na minha sala: ${getActiveRoom().name}`, url: roomLink(getActiveRoom().code) }).catch(() => {});
            return;
          }
          if (e.target.closest('[data-watch]')) { setPage('chamada'); return; }
          if (e.target.closest('#barFullscreenBtn')) {
            const stage = e.target.closest('.screen-stage');
            if (stage && stage.requestFullscreen) stage.requestFullscreen().catch(() => {});
            return;
          }
          const pin = e.target.closest('button[data-pin]');
          if (pin) { state.pinnedId = state.pinnedId === pin.dataset.pin ? null : pin.dataset.pin; renderStage(); return; }
          const mixBtn = e.target.closest('button[data-open-mixer]');
          if (mixBtn) { e.stopPropagation(); const r = mixBtn.getBoundingClientRect(); openMixerPopover(mixBtn.dataset.openMixer, r.left - 240, r.bottom + 6); return; }
          if (e.target.closest('#barToggleAudioBtn')) {
            state.screen.audioEnabled = !state.screen.audioEnabled;
            if (state.streams.screen) state.streams.screen.getAudioTracks().forEach((t) => { t.enabled = state.screen.audioEnabled; });
            renderStage();
          } else if (e.target.closest('#barChangeSourceBtn')) startRealScreen();
          else if (e.target.closest('#barStopShareBtn')) stopScreenShare(true);
        });
        $('stageInner').addEventListener('contextmenu', (e) => {
          const card = e.target.closest('.tile[data-participant-card]');
          if (!card || card.dataset.participantCard === 'local') return;
          e.preventDefault();
          openMixerPopover(card.dataset.participantCard, e.clientX, e.clientY);
        });

        /* Mixer Popover */
        $('mixerCloseBtn').addEventListener('click', () => $('mixerPopover').classList.add('hidden'));
        $('mixerSlider').addEventListener('input', (e) => {
          const id = state.mixer.activeParticipantId; if (!id) return;
          const pref = getMixerPref(id); const v = Number(e.target.value);
          pref.volume = v; pref.muted = v === 0; if (v > 0) pref.prevVolume = v;
          saveMixerPrefs(); syncAllAudioGains(); renderMixerPopover(); renderStage(); renderPeople(); renderTech();
        });
        $('mixerMuteBtn').addEventListener('click', () => {
          const id = state.mixer.activeParticipantId; if (!id) return;
          const pref = getMixerPref(id);
          if (pref.muted) { pref.muted = false; pref.volume = pref.prevVolume || 100; }
          else { pref.prevVolume = pref.volume || 100; pref.muted = true; }
          saveMixerPrefs(); syncAllAudioGains(); renderMixerPopover(); renderStage(); renderPeople(); renderTech();
        });
        $('mixerSoloBtn').addEventListener('click', () => {
          const id = state.mixer.activeParticipantId; if (!id) return;
          state.mixer.soloId = state.mixer.soloId === id ? null : id;
          syncAllAudioGains(); renderMixerPopover(); renderStage(); renderPeople(); renderTech();
        });
        $('mixerTestBtn').addEventListener('click', () => { if (state.mixer.activeParticipantId) playParticipantTestTone(state.mixer.activeParticipantId); });
        $('mixerResetBtn').addEventListener('click', () => {
          const id = state.mixer.activeParticipantId; if (!id) return;
          state.mixer.prefs[id] = { volume: 100, prevVolume: 100, muted: false };
          if (state.mixer.soloId === id) state.mixer.soloId = null;
          saveMixerPrefs(); syncAllAudioGains(); renderMixerPopover(); renderStage(); renderPeople(); renderTech();
        });

        /* People Inline Mixer */
        $('peopleList').addEventListener('click', (e) => {
          const tog = e.target.closest('button[data-toggle-inline]');
          if (tog) { state.mixer.expandedRowId = state.mixer.expandedRowId === tog.dataset.toggleInline ? null : tog.dataset.toggleInline; renderPeople(); return; }
          const mBtn = e.target.closest('button[data-inline-mute]');
          if (mBtn) {
            const pref = getMixerPref(mBtn.dataset.inlineMute);
            if (pref.muted) { pref.muted = false; pref.volume = pref.prevVolume || 100; }
            else { pref.prevVolume = pref.volume || 100; pref.muted = true; }
            saveMixerPrefs(); syncAllAudioGains(); renderStage(); renderPeople(); renderTech(); return;
          }
          const sBtn = e.target.closest('button[data-inline-solo]');
          if (sBtn) {
            state.mixer.soloId = state.mixer.soloId === sBtn.dataset.inlineSolo ? null : sBtn.dataset.inlineSolo;
            syncAllAudioGains(); renderStage(); renderPeople(); renderTech(); return;
          }
        });
        $('peopleList').addEventListener('input', (e) => {
          const sl = e.target.closest('input[data-inline-slider]'); if (!sl) return;
          const pref = getMixerPref(sl.dataset.inlineSlider); const v = Number(sl.value);
          pref.volume = v; pref.muted = v === 0; if (v > 0) pref.prevVolume = v;
          saveMixerPrefs(); syncAllAudioGains(); renderStage(); renderTech();
          const pill = sl.closest('.person-card').querySelector('.vol-pill');
          if (pill) { pill.textContent = pref.muted ? 'Mudo' : `${pref.volume}%`; pill.className = `vol-pill tabular-nums ${pref.muted ? 'muted' : pref.volume > 100 ? 'boost' : ''}`; }
        });

        /* Reactions */
        $('reactionsGrid').innerHTML = REACTION_EMOJIS.map((em) => `<button type="button" class="emoji-btn" data-emoji="${em}">${em}</button>`).join('');
        $('reactionsGrid').addEventListener('click', (e) => {
          const b = e.target.closest('button[data-emoji]'); if (!b) return;
          spawnReaction(b.dataset.emoji, state.local.displayName);
          netSend({ type: 'event', kind: 'reaction', emoji: b.dataset.emoji });
        });
        $('toggleRxNameBtn').addEventListener('click', () => { state.fx.showNames = !state.fx.showNames; $('toggleRxNameBtn').classList.toggle('on', state.fx.showNames); });
        $('toggleRxHideBtn').addEventListener('click', () => { state.fx.hideReactions = !state.fx.hideReactions; $('toggleRxHideBtn').classList.toggle('on', state.fx.hideReactions); });


        /* Soundboard */
        $('sbStopAllBtn').addEventListener('click', stopAllSoundboardNodes);
        $('sbAddSoundBtn').addEventListener('click', () => openSoundModal(null));
        $('sbFilterAllBtn').addEventListener('click', () => { state.fx.sbFilter = 'all'; renderSoundboard(); });
        $('sbFilterCustomBtn').addEventListener('click', () => { state.fx.sbFilter = 'custom'; renderSoundboard(); });
        $('sbVolSlider').addEventListener('input', (e) => { state.fx.sbVolume = Number(e.target.value); $('sbVolValue').textContent = `${state.fx.sbVolume}%`; syncAllAudioGains(); renderTech(); });
        $('toggleSbMuteBtn').addEventListener('click', () => { state.fx.sbMuted = !state.fx.sbMuted; $('toggleSbMuteBtn').classList.toggle('on', state.fx.sbMuted); syncAllAudioGains(); renderDock(); renderTech(); });
        $('toggleSbLogBtn').addEventListener('click', () => { state.fx.sbLogChat = !state.fx.sbLogChat; $('toggleSbLogBtn').classList.toggle('on', state.fx.sbLogChat); });

        $('soundGrid').addEventListener('click', (e) => {
          if (e.target.closest('#sbAddCardBtn')) { openSoundModal(null); return; }
          const editBtn = e.target.closest('button[data-edit-sound]');
          if (editBtn) {
            const item = state.fx.customSounds.find((x) => x.id === editBtn.dataset.editSound);
            if (item) openSoundModal(item);
            return;
          }
          const delBtn = e.target.closest('button[data-del-sound]');
          if (delBtn) {
            const id = delBtn.dataset.delSound;
            const idx = state.fx.customSounds.findIndex((x) => x.id === id);
            if (idx === -1) return;
            const [removed] = state.fx.customSounds.splice(idx, 1);
            removeCustomSoundFromDB(id);
            renderSoundboard(); renderTech();
            if (state.fx.undoTimerId) clearTimeout(state.fx.undoTimerId);
            state.fx.undoSnapshot = removed;
            const toast = showToast(`Som "${removed.name}" removido.`, 'warning', [
              { label: 'Desfazer', primary: true, onClick: () => {
                if (!state.fx.undoSnapshot) return;
                state.fx.customSounds.push(state.fx.undoSnapshot);
                persistCustomSound(state.fx.undoSnapshot);
                state.fx.undoSnapshot = null;
                renderSoundboard(); renderTech();
              }}
            ], 5000);
            state.fx.undoTimerId = toast.timer;
            return;
          }
          const playBtn = e.target.closest('button[data-play-sound]');
          if (playBtn) {
            const item = getAllSounds().find((x) => x.id === playBtn.dataset.playSound);
            if (item) playSoundItem(item);
          }
        });

        /* Add/Edit Sound Modal */
        $('closeSoundModalBtn').addEventListener('click', () => { cleanupSoundMicRecorder(); $('soundModal').classList.add('hidden'); });
        $('cancelSoundBtn').addEventListener('click', () => { cleanupSoundMicRecorder(); $('soundModal').classList.add('hidden'); });
        $('sndTabFile').addEventListener('click', () => setSoundEditorMode('file'));
        $('sndTabMic').addEventListener('click', () => setSoundEditorMode('mic'));
        $('sndTabSynth').addEventListener('click', () => setSoundEditorMode('synth'));
        $('sndVolSlider').addEventListener('input', (e) => { $('sndVolVal').textContent = `${e.target.value}%`; });

        const handleFileChosen = async (file) => {
          $('sndError').textContent = '';
          if (!file) return;
          if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|oga|opus|webm|m4a|aac|flac)$/i.test(file.name)) { $('sndError').textContent = 'Este arquivo não é de áudio. Use MP3, WAV, OGG ou M4A.'; return; }
          if (file.size > MAX_SOUND_BYTES) { $('sndError').textContent = 'Arquivo excede o limite de 5 MB.'; return; }
          try {
            const ab = await file.arrayBuffer();
            const decoded = await safeDecodeAudio(ab);
            state.soundEditor.rawBuffer = ab.slice(0);
            state.soundEditor.decodedBuffer = decoded;
            state.soundEditor.fileName = file.name;
            state.soundEditor.duration = decoded.duration;
            state.soundEditor.trimStart = 0;
            state.soundEditor.trimEnd = decoded.duration;
            $('sndFileName').textContent = file.name;
            $('sndFileDur').textContent = `${decoded.duration.toFixed(2)}s`;
            $('sndTrimStart').value = '0'; $('sndTrimEnd').value = '100';
            $('sndTrimStartVal').textContent = '0.00s';
            $('sndTrimEndVal').textContent = `${decoded.duration.toFixed(2)}s`;
            $('sndFileInfo').classList.remove('hidden');
            drawWaveform($('sndWaveCanvas'), decoded, 0, decoded.duration);
          } catch (err) {
            $('sndError').textContent = 'Não deu para abrir este áudio. Tente converter para MP3.';
          }
        };

        $('sndDropzone').addEventListener('click', () => $('sndFileInput').click());
        $('sndDropzone').addEventListener('dragover', (e) => { e.preventDefault(); $('sndDropzone').classList.add('dragover'); });
        $('sndDropzone').addEventListener('dragleave', () => $('sndDropzone').classList.remove('dragover'));
        $('sndDropzone').addEventListener('drop', (e) => { e.preventDefault(); $('sndDropzone').classList.remove('dragover'); handleFileChosen(e.dataTransfer.files[0]); });
        $('sndFileInput').addEventListener('change', (e) => handleFileChosen(e.target.files[0]));

        const syncTrimSliders = (changed) => {
          const se = state.soundEditor; if (!se.decodedBuffer || se.duration <= 0) return;
          let sSec = (Number($('sndTrimStart').value) / 100) * se.duration;
          let eSec = (Number($('sndTrimEnd').value) / 100) * se.duration;
          if (changed === 'start' && eSec - sSec < 0.05) { sSec = Math.max(0, eSec - 0.05); $('sndTrimStart').value = String((sSec / se.duration) * 100); }
          if (changed === 'end' && eSec - sSec < 0.05) { eSec = Math.min(se.duration, sSec + 0.05); $('sndTrimEnd').value = String((eSec / se.duration) * 100); }
          se.trimStart = sSec; se.trimEnd = eSec;
          $('sndTrimStartVal').textContent = `${sSec.toFixed(2)}s`;
          $('sndTrimEndVal').textContent = `${eSec.toFixed(2)}s`;
          drawWaveform($('sndWaveCanvas'), se.decodedBuffer, sSec, eSec);
        };
        $('sndTrimStart').addEventListener('input', () => syncTrimSliders('start'));
        $('sndTrimEnd').addEventListener('input', () => syncTrimSliders('end'));

        $('sndMicDemoBtn').addEventListener('click', async () => {
          const wav = generateDemoWavBuffer();
          state.soundEditor.rawBuffer = wav.slice(0);
          const decoded = await safeDecodeAudio(wav);
          state.soundEditor.decodedBuffer = decoded;
          state.soundEditor.duration = decoded.duration;
          state.soundEditor.trimStart = 0;
          state.soundEditor.trimEnd = decoded.duration;
          $('sndMicReadyNote').classList.remove('hidden');
          
        });

        $('sndMicRecordBtn').addEventListener('click', async () => {
          const se = state.soundEditor;
          if (se.micRecorder && se.micRecorder.state === 'recording') {
            cleanupSoundMicRecorder(); return;
          }
          try {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new TypeError('Indisponível');
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            se.micStream = stream; se.micChunks = []; se.micSecondsLeft = 15;
            const mr = new MediaRecorder(stream);
            mr.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) se.micChunks.push(ev.data); };
            mr.onstop = async () => {
              if (!se.micChunks.length) return;
              const blob = new Blob(se.micChunks, { type: mr.mimeType || 'audio/webm' });
              const ab = await blob.arrayBuffer();
              se.rawBuffer = ab.slice(0);
              try {
                se.decodedBuffer = await safeDecodeAudio(ab);
                se.duration = se.decodedBuffer.duration;
                se.trimStart = 0; se.trimEnd = se.duration;
                $('sndMicReadyNote').classList.remove('hidden');
              } catch (err) {}
            };
            mr.start(); se.micRecorder = mr;
            // Barra de nível durante a gravação (antes ficava parada)
            const g = ensureAudioCtx();
            if (g) {
              const an = g.ctx.createAnalyser(); an.fftSize = 256;
              const src = g.ctx.createMediaStreamSource(stream); src.connect(an);
              const buf = new Uint8Array(an.frequencyBinCount);
              const meter = () => {
                if (se.micStream !== stream) { src.disconnect(); return; }
                an.getByteFrequencyData(buf);
                $('sndMicMeter').style.width = `${Math.min(100, buf.reduce((x, y) => x + y, 0) / buf.length * 2)}%`;
                se.micAnalyserRaf = requestAnimationFrame(meter);
              };
              meter();
            }
            $('sndMicRecordBtn').textContent = 'Parar gravação';
            $('sndMicCountdown').textContent = '15s';
            se.micTimerId = setInterval(() => {
              se.micSecondsLeft -= 1;
              $('sndMicCountdown').textContent = `${Math.max(0, se.micSecondsLeft)}s`;
              if (se.micSecondsLeft <= 0) cleanupSoundMicRecorder();
            }, 1000);
          } catch (err) {
            showToast(describeMediaError(err, 'microfone'), 'warning');
          }
        });

        $('sndSynthPreset').addEventListener('change', (e) => {
          const p = SYNTH_PRESETS[e.target.value]; if (!p) return;
          $('sndSynthWave').value = p.wave;
          $('sndSynthFreq').value = String(p.freq); $('sndSynthFreqVal').textContent = `${p.freq} Hz`;
          $('sndSynthDur').value = String(p.dur); $('sndSynthDurVal').textContent = `${p.dur.toFixed(2)}s`;
          $('sndSynthPulses').value = String(p.pulses); $('sndSynthPulsesVal').textContent = String(p.pulses);
          drawSynthEnvelope();
        });
        ['sndSynthFreq', 'sndSynthDur', 'sndSynthPulses'].forEach((id) => {
          $(id).addEventListener('input', () => {
            $('sndSynthFreqVal').textContent = `${$('sndSynthFreq').value} Hz`;
            $('sndSynthDurVal').textContent = `${Number($('sndSynthDur').value).toFixed(2)}s`;
            $('sndSynthPulsesVal').textContent = $('sndSynthPulses').value;
            drawSynthEnvelope();
          });
        });

        $('sndEmojiGrid').addEventListener('click', (e) => {
          const b = e.target.closest('button[data-snd-emoji]'); if (!b) return;
          state.soundEditor.emoji = b.dataset.sndEmoji;
          Array.from($('sndEmojiGrid').children).forEach((el) => el.classList.toggle('selected', el.dataset.sndEmoji === state.soundEditor.emoji));
        });
        $('sndColorGrid').addEventListener('click', (e) => {
          const b = e.target.closest('button[data-snd-color]'); if (!b) return;
          state.soundEditor.color = b.dataset.sndColor;
          Array.from($('sndColorGrid').children).forEach((el) => el.classList.toggle('selected', el.dataset.sndColor === state.soundEditor.color));
          if (state.soundEditor.mode === 'synth') drawSynthEnvelope();
        });

        $('sndPreviewBtn').addEventListener('click', () => {
          const se = state.soundEditor;
          if (se.mode !== 'synth' && !se.rawBuffer) { $('sndError').textContent = 'Escolha um arquivo ou grave um áudio primeiro.'; return; }
          $('sndError').textContent = '';
          const temp = {
            id: 'preview-temp', name: 'Prévia', emoji: se.emoji, color: se.color,
            volume: Number($('sndVolSlider').value),
            mode: se.mode === 'synth' ? 'synth' : 'file',
            rawBuffer: se.rawBuffer, trimStart: se.trimStart, trimEnd: se.trimEnd,
            synth: { preset: $('sndSynthPreset').value, wave: $('sndSynthWave').value, freq: Number($('sndSynthFreq').value), dur: Number($('sndSynthDur').value), pulses: Number($('sndSynthPulses').value) }
          };
          playSoundItem(temp);
        });

        $('soundForm').addEventListener('submit', (e) => {
          e.preventDefault();
          const se = state.soundEditor;
          const name = $('sndNameInput').value.trim();
          const hotkey = $('sndHotkeyInput').value.trim().toLowerCase();
          if (name.length < 2 || name.length > 24) { $('sndError').textContent = 'Nome deve ter entre 2 e 24 caracteres.'; return; }
          if (hotkey && getAllSounds().some((s) => s.id !== se.editingId && (s.hotkey || '').toLowerCase() === hotkey)) {
            $('sndError').textContent = `A tecla "${hotkey.toUpperCase()}" já está em uso.`; return;
          }
          const existing = se.editingId ? state.fx.customSounds.find((x) => x.id === se.editingId) : null;
          const rawBuf = se.rawBuffer ? se.rawBuffer.slice(0) : (existing ? existing.rawBuffer : null);
          if (se.mode !== 'synth' && !rawBuf) { $('sndError').textContent = 'Adicione um arquivo ou grave um áudio.'; return; }

          const rec = {
            id: existing ? existing.id : `cs-${Date.now()}`,
            builtin: false,
            name, hotkey, emoji: se.emoji, color: se.color,
            volume: Number($('sndVolSlider').value),
            mode: se.mode === 'synth' ? 'synth' : 'file',
            rawBuffer: se.mode === 'synth' ? null : rawBuf,
            fileName: se.fileName || (existing ? existing.fileName : ''),
            duration: se.duration || (existing ? existing.duration : 0),
            trimStart: se.trimStart || 0,
            trimEnd: se.trimEnd || (se.duration || 1),
            synth: se.mode === 'synth' ? {
              preset: $('sndSynthPreset').value, wave: $('sndSynthWave').value,
              freq: Number($('sndSynthFreq').value), dur: Number($('sndSynthDur').value),
              pulses: Number($('sndSynthPulses').value)
            } : null
          };

          if (existing) {
            const idx = state.fx.customSounds.findIndex((x) => x.id === existing.id);
            state.fx.customSounds[idx] = rec;
            state.fx.decodedCache.delete(existing.id);
          } else {
            state.fx.customSounds.push(rec);
          }
          persistCustomSound(rec);
          cleanupSoundMicRecorder();
          $('soundModal').classList.add('hidden');
          showToast(`Som "${name}" salvo!`, 'success');
          renderSoundboard(); renderTech();
        });

        /* Recording Popover */
        $('recSrcRoom').addEventListener('click', () => { state.rec.source = 'room'; $('recSrcRoom').classList.add('active'); $('recSrcScreen').classList.remove('active'); $('recSrcCam').classList.remove('active'); });
        $('recSrcScreen').addEventListener('click', () => { state.rec.source = 'screen'; $('recSrcScreen').classList.add('active'); $('recSrcRoom').classList.remove('active'); $('recSrcCam').classList.remove('active'); });
        $('recSrcCam').addEventListener('click', () => { state.rec.source = 'cam'; $('recSrcCam').classList.add('active'); $('recSrcRoom').classList.remove('active'); $('recSrcScreen').classList.remove('active'); });
        $('recQ720').addEventListener('click', () => { state.rec.quality = '720p'; $('recQ720').classList.add('active'); $('recQ1080').classList.remove('active'); });
        $('recQ1080').addEventListener('click', () => { state.rec.quality = '1080p'; $('recQ1080').classList.add('active'); $('recQ720').classList.remove('active'); });
        $('recIncMicBtn').addEventListener('click', () => { state.rec.includeMic = !state.rec.includeMic; $('recIncMicBtn').classList.toggle('on', state.rec.includeMic); syncAllAudioGains(); });
        $('recIncRoomBtn').addEventListener('click', () => { state.rec.includeRoom = !state.rec.includeRoom; $('recIncRoomBtn').classList.toggle('on', state.rec.includeRoom); syncAllAudioGains(); });
        $('recIncScreenBtn').addEventListener('click', () => { state.rec.includeScreen = !state.rec.includeScreen; $('recIncScreenBtn').classList.toggle('on', state.rec.includeScreen); syncAllAudioGains(); });
        $('recStartStopBtn').addEventListener('click', () => { if (state.rec.state === 'inactive') startRecording(); else stopRecording(); });
        $('recPauseBtn').addEventListener('click', togglePauseRecording);
        $('headerRecPauseBtn').addEventListener('click', togglePauseRecording);
        $('headerRecStopBtn').addEventListener('click', stopRecording);
        $('recSavedList').addEventListener('click', (e) => {
          const p = e.target.closest('button[data-rec-play]'); if (p) openPreviewModal(p.dataset.recPlay);
          const d = e.target.closest('button[data-rec-dl]'); if (d) downloadRecording(d.dataset.recDl);
          const x = e.target.closest('button[data-rec-del]'); if (x) deleteRecording(x.dataset.recDel);
        });
        $('closePreviewBtn').addEventListener('click', () => { $('previewVideo').pause(); $('previewModal').classList.add('hidden'); });
        $('previewDownloadBtn').addEventListener('click', () => { if (state.rec.previewId) downloadRecording(state.rec.previewId); });

        /* Outside click & Device change */
        document.addEventListener('click', (e) => {
          // Se o elemento clicado foi removido por um re-render (ex.: excluir som), não fecha o popover
          if (!document.contains(e.target)) return;
          if (!e.target.closest('.popover') && !e.target.closest('#dock') && !e.target.closest('[data-nav="sons"]') && !e.target.closest('[data-open-mixer]') && !e.target.closest('.modal-overlay') && !e.target.closest('.toast')) {
            closePopovers();
          }
        });
        try {
          if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
            navigator.mediaDevices.addEventListener('devicechange', () => {
              clearTimeout(state.deviceDebounceId);
              state.deviceDebounceId = setTimeout(enumerateMediaDevices, 350);
            });
          }
        } catch (err) {}

        /* Keyboard Shortcuts Hygiene */
        window.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') { handleCloseTopmostOverlay(); return; }
          if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
          const active = document.activeElement;
          if (active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)) return;
          if (anyModalOpen() || !state.profileConfirmed || !inCall()) return;

          const k = e.key.toLowerCase();
          if (cineKey(e, k)) return;
          if (!$('soundboardPopover').classList.contains('hidden')) {
            const sound = getAllSounds().find((s) => (s.hotkey || '').toLowerCase() === k);
            if (sound) { playSoundItem(sound); return; }
          }
          if (k === 'm') toggleMic();
          else if (k === 'v') toggleCamera();
          else if (k === 's') { if (state.screen.active) stopScreenShare(true); else startRealScreen(); }
          else if (k === 'g') { if (state.rec.state === 'inactive') startRecording(); else stopRecording(); }
          else if (k === 'r') togglePopover('reactionsPopover', 'reactionsBtn');
          else if (k === 'b') togglePopover('soundboardPopover', 'soundboardBtn');
          else if (k === 'p') openRightPanel('people');
          else if (k === 'c') { e.preventDefault(); openRightPanel('chat'); }   // sem isso o 'c' caía no campo de texto
        });

        // Fechar a página durante uma gravação perderia o arquivo
        window.addEventListener('beforeunload', (e) => { if (state.rec.state !== 'inactive') { e.preventDefault(); e.returnValue = ''; } });
        window.addEventListener('online', () => { if (!state.net.ws) { state.net.retry = 0; if (access.now) netConnect(); } });
        document.addEventListener('visibilitychange', watchAway);
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) return;
          if (state.net.room) requestWakeLock();
          if (!state.net.ws && access.now) { state.net.retry = 0; netConnect(); }
        });
        // Com uma janela aberta, o fundo não recebe foco nem cliques
        const syncInert = () => { $('appShell').inert = anyModalOpen(); };
        const mo = new MutationObserver(syncInert);
        document.querySelectorAll('.modal-overlay').forEach((el) => mo.observe(el, { attributes: true, attributeFilter: ['class'] }));
        syncInert();

        window.addEventListener('pagehide', () => {
          try { if (state.net.ws) state.net.ws.close(); } catch (err) {}
          state.rec.saved.forEach((r) => { try { URL.revokeObjectURL(r.url); } catch (err) {} });
          stopRecording();
          stopScreenShare(false);
        });
      }

      function initApp() {
        try { localStorage.removeItem(MIXER_KEY); } catch (err) {}
        initIndexedDB();
        loadRooms();
        try {
          state.gaming = localStorage.getItem(GAMING_KEY) === '1';
          hub.sp = localStorage.getItem(LASTSP_KEY) || '';
          const n = JSON.parse(localStorage.getItem(NOTIF_KEY) || 'null');
          if (n) hub.notif = { mode: ['all', 'mention', 'none'].includes(n.mode) ? n.mode : 'all', sound: n.sound !== false, push: n.push === true && 'Notification' in window && Notification.permission === 'granted' };
        } catch (err) {}

        try {
          const params = new URLSearchParams(window.location.search);
          const rc = params.get('room');
          if (rc && /^[a-z0-9-]{3,32}$/i.test(rc)) {
            const clean = rc.toLowerCase(); state.fromLink = true; state.activeView = 'call';
            const existing = state.meetRooms.find((r) => r.code === clean);
            if (existing) state.activeRoomId = existing.id;
            else if (clean.startsWith('srv-')) state.activeRoomId = clean;   // sala de um servidor: o nome chega ao conectar
            else {
              const room = { id: `meet-${Date.now()}`, name: `Sala ${clean}`, code: clean, link: true };
              state.meetRooms.unshift(room); saveRooms();
              state.activeRoomId = room.id;
            }
          }
        } catch (err) {}

        try {
          const raw = localStorage.getItem(PROFILE_KEY);
          if (raw) {
            const p = JSON.parse(raw);
            if (p && p.displayName && p.displayName.length >= 2) {
              state.local.displayName = String(p.displayName).slice(0, 28);
              state.local.initials = getInitials(p.displayName);
              state.local.avatarColor = COLOR_OK.test(p.avatarColor || '') ? p.avatarColor : AVATAR_COLORS[0];
              setAvatar(state.local, p.avatar);
              state.local.known = true;
            }
          }
        } catch (err) {}

        bindEvents();
        bindCine();
        setupInstall();
        state.callTimerId = setInterval(() => {
          if (state.activeView !== 'call' || !state.net.room) return;   // não conta na sala de espera
          state.callSeconds += 1;
          $('callTimer').textContent = formatTimer(state.callSeconds);
        }, 1000);

        // Navegadores só liberam áudio após um clique/tecla
        const unlockAudio = () => {
          const g = ensureAudioCtx();
          if (g && g.ctx.state === 'running') {
            state.participants.forEach((p) => { if (p.audioEl) p.audioEl.play().catch(() => {}); });
          }
        };
        window.addEventListener('pointerdown', unlockAudio, true);
        window.addEventListener('keydown', unlockAudio, true);

        renderAll();
        // Volta sozinho se este aparelho já entrou; um link para outro servidor sempre pede a senha dele
        const linkServer = (new URLSearchParams(location.search).get('servidor') || '').trim().slice(0, 40), t = savedTicket();
        try { $('accessServer').value = linkServer || localStorage.getItem(NAME_KEY) || ''; } catch (err) {}
        const back = t && t.ticket && state.local.known && (t.admin || !linkServer || linkServer.toLowerCase() === String(t.server).toLowerCase());
        access.admin = Boolean(back && t.admin);
        openWelcomeModal(false);
        if (back) {
          try { access.keep = Boolean(localStorage.getItem(PASS_KEY)); } catch (err) {}
          $('accessKeep').checked = access.keep; access.now = { ticket: t.ticket }; gateBusy(true); netConnect();
        }

        // Mantém o servidor acordado e a conexão viva (Render desliga após 15 min sem tráfego)
        setInterval(() => netSend({ type: 'ping' }), 4 * 60 * 1000);
        // Qualidade das conexões
        setInterval(() => { if (state.participants.length) { updateConnectionQuality(); netSyncMedia(); } }, 2000);
      }

      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp);
      else initApp();
    })();
  