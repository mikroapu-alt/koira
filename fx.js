'use strict';
// Herjat ja bottien repliikit. Kaikki pelaajat näkevät saman herjan, koska arvonta tehdään palvelimella.

const pick = a => a[Math.floor(Math.random() * a.length)];

const T = {
  bad: [
    'Hyvää pyyntikorttia!', 'Meinaatko noilla pärjätä?', 'Kakkosia ja kolmosia… keräiletkö?',
    'Tuolla kasalla ei kaadeta ketään.', 'Koira jo haistelee… 🐕', 'Roskapussi kiittää!',
    'Ensi kerralla paremmin. Tai ei.', 'Pienet on, mutta ainakin omat.', 'Ei noilla Ruotsia valloiteta.',
    'Hau hau – kuulostaa tutulta? 🐶',
  ],
  badRough: [
    'Ihan paskat kortit 💩', 'Voi sun kanssas…', 'Tuollaisilla kehtaa pelata?',
    'Kaatopaikalle vaan suoraan!', 'Nyt kävi köpelösti.',
  ],
  good: [
    'Huh mikä kasa!', 'Nyt tuli rautaa! 💪', 'Ässät kotiin!', 'Kuka antoi tuolle noin hyvät?',
    'Siinä on kakkua kerrakseen 🎂', 'Varkaissa käyty?', 'Tuolla kasalla kelpaa jatkaa.',
    'Kateus nousee pöydän ympärillä.', 'Ei ihan pyyntikortteja!', 'Kultakasa! ✨',
  ],
  goodRough: [
    'Ahne paskiainen! 😤', 'Jaa että huijataanko tässä?', 'Säästä vähän muillekin, saatana!',
  ],
  war: ['SOTA! ⚔️', 'Sota syttyi! ⚔️', 'Nyt otetaan mittaa! ⚔️'],
  war3: ['Kolmen kopla! ⚔️', 'Kolmen sota! ⚔️'],
  riskWin: ['Uhkapeluri voittaa! 🎲', 'Riski kannatti! 🎲', 'Tuuripeli toimi! 🍀'],
  riskLose: ['Riski ei kannattanut…', 'Pakka petti! 🎲', 'Arpa ei suosinut…'],
  trumpcard: ['Valtti salaisuudessa… 🤫', 'Joku tietää jo valtin… 🤫', 'Viimeinen kortti – kuka muistaa? 🤫'],
  bigTake: ['Imuri päällä! 🧹', 'Nam nam, kortteja!', 'Kasa kasvaa…', 'Siivousvuoro! 🧹'],
  bigTakeRough: ['Hyvä ku saat ees jotain 💩', 'Nosta, nosta – koira odottaa! 🐕'],
  trumpPlay: ['Valtti pöytään! 💥', 'Valttia peliin! 💥'],
  run: ['Siistiä suoraa! 🎯', 'Suora kuin viivoittimella! 📏', 'Siinä meni suora! 🎯'],
  out: ['selvisi! 🎉', 'pääsi pois! 🎉', 'on vapaa! 🕊️'],
  duel: ['Kaksintaistelu koirasta! 🤠'],
  // Musta Maija
  maijaMove: ['Musta Maija vaihtoi kättä! 🖤', 'Maija muutti uuteen kotiin! 🖤', 'Tervetuloa, Maija! 🖤', 'Kuka sai Maijan? 👀'],
  allBeaten: ['Kaikki kaatui! 💪', 'Puhdas puolustus! 🛡️', 'Ei mennyt läpi! 🛡️'],
  bigAttack: ['Iso hyökkäys! ⚔️', 'Kunnon rynnäkkö! ⚔️', 'Kortteja sataa! 🌧️'],
  duelMaija: ['Kaksintaistelu Maijasta! 🖤'],
};

// Bottien repliikit puhekuplaan rodun mukaan
const BOT = {
  minni: { good: ['Hau! Minun!', 'Nam nam 🦴', 'Olenko hyvä tyttö?', 'Häntä heiluu! 🐾'], bad: ['Vinkuu… 🥺', 'Ei reilua!', 'Haluan herkun…'] },
  nita: { good: ['Ruff!', 'Tuo oli helppo.', 'Karvat pystyssä!', 'Tiibetin tapaan 😎'], bad: ['Höh.', 'Karvat silmillä, en nähnyt…', 'Pöh!'] },
  lucky: { good: ['Grrr…', 'Älkää kokeilko.', 'Vahdin näitä kortteja.', 'Lucky nimensä mukaisesti.'], bad: ['Grr… tämä jää mieleen.', 'Ei tällä kertaa luckyä.', 'Murr…'] },
  tara: { good: ['Komento: kaato!', 'Järjestys pöytään.', 'Hyvä, hyvä.', 'Paikka! Istu!'], bad: ['Taktinen vetäytyminen.', 'Tämä oli suunnitelmaa.', 'Hmph.'] },
  duffe: { good: ['Nuuh nuuh…', 'Haistan valtin!', 'Auuuu! 🎵', 'Tämä haisee voitolta!'], bad: ['Nuuh… haisee pahalta.', 'Auu… 😢', 'Joku söi eväät…'] },
};

const TEST = !!process.env.KOIRA_FX_TEST; // testikäyttö: herjat aina
const TAUNT_GAP = 22000;   // vähintään näin pitkä tauko herjojen välillä
const BUBBLE_GAP = 20000;  // bottien repliikkien väli

function setTaunt(r, text, p, opts = {}) {
  r.fxSeq = (r.fxSeq || 0) + 1;
  r.taunt = { id: r.fxSeq, text, p: p == null ? null : p, t: Date.now(), delay: opts.delay || 0, kind: opts.kind || '' };
  r.lastTaunt = Date.now();
}
function setBubble(r, p, text) {
  r.fxSeq = (r.fxSeq || 0) + 1;
  r.bubble = { id: r.fxSeq, p, text, t: Date.now() };
  r.lastBubble = Date.now();
}

// Musta Maijan herjat ja repliikit
function scanMaija(r, g, fresh) {
  const mode = r.taunts || 'normal';
  const now = Date.now();
  const can = (prob, gap = TAUNT_GAP) => mode !== 'off' && now - (r.lastTaunt || 0) > (TEST ? 2500 : gap) && (TEST || Math.random() < prob);
  const rough = mode === 'rough';
  const pool = k => rough && T[k + 'Rough'] && Math.random() < 0.45 ? T[k + 'Rough'] : T[k];
  const name = p => (g.players[p] ? g.players[p].name.replace(' 🤖', '') : '');
  let done = false;
  const say = (text, p, kind) => { setTaunt(r, text, p, { kind }); done = true; };
  for (const e of fresh) {
    if (done) break;
    if (e.type === 'm_defend') {
      if (e.maija && can(0.6, 8000)) say(pick(T.maijaMove), e.p, 'bad');
      else if (e.took.length >= 4 && can(0.4)) say(pick(pool('bigTake')), e.p, 'bad');
      else if (!e.took.length && e.beats.length >= 3 && can(0.4)) say(pick(T.allBeaten), e.p, 'good');
    } else if (e.type === 'm_attack' && e.cards.length >= 4 && can(0.4, 12000)) say(pick(T.bigAttack), e.p, 'war');
    else if (e.type === 'm_out') {
      const left = g.players.filter(p => !p.out).length;
      if (left === 2 && mode !== 'off') say(T.duelMaija[0], null, 'info');
      else if (left > 2 && can(0.5, 6000)) say(`${name(e.p)} ${pick(T.out)}`, null, 'good');
    }
  }
  if (now - (r.lastBubble || 0) > (TEST ? 3000 : BUBBLE_GAP)) {
    for (const e of fresh) {
      const seat = r.seats[e.p];
      if (!seat || !seat.origBot || !seat.bot) continue;
      const lines = BOT[seat.avatar] || BOT.duffe;
      let kind = null;
      if (e.type === 'm_defend' && !e.took.length && Math.random() < 0.25) kind = 'good';
      else if (e.type === 'm_defend' && e.took.length && Math.random() < 0.3) kind = 'bad';
      else if (e.type === 'm_out' && Math.random() < 0.7) kind = 'good';
      if (kind) { setBubble(r, e.p, pick(lines[kind])); break; }
    }
  }
}

// Kutsutaan jokaisen siirron jälkeen: käydään läpi uudet pelitapahtumat
function scan(r) {
  const g = r.game;
  if (!g) return;
  if (g.game === 'maija') {
    const fresh = (g.events || []).filter(e => e.n > (r.evSeen || 0));
    r.evSeen = g.evn || 0;
    if (fresh.length) scanMaija(r, g, fresh);
    return;
  }
  const fresh = (g.events || []).filter(e => e.n > (r.evSeen || 0));
  r.evSeen = g.evn || 0;
  if (!fresh.length) return;
  const mode = r.taunts || 'normal';
  const now = Date.now();
  const can = (prob, gap = TAUNT_GAP) => mode !== 'off' && now - (r.lastTaunt || 0) > (TEST ? 2500 : gap) && (TEST || Math.random() < prob);
  const rough = mode === 'rough';
  const pool = (k) => rough && T[k + 'Rough'] && Math.random() < 0.45 ? T[k + 'Rough'] : T[k];
  const name = p => (g.players[p] ? g.players[p].name.replace(' 🤖', '') : '');
  let done = false; // yksi herja per siirto
  const say = (text, p, kind) => { setTaunt(r, text, p, { kind }); done = true; };

  for (const e of fresh) {
    if (done) break;
    switch (e.type) {
      case 'war':
        if (can(0.5, 9000)) say(pick(e.ps.length >= 3 ? T.war3 : T.war), null, 'war');
        break;
      case 'trumpcard':
        if (!r.trumpTaunted && can(0.6, 9000)) { r.trumpTaunted = true; say(pick(T.trumpcard), null, 'info'); }
        break;
      case 'win': {
        const riskers = e.riskers || [];
        if (riskers.includes(e.p) && can(0.4)) { say(pick(T.riskWin), e.p, 'good'); break; }
        const lost = riskers.filter(x => x !== e.p);
        if (lost.length && can(0.25)) { say(pick(T.riskLose), lost[0], 'bad'); break; }
        const rs = e.cards.map(c => c.r);
        if (rs.length < 2) break;
        const avg = rs.reduce((a, b) => a + b, 0) / rs.length;
        const aces = rs.filter(x => x === 14).length;
        if (avg < 6 && can(0.33)) say(pick(pool('bad')), e.p, 'bad');
        else if ((avg >= 10 || aces >= 2) && can(0.33)) say(pick(pool('good')), e.p, 'good');
        break;
      }
      case 'take':
        if (e.cards.length >= 6 && can(0.4)) say(pick(pool('bigTake')), e.p, 'bad');
        break;
      case 'play':
        if (g.phase !== 'p2' || !g.trump) break;
        if (e.cards.length >= 4 && can(0.5, 12000)) say(pick(T.run), e.p, 'good');
        else if (e.cards.length === 1 && e.cards[0].s === g.trump.s && can(0.08)) say(pick(T.trumpPlay), e.p, 'info');
        break;
      case 'out': {
        const left = g.players.filter(p => !p.out).length;
        if (left === 2 && mode !== 'off') say(T.duel[0], null, 'info');
        else if (left > 2 && can(0.5, 6000)) say(`${name(e.p)} ${pick(T.out)}`, null, 'good');
        break;
      }
    }
  }

  // Bottien omat repliikit
  if (now - (r.lastBubble || 0) > (TEST ? 3000 : BUBBLE_GAP)) {
    for (const e of fresh) {
      const seat = r.seats[e.p];
      if (!seat || !seat.origBot || !seat.bot) continue;
      const lines = BOT[seat.avatar] || BOT.duffe;
      let kind = null;
      if ((e.type === 'win' || e.type === 'discard') && Math.random() < 0.22) kind = 'good';
      else if (e.type === 'out' && Math.random() < 0.7) kind = 'good';
      else if (e.type === 'take' && Math.random() < 0.3) kind = 'bad';
      if (kind) { setBubble(r, e.p, pick(lines[kind])); break; }
    }
  }
}

// Uuden pelin alussa: koiran kosto
function gameStart(r, loserName, gameType) {
  r.evSeen = 0; r.trumpTaunted = false; r.lastTaunt = 0;
  if (loserName && (r.taunts || 'normal') !== 'off') {
    const who = loserName.replace(' 🤖', '');
    setTaunt(r, gameType === 'maija' ? `Viime pelin Musta Maija ${who} jakaa – kosto alkakoon! 🖤` : `Viime pelin koira ${who} jakaa – kosto alkakoon! 🐕`, null, { delay: 1200, kind: 'info' });
  }
}

module.exports = { scan, gameStart, T, BOT };
