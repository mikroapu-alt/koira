'use strict';
// Koira – pelilogiikka (ei riippuvuuksia, toimii sekä palvelimella että testeissä)

const SUITS = ['S', 'H', 'D', 'C'];
const SUIT_SYM = { S: '♠', H: '♥', D: '♦', C: '♣' };
const RANK_NAME = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
const HAND_SIZE = 3;

function cardName(c) { return (RANK_NAME[c.r] || String(c.r)) + SUIT_SYM[c.s]; }
function cardsName(cs) { return cs.map(cardName).join(' '); }

// decks = 1 tai 2; toisen pakan korteilla tunnisteen perässä 'b' (esim. H10b)
function makeDeck(decks = 1) {
  const d = [];
  for (let k = 0; k < decks; k++) for (const s of SUITS) for (let r = 2; r <= 14; r++) d.push({ id: s + r + (k ? 'b' : ''), s, r });
  return d;
}
const MAX_PLAYERS = 12;

function shuffle(a, rnd = Math.random) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

class GameError extends Error {}
function fail(msg) { throw new GameError(msg); }

// Rakenteinen tapahtumasyöte animaatioita ja ilmeitä varten
function ev(st, e) {
  st.evn = (st.evn || 0) + 1;
  (st.events || (st.events = [])).push({ ...e, n: st.evn });
  if (st.events.length > 40) st.events.shift();
}

function log(st, msg) {
  st.seq = (st.seq || 0) + 1;
  st.log.push(msg);
  if (st.log.length > 200) st.log.shift();
}

// Pelaajat kierrossa alkaen `from`, ehdon täyttävät
function rotation(st, from, pred) {
  const r = [];
  for (let k = 0; k < st.n; k++) {
    const i = (from + k) % st.n;
    if (pred(i)) r.push(i);
  }
  return r;
}
function nextActive(st, i) {
  for (let k = 1; k <= st.n; k++) {
    const j = (i + k) % st.n;
    if (!st.players[j].out) return j;
  }
  return -1;
}
function activeCount(st) { return st.players.filter(p => !p.out).length; }

// ---------------------------------------------------------------- uusi peli
function newGame(names, opts = {}) {
  const n = names.length;
  if (n < 3 || n > MAX_PLAYERS) fail(`Pelaajia pitää olla 3–${MAX_PLAYERS}.`);
  const rnd = opts.rnd || Math.random;
  const decks = opts.decks === 2 ? 2 : 1;
  const deck = shuffle(makeDeck(decks), rnd);
  const players = names.map(name => ({ name, hand: [], won: [], out: false }));
  const dealer = ((opts.dealer || 0) % n + n) % n;
  const st = {
    phase: 'p1', n, players, deck, decks,
    trump: null, trumpHolder: null,
    sequences: opts.sequences !== false,
    dealer, turn: null, trick: null, lastTrick: null,
    placements: [], loser: null, discard: 0, log: [],
  };
  for (let k = 0; k < HAND_SIZE; k++) {
    for (let i = 0; i < n; i++) players[(dealer + 1 + i) % n].hand.push(deck.pop());
  }
  log(st, `Jako: ${players[dealer].name} jakoi${decks === 2 ? ' (kaksi pakkaa)' : ''}. Vaihe 1 alkaa.`);
  startTrickP1(st, (dealer + 1) % n);
  return st;
}

// ---------------------------------------------------------------- vaihe 1
function startTrickP1(st, from) {
  const order = rotation(st, from, i => !st.players[i].out && st.players[i].hand.length > 0);
  if (order.length === 0) return toPhase2(st);
  st.trick = { order, plays: [], rounds: [], pot: [] };
  st.turn = order[0];
}

function canPlayP1(st, i) { return st.players[i].hand.length > 0 || st.deck.length >= 2; }

function p1Action(st, p, a) {
  const t = st.trick;
  const pl = st.players[p];
  let card;
  if (a.type === 'risk') {
    if (st.deck.length < 2) fail('Pakasta ei voi enää riskeerata.');
    card = st.deck.pop();
    log(st, `${pl.name} riskeerasi pakasta: ${cardName(card)}`);
  } else if (a.type === 'play') {
    const ids = a.cards || [a.card];
    if (ids.length !== 1) fail('Vaiheessa 1 pelataan yksi kortti kerrallaan.');
    const idx = pl.hand.findIndex(c => c.id === ids[0]);
    if (idx < 0) fail('Sinulla ei ole sitä korttia.');
    card = pl.hand.splice(idx, 1)[0];
    log(st, `${pl.name} pelasi ${cardName(card)}`);
    drawOne(st, p); // uusi kortti käteen heti pelaamisen jälkeen
    // Viimeinen kortti: tikki pelataan silti loppuun (viimeinen erä)
  } else fail('Tuntematon siirto.');

  t.plays.push({ p, cards: [card], risk: a.type === 'risk' || undefined });
  t.pot.push(card);
  ev(st, { type: 'play', p, cards: [card], risk: a.type === 'risk' });
  if (t.plays.length < t.order.length) { st.turn = t.order[t.plays.length]; return; }
  return resolveP1(st);
}

// Kaikki pelanneet: ratkaise tikki (poistuneiden pelaajien kortit jäävät pottiin, mutta he eivät voi voittaa)
function resolveP1(st) {
  const t = st.trick;
  const live = t.plays.filter(x => !st.players[x.p].out);
  if (!live.length) { st.trick = null; return startTrickP1(st, nextActive(st, st.dealer)); }
  const max = Math.max(...live.map(x => x.cards[0].r));
  const tied = live.filter(x => x.cards[0].r === max).map(x => x.p);
  let winner;
  if (tied.length > 1) {
    const cont = tied.filter(i => canPlayP1(st, i));
    // Tasapeli, mutta jonkun kortit ovat loppuneet: pöydän kortit palautetaan ja vaihe 2 alkaa
    if (cont.length < tied.length) return endPhase1(st, tied.find(i => !canPlayP1(st, i)), true);
    if (cont.length >= 2) {
      t.rounds.push(t.plays);
      t.plays = [];
      t.order = cont;
      st.turn = cont[0];
      log(st, `Sota! ${cont.map(i => st.players[i].name).join(' ja ')} pelaavat uudestaan.`);
      ev(st, { type: 'war', ps: cont });
      return;
    }
    winner = cont.length ? cont[0] : tied[0];
  } else winner = tied[0];

  t.rounds.push(t.plays);
  st.players[winner].won.push(...t.pot);
  st.trickNo = (st.trickNo || 0) + 1;
  st.lastTrick = { phase: 1, kind: 'won', who: winner, rounds: t.rounds, no: st.trickNo };
  log(st, `${st.players[winner].name} voitti tikin (${t.pot.length} korttia).`);
  const riskers = [...new Set(t.rounds.flat().filter(x => x.risk).map(x => x.p))];
  ev(st, { type: 'win', p: winner, cards: t.pot.slice(), riskers });
  st.trick = null;
  refill(st, winner);
  // Viimeinen erä pelattu: jonkun kortit loppuivat -> vaihe 2
  const empty = st.deck.length === 0 ? st.players.findIndex(x => !x.out && x.hand.length === 0) : -1;
  if (empty >= 0) {
    log(st, `${st.players[empty].name}: kortit loppuivat – viimeinen erä pelattu, vaihe 1 päättyy.`);
    return toPhase2(st);
  }
  startTrickP1(st, winner);
}

// Jonkun kortit loppuivat: pöydän kortit palautetaan omistajille ja vaihe 2 alkaa
function endPhase1(st, p, war) {
  const t = st.trick;
  const back = [];
  for (const pl of [...t.rounds.flat(), ...t.plays]) {
    if (st.players[pl.p].out) { st.discard += pl.cards.length; continue; } // poistuneen kortit pois pelistä
    st.players[pl.p].won.push(...pl.cards);
    pl.cards.forEach(c => back.push({ p: pl.p, card: c }));
  }
  st.trick = null;
  log(st, `${war ? 'Tasapeli, mutta ' : ''}${st.players[p].name}: kortit loppuivat – vaihe 1 päättyy.${back.length ? ' Pöydän kortit palautetaan omistajille.' : ''}`);
  if (back.length) ev(st, { type: 'return', items: back });
  return toPhase2(st);
}

function drawOne(st, i) {
  if (!st.deck.length) return;
  if (st.deck.length === 1 && !st.trump) {
    st.trump = st.deck.pop();
    st.trumpHolder = i;
    log(st, `${st.players[i].name} sai pakan viimeisen kortin – se on valttikortti (piilossa).`);
    ev(st, { type: 'trumpcard', p: i });
    return;
  }
  st.players[i].hand.push(st.deck.pop());
}

function refill(st, from) {
  for (let k = 0; k < st.n && st.deck.length; k++) {
    const i = (from + k) % st.n;
    const h = st.players[i].hand;
    if (st.players[i].out) continue;
    while (h.length < HAND_SIZE && st.deck.length) {
      if (st.deck.length === 1 && !st.trump) {
        st.trump = st.deck.pop();
        st.trumpHolder = i;
        log(st, `${st.players[i].name} sai pakan viimeisen kortin – se on valttikortti (piilossa).`);
        ev(st, { type: 'trumpcard', p: i });
        return;
      }
      h.push(st.deck.pop());
    }
  }
}

function toPhase2(st) {
  // Pakkaa voi olla jäljellä, jos poistuneen kortit palautettiin pakkaan: ne poistuvat pelistä
  if (st.deck.length) {
    if (!st.trump) { st.trump = st.deck.shift(); st.trumpHolder = null; }
    st.discard += st.deck.length; st.deck = [];
  }
  if (st.trump && st.trumpHolder != null) st.players[st.trumpHolder].won.push(st.trump);
  st.phase = 'p2';
  st.trick = null;
  st.lastTrick = null;
  const lead0 = nextActive(st, st.trumpHolder != null ? st.trumpHolder : st.dealer);
  log(st, `Vaihe 2 alkaa! Valtti on ${SUIT_SYM[st.trump.s]} (${cardName(st.trump)}${st.trumpHolder != null ? ', ' + st.players[st.trumpHolder].name : ''}). ${st.players[lead0].name} aloittaa.`);
  st.players.forEach(p => {
    if (p.out) return;
    p.hand = p.won.concat(p.hand); p.won = [];
    // Ilman kortteja jäänyt ei pääse pois, vaan on "nostokoira" ja joutuu nostamaan
    if (p.hand.length === 0) log(st, `${p.name} ei saanut yhtään korttia – nostokoira! Joutuu nostamaan.`);
  });
  ev(st, { type: 'phase2' });
  st.players.forEach((p, i) => { if (!p.out && p.hand.length === 0) ev(st, { type: 'nostokoira', p: i }); });
  if (activeCount(st) <= 1) return finish(st);
  const lead = lead0; // valtinsaajasta seuraava aloittaa
  startTrickP2(st, lead);
}

// ---------------------------------------------------------------- vaihe 2
// Suora: vähintään 2 saman maan peräkkäistä korttia, alkaa aina kakkosesta
function isValidRun(cards) {
  if (cards.length < 2) return false;
  if (!cards.every(c => c.s === cards[0].s)) return false;
  const rs = cards.map(c => c.r).sort((a, b) => a - b);
  return rs.every((r, k) => r === k + 2);
}
function isValidSet(cards, sequences) {
  if (cards.length === 1) return true;
  return !!sequences && isValidRun(cards);
}

// Lyökö kortti `c` pöydän päällimmäisen kortin `top`?
function beatsCard(c, top, trumpSuit) {
  if (top.s === trumpSuit) return c.s === trumpSuit && c.r > top.r;
  if (c.s === trumpSuit) return true; // valttia saa käyttää aina
  return c.s === top.s && c.r > top.r;
}
// Onko pöydässä kakkosesta alkava suora (samaa maata, katkeamaton)? Palauttaa sen ylimmän kortin.
function chainTop(t) {
  const pl = t.plays;
  if (!pl.length) return null;
  const last = pl[pl.length - 1].cards;
  const s = last[0].s, topR = Math.max(...last.map(c => c.r));
  let expect = topR;
  for (let i = pl.length - 1; i >= 0; i--) {
    const cs = pl[i].cards;
    if (!cs.every(c => c.s === s)) return null;
    const rs = cs.map(c => c.r).sort((a, b) => a - b);
    if (rs[rs.length - 1] !== expect || !rs.every((r, k) => k === 0 || r === rs[k - 1] + 1)) return null;
    expect = rs[0] - 1;
    if (expect === 1) return { r: topR, s };
  }
  return null;
}
// Jatkaako `cards` pöydän kakkosesta alkavaa suoraa (esim. pöydässä 2–3 -> 4 5 6)?
function canContinueRun(cards, chain) {
  if (!chain || cards.length < 2) return false;
  if (!cards.every(c => c.s === chain.s)) return false;
  const rs = cards.map(c => c.r).sort((a, b) => a - b);
  return rs.every((r, k) => r === chain.r + 1 + k);
}
// Nostettavat kortit: ensimmäinen kortti – tai koko kakkosesta alkava suora
function takeCards(t) {
  const first = t.plays.shift();
  const out = first.cards.slice();
  const rs = first.cards.map(c => c.r).sort((a, b) => a - b);
  if (rs[0] === 2) {
    let top = rs[rs.length - 1];
    const s = first.cards[0].s;
    while (t.plays[0] && t.plays[0].cards.every(c => c.s === s)) {
      const r2 = t.plays[0].cards.map(c => c.r).sort((a, b) => a - b);
      if (r2[0] !== top + 1) break;
      out.push(...t.plays.shift().cards);
      top = r2[r2.length - 1];
    }
  }
  return out;
}
// Mitä nosto veisi (käyttöliittymää varten)
function takePreview(t) {
  if (!t || !t.plays.length) return [];
  return takeCards({ plays: t.plays.slice() });
}

// Pöydän päällimmäinen kortti = viimeisen pelin ylin kortti
function topCard(st) {
  const pl = st.trick.plays;
  if (!pl.length) return null;
  const cs = pl[pl.length - 1].cards;
  return cs[cs.length - 1];
}

function startTrickP2(st, from) {
  if (activeCount(st) <= 1) return finish(st);
  let lead = st.players[from].out ? nextActive(st, from) : from;
  // Tyhjäkätinen nostokoira ei voi aloittaa – vuoro siirtyy seuraavalle, jolla on kortteja
  for (let k = 0; k < st.n && st.players[lead].hand.length === 0; k++) lead = nextActive(st, lead);
  // made = tehdyt lyönnit (nostot eivät ole lyöntejä)
  st.trick = { need: activeCount(st), plays: [], actions: 0, made: 0 };
  st.turn = lead;
}

function p2Action(st, p, a) {
  const t = st.trick;
  const pl = st.players[p];
  if (a.type === 'take') {
    if (t.plays.length === 0) fail('Pöydällä ei ole nostettavaa – aloita pelaamalla kortti.');
    // Nostetaan tikin ensimmäinen kortti – tai koko suora, jos tikki alkoi kakkosesta alkavalla suoralla
    const taken = takeCards(t);
    pl.hand.push(...taken);
    t.actions++;
    log(st, `${pl.name} ei lyönyt ja nosti ${cardsName(taken)}`);
    ev(st, { type: 'take', p, cards: taken });
    return afterP2(st, p);
  }
  if (a.type !== 'play') fail('Tuntematon siirto.');
  const ids = a.cards || [a.card];
  if (!Array.isArray(ids) || new Set(ids).size !== ids.length) fail('Virheelliset kortit.');
  const cards = ids.map(id => pl.hand.find(c => c.id === id));
  if (cards.some(c => !c)) fail('Sinulla ei ole niitä kortteja.');
  cards.sort((x, y) => x.r - y.r);
  let cont = false;
  if (t.plays.length > 0) {
    const top = topCard(st);
    if (cards.length > 1) {
      // Kakkosesta alkavaa suoraa saa jatkaa niin pitkälle kuin kortteja riittää
      const ch = chainTop(t);
      const trumpRun = st.sequences && top.s !== st.trump.s && isValidRun(cards) && cards[0].s === st.trump.s;
      if (trumpRun) cont = false;
      else if (!st.sequences || !canContinueRun(cards, ch)) fail(ch ? `Jatka suoraa samasta maasta seuraavasta kortista alkaen (${['', '', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'][ch.r + 1] || '?'}${SUIT_SYM[ch.s]} …).` : 'Usealla kortilla voi lyödä vain kakkosesta alkavaa suoraa jatkamalla (esim. pöydässä 2♥ 3♥ → 4♥ 5♥ 6♥).');
      if (!trumpRun) cont = true;
    } else if (cards[0].s === top.s && cards[0].r === top.r) fail('Samaa korttia ei saa lyödä toisen päälle.');
    else if (!beatsCard(cards[0], top, st.trump.s)) fail('Tuo ei lyö pöydän korttia. Lyö isommalla samaa maata tai valtilla – tai nosta.');
  } else if (cards.length > 1) {
    if (!st.sequences) fail('Suorat eivät ole käytössä – pelaa yksi kortti.');
    if (!isValidRun(cards)) fail('Suoran pitää olla saman maan kortteja kakkosesta alkaen (esim. 2♥ 3♥ 4♥).');
  }
  pl.hand = pl.hand.filter(c => !ids.includes(c.id));
  t.plays.push(cont ? { p, cards, cont: true } : { p, cards });
  t.actions++;
  t.made++;
  log(st, `${pl.name} ${t.plays.length === 1 ? 'aloitti' : cont ? 'jatkoi suoraa' : 'löi'} ${cardsName(cards)}`);
  ev(st, { type: 'play', p, cards });
  if (pl.hand.length === 0) {
    pl.out = true;
    st.placements.push(p);
    log(st, `${pl.name} pääsi korteista eroon! Sija ${st.placements.length}.`);
    ev(st, { type: 'out', p, place: st.placements.length });
  }
  return afterP2(st, p);
}

function afterP2(st, p) {
  const t = st.trick;
  if (activeCount(st) <= 1) {
    st.discard += t.plays.reduce((s, x) => s + x.cards.length, 0);
    st.trick = null;
    return finish(st);
  }
  // Tikki kaatuu, kun pöydällä on yhtä monta lyöntiä kuin pelaajia (nostetut eivät ole enää pöydällä)
  if (t.plays.length >= t.need) {
    const n = t.plays.reduce((s, x) => s + x.cards.length, 0);
    st.discard += n;
    st.trickNo = (st.trickNo || 0) + 1;
    st.lastTrick = { phase: 2, kind: 'discard', who: p, plays: t.plays, no: st.trickNo };
    ev(st, { type: 'discard', p, cards: t.plays.flatMap(x => x.cards) });
    st.trick = null;
    // Kaatanut aloittaa uuden tikin
    log(st, `Kaato! ${st.players[p].name} aloittaa seuraavan.`);
    return startTrickP2(st, p);
  }
  // Nostot tyhjensivät pöydän: ei kaadettavaa, seuraava aloittaa uuden tikin
  if (t.plays.length === 0) {
    st.trick = null;
    return startTrickP2(st, nextActive(st, p));
  }
  let cur = nextActive(st, p);
  st.turn = cur;
}

function finish(st) {
  st.phase = 'over';
  st.trick = null;
  st.turn = null;
  const left = st.players.findIndex(p => !p.out);
  st.loser = left;
  if (left >= 0) {
    st.placements.push(left);
    log(st, `Peli päättyi. ${st.players[left].name} on KOIRA! 🐕`);
    ev(st, { type: 'koira', p: left });
  }
}

// ---------------------------------------------------------------- pelaaja poistuu
// Vaihe 1: poistuneen kortit sekoitetaan pakkaan. Vaihe 2: kortit kaatopinoon. Poistunut ei saa sijoitusta.
function removePlayer(st, p, rnd = Math.random) {
  const pl = st.players[p];
  if (!pl || pl.out || st.phase === 'over') return;
  const cards = pl.hand.concat(pl.won);
  pl.hand = []; pl.won = []; pl.out = true; pl.left = true;
  if (st.phase === 'p1') {
    if (st.trump && st.trumpHolder === p) { cards.push(st.trump); st.trumpHolder = null; } // valttimaa pysyy, kortti pakkaan
    for (const c of cards) st.deck.splice(1 + Math.floor(rnd() * st.deck.length), 0, c); // pakan pohjakortti ennallaan
    log(st, `🚪 ${pl.name} poistui – hänen korttinsa (${cards.length}) sekoitettiin pakkaan.`);
    ev(st, { type: 'left', p, n: cards.length, to: 'deck' });
    if (activeCount(st) <= 1) { st.trick = null; return finish(st); }
    const t = st.trick;
    if (t) {
      const k = t.order.indexOf(p);
      if (k >= t.plays.length) t.order.splice(k, 1); // ei vielä pelannut tällä kierroksella
      if (t.plays.length >= t.order.length) return resolveP1(st);
      st.turn = t.order[t.plays.length];
    }
    return;
  }
  st.discard += cards.length;
  log(st, `🚪 ${pl.name} poistui – hänen korttinsa (${cards.length}) menivät kaatopinoon.`);
  ev(st, { type: 'left', p, n: cards.length, to: 'discard' });
  const t = st.trick;
  if (activeCount(st) <= 1) {
    if (t) st.discard += t.plays.reduce((n, x) => n + x.cards.length, 0);
    st.trick = null;
    return finish(st);
  }
  if (!t) return;
  t.need = Math.min(t.need, activeCount(st));
  const next = st.turn === p ? nextActive(st, p) : st.turn;
  if (t.plays.length && t.plays.length >= t.need) {
    const n = t.plays.reduce((s2, x) => s2 + x.cards.length, 0);
    st.discard += n;
    st.trickNo = (st.trickNo || 0) + 1;
    st.lastTrick = { phase: 2, kind: 'discard', who: next, plays: t.plays, no: st.trickNo };
    ev(st, { type: 'discard', p: next, cards: t.plays.flatMap(x => x.cards) });
    st.trick = null;
    log(st, `Kaato! ${st.players[next].name} aloittaa seuraavan.`);
    return startTrickP2(st, next);
  }
  if (st.turn === p) {
    if (!t.plays.length) { st.trick = null; return startTrickP2(st, next); }
    st.turn = next;
  }
}

// ---------------------------------------------------------------- julkinen rajapinta
function apply(st, p, a) {
  if (!a || typeof a !== 'object') fail('Virheellinen siirto.');
  if (st.phase === 'over') fail('Peli on päättynyt.');
  if (st.turn !== p) fail('Ei ole sinun vuorosi.');
  if (st.phase === 'p1') return p1Action(st, p, a);
  return p2Action(st, p, a);
}

// Käden järjestys: mustat ja punaiset maat vuorotellen (ei kahta samanväristä vierekkäin, jos mahdollista),
// valtit aina viimeisenä oikealla.
const RED = s => s === 'H' || s === 'D';
function suitOrder(hand, trumpSuit) {
  const present = SUITS.filter(s => s !== trumpSuit && hand.some(c => c.s === s));
  const hasT = trumpSuit && hand.some(c => c.s === trumpSuit);
  const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms(a.filter((_, j) => j !== i)).map(p => [x, ...p]));
  let best = null, bestScore = Infinity;
  for (const p of perms(present)) {
    const seq = hasT ? [...p, trumpSuit] : p;
    let score = 0;
    for (let i = 1; i < seq.length; i++) if (RED(seq[i]) === RED(seq[i - 1])) score++;
    if (score < bestScore) { bestScore = score; best = seq; }
  }
  return best || [];
}
function sortHand(hand, trumpSuit) {
  const ord = suitOrder(hand, trumpSuit);
  const order = s => ord.indexOf(s);
  return hand.slice().sort((a, b) => order(a.s) - order(b.s) || a.r - b.r);
}

// Mitä pelaaja `me` saa nähdä (piilotettu tieto pois)
function view(st, me, opts = {}) {
  const trumpVisible = st.phase !== 'p1' || me === st.trumpHolder || opts.reveal;
  return {
    phase: st.phase,
    n: st.n,
    me,
    turn: st.turn,
    sequences: st.sequences,
    decks: st.decks || 1,
    dealer: st.dealer,
    players: st.players.map((p, i) => ({
      name: p.name, hand: p.hand.length, won: p.won.length, out: p.out, left: !!p.left,
      place: st.placements.indexOf(i) + 1 || null,
    })),
    hands: opts.reveal ? st.players.map(p => sortHand(p.hand, st.phase === 'p1' ? null : st.trump && st.trump.s)) : null,
    hand: me != null && st.players[me] ? sortHand(st.players[me].hand, st.phase === 'p1' ? null : st.trump && st.trump.s) : [],
    deck: st.deck.length,
    trumpSet: !!st.trump,
    trump: trumpVisible ? st.trump : null,
    trumpHolder: st.trump ? st.trumpHolder : null,
    trick: st.trick ? (st.phase === 'p1'
      ? { rounds: st.trick.rounds, plays: st.trick.plays, war: st.trick.rounds.length > 0 }
      : { plays: st.trick.plays, need: st.trick.need, actions: st.trick.actions, made: st.trick.made, take: takePreview(st.trick), chain: st.sequences ? chainTop(st.trick) : null }) : null,
    discard: st.discard,
    lastTrick: st.lastTrick,
    placements: st.placements,
    loser: st.loser,
    canRisk: st.phase === 'p1' && st.deck.length >= 2,
    mustTake: me != null && st.turn === me && st.phase === 'p2' && !canBeat(st, me),
    log: st.log.slice(-40),
    logSeq: st.seq || 0,
    events: (st.events || []).slice(-30),
    evn: st.evn || 0,
  };
}

// ---------------------------------------------------------------- botti
// Pisin kakkosesta alkava suora annetusta maasta
function runFromTwo(hand, suit) {
  const rs = new Set(hand.filter(c => c.s === suit).map(c => c.r));
  const run = [];
  for (let r = 2; rs.has(r); r++) run.push(hand.find(c => c.s === suit && c.r === r));
  return run.length >= 2 ? run : null;
}

function botAction(st, p) {
  const hand = st.players[p].hand;
  if (st.phase === 'p1') {
    if (hand.length === 0) return { type: 'risk' };
    const sorted = hand.slice().sort((a, b) => a.r - b.r);
    const plays = st.trick.plays;
    if (plays.length === 0) return { type: 'play', card: sorted[0].id };
    const max = Math.max(...plays.map(x => x.cards[0].r));
    const potSize = st.trick.pot.length;
    const winner = sorted.find(c => c.r > max);
    if (winner && (potSize >= 2 || winner.r <= 10)) return { type: 'play', card: winner.id };
    return { type: 'play', card: sorted[0].id };
  }
  const T = st.trump.s;
  if (st.trick.plays.length === 0) {
    if (st.sequences) {
      const runs = SUITS.filter(s => s !== T).map(s => runFromTwo(hand, s)).filter(Boolean)
        .sort((a, b) => b.length - a.length);
      // Jos kädessä on muutakin, aloita suoralla vain joskus (estää loputtoman kierron)
      const inRuns = new Set(runs.flat().map(c => c.id));
      const others = hand.filter(c => !inRuns.has(c.id));
      if (runs.length && (!others.length || Math.random() < 0.5)) return { type: 'play', cards: runs[0].map(c => c.id) };
      if (runs.length) {
        const pool2 = others.filter(c => c.s !== T).length ? others.filter(c => c.s !== T) : others;
        const pick2 = pool2.slice().sort((a, b) => a.r - b.r)[Math.random() < 0.7 ? 0 : Math.floor(Math.random() * pool2.length)];
        return { type: 'play', cards: [pick2.id] };
      }
    }
    const nonTrump = hand.filter(c => c.s !== T);
    const pool = nonTrump.length ? nonTrump : hand;
    // vähän satunnaisuutta, ettei peli jää kiertämään samoja kortteja
    const sorted = pool.slice().sort((a, b) => a.r - b.r);
    const pick = sorted[Math.random() < 0.75 ? 0 : Math.floor(Math.random() * sorted.length)];
    return { type: 'play', cards: [pick.id] };
  }
  const top = topCard(st);
  const ch = st.sequences ? chainTop(st.trick) : null;
  if (ch && ch.s !== T) { // botit eivät pelaa valttisuoria
    const run = [];
    for (let r = ch.r + 1; ; r++) { const c = hand.find(x => x.s === ch.s && x.r === r); if (!c) break; run.push(c); }
    if (run.length >= 2) return { type: 'play', cards: run.map(c => c.id) };
  }
  const cands = hand.filter(c => beatsCard(c, top, T));
  if (!cands.length) return { type: 'take' };
  const cost = c => (c.s === T ? 100 : 0) + c.r;
  cands.sort((a, b) => cost(a) - cost(b));
  return { type: 'play', cards: [cands[0].id] };
}

// Voiko pelaaja lyödä pöydän korttia? (jos ei, nosto tehdään automaattisesti)
function canBeat(st, p) {
  if (st.phase !== 'p2' || !st.trick || !st.trick.plays.length) return true;
  const top = topCard(st), T = st.trump.s;
  return st.players[p].hand.some(c => beatsCard(c, top, T));
}
function autoTake(st, p) {
  log(st, `${st.players[p].name} ei voi lyödä – nosto tehtiin automaattisesti.`);
  return apply(st, p, { type: 'take' });
}
// Luovutus: tietokone jatkaa pelaajan puolesta
function resign(st, p) {
  log(st, `🏳️ ${st.players[p].name} luovutti – tietokone jatkaa hänen puolestaan.`);
  ev(st, { type: 'resign', p });
}

// Aikaraja ylittyi: peli tekee siirron pelaajan puolesta
function autoMove(st, p) {
  log(st, `⏰ ${st.players[p].name}: aika loppui – peli valitsi siirron.`);
  ev(st, { type: 'timeout', p });
  return apply(st, p, botAction(st, p));
}

module.exports = {
  autoMove, canBeat, autoTake, resign, removePlayer,
  newGame, apply, view, botAction, beatsCard, isValidRun, isValidSet, canContinueRun, cardName, GameError,
  SUIT_SYM, makeDeck, MAX_PLAYERS, sortHand,
};
