'use strict';
const assert = require('assert');
const M = require('./maija');
const C = id => ({ id, s: id[0], r: Number(id.slice(1)) });
function rng(seed) { let x = seed; return () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648; }

// --- jako ja valtti
{
  const g = M.newGame(['A', 'B', 'C', 'D'], { rnd: rng(1), dealer: 0 });
  assert.strictEqual(g.players.every(p => p.hand.length === 5), true);
  assert.notStrictEqual(g.trump, 'S', 'pata ei ole valtti');
  assert.strictEqual(g.deck[0], g.trumpCard, 'valttikortti nostetaan viimeisenä');
  assert.strictEqual(g.att, 1); assert.strictEqual(g.def, 2); assert.strictEqual(g.turn, 1);
}
// --- hyökkäys, kaato ja otto
function setup() {
  const g = M.newGame(['A', 'B', 'C'], { rnd: rng(2), dealer: 2 });
  g.trump = 'H'; g.deck = []; g.att = 0; g.def = 1; g.turn = 0; g.phase = 'attack';
  g.players[0].hand = [C('D5'), C('D7'), C('C9')];
  g.players[1].hand = [C('D9'), C('H2'), C('S12')];
  g.players[2].hand = [C('C3'), C('C4')];
  return g;
}
{
  const g = setup();
  assert.throws(() => M.apply(g, 0, { type: 'attack', cards: ['D5', 'C9'] }), /samaa maata/);
  M.apply(g, 0, { type: 'attack', cards: ['D5', 'D7'] });
  assert.strictEqual(g.turn, 1); assert.strictEqual(g.phase, 'defend');
  assert.throws(() => M.apply(g, 1, { type: 'defend', beats: [{ t: 0, card: 'S12' }] }), /ei kaada/);
  M.apply(g, 1, { type: 'defend', beats: [{ t: 0, card: 'D9' }, { t: 1, card: 'H2' }] });
  assert.strictEqual(g.discard, 4);
  // B:lle jäi pelkkä Maija -> vuoro ohittuu C:lle
  assert.strictEqual(g.att, 2, 'pelkkä Maija: vuoro ohittuu'); assert.ok(g.events.some(e => e.type === 'm_skip'));
}
{
  const g = setup(); g.players[1].hand.push(C('C8'));
  M.apply(g, 0, { type: 'attack', cards: ['D5', 'D7'] });
  M.apply(g, 1, { type: 'defend', beats: [{ t: 0, card: 'D9' }, { t: 1, card: 'H2' }] });
  assert.strictEqual(g.att, 1, 'kaikki kaatui: puolustaja hyökkää');
}
{
  const g = setup();
  M.apply(g, 0, { type: 'attack', cards: ['D5', 'D7'] });
  M.apply(g, 1, { type: 'defend', beats: [{ t: 0, card: 'D9' }] });
  assert.deepStrictEqual(g.players[1].hand.map(c => c.id).sort(), ['D7', 'H2', 'S12']);
  assert.strictEqual(g.att, 2, 'otti: vuoro ohittaa puolustajan');
}
// --- Musta Maija ei kaadu, ja pakan loputtua hyökkäys rajataan
{
  const g = setup();
  g.players[0].hand = [C('S12'), C('S3'), C('S4'), C('S5')];
  g.players[1].hand = [C('S13'), C('S14')];
  assert.throws(() => M.apply(g, 0, { type: 'attack', cards: ['S12', 'S3', 'S4'] }), /enintään 2/);
  M.apply(g, 0, { type: 'attack', cards: ['S12', 'S3'] });
  assert.throws(() => M.apply(g, 1, { type: 'defend', beats: [{ t: 0, card: 'S13' }] }), /ei kaada/);
  M.apply(g, 1, { type: 'defend', beats: [{ t: 1, card: 'S14' }] });
  assert.ok(g.players[1].hand.some(M.isM), 'Maija siirtyi');
  assert.ok(g.events.some(e => e.type === 'm_defend' && e.maija));
}
// --- pois pääsy ja häviäjä
{
  const g = setup();
  g.players[0].hand = [C('D5')]; g.players[1].hand = [C('D9'), C('S12')]; g.players[2].hand = [C('C3')];
  M.apply(g, 0, { type: 'attack', cards: ['D5'] });
  M.apply(g, 1, { type: 'defend', beats: [{ t: 0, card: 'D9' }] });
  assert.ok(g.players[0].out); assert.deepStrictEqual(g.placements, [0]);
  // B hyökkää Maijalla C:lle, C ei voi kaataa -> ottaa
  // B:llä vain Maija -> vuoro ohittuu, C hyökkää B:lle
  assert.ok(g.events.some(e => e.type === 'm_skip' && e.p === 1));
  assert.strictEqual(g.turn, 2); assert.strictEqual(g.def, 1);
  assert.throws(() => M.apply(g, 1, { type: 'attack', cards: ['S12'] }));
  M.apply(g, 2, { type: 'attack', cards: ['C3'] });
  M.apply(g, 1, { type: 'defend', beats: [] });
  assert.strictEqual(g.phase, 'over'); assert.strictEqual(g.loser, 1);
  assert.deepStrictEqual(g.placements, [0, 2, 1]);
}
// --- Maija ei yksin hyökkäykseen
{
  const g = setup();
  g.players[0].hand = [C('S12'), C('S5'), C('D3')];
  assert.throws(() => M.apply(g, 0, { type: 'attack', cards: ['S12'] }), /yksin/);
  M.apply(g, 0, { type: 'attack', cards: ['S12', 'S5'] });
  assert.strictEqual(g.phase, 'defend');
  for (let k = 0; k < 200; k++) { // botti ei koskaan lyö Maijaa yksin
    const h = setup(); h.players[0].hand = [C('S12'), C('D5'), C('C7')];
    const a = M.botAction(h, 0); assert.ok(!(a.cards.length === 1 && a.cards[0] === 'S12'));
  }
  console.log('OK: Maija ei yksin');
}
// --- bottisimulaatio
let games = 0, maijaMoves = 0, maxTurns = 0;
for (let s = 1; s <= 3000; s++) {
  const n = 3 + (s % 4);
  const g = M.newGame(Array.from({ length: n }, (_, i) => 'P' + i), { rnd: rng(s), dealer: s % n });
  let k = 0;
  while (g.phase !== 'over') {
    const before = g.players.reduce((t, p) => t + p.hand.length, 0) + g.deck.length + g.discard + g.table.length * (g.phase === 'defend' ? 1 : 0);
    M.apply(g, g.turn, M.botAction(g, g.turn));
    if (++k > 3000) throw new Error('jumissa ' + s);
  }
  const total = g.players.reduce((t, p) => t + p.hand.length, 0) + g.deck.length + g.discard;
  assert.strictEqual(total, 52, 'kortit täsmäävät ' + s);
  assert.strictEqual(g.placements.length, n);
  assert.ok(g.loser == null || g.players[g.loser].hand.length > 0);
  maijaMoves += g.events.filter(e => e.maija).length;
  maxTurns = Math.max(maxTurns, k); games++;
}
console.log(`OK: ${games} peliä, pisin ${maxTurns} siirtoa`);
// --- suurin kaato: valitsee kortit niin, että kaikki kaatuvat
{
  const g = M.newGame(['A', 'B', 'C'], { rnd: rng(9), dealer: 2 });
  g.trump = 'H';
  const table = [{ c: C('D5') }, { c: C('D9') }];
  const hand = [C('D10'), C('D6'), C('S12')];
  const b = M.maxBeats(g, hand, table);
  assert.strictEqual(b.length, 2, 'molemmat kaatuvat');
  const t2 = [{ c: C('C3') }, { c: C('C4') }, { c: C('S12') }];
  assert.strictEqual(M.maxBeats(g, [C('C5'), C('H2')], t2).length, 2, 'Maija ei kaadu, muut kaatuvat');
  console.log('OK: maxBeats');
}
