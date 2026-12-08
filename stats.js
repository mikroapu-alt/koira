'use strict';
// Tunnukset (nimimerkki + PIN) ja kaikkien aikojen tilastot.
const crypto = require('crypto');
const store = require('./store');

class AuthError extends Error {}

const keyOf = name => String(name || '').trim().toLowerCase().normalize('NFC');
const cleanNick = s => String(s || '').replace(/[<>]/g, '').trim().slice(0, 16);

function hashPin(pin, salt) {
  return crypto.scryptSync(String(pin), salt, 32).toString('hex');
}

// --- istunnot (välimuisti + pysyvä tallennus)
const sessions = new Map(); // token -> { k, name }
async function resolve(tok) {
  tok = String(tok || '');
  if (!/^[a-f0-9]{32}$/.test(tok)) return null;
  if (sessions.has(tok)) return sessions.get(tok);
  const s = await store.get('sess:' + tok);
  if (s) sessions.set(tok, s);
  return s;
}
async function newSession(k, name) {
  const tok = crypto.randomBytes(16).toString('hex');
  const s = { k, name };
  sessions.set(tok, s);
  await store.set('sess:' + tok, { ...s, t: Date.now() });
  return tok;
}

// --- kirjautumisyritysten rajoitus
const fails = new Map(); // k -> { n, until }
function checkLock(k) {
  const f = fails.get(k);
  if (f && f.until > Date.now()) throw new AuthError(`Liian monta väärää PIN-koodia. Yritä uudelleen ${Math.ceil((f.until - Date.now()) / 60000)} min päästä.`);
}
function failed(k) {
  const f = fails.get(k) || { n: 0, until: 0 };
  f.n++;
  if (f.n >= 5) { f.until = Date.now() + 5 * 60000; f.n = 0; }
  fails.set(k, f);
}

async function nameTaken(name) {
  const k = keyOf(cleanNick(name));
  if (!k) return false;
  return !!(await store.get('user:' + k));
}

// ---------------------------------------------------------------- tilastot pelin aikana
function blank() {
  return {
    p1Wins: 0, p1Cards: 0, warsWon: 0, risks: 0, riskWins: 0,
    takes: 0, cardsTaken: 0, biggestTake: 0, maxHand: 0, discards: 0, runs: 0, longestRun: 0, trumps: 0,
  };
}
function blankM() {
  return { attacks: 0, attackCards: 0, defends: 0, beats: 0, allBeaten: 0, takes: 0, cardsTaken: 0, biggestTake: 0, maijaGot: 0, maijaGiven: 0, biggestAttack: 0, maxHand: 0 };
}
function start(r) {
  const maija = r.gameType === 'maija';
  r.gs = { t0: Date.now(), seen: 0, war: false, maija, per: r.seats.map(maija ? blankM : blank) };
}
function trackMaija(g, gs) {
  const fresh = (g.events || []).filter(e => e.n > gs.seen);
  gs.seen = g.evn || 0;
  const P = i => gs.per[i] || (gs.per[i] = blankM());
  for (const e of fresh) {
    if (e.type === 'm_attack') {
      const s = P(e.p); s.attacks++; s.attackCards += e.cards.length; s.biggestAttack = Math.max(s.biggestAttack, e.cards.length);
    } else if (e.type === 'm_defend') {
      const s = P(e.p); s.defends++; s.beats += e.beats.length;
      if (!e.took.length) s.allBeaten++;
      else { s.takes++; s.cardsTaken += e.took.length; s.biggestTake = Math.max(s.biggestTake, e.took.length); }
      if (e.maija) { s.maijaGot++; P(e.from).maijaGiven++; }
      s.maxHand = Math.max(s.maxHand, g.players[e.p].hand.length);
    }
  }
}
function track(r) {
  const g = r.game, gs = r.gs;
  if (!g || !gs) return;
  if (gs.maija) return trackMaija(g, gs);
  const fresh = (g.events || []).filter(e => e.n > gs.seen);
  gs.seen = g.evn || 0;
  const P = i => gs.per[i] || (gs.per[i] = blank());
  for (const e of fresh) {
    switch (e.type) {
      case 'war': gs.war = true; break;
      case 'play':
        if (e.risk) P(e.p).risks++;
        if (g.phase === 'p2' || g.phase === 'over') {
          if (e.cards.length >= 2) { P(e.p).runs++; P(e.p).longestRun = Math.max(P(e.p).longestRun, e.cards.length); }
          if (g.trump && e.cards.some(c => c.s === g.trump.s)) P(e.p).trumps++;
        }
        break;
      case 'win': {
        const s = P(e.p);
        s.p1Wins++;
        if (gs.war) s.warsWon++;
        if ((e.riskers || []).includes(e.p)) s.riskWins++;
        gs.war = false;
        break;
      }
      case 'phase2':
        g.players.forEach((p, i) => { P(i).p1Cards = p.hand.length; P(i).maxHand = Math.max(P(i).maxHand, p.hand.length); });
        break;
      case 'take': {
        const s = P(e.p);
        s.takes++; s.cardsTaken += e.cards.length; s.biggestTake = Math.max(s.biggestTake, e.cards.length);
        s.maxHand = Math.max(s.maxHand, g.players[e.p].hand.length);
        break;
      }
      case 'discard': P(e.p).discards++; break;
    }
  }
}

// Pelin päätyttyä: kirjautuneiden tilastot talteen
async function finish(r) {
  const g = r.game, gs = r.gs;
  if (!g || !gs || g.phase !== 'over') return;
  const ms = Date.now() - gs.t0;
  const accs = r.seats.map((s, i) => ({ s, i })).filter(x => x.s.account && g.placements.includes(x.i)); // poistuneet eivät saa tilastoa
  if (!accs.length) return;
  if (gs.maija) return finishMaija(r, g, gs, accs, ms);
  const keys = accs.map(x => 'stats:' + x.s.account);
  const olds = await store.mget(keys);
  const upd = {};
  accs.forEach(({ s, i }, j) => {
    const a = olds[j] || {};
    const c = gs.per[i] || blank();
    const place = g.placements.indexOf(i) + 1; // 1 = voittaja
    const won = place === 1, dog = g.loser === i;
    const n = x => a[x] || 0;
    const out = {
      name: s.name,
      games: n('games') + 1,
      wins: n('wins') + (won ? 1 : 0),
      dogs: n('dogs') + (dog ? 1 : 0),
      points: n('points') + (g.n - place),
      placeSum: n('placeSum') + place,
      winStreak: won ? n('winStreak') + 1 : 0,
      dogStreak: dog ? n('dogStreak') + 1 : 0,
      p1Wins: n('p1Wins') + c.p1Wins,
      p1CardsTotal: n('p1CardsTotal') + c.p1Cards,
      p1CardsBest: Math.max(n('p1CardsBest'), c.p1Cards),
      warsWon: n('warsWon') + c.warsWon,
      risks: n('risks') + c.risks,
      riskWins: n('riskWins') + c.riskWins,
      takes: n('takes') + c.takes,
      cardsTaken: n('cardsTaken') + c.cardsTaken,
      biggestTake: Math.max(n('biggestTake'), c.biggestTake),
      maxHand: Math.max(n('maxHand'), c.maxHand),
      discards: n('discards') + c.discards,
      runs: n('runs') + c.runs,
      longestRun: Math.max(n('longestRun'), c.longestRun),
      trumps: n('trumps') + c.trumps,
      playMs: n('playMs') + ms,
      fastestWin: won ? Math.min(a.fastestWin || Infinity, ms) : (a.fastestWin || null),
      first: a.first || Date.now(),
      last: Date.now(),
    };
    out.bestWinStreak = Math.max(n('bestWinStreak'), out.winStreak);
    out.bestDogStreak = Math.max(n('bestDogStreak'), out.dogStreak);
    if (out.fastestWin === Infinity) out.fastestWin = null;
    upd['stats:' + s.account] = out;
  });
  await store.mset(upd);
  boardCache = null;
}

async function finishMaija(r, g, gs, accs, ms) {
  const keys = accs.map(x => 'mstats:' + x.s.account);
  const olds = await store.mget(keys);
  const upd = {};
  accs.forEach(({ s, i }, j) => {
    const a = olds[j] || {};
    const c = gs.per[i] || blankM();
    const place = g.placements.indexOf(i) + 1;
    const won = place === 1, lost = g.loser === i;
    const n = x => a[x] || 0;
    const out = {
      name: s.name, games: n('games') + 1, wins: n('wins') + (won ? 1 : 0), maijas: n('maijas') + (lost ? 1 : 0),
      points: n('points') + (g.n - place), placeSum: n('placeSum') + place,
      winStreak: won ? n('winStreak') + 1 : 0, maijaStreak: lost ? n('maijaStreak') + 1 : 0,
      playMs: n('playMs') + ms, first: a.first || Date.now(), last: Date.now(),
      fastestWin: won ? Math.min(a.fastestWin || Infinity, ms) : (a.fastestWin || null),
    };
    for (const k of ['attacks', 'attackCards', 'defends', 'beats', 'allBeaten', 'takes', 'cardsTaken', 'maijaGot', 'maijaGiven']) out[k] = n(k) + c[k];
    for (const k of ['biggestTake', 'biggestAttack', 'maxHand']) out[k] = Math.max(n(k), c[k]);
    out.bestWinStreak = Math.max(n('bestWinStreak'), out.winStreak);
    out.bestMaijaStreak = Math.max(n('bestMaijaStreak'), out.maijaStreak);
    if (out.fastestWin === Infinity) out.fastestWin = null;
    upd['mstats:' + s.account] = out;
  });
  await store.mset(upd);
  boardCacheM = null;
}

// ---------------------------------------------------------------- ennätyslistat
let boardCacheM = null, boardAtM = 0;
async function boardMaija() {
  if (boardCacheM && Date.now() - boardAtM < 30000) return boardCacheM;
  const ks = await store.smembers('users');
  const all = (await store.mget(ks.map(k => 'mstats:' + k))).filter(Boolean);
  const top = (fn, filt = () => true, asc = false) => all.filter(s => filt(s) && fn(s) != null && fn(s) > 0)
    .map(s => ({ name: s.name, v: fn(s), games: s.games }))
    .sort((a, b) => asc ? a.v - b.v : b.v - a.v).slice(0, 5);
  boardCacheM = {
    players: all.length,
    lists: [
      { id: 'wins', title: '🏆 Eniten voittoja', items: top(s => s.wins) },
      { id: 'winpct', title: '📈 Paras voitto-% (väh. 5 peliä)', unit: '%', items: top(s => Math.round(100 * s.wins / s.games), s => s.games >= 5) },
      { id: 'maijas', title: '🖤 Eniten Musta Maijana', items: top(s => s.maijas) },
      { id: 'streak', title: '🔥 Pisin voittoputki', items: top(s => s.bestWinStreak) },
      { id: 'given', title: '🎁 Maija annettu eteenpäin', items: top(s => s.maijaGiven) },
      { id: 'got', title: '📥 Maija saatu', items: top(s => s.maijaGot) },
      { id: 'allbeaten', title: '🛡️ Täydet puolustukset', items: top(s => s.allBeaten) },
      { id: 'take', title: '🧹 Suurin otto', items: top(s => s.biggestTake) },
      { id: 'attack', title: '⚔️ Suurin hyökkäys', items: top(s => s.biggestAttack) },
      { id: 'hand', title: '🖐️ Eniten kortteja kädessä', items: top(s => s.maxHand) },
      { id: 'fast', title: '⚡ Nopein voitto', unit: 'ms', items: top(s => s.fastestWin, () => true, true) },
      { id: 'games', title: '🎮 Eniten pelejä', items: top(s => s.games) },
    ],
  };
  boardAtM = Date.now();
  return boardCacheM;
}

let boardCache = null, boardAt = 0;
async function board() {
  if (boardCache && Date.now() - boardAt < 30000) return boardCache;
  const ks = await store.smembers('users');
  const all = (await store.mget(ks.map(k => 'stats:' + k))).filter(Boolean);
  const top = (fn, filt = () => true, asc = false) => all.filter(s => filt(s) && fn(s) != null && fn(s) > 0)
    .map(s => ({ name: s.name, v: fn(s), games: s.games }))
    .sort((a, b) => asc ? a.v - b.v : b.v - a.v).slice(0, 5);
  boardCache = {
    players: all.length,
    lists: [
      { id: 'wins', title: '🏆 Eniten voittoja', items: top(s => s.wins) },
      { id: 'winpct', title: '📈 Paras voitto-% (väh. 5 peliä)', unit: '%', items: top(s => Math.round(100 * s.wins / s.games), s => s.games >= 5) },
      { id: 'dogs', title: '🐕 Eniten koirana', items: top(s => s.dogs) },
      { id: 'streak', title: '🔥 Pisin voittoputki', items: top(s => s.bestWinStreak) },
      { id: 'dogstreak', title: '🐶 Pisin koiraputki', items: top(s => s.bestDogStreak) },
      { id: 'p1best', title: '🃏 Eniten kortteja keräysvaiheessa', items: top(s => s.p1CardsBest) },
      { id: 'hand', title: '🖐️ Eniten kortteja kädessä', items: top(s => s.maxHand) },
      { id: 'take', title: '🧹 Suurin nosto', items: top(s => s.biggestTake) },
      { id: 'taken', title: '🧲 Kovin imuri (nostetut yhteensä)', items: top(s => s.cardsTaken) },
      { id: 'run', title: '🎯 Pisin suora', items: top(s => s.longestRun) },
      { id: 'fast', title: '⚡ Nopein voitto', unit: 'ms', items: top(s => s.fastestWin, () => true, true) },
      { id: 'games', title: '🎮 Eniten pelejä', items: top(s => s.games) },
    ],
  };
  boardAt = Date.now();
  return boardCache;
}

// ---------------------------------------------------------------- API
async function api(body) {
  const op = body.op;
  if (op === 'auth.register' || op === 'auth.login') {
    const name = cleanNick(body.name), pin = String(body.pin || '');
    const k = keyOf(name);
    if (!k) throw new AuthError('Anna nimimerkki.');
    if (!/^\d{4}$/.test(pin)) throw new AuthError('PIN-koodissa pitää olla 4 numeroa.');
    const u = await store.get('user:' + k);
    if (op === 'auth.register') {
      if (u) throw new AuthError('Nimimerkki on jo varattu. Kirjaudu sisään tai valitse toinen.');
      const salt = crypto.randomBytes(12).toString('hex');
      await store.set('user:' + k, { name, salt, hash: hashPin(pin, salt), created: Date.now() });
      await store.sadd('users', k);
      return { ok: true, name, session: await newSession(k, name) };
    }
    checkLock(k);
    if (!u) throw new AuthError('Nimimerkkiä ei löytynyt. Luo uusi tunnus.');
    const ok = crypto.timingSafeEqual(Buffer.from(hashPin(pin, u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
    if (!ok) { failed(k); throw new AuthError('Väärä PIN-koodi.'); }
    fails.delete(k);
    return { ok: true, name: u.name, session: await newSession(k, u.name) };
  }
  if (op === 'auth.changePin') {
    const sess = await resolve(body.session);
    if (!sess) throw new AuthError('Kirjaudu ensin sisään.');
    const oldPin = String(body.oldPin || ''), newPin = String(body.newPin || '');
    if (!/^\d{4}$/.test(newPin)) throw new AuthError('Uudessa PIN-koodissa pitää olla 4 numeroa.');
    checkLock(sess.k);
    const u = await store.get('user:' + sess.k);
    if (!u) throw new AuthError('Tunnusta ei löytynyt.');
    const ok = /^\d{4}$/.test(oldPin) && crypto.timingSafeEqual(Buffer.from(hashPin(oldPin, u.salt), 'hex'), Buffer.from(u.hash, 'hex'));
    if (!ok) { failed(sess.k); throw new AuthError('Nykyinen PIN-koodi on väärin.'); }
    fails.delete(sess.k);
    u.salt = crypto.randomBytes(12).toString('hex');
    u.hash = hashPin(newPin, u.salt);
    await store.set('user:' + sess.k, u);
    return { ok: true };
  }
  if (op === 'auth.logout') {
    const tok = String(body.session || '');
    sessions.delete(tok);
    if (/^[a-f0-9]{32}$/.test(tok)) await store.del('sess:' + tok);
    return { ok: true };
  }
  if (op === 'auth.check') {
    const s = await resolve(body.session);
    return s ? { ok: true, name: s.name } : { ok: false };
  }
  const pre = body.game === 'maija' ? 'mstats:' : 'stats:';
  if (op === 'stats.me') {
    const s = await resolve(body.session);
    if (!s) throw new AuthError('Kirjaudu sisään nähdäksesi omat tilastosi.');
    return { name: s.name, stats: await store.get(pre + s.k) };
  }
  if (op === 'stats.player') {
    const k = keyOf(body.name);
    const st = k ? await store.get(pre + k) : null;
    if (!st) throw new AuthError('Pelaajalla ei ole vielä tilastoja tässä pelissä.');
    return { name: st.name, stats: st };
  }
  if (op === 'stats.board') return body.game === 'maija' ? boardMaija() : board();
  throw new AuthError('Tuntematon toiminto.');
}

module.exports = { api, resolve, nameTaken, start, track, finish, AuthError, remote: store.remote };
