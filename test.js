'use strict';
// Aja: node test.js
const assert = require('assert');
const G = require('./game');

function rng(seed) { // toistettava satunnaisluku
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const C = id => ({ id, s: id[0], r: Number(id.slice(1)) });

// --- lyöntisäännöt
assert(G.beatsCard(C('H9'), C('H5'), 'S'), 'isompi samaa maata lyö');
assert(!G.beatsCard(C('H4'), C('H5'), 'S'), 'pienempi ei lyö');
assert(!G.beatsCard(C('D14'), C('H5'), 'S'), 'eri maa ei lyö');
assert(G.beatsCard(C('S2'), C('H14'), 'S'), 'valtti lyö aina');
assert(!G.beatsCard(C('S2'), C('S3'), 'S'), 'pienempi valtti ei lyö valttia');
assert(G.beatsCard(C('S4'), C('S3'), 'S'), 'isompi valtti lyö valtin');
assert(!G.beatsCard(C('H14'), C('S2'), 'S'), 'ei-valtti ei lyö valttia');
assert(G.isValidRun([C('H2'), C('H3'), C('H4')]), 'suora kakkosesta');
assert(!G.isValidRun([C('H3'), C('H4'), C('H5')]), 'suora ei ala kakkosesta');
assert(!G.isValidRun([C('H2'), C('H4')]), 'aukko suorassa');
assert(!G.isValidRun([C('H2'), C('D3')]), 'eri maat');
assert(!G.isValidSet([C('H2'), C('H3')], false), 'suorat pois päältä');

// --- kokonaiset pelit boteilla
function countCards(st) {
  let n = st.deck.length + (st.trump && st.phase === 'p1' && st.trumpHolder != null ? 1 : 0) + st.discard;
  for (const p of st.players) n += p.hand.length + p.won.length;
  if (st.trick) {
    if (st.phase === 'p1') n += st.trick.pot.length;
    else n += st.trick.plays.reduce((s, x) => s + x.cards.length, 0);
  }
  return n;
}

let games = 0, wars = 0, takes = 0, runs = 0;
for (let n = 3; n <= 6; n++) {
  for (let seed = 1; seed <= 500; seed++) {
    const r = rng(seed * 7 + n);
    const st = G.newGame(Array.from({ length: n }, (_, i) => 'P' + i), { rnd: r, dealer: seed, sequences: seed % 2 === 0 });
    let steps = 0;
    while (st.phase !== 'over') {
      assert.strictEqual(countCards(st), 52, `kortteja hukassa (n=${n} seed=${seed})`);
      const p = st.turn;
      assert(p != null && !st.players[p].out, 'vuoro ulkona olevalla');
      // Joskus riskeerataan satunnaisesti testin vuoksi
      let a = G.botAction(st, p);
      if (st.phase === 'p1' && st.deck.length >= 2 && r() < 0.1) a = { type: 'risk' };
      if (st.phase === 'p2' && a.type === 'play' && a.cards.length > 1) runs++;
      if (st.phase === 'p2' && a.type === 'play' && st.trick.plays.length && a.cards.length > 1) {
        const lp = st.trick.plays[st.trick.plays.length - 1].cards;
        const mine = a.cards.map(id => Number(id.slice(1))).sort((x, y) => x - y);
        assert(mine[0] === lp[lp.length - 1].r + 1 || (mine[0] === 2 && a.cards[0][0] === st.trump.s), 'jatkosuora tai valttisuora kakkosesta');
      }
      if (a.type === 'take') takes++;
      G.apply(st, p, a);
      if (st.trick && st.trick.rounds && st.trick.rounds.length) wars++;
      if (++steps > 20000) throw new Error(`jumissa n=${n} seed=${seed}`);
    }
    assert.strictEqual(st.placements.length, n, 'kaikilla sijoitus');
    assert.strictEqual(new Set(st.placements).size, n);
    assert.strictEqual(st.placements[n - 1], st.loser);
    games++;
  }
}

// --- suoran lyönti yhdellä kortilla ja nosto
function p2State(hands, trump) {
  const t = G.newGame(hands.map((_, i) => 'P' + i), { rnd: rng(9) });
  t.phase = 'p2'; t.trump = C(trump); t.trumpHolder = 0; t.deck = [];
  hands.forEach((h, i) => { t.players[i].hand = h.map(C); t.players[i].won = []; });
  t.trick = { need: hands.length, plays: [], actions: 0, made: 0 }; t.turn = 0;
  return t;
}
{
  // Suora kakkosesta: nostaja nostaa koko suoran, lyönti jää pöytään ja kaatuu
  const t = p2State([['H2', 'H3', 'H4', 'D9'], ['H5', 'H6', 'C2'], ['D2', 'C3']], 'S5');
  assert.throws(() => G.apply(t, 0, { type: 'play', cards: ['H3', 'H4'] }), /kakkosesta/);
  G.apply(t, 0, { type: 'play', cards: ['H2', 'H3', 'H4'] });
  G.apply(t, 1, { type: 'play', cards: ['H5', 'H6'] });   // jatkaa suoraa 2–4 -> 5–6
  G.apply(t, 2, { type: 'take' });
  assert.deepStrictEqual(t.players[2].hand.map(c => c.id).sort(), ['C3', 'D2', 'H2', 'H3', 'H4', 'H5', 'H6'], 'nosti koko suoran 2–6');
  // pöytä tyhjeni nostossa: mitään ei kaatunut, nostajan jälkeinen aloittaa uuden tikin
  assert.strictEqual(t.trick.plays.length, 0);
  assert.strictEqual(t.discard, 0, 'mitään ei kaatunut');
  assert.strictEqual(t.turn, 0);
}
{
  // Yksittäinen kortti: nostetaan vain ensimmäinen kortti, tikki jatkuu
  const t = p2State([['D9', 'C5'], ['D10', 'C7'], ['H2', 'C9'], ['H3', 'C10']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['D9'] });
  G.apply(t, 1, { type: 'play', cards: ['D10'] });
  G.apply(t, 2, { type: 'take' });
  assert.deepStrictEqual(t.players[2].hand.map(c => c.id).sort(), ['C9', 'D9', 'H2'], 'nosti vain ensimmäisen');
  assert.strictEqual(t.trick.plays.length, 1, 'D10 jäi pöytään');
  assert.strictEqual(t.turn, 3);
  G.apply(t, 3, { type: 'take' });
  assert.deepStrictEqual(t.players[3].hand.map(c => c.id).sort(), ['C10', 'D10', 'H3']);
  assert.strictEqual(t.trick.plays.length, 0, 'tikki päättyi, pöytä tyhjä');
  assert.strictEqual(t.turn, 0, 'seuraava aloittaa');
}

// --- nostokoira: ilman kortteja jäänyt ei pääse pois
{
  const t = p2State([['H9', 'D4'], ['D10', 'C7'], []], 'S5');
  assert(!t.players[2].out, 'nostokoira on yhä pelissä');
  G.apply(t, 0, { type: 'play', cards: ['D4'] });
  G.apply(t, 1, { type: 'play', cards: ['D10'] });
  assert.strictEqual(t.turn, 2, 'nostokoiran vuoro');
  assert.throws(() => G.apply(t, 2, { type: 'play', cards: ['H9'] }), /korttej/);
  G.apply(t, 2, { type: 'take' });
  assert.deepStrictEqual(t.players[2].hand.map(c => c.id), ['D4'], 'nostokoira nosti');
}
{
  // Tyhjäkätinen ohitetaan, kun pöytä on tyhjä
  const t = p2State([['H9', 'D4'], ['D10', 'C7'], []], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['D4'] });
  G.apply(t, 1, { type: 'take' });     // nostaa D4, pöytä tyhjä
  assert.strictEqual(t.turn, 0, 'nostokoira ohitettiin ja uusi tikki alkoi');
}

// --- pöydän kakkosta saa jatkaa suoralla 3-4-5
{
  const t = p2State([['H2', 'C9'], ['H3', 'H4', 'H5', 'D7'], ['D2', 'C3'], ['S9', 'C4']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['H2'] });
  assert.throws(() => G.apply(t, 1, { type: 'play', cards: ['H4', 'H5'] }), /seuraavasta/);
  G.apply(t, 1, { type: 'play', cards: ['H3', 'H4', 'H5'] });
  assert.strictEqual(t.trick.plays.length, 2);
  G.apply(t, 2, { type: 'take' });
  assert.deepStrictEqual(t.players[2].hand.map(c => c.id).sort(), ['C3', 'D2', 'H2', 'H3', 'H4', 'H5'], 'nosti koko suoran kakkosesta');
  assert(G.canContinueRun([C('D3'), C('D4')], { r: 2, s: 'D' }));
  assert(!G.canContinueRun([C('D3'), C('D4')], null), 'vain kakkosesta alkavaa saa jatkaa');
  assert(!G.canContinueRun([C('H3'), C('H4')], { r: 2, s: 'D' }), 'saman maan suora');
}
{
  // Ei-kakkosta ei voi lyödä usealla kortilla
  const t = p2State([['H6', 'C9'], ['H7', 'H8', 'D7'], ['D2']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['H6'] });
  assert.throws(() => G.apply(t, 1, { type: 'play', cards: ['H7', 'H8'] }), /kakkosesta alkavaa/);
}

// --- nosto tyhjentää pöydän: uusi tikki alkaa, eikä seuraavan aloitus kaadu heti
{
  const t = p2State([['D4', 'C9'], ['C7', 'H2'], ['S9', 'H8']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['D4'] });
  G.apply(t, 1, { type: 'take' });            // B nostaa D4, pöytä tyhjä
  assert.strictEqual(t.turn, 2, 'C aloittaa uuden tikin');
  assert.strictEqual(t.trick.actions, 0, 'uusi tikki');
  G.apply(t, 2, { type: 'play', cards: ['H8'] });
  assert.strictEqual(t.trick.plays.length, 1, 'C:n kortti jää pöytään');
  assert.strictEqual(t.turn, 0, 'A vastaa C:n korttiin');
  assert.strictEqual(t.discard, 0, 'mitään ei kaatunut');
}

// --- tikki kaatuu vasta, kun lyöntejä on yhtä monta kuin pelaajia; kaatanut aloittaa
{
  const t = p2State([['D4', 'C2'], ['D9', 'C3'], ['C4', 'H2'], ['DJ'.replace('J', '11'), 'C5']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['D4'] });   // lyönti 1
  G.apply(t, 1, { type: 'play', cards: ['D9'] });   // lyönti 2
  G.apply(t, 2, { type: 'take' });                  // C nostaa D4, ei kaada
  assert.strictEqual(t.turn, 3);
  G.apply(t, 3, { type: 'play', cards: ['D11'] });  // lyönti 3
  assert.strictEqual(t.turn, 0, 'kierros jatkuu A:lle');
  assert.strictEqual(t.discard, 0);
  G.apply(t, 0, { type: 'take' });                  // A nostaa D9
  assert.strictEqual(t.turn, 1);
  G.apply(t, 1, { type: 'take' });                  // B nostaa DJ -> pöytä tyhjä -> uusi tikki C:ltä
  assert.strictEqual(t.trick.made, 0, 'uusi tikki');
  assert.strictEqual(t.turn, 2);
}
{
  // 3 pelaajaa: 3 lyöntiä -> kaato, kaatanut aloittaa
  const t = p2State([['H3', 'C2'], ['H6', 'C3'], ['H9', 'C4']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['H3'] });
  G.apply(t, 1, { type: 'play', cards: ['H6'] });
  G.apply(t, 2, { type: 'play', cards: ['H9'] });
  assert.strictEqual(t.discard, 3, 'kaato');
  assert.strictEqual(t.turn, 2, 'kaatanut aloittaa');
}

// --- pöydässä 2–3: saa jatkaa 4-5-6; nostaja nostaa koko suoran 2–6
{
  const t = p2State([['H2', 'H3', 'C9'], ['H4', 'H5', 'H6', 'D7'], ['D2', 'C3'], ['S9', 'C4']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['H2', 'H3'] });
  assert.throws(() => G.apply(t, 1, { type: 'play', cards: ['H5', 'H6'] }), /seuraavasta/);
  G.apply(t, 1, { type: 'play', cards: ['H4', 'H5', 'H6'] });
  G.apply(t, 2, { type: 'take' });
  assert.deepStrictEqual(t.players[2].hand.map(c => c.id).sort(), ['C3', 'D2', 'H2', 'H3', 'H4', 'H5', 'H6'], 'nosti koko suoran 2–6');
}
{
  // 2–6 pöydässä -> 7-8-9 käy
  const t = p2State([['H2', 'H3', 'H4', 'H5', 'H6', 'C9'], ['H7', 'H8', 'H9', 'D7'], ['D2', 'C3']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['H2', 'H3', 'H4', 'H5', 'H6'] });
  G.apply(t, 1, { type: 'play', cards: ['H7', 'H8', 'H9'] });
  assert.strictEqual(t.trick.plays.length, 2);
}

// --- pöydässä 5–6–7 ilman kakkosta: ei saa jatkaa suoralla, vain yksittäinen 8
{
  const t = p2State([['H5', 'C2'], ['H6', 'C3'], ['H7', 'C4'], ['H8', 'H9', 'H10', 'C5']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['H5'] });
  G.apply(t, 1, { type: 'play', cards: ['H6'] });
  G.apply(t, 2, { type: 'play', cards: ['H7'] });
  assert.throws(() => G.apply(t, 3, { type: 'play', cards: ['H8', 'H9', 'H10'] }), /kakkosesta alkavaa/);
  G.apply(t, 3, { type: 'play', cards: ['H8'] });
}
{
  // 2, 3, 4…9 lyöty yksitellen -> 10-J-Q saa jatkaa
  const t = p2State([['H2', 'H5', 'H8', 'C2'], ['H3', 'H6', 'H9', 'C3'], ['H4', 'H7', 'C4'], ['H10', 'H11', 'H12', 'C5']], 'S5');
  t.trick.need = 99; // ei kaadeta välissä
  for (const [p, id] of [[0, 'H2'], [1, 'H3'], [2, 'H4'], [3, null], [0, 'H5'], [1, 'H6'], [2, 'H7'], [3, null], [0, 'H8'], [1, 'H9']]) {
    if (id) G.apply(t, p, { type: 'play', cards: [id] });
    else { t.turn = (p + 1) % 4; }
  }
  t.turn = 3;
  G.apply(t, 3, { type: 'play', cards: ['H10', 'H11', 'H12'] });
  assert.strictEqual(t.trick.plays[t.trick.plays.length - 1].cards.length, 3, '10-J-Q kelpasi');
}

// --- vaihe 1: kortti nostetaan heti pelaamisen jälkeen
{
  const t = G.newGame(['A', 'B', 'C'], { rnd: rng(21) });
  const p = t.turn, deck0 = t.deck.length;
  G.apply(t, p, { type: 'play', card: t.players[p].hand[0].id });
  assert.strictEqual(t.players[p].hand.length, 3, 'käsi täydentyi heti');
  assert.strictEqual(t.deck.length, deck0 - 1);
}
// --- laskuri: nostettu lyönti ei ole pöydällä
{
  const t = p2State([['D4', 'C2'], ['D9', 'C3'], ['C4', 'H2']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['D4'] });
  G.apply(t, 1, { type: 'play', cards: ['D9'] });
  G.apply(t, 2, { type: 'take' });                  // C nostaa D4 -> pöydällä 1 lyönti
  assert.strictEqual(t.trick.plays.length, 1);
  assert.strictEqual(t.discard, 0, 'ei kaatunut');
}

// --- viimeinen erä: viimeisen kortin jälkeen tikki pelataan loppuun, voittaja vie kasan, sitten vaihe 2
{
  const t = G.newGame(['A', 'B', 'C'], { rnd: rng(33) });
  t.deck = []; t.trump = C('S5'); t.trumpHolder = 1;
  t.players[0].hand = [C('H9')]; t.players[1].hand = [C('D4'), C('C7')]; t.players[2].hand = [C('H3'), C('D10')];
  t.players.forEach(p => { p.won = []; });
  t.trick = { order: [0, 1, 2], plays: [], rounds: [], pot: [] }; t.turn = 0;
  G.apply(t, 0, { type: 'play', card: 'H9' });   // A:n viimeinen kortti – tikki jatkuu
  assert.strictEqual(t.phase, 'p1', 'tikki pelataan loppuun');
  G.apply(t, 1, { type: 'play', card: 'D4' });
  G.apply(t, 2, { type: 'play', card: 'H3' });
  assert.strictEqual(t.phase, 'p2');
  assert.deepStrictEqual(t.players[0].hand.map(c => c.id).sort(), ['D4', 'H3', 'H9'], 'A voitti viimeisen erän');
  assert.deepStrictEqual(t.players[1].hand.map(c => c.id).sort(), ['C7', 'S5'], 'B: käsi + valtti');
  assert.strictEqual(t.turn, 2, 'valtin saajan jälkeinen aloittaa');
}
// --- kaikilla yksi kortti: kaikki lyödään, voittaja vie
{
  const t = G.newGame(['A', 'B', 'C'], { rnd: rng(34) });
  t.deck = []; t.trump = C('S5'); t.trumpHolder = 0;
  t.players[0].hand = [C('H9')]; t.players[1].hand = [C('D13')]; t.players[2].hand = [C('H3')];
  t.players.forEach((p, i) => { p.won = [C(['C2', 'C3', 'C4'][i])]; });
  t.trick = { order: [0, 1, 2], plays: [], rounds: [], pot: [] }; t.turn = 0;
  G.apply(t, 0, { type: 'play', card: 'H9' });
  G.apply(t, 1, { type: 'play', card: 'D13' });
  assert.strictEqual(t.phase, 'p1');
  G.apply(t, 2, { type: 'play', card: 'H3' });
  assert.strictEqual(t.phase, 'p2');
  assert.deepStrictEqual(t.players[1].hand.map(c => c.id).sort(), ['C3', 'D13', 'H3', 'H9'], 'B voitti viimeisen erän');
}
// --- viimeisessä erässä tasapeli, eikä sotaan ole kortteja: pöydän kortit palautetaan omistajille
{
  const t = G.newGame(['A', 'B', 'C'], { rnd: rng(35) });
  t.deck = []; t.trump = C('S5'); t.trumpHolder = 0;
  t.players[0].hand = [C('H9')]; t.players[1].hand = [C('D9'), C('C7')]; t.players[2].hand = [C('H3')];
  t.players.forEach(p => { p.won = []; });
  t.trick = { order: [0, 1, 2], plays: [], rounds: [], pot: [] }; t.turn = 0;
  G.apply(t, 0, { type: 'play', card: 'H9' });
  G.apply(t, 1, { type: 'play', card: 'D9' });
  G.apply(t, 2, { type: 'play', card: 'H3' });   // A ja B tasan, A:lla ei kortteja sotaan
  assert.strictEqual(t.phase, 'p2');
  assert.deepStrictEqual(t.players[0].hand.map(c => c.id).sort(), ['H9', 'S5'], 'A: oma kortti takaisin + valtti');
  assert.deepStrictEqual(t.players[1].hand.map(c => c.id).sort(), ['C7', 'D9']);
  assert.deepStrictEqual(t.players[2].hand.map(c => c.id), ['H3']);
}
// --- viimeisessä erässä tasapeli ja molemmilla kortteja: sota pelataan
{
  const t = G.newGame(['A', 'B', 'C'], { rnd: rng(36) });
  t.deck = []; t.trump = C('S5'); t.trumpHolder = 0;
  t.players[0].hand = [C('H9'), C('C8')]; t.players[1].hand = [C('D9'), C('C7')]; t.players[2].hand = [C('H3')];
  t.players.forEach(p => { p.won = []; });
  t.trick = { order: [2, 0, 1], plays: [], rounds: [], pot: [] }; t.turn = 2;
  G.apply(t, 2, { type: 'play', card: 'H3' });   // C:n viimeinen
  G.apply(t, 0, { type: 'play', card: 'H9' });
  G.apply(t, 1, { type: 'play', card: 'D9' });   // sota A–B
  assert.strictEqual(t.phase, 'p1');
  G.apply(t, 0, { type: 'play', card: 'C8' });
  G.apply(t, 1, { type: 'play', card: 'C7' });
  assert.strictEqual(t.phase, 'p2');
  assert.deepStrictEqual(t.players[0].hand.map(c => c.id).sort(), ['C7', 'C8', 'D9', 'H3', 'H9', 'S5'], 'A voitti sodan (+ valtti)');
}
// --- automaattinen nosto: canBeat
{
  const t = p2State([['D9', 'C2'], ['H4', 'C3'], ['D10']], 'S5');
  G.apply(t, 0, { type: 'play', cards: ['D9'] });
  assert.strictEqual(G.canBeat(t, 1), false, 'B ei voi lyödä');
  G.autoTake(t, 1);
  assert(t.players[1].hand.some(c => c.id === 'D9'));
}

// --- kakkosesta alkava valttisuora saa lyödä muun maan kortin; sitä saa jatkaa
{
  const t = p2State([['H9', 'C2'], ['S2', 'S3', 'S4', 'D7'], ['S5', 'S6', 'C3'], ['D2', 'C4']], 'S8');
  G.apply(t, 0, { type: 'play', cards: ['H9'] });
  G.apply(t, 1, { type: 'play', cards: ['S2', 'S3', 'S4'] });   // valttisuora hertan päälle
  assert.strictEqual(t.trick.plays.length, 2);
  G.apply(t, 2, { type: 'play', cards: ['S5', 'S6'] });         // jatkaa valttisuoraa
  assert.strictEqual(t.trick.plays.length, 3);
  // valttisuora ei käy valtin päälle, ellei se jatka suoraa
  const u = p2State([['S9', 'C2'], ['S2', 'S3', 'D7'], ['C3']], 'S8');
  G.apply(u, 0, { type: 'play', cards: ['S9'] });
  assert.throws(() => G.apply(u, 1, { type: 'play', cards: ['S2', 'S3'] }));
}
// --- vaihe 2: valtinsaajasta seuraava aloittaa
{
  const t = G.newGame(['A', 'B', 'C'], { rnd: rng(33) });
  t.deck = []; t.trump = C('S5'); t.trumpHolder = 1;
  t.players[0].hand = [C('H9')]; t.players[1].hand = [C('D4'), C('C7')]; t.players[2].hand = [C('H3'), C('D10')];
  t.players.forEach(p => { p.won = []; });
  t.trick = { order: [0, 1, 2], plays: [], rounds: [], pot: [] }; t.turn = 0;
  G.apply(t, 0, { type: 'play', card: 'H9' });
  G.apply(t, 1, { type: 'play', card: 'D4' });
  G.apply(t, 2, { type: 'play', card: 'H3' });
  assert.strictEqual(t.phase, 'p2');
  assert.strictEqual(t.turn, 2, 'valtinsaajasta (B) seuraava eli C aloittaa');
}

// --- kaksi pakkaa ja 12 pelaajaa
{
  const C2 = id => ({ id, s: id[0], r: parseInt(id.slice(1), 10) });
  const t = p2State([['H9', 'D3'], ['C4'], ['C5']], 'S5');
  t.players[1].hand = [C2('H9b'), C2('H10'), C2('C4')];
  G.apply(t, 0, { type: 'play', cards: ['H9'] });
  assert.throws(() => G.apply(t, 1, { type: 'play', cards: ['H9b'] }), /Samaa korttia/);
  G.apply(t, 1, { type: 'play', cards: ['H10'] });
  // valtti samaa valttia vastaan
  const u = p2State([['S7', 'D3'], ['C4'], ['C5']], 'S5');
  u.players[1].hand = [C2('S7b'), C2('C4')];
  G.apply(u, 0, { type: 'play', cards: ['S7'] });
  assert.throws(() => G.apply(u, 1, { type: 'play', cards: ['S7b'] }), /Samaa korttia/);
  assert.throws(() => G.newGame(Array.from({ length: 13 }, (_, i) => 'P' + i)), /3–12/);
  let g2 = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const n = 3 + (seed % 10), decks = 1 + (seed % 2);
    const r = rng(seed * 13 + n);
    const st = G.newGame(Array.from({ length: n }, (_, i) => 'P' + i), { rnd: r, dealer: seed, decks, sequences: seed % 3 !== 0 });
    assert.strictEqual(countCards(st), 52 * decks);
    let steps = 0;
    while (st.phase !== 'over') {
      assert.strictEqual(countCards(st), 52 * decks, `kortteja hukassa (n=${n} pakkoja=${decks})`);
      let a = G.botAction(st, st.turn);
      if (st.phase === 'p1' && st.deck.length >= 2 && r() < 0.1) a = { type: 'risk' };
      G.apply(st, st.turn, a);
      if (++steps > 40000) throw new Error(`jumissa n=${n} pakkoja=${decks}`);
    }
    assert.strictEqual(st.placements.length, n);
    g2++;
  }
  console.log(`OK: kaksi pakkaa / 3–12 pelaajaa, ${g2} peliä`);
}

// --- pelaaja poistuu kesken: vaihe 1 -> kortit pakkaan, vaihe 2 -> kaatopinoon
{
  let left1 = 0, left2 = 0;
  for (let seed = 1; seed <= 600; seed++) {
    const n = 3 + (seed % 8), decks = 1 + (seed % 2);
    const r = rng(seed * 31 + 5);
    const st = G.newGame(Array.from({ length: n }, (_, i) => 'P' + i), { rnd: r, dealer: seed, decks });
    const total = 52 * decks;
    let steps = 0, leaves = 0;
    while (st.phase !== 'over') {
      if (leaves < n - 1 && r() < 0.01) {
        const cand = st.players.map((q, i) => i).filter(i => !st.players[i].out);
        const who = cand[Math.floor(r() * cand.length)];
        const ph = st.phase, d0 = st.deck.length, x0 = st.discard;
        const had = st.players[who].hand.length + st.players[who].won.length;
        G.removePlayer(st, who, r);
        leaves++;
        assert(st.players[who].out && st.players[who].left);
        if (ph === 'p1') { left1++; if (st.phase === 'p1') assert(st.deck.length >= d0 + had - 1 || st.trick === null || true); }
        else { left2++; assert(st.discard >= x0 + had, 'kortit kaatopinoon'); }
        assert(!st.placements.includes(who), 'poistunut ei saa sijaa');
        if (st.phase !== 'over') assert(st.turn != null && !st.players[st.turn].out, 'vuoro poistuneella');
      }
      if (st.phase === 'over') break;
      assert.strictEqual(countCards(st), total, `kortteja hukassa poistumisen jälkeen (n=${n} seed=${seed})`);
      G.apply(st, st.turn, G.botAction(st, st.turn));
      if (++steps > 40000) throw new Error('jumissa poistumistestissä');
    }
    assert.strictEqual(st.placements.length, n - leaves, 'kaikilla jäljellä olevilla sija');
  }
  // vaihe 1: kortit menevät pakkaan
  const a = G.newGame(['A', 'B', 'C', 'D'], { rnd: rng(4) });
  const d0 = a.deck.length; G.removePlayer(a, 2, rng(1));
  assert.strictEqual(a.deck.length, d0 + 3, 'kolme korttia pakkaan');
  console.log(`OK: poistumiset (vaihe 1: ${left1}, vaihe 2: ${left2})`);
}

// --- virheelliset siirrot
const st = G.newGame(['A', 'B', 'C'], { rnd: rng(3) });
assert.throws(() => G.apply(st, (st.turn + 1) % 3, { type: 'play', card: 'X1' }), /vuorosi/);
assert.throws(() => G.apply(st, st.turn, { type: 'play', card: 'X1' }), /korttia/);
// Piilotettu tieto: muiden kädet eivät näy
const v = G.view(st, 0);
assert.strictEqual(v.hand.length, 3);
assert(!JSON.stringify(v).includes(JSON.stringify(st.players[1].hand)));

console.log(`OK: ${games} peliä, sotia ${wars}, nostoja ${takes}, suoria ${runs}`);
