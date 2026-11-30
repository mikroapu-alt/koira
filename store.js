'use strict';
// Pysyvä tallennus: Upstash Redis (REST) jos ympäristömuuttujat on asetettu,
// muuten paikallinen JSON-tiedosto (data/store.json) – riittää omalla koneella pelaamiseen.
const fs = require('fs');
const path = require('path');

const URL_ = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/$/, '');
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const REMOTE = !!(URL_ && TOKEN);

async function redis(args) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error('Upstash: ' + (j.error || res.status));
  return j.result;
}
async function pipeline(cmds) {
  if (!cmds.length) return [];
  const res = await fetch(URL_ + '/pipeline', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds),
  });
  const j = await res.json().catch(() => []);
  if (!res.ok) throw new Error('Upstash: ' + res.status);
  return j.map(x => x.result);
}

// --- paikallinen tiedosto
const FILE = path.join(__dirname, 'data', 'store.json');
let local = null, saveTimer = null;
function loadLocal() {
  if (local) return local;
  try { local = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { local = { kv: {}, sets: {} }; }
  return local;
}
function saveLocal() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushLocal, 300);
}

function flushLocal() {
  if (!local || !saveTimer) return;
  clearTimeout(saveTimer); saveTimer = null;
  try { fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(local)); } catch (e) { console.error('store save:', e.message); }
}
if (!REMOTE) for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { flushLocal(); process.exit(0); });

const P = 'koira:';
const store = {
  remote: REMOTE,
  async get(key) {
    if (REMOTE) { const v = await redis(['GET', P + key]); return v == null ? null : JSON.parse(v); }
    const v = loadLocal().kv[key]; return v === undefined ? null : JSON.parse(JSON.stringify(v));
  },
  async set(key, val) {
    if (REMOTE) return redis(['SET', P + key, JSON.stringify(val)]);
    loadLocal().kv[key] = val; saveLocal();
  },
  async del(key) {
    if (REMOTE) return redis(['DEL', P + key]);
    delete loadLocal().kv[key]; saveLocal();
  },
  async mget(keys) {
    if (!keys.length) return [];
    if (REMOTE) { const vs = await redis(['MGET', ...keys.map(k => P + k)]); return vs.map(v => v == null ? null : JSON.parse(v)); }
    const kv = loadLocal().kv; return keys.map(k => kv[k] === undefined ? null : JSON.parse(JSON.stringify(kv[k])));
  },
  async mset(obj) {
    const ks = Object.keys(obj); if (!ks.length) return;
    if (REMOTE) return pipeline(ks.map(k => ['SET', P + k, JSON.stringify(obj[k])]));
    const kv = loadLocal().kv; ks.forEach(k => { kv[k] = obj[k]; }); saveLocal();
  },
  async sadd(set, member) {
    if (REMOTE) return redis(['SADD', P + set, member]);
    const s = loadLocal().sets; (s[set] || (s[set] = [])).includes(member) || s[set].push(member); saveLocal();
  },
  async smembers(set) {
    if (REMOTE) return (await redis(['SMEMBERS', P + set])) || [];
    return (loadLocal().sets[set] || []).slice();
  },
};

module.exports = store;
