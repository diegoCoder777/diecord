/*
 * Histórico permanente (opcional): PostgreSQL apontado por DATABASE_URL (ex.: plano gratuito do Neon).
 * Sem DATABASE_URL o Diecord funciona igual, só que guarda tudo na memória e perde ao reiniciar.
 */
'use strict';

let pool = null, chain = Promise.resolve(), pending = 0;
const db = { on: false };

db.init = async function init() {
  const url = (process.env.DATABASE_URL || '').trim().replace(/^psql\s+/, '').replace(/^["']|["']$/g, '');
  if (!url) return null;
  const { Pool } = require('pg');
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
  // Conexões ociosas fecham logo, para o banco gratuito poder dormir
  pool = new Pool({ connectionString: local ? url : url.replace(/([?&])(sslmode|channel_binding)=[^&]*&?/g, '$1').replace(/[?&]$/, ''), ssl: local ? false : { rejectUnauthorized: true }, max: 3, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
  pool.on('error', (e) => console.warn('Banco:', e.message));
  for (let i = 1; ; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS spaces (id text PRIMARY KEY, data jsonb NOT NULL, ts bigint NOT NULL);
        CREATE TABLE IF NOT EXISTS members (sp text NOT NULL, uid text NOT NULL, tag text NOT NULL DEFAULT '', data jsonb NOT NULL, PRIMARY KEY (sp, uid));
        CREATE TABLE IF NOT EXISTS messages (id text PRIMARY KEY, sp text NOT NULL, ch text NOT NULL, ts bigint NOT NULL, pin boolean NOT NULL DEFAULT false, data jsonb NOT NULL);
        CREATE TABLE IF NOT EXISTS files (id text PRIMARY KEY, name text NOT NULL, size int NOT NULL, image text NOT NULL, ts bigint NOT NULL, data bytea NOT NULL);
        CREATE TABLE IF NOT EXISTS avatars (id text PRIMARY KEY, data bytea NOT NULL);
        CREATE TABLE IF NOT EXISTS settings (id text PRIMARY KEY, data jsonb NOT NULL);`);
      const [spaces, members, messages, files, avatars, settings] = await Promise.all([
        pool.query('SELECT id, data FROM spaces ORDER BY ts'), pool.query('SELECT sp, uid, tag, data FROM members'),
        pool.query('SELECT id, sp, ch, ts, pin, data FROM messages ORDER BY ts'), pool.query('SELECT id, name, size, image FROM files ORDER BY ts'), pool.query('SELECT id FROM avatars'), pool.query('SELECT id, data FROM settings')
      ]);
      db.on = true;
      console.log(`Banco conectado: ${spaces.rowCount} servidores, ${messages.rowCount} mensagens`);
      return { spaces: spaces.rows, members: members.rows, messages: messages.rows, files: files.rows, avatars: avatars.rows, settings: settings.rows };
    } catch (err) {
      console.warn(`Banco indisponível (tentativa ${i} de 3): ${err.message}`);
      if (i >= 3) { console.warn('Seguindo sem banco: nada será guardado até o próximo reinício.'); return null; }
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
};

// Gravações em fila, na ordem em que aconteceram; uma falha não derruba o app
function write(sql, args) {
  if (!db.on) return;
  if (pending > 2000) { console.warn('Banco: fila cheia, gravação descartada'); return; }
  pending += 1;
  chain = chain.then(async () => {
    for (let i = 1; i <= 3; i++) {
      try { await pool.query(sql, args); break; } catch (err) {
        if (i === 3) console.warn('Banco: não gravou:', err.message); else await new Promise((r) => setTimeout(r, 800 * i));
      }
    }
    pending -= 1;
  });
}
const J = JSON.stringify;
db.saveSpace = (id, data) => write('INSERT INTO spaces VALUES ($1,$2,$3) ON CONFLICT (id) DO UPDATE SET data = $2', [id, J(data), Date.now()]);
db.saveSetting = (id, data) => write('INSERT INTO settings VALUES ($1,$2) ON CONFLICT (id) DO UPDATE SET data = $2', [id, J(data)]);
db.dropSpace = (id) => { write('DELETE FROM messages WHERE sp = $1', [id]); write('DELETE FROM members WHERE sp = $1', [id]); write('DELETE FROM spaces WHERE id = $1', [id]); };
db.saveMember = (sp, uid, tag, data) => write('INSERT INTO members VALUES ($1,$2,$3,$4) ON CONFLICT (sp, uid) DO UPDATE SET tag = $3, data = $4', [sp, uid, tag, J(data)]);
db.dropMember = (sp, uid) => write('DELETE FROM members WHERE sp = $1 AND uid = $2', [sp, uid]);
db.saveMessage = (sp, ch, m) => write('INSERT INTO messages VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING', [m.id, sp, ch, m.ts, m.pin, J({ uid: m.uid, name: m.name, color: m.color, av: m.av, text: m.text.replace(/\u0000/g, ''), file: m.file, ...(m.adm ? { adm: true } : {}) })]);
db.pinMessage = (id, on) => write('UPDATE messages SET pin = $2 WHERE id = $1', [id, on]);
db.dropMessage = (id) => write('DELETE FROM messages WHERE id = $1', [id]);
db.dropChannel = (sp, ch) => write('DELETE FROM messages WHERE sp = $1 AND ch = $2', [sp, ch]);
db.saveFile = (id, f) => write('INSERT INTO files VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING', [id, f.name, f.size, f.image, Date.now(), f.buf]);
db.dropFile = (id) => write('DELETE FROM files WHERE id = $1', [id]);
db.saveAvatar = (id, buf) => write('INSERT INTO avatars VALUES ($1,$2) ON CONFLICT (id) DO NOTHING', [id, buf]);
db.read = async (table, id) => {   // table vem só do próprio servidor: 'files' ou 'avatars'
  if (!db.on) return null;
  try { const r = await pool.query(`SELECT data FROM ${table === 'files' ? 'files' : 'avatars'} WHERE id = $1`, [id]); return r.rowCount ? r.rows[0].data : null; } catch (err) { console.warn('Banco: não leu:', err.message); return null; }
};
db.flush = () => chain;

module.exports = db;
