'use strict';
// Koira – verkkopalvelin. Ei ulkoisia riippuvuuksia: node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const zlib = require('zlib');
const G = require('./game');
const FX = require('./fx');
const MJ = require('./maija');
// Valitun pelin logiikka: Koira (game.js) tai Musta Maija (maija.js)
const GAMES = { koira: G, maija: MJ };
const L = r => GAMES[r.gameType] || G;
const Stats = require('./stats');
const REACTIONS = ['😂', '😱', '👏', '🐕', '🔥', '🙈', '😡', '❤️', '💩', '🤮'];
// ---------------------------------------------------------------- radio
// Mp3:t ovat Cloudflare R2:ssa (ei kuluta Renderin kaistaa). Palvelin kertoo vain soittojärjestyksen ja aloitusajan.
const RADIO = { base: 'https://pub-4ba0e92d528e448ab06e4c0256efde59.r2.dev/', tracks: require('./radio.json') };
const AD_EVERY = 5; // mainos joka viidennen biisin jälkeen
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function radioOrder() {
  const songs = [], ads = [];
  RADIO.tracks.forEach((t, i) => (t.ad ? ads : songs).push(i));
  shuffle(songs);
  if (!ads.length) return songs;
  const o = []; let lastAd = -1;
  songs.forEach((s, n) => {
    o.push(s);
    if ((n + 1) % AD_EVERY === 0) { // satunnainen mainos, ei samaa kahdesti peräkkäin
      let a; do { a = ads[Math.floor(Math.random() * ads.length)]; } while (ads.length > 1 && a === lastAd);
      o.push(a); lastAd = a;
    }
  });
  return o;
}
function radioPos(rd, now = Date.now()) { // { k: indeksi order-listassa, off: sekunteja kappaleen alusta, left }
  const total = rd.order.reduce((a, i) => a + RADIO.tracks[i].dur, 0);
  let t = ((now - rd.start) / 1000) % total; if (t < 0) t += total;
  for (let k = 0; k < rd.order.length; k++) { const d = RADIO.tracks[rd.order[k]].dur; if (t < d) return { k, off: t, left: d - t }; t -= d; }
  return { k: 0, off: 0, left: RADIO.tracks[rd.order[0]].dur };
}
// DogFM-sivu (/dogfm): yksi yhteinen kanava kaikille, sama järjestys kaikilla kuulijoilla
const DOGFM = { start: Date.now(), order: radioOrder() };
// Erikoisemotet pöytään: vain näillä tunnuksilla (kirjautuneena)
const VIP_ACCOUNTS = ['toveri'];
const THROWS = ['poop', 'cake', 'rose', 'heart']; // pelaajalta toiselle (kaikille)
const TABLE_EMOTES = ['poop', 'bomb', 'fireworks', 'rain', 'dograce', 'crown'];
// Pelaajien itse lähettämät herjat (pikavalikko). Botit eivät käytä näitä.
const HERJAT = ['Syö siitä!', 'Hyvää pyyntikorttia!', 'Hyvää valttia siinä!', 'Olipa runsas läjä!', 'Karmeeta paskaa!', 'Kiva peli!', 'Paska peli!'];

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC = path.join(__dirname, 'public');
const INDEX = path.join(PUBLIC, 'index.html');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.ico': 'image/x-icon', '.css': 'text/css', '.js': 'text/javascript',
};
const BOT_DELAY = Number(process.env.BOT_DELAY) || 900;
const ROOM_TTL = 12 * 3600 * 1000;

const rooms = new Map(); // koodi -> huone

function code() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let c;
  do { c = Array.from({ length: 4 }, () => A[crypto.randomInt(A.length)]).join(''); } while (rooms.has(c));
  return c;
}
const token = () => crypto.randomBytes(16).toString('hex');
const BOT_NAMES = ['Minni', 'Nita', 'Lucky', 'Tara', 'Duffe', 'Musti', 'Rekku', 'Halli', 'Peni', 'Ressu', 'Haukku', 'Tessu'];
// Naamat: ihmiset valitsevat itse, botit ovat koiria
const HUMAN_AVATARS = ['mies', 'nainen', 'nuorimies', 'nuorinainen', 'vaari', 'mummo'];
const BOT_AVATAR = { Minni: 'minni', Nita: 'nita', Lucky: 'lucky', Tara: 'tara', Duffe: 'duffe', Musti: 'lucky', Rekku: 'duffe', Halli: 'tara', Peni: 'nita', Ressu: 'minni', Haukku: 'lucky', Tessu: 'nita' };
// Paikkoja: Koirassa 12, Mustassa Maijassa 6
const maxSeats = r => (r.gameType === 'maija' ? 6 : 12);
function pickAvatar(r, wanted) {
  if (HUMAN_AVATARS.includes(wanted)) return wanted;
  const used = new Set(r.seats.map(s => s.avatar));
  return HUMAN_AVATARS.find(a => !used.has(a)) || HUMAN_AVATARS[r.seats.length % HUMAN_AVATARS.length];
}

function cleanName(s) {
  return String(s || '').replace(/[<>]/g, '').trim().slice(0, 16);
}

function createRoom() {
  const r = {
    code: code(), seats: [], game: null, gameType: 'koira', sequences: true, decks: 1, radio: { on: true, start: Date.now(), order: radioOrder() }, dealer: -1, chat: [], chatSeq: 0, turnLimit: 15, turnTimer: null, turnKey: null, deadline: null,
    scores: {}, mscores: {}, clients: new Set(), botTimer: null, touched: Date.now(),
  };
  rooms.set(r.code, r);
  return r;
}

function seatOf(r, tok) { return r.seats.findIndex(s => s.token === tok); }
function specOf(r, tok) { return tok ? (r.spectators || []).find(s => s.token === tok) : null; }
// Vetäjä = ensimmäinen paikalla oleva ihmispelaaja (myös luovuttanut). Jos vetäjä poistuu tai on
// ollut poissa yli 45 s, vetäjyys siirtyy seuraavalle.
const HOST_GRACE = 45000;
function hostIndex(r) {
  const online = new Set([...r.clients].map(c => c.token));
  const human = s => !s.origBot && !s.left;
  const present = s => online.has(s.token) || !s.goneAt || Date.now() - s.goneAt < HOST_GRACE;
  const i = r.seats.findIndex(s => human(s) && present(s));
  return i >= 0 ? i : r.seats.findIndex(human);
}
function isHost(r, i) { return i >= 0 && hostIndex(r) === i; }
// Poistuneiden paikat pois ennen uutta peliä
function dropLeft(r) { r.seats = r.seats.filter(s => !s.left); }
// Katsojat pääsevät mukaan seuraavaan peliin
function promoteSpectators(r) {
  r.spectators = r.spectators || [];
  while (r.spectators.length && r.seats.length < maxSeats(r)) {
    const sp = r.spectators.shift();
    r.seats.push({ name: sp.name, token: sp.token, bot: false, avatar: pickAvatar(r, sp.avatar), account: sp.account });
  }
}

// Koneen lähiverkko-osoite, jotta localhostilla avattu kutsulinkki toimii myös kavereilla
function lanBase() {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) ips.push(a.address);
  }
  const pref = ips.find(ip => ip.startsWith('192.168.')) || ips.find(ip => ip.startsWith('10.')) || ips.find(ip => /^172\.(1[6-9]|2\d|3[01])\./.test(ip)) || ips[0];
  return pref ? `http://${pref}:${PORT}` : null;
}

function roomView(r, me, spec) {
  const connected = new Set([...r.clients].map(c => seatOf(r, c.token)));
  return {
    room: {
      code: r.code,
      you: me,
      spectator: !!spec,
      spectators: (r.spectators || []).map(s => s.name),
      host: isHost(r, me),
      sequences: r.sequences,
      decks: r.decks || 1,
      maxSeats: maxSeats(r),
      gameType: r.gameType || 'koira',
      status: r.game ? 'game' : 'lobby',
      seats: r.seats.map((s, i) => ({ name: s.name, bot: s.bot, origBot: !!s.origBot, avatar: s.avatar, resigned: !!s.resigned, afk: !!s.afk, left: !!s.left, acc: !!s.account, connected: s.bot || connected.has(i), host: isHost(r, i) })),
      scores: r.gameType === 'maija' ? r.mscores : r.scores,
      turnLimit: r.turnLimit,
      lanBase: lanBase(),
      turnDeadlineIn: r.deadline ? Math.max(0, r.deadline - Date.now()) : null,
      chat: r.chat.slice(-60),
      chatSeq: r.chatSeq,
      taunts: r.taunts || 'normal',
      lastLoser: r.lastLoser || null,
      radio: r.radio ? { on: r.radio.on, start: r.radio.start, order: r.radio.order } : null,
      vip: me >= 0 && !!r.seats[me] && VIP_ACCOUNTS.includes(r.seats[me].account),
      fx: { taunt: r.taunt || null, bubble: r.bubble || null, reacts: (r.reacts || []).slice(-6), temote: r.temote || null, throws: (r.throws || []).slice(-6), now: Date.now() },
    },
    // Katsojat ja pelistä jo päässeet näkevät kaikkien kortit (odottelu ei ole niin tylsää)
    game: r.game ? L(r).view(r.game, me >= 0 ? me : null, { reveal: (me < 0 && !!spec) || (me >= 0 && !!r.game.players[me] && r.game.players[me].out && !r.game.players[me].left && r.game.phase !== 'over') }) : null,
  };
}

function broadcast(r) {
  r.touched = Date.now();
  scheduleTurnTimer(r);
  scheduleAutoTake(r);
  for (const c of r.clients) {
    const seat = seatOf(r, c.token);
    const spec = seat < 0 ? specOf(r, c.token) : null;
    if (seat < 0 && !spec) { c.res.end(); r.clients.delete(c); continue; }
    send(c.res, roomView(r, seat, spec));
  }
  scheduleBot(r);
}
function send(res, obj) { res.write(`data: ${JSON.stringify(obj)}\n\n`); }

function recordScores(r) {
  const g = r.game;
  g.placements.forEach((p, idx) => {
    const name = g.players[p].name;
    const tbl = r.gameType === 'maija' ? r.mscores : r.scores;
    const s = tbl[name] || (tbl[name] = { games: 0, wins: 0, losses: 0, points: 0 });
    s.games++;
    s.points += g.placements.length - 1 - idx; // 1. sija = n-1 pistettä, koira = 0 (poistuneet eivät mukana)
    if (idx === 0) s.wins++;
    if (p === g.loser) s.losses++;
    // voittoputki
    s.streak = idx === 0 ? (s.streak || 0) + 1 : 0;
    s.best = Math.max(s.best || 0, s.streak);
  });
  r.lastLoser = g.loser != null ? g.players[g.loser].name : null;
}

function startGame(r) {
  dropLeft(r);
  // luovuttaneet palaavat pelaajiksi uuteen peliin
  r.seats.forEach(s => { if (s.resigned || s.afk) { s.resigned = false; s.afk = false; s.bot = false; } s.timeouts = 0; });
  // Koiran kosto: viime pelin koira jakaa
  const li = r.lastLoser ? r.seats.findIndex(s => s.name === r.lastLoser) : -1;
  r.dealer = li >= 0 ? li : (r.dealer + 1) % r.seats.length;
  r.game = L(r).newGame(r.seats.map(s => s.name), { sequences: r.sequences, dealer: r.dealer, decks: r.decks || 1 });
  r.scored = false;
  r.reacts = [];
  FX.gameStart(r, li >= 0 ? r.lastLoser : null, r.gameType);
  Stats.start(r);
}

// Pelattujen pelien laskuri (etusivulle). Alkuarvot arvioitu ajalta ennen laskuria.
const store = require('./store');
const PLAYED_START = { koira: 300, maija: 20 };
let played = null, playedPending = { koira: 0, maija: 0 };
store.get('count:games').then(v => {
  played = { ...PLAYED_START, ...(v || {}) };
  for (const k in playedPending) played[k] = (played[k] || 0) + playedPending[k];
  if (!v || playedPending.koira || playedPending.maija) store.set('count:games', played).catch(() => {});
}).catch(e => { console.error('laskuri:', e.message); played = { ...PLAYED_START }; });
function countPlayed(r) {
  if (!r.seats.some(s => !s.origBot)) return; // pelkkien bottien pelejä ei lasketa
  const k = r.gameType === 'maija' ? 'maija' : 'koira';
  if (!played) { playedPending[k]++; return; }
  played[k] = (played[k] || 0) + 1;
  store.set('count:games', played).catch(e => console.error('laskuri:', e.message));
}

function afterMove(r) {
  // Keräysvaihe päättyi: viimeinen erä näytetään hetken ennen kuin peli jatkuu
  if (r.game && r.game.phase === 'p2' && r.lastPhase === 'p1') r.holdUntil = Date.now() + 3800;
  r.lastPhase = r.game ? r.game.phase : null;
  try { FX.scan(r); } catch (e) { console.error('fx:', e); }
  try { Stats.track(r); } catch (e) { console.error('stats:', e); }
  if (r.game && r.game.phase === 'over' && !r.scored) {
    r.scored = true; recordScores(r); countPlayed(r);
    Stats.finish(r).catch(e => console.error('stats tallennus:', e.message));
  }
}

// Vuoron aikaraja (vain ihmispelaajille)
function sysChat(r, icon, text) {
  r.chatSeq++;
  r.chat.push({ id: r.chatSeq, name: icon, text, t: Date.now() });
  if (r.chat.length > 200) r.chat.shift();
}

// Peli pysäytetään kesken ja palataan aulaan (pisteitä ei lasketa)
function stopGame(r) {
  clearTimeout(r.turnTimer); r.turnTimer = null; r.turnKey = null; r.deadline = null;
  clearTimeout(r.autoTimer); r.autoKey = null;
  clearTimeout(r.botTimer); r.botTimer = null;
  r.game = null;
  dropLeft(r);
  r.seats.forEach(s => { if (!s.origBot) { s.resigned = false; s.afk = false; s.bot = false; s.timeouts = 0; } });
}

function scheduleTurnTimer(r) {
  const g = r.game;
  const t = g && g.phase !== 'over' ? g.turn : null;
  const human = t != null && r.seats[t] && !r.seats[t].bot;
  const key = human && r.turnLimit ? `${g.seq}:${t}` : null;
  if (key === r.turnKey) return;
  clearTimeout(r.turnTimer); r.turnTimer = null; r.deadline = null; r.turnKey = key;
  if (!key) return;
  // Kaadon jälkeen kortit näkyvät pöydällä 3 s – annetaan se aika lisäksi
  const extra = g.phase === 'p2' && g.trick && g.trick.actions === 0 && g.lastTrick && g.lastTrick.kind === 'discard' ? 3000 : 0;
  const ms = r.turnLimit * 1000 + Math.max(extra, (r.holdUntil || 0) - Date.now());
  r.deadline = Date.now() + ms; r.typingExtra = 0;
  armTurnTimeout(r, key, t, ms);
}

// Pelaaja kirjoittaa chattiin omalla vuorollaan: vuoroaikaa jatketaan (enintään 45 s lisää vuorossa)
const TYPING_GRACE = 10000, TYPING_MAX = 45000;
function extendForTyping(r, seat) {
  const g = r.game;
  if (!g || g.phase === 'over' || g.turn !== seat || !r.turnKey || !r.deadline) return false;
  const want = Date.now() + TYPING_GRACE;
  if (want <= r.deadline) return false;
  const add = Math.min(want - r.deadline, TYPING_MAX - (r.typingExtra || 0));
  if (add < 500) return false;
  r.typingExtra = (r.typingExtra || 0) + add;
  r.deadline += add;
  clearTimeout(r.turnTimer);
  armTurnTimeout(r, r.turnKey, seat, r.deadline - Date.now());
  return true;
}

function armTurnTimeout(r, key, t, ms) {
  r.turnTimer = setTimeout(() => {
    r.turnTimer = null;
    if (r.turnKey !== key || !r.game || r.game.phase === 'over' || r.game.turn !== t) return;
    try { L(r).autoMove(r.game, t); } catch (e) { console.error('aikaraja:', e); return; }
    // Kaksi aikarajan ylitystä peräkkäin: botti ottaa ohjat, kunnes pelaaja palaa
    const s = r.seats[t];
    if (s && !s.bot) {
      s.timeouts = (s.timeouts || 0) + 1;
      if (s.timeouts >= 2 && !r.game.players[t].out && r.game.phase !== 'over') {
        s.afk = true; s.bot = true;
        sysChat(r, '😴', `${s.name} ei ehtinyt vuorollaan – tietokone pelaa, kunnes hän palaa.`);
      }
    }
    afterMove(r);
    broadcast(r);
  }, ms);
}

// Ihmispelaaja ei voi lyödä: nosto tehdään automaattisesti hetken päästä
function scheduleAutoTake(r) {
  const g = r.game;
  const t = g && g.phase === 'p2' ? g.turn : null;
  const key = t != null && r.seats[t] && !r.seats[t].bot && !G.canBeat(g, t) ? `${g.seq}:${t}` : null;
  if (key === r.autoKey) return;
  clearTimeout(r.autoTimer); r.autoKey = key;
  if (!key) return;
  r.autoTimer = setTimeout(() => {
    if (r.autoKey !== key || !r.game || r.game.turn !== t) return;
    try { G.autoTake(r.game, t); } catch (e) { console.error('autonosto:', e); return; }
    afterMove(r);
    broadcast(r);
  }, 1400);
}

function scheduleBot(r) {
  if (r.botTimer || !r.game || r.game.phase === 'over') return;
  const t = r.game.turn;
  if (t == null || !r.seats[t] || !r.seats[t].bot) return;
  // Kaadon jälkeen botti odottaa, että kortit ehtivät näkyä pöydällä
  const g0 = r.game;
  const afterDiscard = g0.phase === 'p2' && g0.trick && g0.trick.actions === 0 && g0.lastTrick && g0.lastTrick.kind === 'discard';
  // Musta Maija: puolustuksen tulos näkyy pöydällä hetken ennen seuraavaa hyökkäystä
  const afterDefend = g0.game === 'maija' && g0.phase === 'attack' && g0.last && !g0.table.length;
  r.botTimer = setTimeout(() => {
    r.botTimer = null;
    const g = r.game;
    if (!g || g.phase === 'over' || g.turn !== t || !r.seats[t].bot) return;
    try { L(r).apply(g, t, L(r).botAction(g, t)); } catch (e) { console.error('botti:', e); return; }
    afterMove(r);
    broadcast(r);
  }, Math.max(afterDiscard ? Math.max(BOT_DELAY, 3000) : afterDefend ? Math.max(BOT_DELAY, 2200) : BOT_DELAY, (r.holdUntil || 0) - Date.now()));
}

// ---------------------------------------------------------------- toiminnot
function handle(body) {
  const { op } = body;
  const acc = body._acc ? body._acc.k : undefined; // kirjautuneen tunnus
  if (op === 'create') {
    const name = body._acc ? body._acc.name : cleanName(body.name);
    if (!name) throw new G.GameError('Anna nimi.');
    const r = createRoom();
    const tok = token();
    r.seats.push({ name, token: tok, bot: false, avatar: pickAvatar(r, body.avatar), account: acc });
    return { room: r.code, token: tok };
  }
  const r = rooms.get(String(body.room || '').toUpperCase());
  if (!r) throw new G.GameError('Huonetta ei löytynyt.');

  if (op === 'join') {
    const name = body._acc ? body._acc.name : cleanName(body.name);
    if (!name) throw new G.GameError('Anna nimi.');
    // Sama nimi samalla laitteella -> palaa omalle paikalle
    const existing = seatOf(r, body.token);
    if (existing >= 0 || specOf(r, body.token)) return { room: r.code, token: body.token };
    r.spectators = r.spectators || [];
    if ([...r.seats, ...r.spectators].some(s => s.name.toLowerCase() === name.toLowerCase())) throw new G.GameError('Nimi on jo käytössä tässä huoneessa.');
    // Kesken pelin tai täyteen huoneeseen liittyvä on katsoja ja pääsee seuraavaan peliin
    if (r.game || r.seats.length >= maxSeats(r)) {
      const tok = token();
      r.spectators.push({ name, token: tok, avatar: body.avatar, account: acc });
      r.chatSeq++;
      r.chat.push({ id: r.chatSeq, name: '👀', text: `${name} liittyi katsojaksi – pääsee mukaan seuraavaan peliin.`, t: Date.now() });
      broadcast(r);
      return { room: r.code, token: tok, spectator: true };
    }
    const tok = token();
    r.seats.push({ name, token: tok, bot: false, avatar: pickAvatar(r, body.avatar), account: acc });
    broadcast(r);
    return { room: r.code, token: tok };
  }

  const me = seatOf(r, body.token);
  if (me < 0) {
    // katsojan sallitut toiminnot
    const sp = specOf(r, body.token);
    if (!sp) throw new G.GameError('Et ole tässä huoneessa.');
    if (op === 'chat') {
      const text = String(body.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
      if (!text) throw new G.GameError('Tyhjä viesti.');
      if (sp.lastChat && Date.now() - sp.lastChat < 700) throw new G.GameError('Hidasta vähän 🙂');
      sp.lastChat = Date.now();
      r.chatSeq++;
      r.chat.push({ id: r.chatSeq, name: sp.name, text, t: Date.now() });
      if (r.chat.length > 200) r.chat.shift();
    } else if (op === 'herja') {
      const text = HERJAT[Number(body.i)];
      if (!text) throw new G.GameError('Tuntematon herja.');
      if (sp.lastChat && Date.now() - sp.lastChat < 3000) throw new G.GameError('Hidasta vähän 🙂');
      sp.lastChat = Date.now();
      r.chatSeq++;
      r.chat.push({ id: r.chatSeq, name: sp.name, text: '🗯️ ' + text, t: Date.now() });
      if (r.chat.length > 200) r.chat.shift();
    } else if (op === 'avatar') {
      if (HUMAN_AVATARS.includes(body.avatar)) sp.avatar = body.avatar;
    } else if (op === 'leave') {
      r.spectators = r.spectators.filter(x => x !== sp);
    } else if (op === 'takeSeat') {
      // Katsoja jatkaa botin paikalla kesken pelin
      const i = Number(body.seat), s = r.seats[i], g = r.game;
      if (!g || g.phase === 'over') throw new G.GameError('Peli ei ole käynnissä.');
      if (!s || !s.bot || !(s.origBot || s.resigned || s.left)) throw new G.GameError('Vain botin, luovuttaneen tai poistuneen pelaajan paikan voi ottaa.');
      if (g.players[i].out) throw new G.GameError('Tämä pelaaja on jo pelannut korttinsa loppuun.');
      const old = s.name;
      // luovuttanut ihminen siirtyy katsojaksi
      if (!s.origBot && !s.left) r.spectators.push({ name: s.name, token: s.token, avatar: s.avatar, account: s.account });
      r.seats[i] = { name: sp.name, token: sp.token, bot: false, avatar: pickAvatar(r, sp.avatar), account: sp.account };
      g.players[i].name = sp.name;
      r.spectators = r.spectators.filter(x => x !== sp);
      r.chatSeq++;
      r.chat.push({ id: r.chatSeq, name: '🔄', text: `${sp.name} jatkaa pelaajan ${old} paikalla.`, t: Date.now() });
    } else throw new G.GameError('Katsojana et voi tehdä tätä – pääset mukaan seuraavaan peliin.');
    broadcast(r);
    return { ok: true };
  }
  const host = isHost(r, me);
  const needHost = () => { if (!host) throw new G.GameError('Vain huoneen luoja voi tehdä tämän.'); };
  const needLobby = () => { if (r.game && r.game.phase !== 'over') throw new G.GameError('Peli on käynnissä.'); };

  switch (op) {
    case 'addBot': {
      needHost(); needLobby();
      if (r.seats.length >= maxSeats(r)) throw new G.GameError('Huone on täynnä.');
      const used = new Set(r.seats.map(s => s.name));
      const base = BOT_NAMES.find(n => !used.has(n + ' 🤖')) || 'Botti' + r.seats.length;
      const name = base + ' 🤖';
      r.seats.push({ name, token: token(), bot: true, origBot: true, avatar: BOT_AVATAR[base] || 'duffe' });
      r.game = null;
      break;
    }
    case 'remove': {
      needHost(); needLobby();
      const i = Number(body.seat);
      if (!(i >= 0 && i < r.seats.length) || i === me) throw new G.GameError('Virheellinen paikka.');
      r.seats.splice(i, 1);
      r.game = null;
      break;
    }
    case 'leave': {
      if (r.game && r.game.phase !== 'over') {
        // Kesken pelin: tietokone jatkaa poistuneen puolesta, paikan voi ottaa katsoja
        const s = r.seats[me];
        s.left = true; s.bot = true; s.resigned = false; s.afk = false; s.token = 'left:' + token();
        if (r.gameType !== 'maija' && !r.game.players[me].out) {
          // Koira: poistunut lähtee pelistä – kortit pakkaan (vaihe 1) tai kaatopinoon (vaihe 2)
          const ph = r.game.phase;
          G.removePlayer(r.game, me);
          sysChat(r, '🚪', `${s.name} poistui pelistä – kortit ${ph === 'p1' ? 'sekoitettiin pakkaan' : 'menivät kaatopinoon'}.`);
          afterMove(r);
        } else sysChat(r, '🚪', `${s.name} poistui pelistä – tietokone jatkaa hänen puolestaan.`);
        if (!r.seats.some(x => !x.origBot && !x.left) && !(r.spectators || []).length) {
          clearTimeout(r.turnTimer); clearTimeout(r.autoTimer); clearTimeout(r.botTimer);
          rooms.delete(r.code);
        }
        break;
      }
      if (r.game && r.game.phase === 'over') {
        // Pelin loppuruudusta: paikka merkitään poistuneeksi (siivotaan ennen seuraavaa peliä),
        // jotta muiden yhteenveto ei katoa. Vetäjyys siirtyy heti seuraavalle.
        const s = r.seats[me];
        s.left = true; s.bot = true; s.token = 'left:' + token();
        sysChat(r, '🚪', `${s.name} poistui huoneesta.`);
        if (!r.seats.some(x => !x.origBot && !x.left) && !(r.spectators || []).length) rooms.delete(r.code);
        break;
      }
      r.seats.splice(me, 1);
      r.game = null;
      if (!r.seats.some(s => !s.origBot && !s.left) && !(r.spectators || []).length) rooms.delete(r.code);
      break;
    }
    case 'avatar': {
      if (!HUMAN_AVATARS.includes(body.avatar)) throw new G.GameError('Tuntematon naama.');
      r.seats[me].avatar = body.avatar;
      break;
    }
    case 'taunts':
      needHost(); needLobby();
      if (!['off', 'normal', 'rough'].includes(body.mode)) throw new G.GameError('Virheellinen valinta.');
      r.taunts = body.mode;
      break;
    case 'typing': {
      if (me < 0) return { ok: true };
      if (extendForTyping(r, me)) broadcast(r);
      return { ok: true };
    }
    case 'throw': {
      const s = r.seats[me], now = Date.now(), k = String(body.k || ''), to = Number(body.to);
      if (!THROWS.includes(k)) throw new G.GameError('Tuntematon heitto.');
      if (!r.game) throw new G.GameError('Heittää voi vain pelin aikana.');
      if (!r.seats[to] || to === me) throw new G.GameError('Valitse toinen pelaaja.');
      if (s.lastThrow && now - s.lastThrow < 2500) return { ok: true };
      s.lastThrow = now;
      r.fxSeq = (r.fxSeq || 0) + 1;
      r.throws = (r.throws || []).concat({ id: r.fxSeq, p: me, to, k, t: now }).slice(-6);
      break;
    }
    case 'radio': {
      needHost();
      if (!r.radio) r.radio = { on: true, start: Date.now(), order: radioOrder() };
      if (body.skip) { const p = radioPos(r.radio); r.radio.start -= Math.ceil(p.left * 1000) + 50; r.radio.on = true; }
      else r.radio.on = !!body.on;
      sysChat(r, '📻', body.skip ? 'Radio: seuraava kappale.' : `Radio ${r.radio.on ? 'päälle' : 'pois'}.`);
      break;
    }
    case 'temote': {
      const s = r.seats[me], now = Date.now(), k = String(body.k || '');
      if (!VIP_ACCOUNTS.includes(s.account)) throw new G.GameError('Erikoisemotet ovat vain Toverilla 😎');
      if (!TABLE_EMOTES.includes(k)) throw new G.GameError('Tuntematon emote.');
      if (!r.game) throw new G.GameError('Erikoisemotet toimivat pelipöydässä.');
      if (s.lastTemote && now - s.lastTemote < 5000) throw new G.GameError('Hetki vielä – emote latautuu ⏳');
      s.lastTemote = now;
      r.fxSeq = (r.fxSeq || 0) + 1;
      r.temote = { id: r.fxSeq, p: me, k, t: now };
      break;
    }
    case 'herja': {
      const text = HERJAT[Number(body.i)];
      if (!text) throw new G.GameError('Tuntematon herja.');
      const s = r.seats[me], now = Date.now();
      if (s.lastHerja && now - s.lastHerja < 3000) throw new G.GameError('Hidasta vähän 🙂');
      s.lastHerja = now; s.lastChat = now;
      r.chatSeq++;
      r.chat.push({ id: r.chatSeq, name: s.name, text: '🗯️ ' + text, t: now });
      if (r.chat.length > 200) r.chat.shift();
      if (r.game) { r.fxSeq = (r.fxSeq || 0) + 1; r.bubble = { id: r.fxSeq, p: me, text, t: now }; } // puhekupla pelaajan kuvan viereen
      break;
    }
    case 'shuffleSeats': {
      needHost();
      if (r.game) throw new G.GameError('Järjestyksen voi arpoa vain aulassa pelien välillä.');
      if (r.seats.length < 2) break;
      const dealerSeat = r.seats[r.dealer], who = r.seats[me] ? r.seats[me].name : 'Vetäjä';
      const old = r.seats.slice();
      for (let i = r.seats.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r.seats[i], r.seats[j]] = [r.seats[j], r.seats[i]]; }
      // arvotaan uudelleen, jos järjestys pysyi täsmälleen samana
      if (r.seats.every((x, i) => x === old[i])) r.seats.push(r.seats.shift());
      if (dealerSeat) r.dealer = r.seats.indexOf(dealerSeat); // jakaja pysyy samana henkilönä
      sysChat(r, '🔀', `${who} arpoi uuden istumajärjestyksen.`);
      break;
    }
    case 'react': {
      const e = String(body.e || '');
      if (!REACTIONS.includes(e)) throw new G.GameError('Tuntematon reaktio.');
      const s = r.seats[me], now = Date.now();
      if (s.lastReact && now - s.lastReact < 900) return { ok: true };
      s.lastReact = now;
      r.fxSeq = (r.fxSeq || 0) + 1;
      r.reacts = (r.reacts || []).concat({ id: r.fxSeq, p: me, e, t: now }).slice(-6);
      break;
    }
    case 'gameType':
      needHost(); needLobby();
      if (!GAMES[body.game]) throw new G.GameError('Tuntematon peli.');
      if (r.gameType !== body.game) {
        if (body.game === 'maija' && r.seats.length > 6) throw new G.GameError('Mustassa Maijassa voi olla enintään 6 pelaajaa – poista ensin ylimääräiset.');
        r.gameType = body.game; r.game = null; r.lastLoser = null;
        // oletusaikaraja pelin mukaan (ellei vetäjä ole itse valinnut)
        if (!r.turnLimitCustom) r.turnLimit = body.game === 'maija' ? 30 : 15;
      }
      break;
    case 'decks':
      needHost(); needLobby();
      r.decks = Number(body.n) === 2 ? 2 : 1;
      break;
    case 'sequences':
      needHost(); needLobby();
      r.sequences = !!body.on;
      break;
    case 'turnLimit': {
      needHost(); needLobby();
      const v = Number(body.sec);
      if (![0, 15, 30, 45, 60, 90].includes(v)) throw new G.GameError('Virheellinen aikaraja.');
      r.turnLimit = v;
      r.turnLimitCustom = true;
      break;
    }
    case 'start':
      needHost(); needLobby();
      promoteSpectators(r);
      if (r.seats.length < 3) throw new G.GameError('Tarvitaan vähintään 3 pelaajaa (lisää botteja tarvittaessa).');
      startGame(r);
      break;
    case 'stop': {
      needHost();
      if (!r.game || r.game.phase === 'over') throw new G.GameError('Peli ei ole käynnissä.');
      stopGame(r);
      promoteSpectators(r);
      sysChat(r, '⏹', `${r.seats[me].name} pysäytti pelin.`);
      break;
    }
    case 'toLobby':
      needHost(); needLobby();
      r.game = null;
      dropLeft(r);
      promoteSpectators(r);
      break;
    case 'botify': { // korvaa poissa oleva pelaaja botilla tai palauta ihmiseksi
      needHost();
      const i = Number(body.seat);
      const s = r.seats[i];
      if (!s || i === me || s.origBot) throw new G.GameError('Virheellinen paikka.');
      s.bot = !s.bot;
      if (!s.bot) { s.afk = false; s.timeouts = 0; }
      break;
    }
    case 'chat': {
      const text = String(body.text || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 200);
      if (!text) throw new G.GameError('Tyhjä viesti.');
      const s = r.seats[me];
      const now = Date.now();
      if (s.lastChat && now - s.lastChat < 700) throw new G.GameError('Hidasta vähän 🙂');
      s.lastChat = now;
      r.chatSeq++;
      r.chat.push({ id: r.chatSeq, name: s.name, text, t: now });
      if (r.chat.length > 200) r.chat.shift();
      break;
    }
    case 'resign': {
      const g = r.game;
      if (!g || g.phase === 'over') throw new G.GameError('Peli ei ole käynnissä.');
      const s = r.seats[me];
      if (s.resigned || g.players[me].out) throw new G.GameError('Et voi luovuttaa nyt.');
      s.resigned = true; s.bot = true;
      L(r).resign(g, me);
      break;
    }
    case 'unresign': { // palaa peliin luovutuksen tai poissaolon jälkeen
      const s = r.seats[me];
      if (!(s.resigned || s.afk) || !r.game || r.game.phase === 'over') throw new G.GameError('Ei peliä, johon palata.');
      s.resigned = false; s.afk = false; s.bot = false; s.timeouts = 0;
      break;
    }
    case 'move':
      if (!r.game) throw new G.GameError('Peli ei ole käynnissä.');
      if (r.seats[me].bot) throw new G.GameError('Tietokone pelaa puolestasi – paina ensin ”Palaa peliin”.');
      L(r).apply(r.game, me, body.move);
      r.seats[me].timeouts = 0;
      afterMove(r);
      break;
    default:
      throw new G.GameError('Tuntematon toiminto.');
  }
  broadcast(r);
  return { ok: true };
}

// ---------------------------------------------------------------- HTTP
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', d => { data += d; if (data.length > 20000) { reject(new Error('liian suuri')); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(data || '{}')); } catch (e) { reject(e); } });
  });
}

// Tekstitiedostot pakataan gzipillä kerran ja pidetään muistissa (säästää tiedonsiirtoa)
const gzCache = new Map(); // tiedosto -> { mtimeMs, buf }
function gzipped(file, stat) {
  const c = gzCache.get(file);
  if (c && c.mtimeMs === stat.mtimeMs) return c.buf;
  const buf = zlib.gzipSync(fs.readFileSync(file), { level: 9 });
  gzCache.set(file, { mtimeMs: stat.mtimeMs, buf });
  return buf;
}
const acceptsGzip = req => /\bgzip\b/.test(req.headers['accept-encoding'] || '');

// Tiedosto Range-tuella. Kuvat ja skriptit saavat olla selaimen välimuistissa vuorokauden,
// index.html tarkistetaan aina (no-cache), jotta päivitykset näkyvät heti.
function serveFile(req, res, file, type, cache = 'public, max-age=86400') {
  const stat = fs.statSync(file), size = stat.size;
  const mtime = new Date(Math.floor(stat.mtimeMs / 1000) * 1000);
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': cache, 'Last-Modified': mtime.toUTCString(), Vary: 'Accept-Encoding' };
  const ims = Date.parse(req.headers['if-modified-since'] || '');
  if (!req.headers.range && !isNaN(ims) && mtime.getTime() <= ims) { res.writeHead(304, headers); return res.end(); }
  if (!req.headers.range && /^text\/|javascript|svg/.test(type) && acceptsGzip(req)) {
    const buf = gzipped(file, stat);
    res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': buf.length });
    return res.end(req.method === 'HEAD' ? undefined : buf);
  }
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m) {
    let start = m[1] === '' ? size - Number(m[2]) : Number(m[1]);
    let end = m[1] !== '' && m[2] !== '' ? Number(m[2]) : size - 1;
    if (isNaN(start) || start < 0 || start >= size || end < start) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end();
    }
    end = Math.min(end, size - 1);
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, 'Content-Length': size });
  fs.createReadStream(file).pipe(res);
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      return serveFile(req, res, INDEX, 'text/html; charset=utf-8', 'no-cache');
    }
    if (req.method === 'GET' && (url.pathname === '/dogfm' || url.pathname === '/dogfm/' || url.pathname === '/dogfm.html')) {
      return serveFile(req, res, path.join(PUBLIC, 'dogfm.html'), 'text/html; charset=utf-8', 'no-cache');
    }
    if (req.method === 'GET' && !url.pathname.startsWith('/api')) {
      const file = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname)));
      const type = MIME[path.extname(file).toLowerCase()];
      if (type && file.startsWith(PUBLIC + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
        return serveFile(req, res, file, type);
      }
    }
    if (req.method === 'GET' && url.pathname === '/health') return json(res, 200, { ok: true, rooms: rooms.size });
    if (req.method === 'GET' && url.pathname === '/api/radio') return json(res, 200, RADIO);
    if (req.method === 'GET' && url.pathname === '/api/dogfm') return json(res, 200, { base: RADIO.base, tracks: RADIO.tracks, start: DOGFM.start, order: DOGFM.order, now: Date.now() });
    if (req.method === 'GET' && url.pathname === '/api/rooms') {
      // Julkinen lista huoneista, joissa on joku paikalla
      const list = [...rooms.values()].filter(r => r.clients.size > 0 && r.seats.some(s => !s.origBot)).map(r => {
        const g = r.game, playing = !!(g && g.phase !== 'over');
        const host = r.seats.find(s => !s.origBot);
        return {
          code: r.code, host: host ? host.name : '', players: r.seats.map(s => ({ name: s.name, bot: !!s.origBot, avatar: s.avatar })),
          state: playing ? 'playing' : (g ? 'over' : 'lobby'), phase: playing ? g.phase : null,
          game: r.gameType || 'koira', max: maxSeats(r), spectators: (r.spectators || []).length, full: r.seats.length >= maxSeats(r), touched: r.touched,
        };
      }).sort((a, b) => (a.state === 'playing') - (b.state === 'playing') || b.touched - a.touched).slice(0, 30);
      res.setHeader('Cache-Control', 'no-store');
      const pl = played || PLAYED_START;
      return json(res, 200, { rooms: list.map(({ touched, ...x }) => x), played: { koira: pl.koira || 0, maija: pl.maija || 0 } });
    }
    if (req.method === 'GET' && url.pathname === '/api/check') {
      const r = rooms.get(String(url.searchParams.get('room') || '').toUpperCase());
      const ok = r && (seatOf(r, url.searchParams.get('token')) >= 0 || !!specOf(r, url.searchParams.get('token')));
      return json(res, ok ? 200 : 404, { ok: !!ok });
    }
    if (req.method === 'GET' && url.pathname === '/api/events') {
      const r = rooms.get(String(url.searchParams.get('room') || '').toUpperCase());
      const seat = r ? seatOf(r, url.searchParams.get('token')) : -1;
      if (!r || (seat < 0 && !specOf(r, url.searchParams.get('token')))) return json(res, 404, { error: 'Huonetta tai paikkaa ei löytynyt.' });
      const sseGz = process.env.SSE_GZIP !== '0' && acceptsGzip(req);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive', 'X-Accel-Buffering': 'no',
        ...(sseGz ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}),
      });
      // Tilapäivitykset pakataan gzip-virtana (sama sanakirja koko yhteyden ajan -> n. 20–50x pienempi)
      let out = res;
      if (sseGz) {
        const gz = zlib.createGzip({ level: 6 });
        gz.pipe(res);
        gz.on('error', () => {});
        out = { write: d => { gz.write(d); gz.flush(zlib.constants.Z_SYNC_FLUSH); return true; }, end: () => gz.end() };
        req.on('close', () => gz.end());
      }
      out.write('retry: 2000\n\n');
      const client = { res: out, token: url.searchParams.get('token') };
      r.clients.add(client);
      const mySeat = r.seats.find(s => s.token === client.token);
      if (mySeat) delete mySeat.goneAt;
      broadcast(r); // kaikki näkevät, että pelaaja on paikalla
      const ping = setInterval(() => out.write(': ping\n\n'), 20000);
      req.on('close', () => {
        clearInterval(ping); r.clients.delete(client);
        const s = r.seats.find(x => x.token === client.token);
        if (s && ![...r.clients].some(c => c.token === client.token)) {
          s.goneAt = Date.now();
          // vetäjyys voi siirtyä, kun odotusaika on kulunut
          setTimeout(() => { if (rooms.has(r.code)) broadcast(r); }, HOST_GRACE + 500).unref();
        }
        if (rooms.has(r.code)) broadcast(r);
      });
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api') {
      const body = await readBody(req);
      const op = String(body.op || '');
      if (op.startsWith('auth.') || op.startsWith('stats.')) return json(res, 200, await Stats.api(body));
      delete body._acc;
      if (body.auth) {
        body._acc = await Stats.resolve(body.auth);
        if (!body._acc && (op === 'create' || op === 'join')) throw new G.GameError('Kirjautuminen on vanhentunut – kirjaudu uudelleen.');
      } else if ((op === 'create' || op === 'join') && await Stats.nameTaken(body.name)) {
        throw new G.GameError('Nimimerkki on rekisteröity – kirjaudu sisään PIN-koodilla tai valitse toinen nimi.');
      }
      return json(res, 200, handle(body));
    }
    json(res, 404, { error: 'Ei löytynyt' });
  } catch (e) {
    if (e instanceof G.GameError || e instanceof Stats.AuthError) return json(res, 400, { error: e.message });
    console.error(e);
    json(res, 500, { error: 'Palvelinvirhe' });
  }
});

// Vanhat huoneet pois
setInterval(() => {
  const now = Date.now();
  for (const [c, r] of rooms) {
    if (r.clients.size === 0 && now - r.touched > ROOM_TTL) { clearTimeout(r.botTimer); rooms.delete(c); }
  }
}, 600000).unref();

server.listen(PORT, () => console.log(`Koira käynnissä: http://localhost:${PORT} (tilastot: ${Stats.remote ? 'Upstash' : 'paikallinen tiedosto data/store.json'})`));
