'use strict';
// Musta Maija – pelilogiikka. Sama rajapinta kuin game.js (newGame, apply, view, botAction, autoMove),
// jotta palvelin voi ajaa kumpaa tahansa peliä.
const { GameError, makeDeck } = require('./game');

const SUITS = ['S', 'H', 'C', 'D'];
const SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
const SN = { S: 'pata', H: 'hertta', D: 'ruutu', C: 'risti' };
const rn = r => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' })[r] || String(r);
const HAND = 5;

const isM = c => c.s === 'S' && c.r === 12; // Musta Maija = patarouva
const cardName = c => isM(c) ? 'Musta Maija' : SYM[c.s] + rn(c.r);
function fail(msg) { throw new GameError(msg); }
function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
function ev(st, e) {
  st.evn = (st.evn || 0) + 1;
  (st.events || (st.events = [])).push({ n: st.evn, ...e });
  if (st.events.length > 60) st.events.shift();
}
function log(st, t) { st.log.push(t); if (st.log.length > 120) st.log.shift(); }

const canBeat = (st, b, a) => !isM(a) && !isM(b) && (b.s === a.s ? b.r > a.r : b.s === st.trump && a.s !== st.trump);
const val = (st, c) => c.r + (c.s === st.trump ? 20 : 0);
const nextActive = (st, i) => { for (let k = 1; k <= st.n; k++) { const j = (i + k) % st.n; if (!st.players[j].out) return j; } return i; };
// Hyökkäyksen enimmäiskoko: pakan loputtua korkeintaan puolustajan korttimäärä
const limit = st => st.deck.length ? 99 : st.players[st.def].hand.length;

function sortHand(h, trump) {
  const o = s => s === trump ? 9 : SUITS.indexOf(s);
  return h.slice().sort((a, b) => o(a.s) - o(b.s) || a.r - b.r);
}

function newGame(names, opts = {}) {
  const n = names.length;
  if (n < 3 || n > 6) fail('Pelaajia pitää olla 3–6.');
  const rnd = opts.rnd || Math.random;
  const deck = shuffle(makeDeck(), rnd);
  const players = names.map(name => ({ name, hand: [], out: false }));
  const dealer = ((opts.dealer || 0) % n + n) % n;
  for (let k = 0; k < HAND; k++) for (let i = 1; i <= n; i++) players[(dealer + i) % n].hand.push(deck.pop());
  // Valttikortti: pata ei ole koskaan valtti
  let tc = deck.pop();
  while (tc.s === 'S') { deck.splice(Math.floor(rnd() * deck.length), 0, tc); tc = deck.pop(); }
  deck.unshift(tc); // valttikortti nostetaan viimeisenä
  const st = {
    game: 'maija', phase: 'attack', n, players, deck, trump: tc.s, trumpCard: tc, dealer,
    att: (dealer + 1) % n, def: null, turn: null, table: [], last: null,
    placements: [], loser: null, discard: 0, log: [], events: [], evn: 0, seq: 0,
  };
  log(st, `Valtti on ${SN[tc.s]} ${SYM[tc.s]}. ${players[dealer].name} jakoi.`);
  ev(st, { type: 'm_start', trump: tc.s });
  startTurn(st);
  return st;
}

function drawUp(st, i) {
  const h = st.players[i].hand; let k = 0;
  while (h.length < HAND && st.deck.length) { h.push(st.deck.pop()); k++; }
  if (k) ev(st, { type: 'm_draw', p: i, k });
  return k;
}
function updateOuts(st) {
  if (st.deck.length) return;
  st.players.forEach((q, i) => {
    if (!q.out && !q.hand.length) {
      q.out = true; st.placements.push(i);
      log(st, `${q.name} pääsi pois! (${st.placements.length}.)`);
      ev(st, { type: 'm_out', p: i, place: st.placements.length });
    }
  });
}

const MAX_MOVES = 800;
function startTurn(st) {
  updateOuts(st);
  const act = st.players.map((q, i) => i).filter(i => !st.players[i].out);
  if (act.length <= 1) return endGame(st, act.length ? act[0] : null);
  if (st.seq > MAX_MOVES) {
    // Turvaraja: peli ei etene – eniten kortteja (Maija ratkaisee tasapelin) jää Musta Maijaksi
    log(st, 'Peli ei edennyt – eniten kortteja omistava häviää.');
    const score = i => st.players[i].hand.length * 2 + (st.players[i].hand.some(isM) ? 1 : 0);
    const rest = act.slice().sort((a, b) => score(a) - score(b));
    rest.slice(0, -1).forEach(i => { st.players[i].out = true; st.placements.push(i); });
    return endGame(st, rest[rest.length - 1]);
  }
  if (st.players[st.att].out) st.att = nextActive(st, st.att);
  // Pelkällä Maijalla ei voi hyökätä -> hyökkäysvuoro ohittuu
  for (let k = 0; k < act.length && st.players[st.att].hand.every(isM); k++) {
    log(st, `${st.players[st.att].name}: vain Musta Maija kädessä – hyökkäysvuoro ohittuu.`);
    ev(st, { type: 'm_skip', p: st.att });
    st.att = nextActive(st, st.att);
  }
  st.def = nextActive(st, st.att);
  st.phase = 'attack'; st.table = []; st.turn = st.att;
}

function endGame(st, loser) {
  st.phase = 'over'; st.turn = null; st.loser = loser;
  if (loser != null) {
    st.placements.push(loser);
    log(st, `${st.players[loser].name} jäi Musta Maijaksi!`);
    ev(st, { type: 'm_maija', p: loser });
  } else log(st, 'Peli päättyi.');
}

function apply(st, p, mv) {
  if (st.phase === 'over') fail('Peli on päättynyt.');
  if (p !== st.turn) fail('Ei ole sinun vuorosi.');
  const pl = st.players[p];
  st.seq++;
  if (st.phase === 'attack') {
    if (!mv || mv.type !== 'attack') fail('Nyt hyökätään.');
    const ids = Array.isArray(mv.cards) ? mv.cards : [];
    const cards = ids.map(id => pl.hand.find(c => c.id === id));
    if (!cards.length || cards.some(c => !c) || new Set(ids).size !== ids.length) fail('Valitse kortit kädestäsi.');
    if (cards.some(c => c.s !== cards[0].s)) fail('Hyökkäyksen korttien pitää olla samaa maata.');
    if (cards.length > limit(st)) fail(`Pakka on loppunut: hyökkää enintään ${limit(st)} kortilla.`);
    if (cards.some(isM) && cards.length < 2) fail('Mustaa Maijaa ei saa lyödä yksin – sen kaveriksi tarvitaan toinen pata.');
    pl.hand = pl.hand.filter(c => !cards.includes(c));
    st.table = cards.map(c => ({ c, b: null }));
    log(st, `${pl.name} → ${st.players[st.def].name}: ${cards.map(cardName).join(' ')}`);
    ev(st, { type: 'm_attack', p, to: st.def, cards });
    drawUp(st, p);
    st.phase = 'defend'; st.turn = st.def;
    return st;
  }
  // puolustus: kaikki kaadot kerralla
  if (!mv || mv.type !== 'defend') fail('Nyt puolustetaan.');
  const beats = Array.isArray(mv.beats) ? mv.beats : [];
  const usedT = new Set(), usedC = new Set();
  const plan = beats.map(b => {
    const t = Number(b.t), c = pl.hand.find(x => x.id === b.card);
    if (!c || !st.table[t] || usedT.has(t) || usedC.has(c.id)) fail('Virheellinen kaato.');
    if (!canBeat(st, c, st.table[t].c)) fail(`${cardName(c)} ei kaada korttia ${cardName(st.table[t].c)}.`);
    usedT.add(t); usedC.add(c.id);
    return { t, c };
  });
  for (const { t, c } of plan) { st.table[t].b = c; pl.hand = pl.hand.filter(x => x !== c); }
  const took = [];
  for (const x of st.table) { if (x.b) st.discard += 2; else { pl.hand.push(x.c); took.push(x.c); } }
  const maija = took.some(isM);
  if (took.length) log(st, `${pl.name} kaatoi ${plan.length}, otti ${took.length}${maija ? ' – Musta Maija vaihtoi kättä!' : ''}`);
  else log(st, `${pl.name} kaatoi kaikki ja hyökkää seuraavaksi.`);
  st.last = { att: st.att, def: p, table: st.table.map(x => ({ c: x.c, b: x.b })), took: took.length };
  ev(st, { type: 'm_defend', p, from: st.att, beats: plan.map(x => ({ t: x.t, c: x.c })), took, maija });
  drawUp(st, p);
  updateOuts(st);
  st.att = took.length ? nextActive(st, p) : (pl.out ? nextActive(st, p) : p);
  startTurn(st);
  return st;
}

// ---------------------------------------------------------------- botti
function botAttack(st, i, rnd = Math.random) {
  const h = st.players[i].hand, L = limit(st), end = !st.deck.length;
  const m = h.find(isM);
  // Maija yritetään pelata pois, mutta ei aina (muuten kaksi bottia voi pallotella sitä loputtomiin)
  // Maija vain toisen padan kaverina (tai jos se on ainoa kortti)
  const sp = h.filter(c => c.s === 'S' && !isM(c)).sort((a, b) => a.r - b.r);
  if (m && L >= 2 && sp.length && rnd() < 0.6) { const low = sp.filter(c => c.r <= 9); return [m, ...(low.length ? low : [sp[0]])].slice(0, L); }
  let best = null, bs = -1e9;
  for (const s of SUITS) {
    const c = h.filter(x => x.s === s && !isM(x)).sort((a, b) => a.r - b.r); if (!c.length) continue;
    let l = c.filter(x => x.r <= (end ? 14 : 10)); if (!l.length) l = [c[0]];
    l = l.slice(0, L);
    let sc = l.length * 10 - l.reduce((t, x) => t + x.r, 0) / l.length;
    if (s === st.trump) sc -= 40;
    sc += rnd() * 6; // hieman vaihtelua
    if (sc > bs) { bs = sc; best = l; }
  }
  return best;
}
function botDefend(st, i) {
  const h = st.players[i].hand.filter(c => !isM(c)), end = !st.deck.length, out = [];
  const idx = st.table.map((x, k) => k).filter(k => !isM(st.table[k].c)).sort((a, b) => val(st, st.table[b].c) - val(st, st.table[a].c));
  for (const k of idx) {
    const led = st.table[k].c, o = h.filter(b => canBeat(st, b, led)).sort((a, b) => val(st, a) - val(st, b));
    if (!o.length) continue;
    const b = o[0];
    if (!end && val(st, b) >= 32 && led.r < 11) continue; // ei tuhlata isoja valtteja pikkukortteihin
    out.push({ t: k, card: b.id }); h.splice(h.indexOf(b), 1);
  }
  return out;
}
// Suurin mahdollinen kaato (kaksiosainen paritus): kaataa niin monta kuin mahdollista, halvimmilla korteilla
function maxBeats(st, hand, table) {
  const ts = table.map((x, k) => k).filter(k => !isM(table[k].c)).sort((a, b) => val(st, table[b].c) - val(st, table[a].c));
  const cards = hand.filter(c => !isM(c)).sort((a, b) => val(st, a) - val(st, b));
  const owner = new Map(); // kortti -> pöydän indeksi
  const tryT = (t, seen) => {
    for (const c of cards) {
      if (seen.has(c.id) || !canBeat(st, c, table[t].c)) continue;
      seen.add(c.id);
      if (!owner.has(c.id) || tryT(owner.get(c.id), seen)) { owner.set(c.id, t); return true; }
    }
    return false;
  };
  for (const t of ts) tryT(t, new Set());
  return [...owner.entries()].map(([id, t]) => ({ t, card: id }));
}
function botAction(st, i) {
  if (st.phase === 'attack') return { type: 'attack', cards: botAttack(st, i).map(c => c.id) };
  return { type: 'defend', beats: botDefend(st, i) };
}
function resign(st, p) {
  log(st, `🏳️ ${st.players[p].name} luovutti – tietokone pelaa hänen puolestaan.`);
  ev(st, { type: 'resign', p });
}
function autoMove(st, p) {
  log(st, `⏰ ${st.players[p].name}: aika loppui – peli valitsi siirron.`);
  ev(st, { type: 'timeout', p });
  // aikarajan ylittyessä puolustus kaataa niin monta korttia kuin mahdollista
  if (st.phase === 'defend') return apply(st, p, { type: 'defend', beats: maxBeats(st, st.players[p].hand, st.table) });
  return apply(st, p, botAction(st, p));
}

// ---------------------------------------------------------------- näkymä
function view(st, me, opts = {}) {
  return {
    game: 'maija',
    phase: st.phase, n: st.n, me, turn: st.turn, dealer: st.dealer,
    att: st.att, def: st.def,
    players: st.players.map((p, i) => ({ name: p.name, hand: p.hand.length, out: p.out, place: st.placements.indexOf(i) + 1 || null })),
    hands: opts.reveal ? st.players.map(p => sortHand(p.hand, st.trump)) : null,
    hand: me != null && st.players[me] ? sortHand(st.players[me].hand, st.trump) : [],
    deck: st.deck.length, trump: st.trump, trumpCard: st.deck.length ? st.trumpCard : null,
    table: st.table, last: st.last, limit: st.phase === 'attack' ? limit(st) : null,
    discard: st.discard, placements: st.placements, loser: st.loser,
    log: st.log.slice(-40), logSeq: st.seq || 0,
    events: (st.events || []).slice(-30), evn: st.evn || 0,
  };
}

module.exports = { maxBeats, newGame, apply, view, botAction, autoMove, resign, canBeat, isM, cardName, GameError, SYM, SN };
