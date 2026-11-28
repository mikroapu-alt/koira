'use strict';
// Koira – pelaajien naamat (itse piirretyt SVG:t). faceSVG(id, ilme) -> SVG-merkkijono.
// Ilmeet: 'neutral', 'happy', 'sad', 'surprised'
(function () {
  let uid = 0;

  // ---------------------------------------------------------- yhteiset osat
  function eyes(expr, x1, x2, y, o = {}) {
    const col = o.color || '#2a1a12', s = o.size || 4.2, shine = o.shine !== false;
    const one = x => {
      if (expr === 'happy') return `<path d="M${x - s * 1.1} ${y + 1} Q${x} ${y - s * 1.5} ${x + s * 1.1} ${y + 1}" fill="none" stroke="${col}" stroke-width="${s * 0.62}" stroke-linecap="round"/>`;
      if (expr === 'sad') {
        return `<ellipse cx="${x}" cy="${y + 1.2}" rx="${s * 0.8}" ry="${s * 0.82}" fill="${col}"/>` +
          (shine ? `<circle cx="${x + s * 0.3}" cy="${y + 0.4}" r="${s * 0.26}" fill="#fff" opacity=".9"/>` : '') +
          // kyynel
          (o.tear && x === x1 ? `<path d="M${x - s * 0.6} ${y + s * 1.4} q-1.6 3.4 0 4.6 q1.6 -1.2 0 -4.6z" fill="#7cc4ff"/>` : '');
      }
      const r = expr === 'surprised' ? s * 1.15 : s;
      return `<ellipse cx="${x}" cy="${y}" rx="${r * 0.82}" ry="${r}" fill="${col}"/>` +
        (shine ? `<circle cx="${x + r * 0.32}" cy="${y - r * 0.35}" r="${r * 0.3}" fill="#fff" opacity=".95"/>` : '');
    };
    return one(x1) + one(x2);
  }

  function brows(expr, x1, x2, y, col, w = 6, sw = 2.2) {
    const one = (x, side) => {
      let dy1 = 0, dy2 = 0, lift = 0;
      if (expr === 'sad') { dy1 = side < 0 ? 2.5 : -2.5; dy2 = -dy1; lift = 0; }
      if (expr === 'happy') lift = -1.5;
      if (expr === 'surprised') lift = -3.5;
      // sisäreuna ylös surullisena
      const xi = x - side * w / 2, xo = x + side * w / 2;
      const yi = y + lift + (expr === 'sad' ? -2.4 : 0), yo = y + lift + (expr === 'sad' ? 1.6 : 0);
      void dy1; void dy2;
      return `<path d="M${xi} ${yi} Q${x} ${Math.min(yi, yo) - 1.6} ${xo} ${yo}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round"/>`;
    };
    return one(x1, -1) + one(x2, 1);
  }

  function humanMouth(expr, cx, y, w = 11) {
    if (expr === 'happy') return `<path d="M${cx - w / 2} ${y - 1} Q${cx} ${y + w * 0.85} ${cx + w / 2} ${y - 1} Z" fill="#7a2626"/><path d="M${cx - w / 2 + 1.4} ${y - 0.4} Q${cx} ${y + 2} ${cx + w / 2 - 1.4} ${y - 0.4}" fill="#fff" opacity=".9"/><path d="M${cx - 3} ${y + w * 0.5} Q${cx} ${y + w * 0.3} ${cx + 3} ${y + w * 0.5}" fill="#e46d74" opacity=".9"/>`;
    if (expr === 'sad') return `<path d="M${cx - w / 2.4} ${y + 3} Q${cx} ${y - 2.5} ${cx + w / 2.4} ${y + 3}" fill="none" stroke="#6b2a22" stroke-width="2.2" stroke-linecap="round"/>`;
    if (expr === 'surprised') return `<ellipse cx="${cx}" cy="${y + 2}" rx="3.2" ry="4" fill="#6b2626"/>`;
    return `<path d="M${cx - w / 2.4} ${y} Q${cx} ${y + 3.6} ${cx + w / 2.4} ${y}" fill="none" stroke="#6b2a22" stroke-width="2.2" stroke-linecap="round"/>`;
  }

  function cheeks(expr, skin) {
    const op = expr === 'happy' ? 0.55 : expr === 'sad' ? 0.15 : 0.3;
    return `<ellipse cx="35" cy="58" rx="4.5" ry="3" fill="#ff8a80" opacity="${op}"/><ellipse cx="65" cy="58" rx="4.5" ry="3" fill="#ff8a80" opacity="${op}"/>`;
  }

  function glasses(y = 50) {
    return `<g fill="none" stroke="#3b3b3b" stroke-width="1.8"><circle cx="41" cy="${y}" r="6.6" fill="rgba(255,255,255,.18)"/><circle cx="59" cy="${y}" r="6.6" fill="rgba(255,255,255,.18)"/><path d="M47.6 ${y} Q50 ${y - 2} 52.4 ${y}"/><path d="M34.4 ${y - 1} L29 ${y - 3}"/><path d="M65.6 ${y - 1} L71 ${y - 3}"/></g>`;
  }

  function wrap(bg, inner) {
    const id = 'fc' + (++uid);
    return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" class="face-svg">
      <defs><clipPath id="${id}"><circle cx="50" cy="50" r="48"/></clipPath></defs>
      <circle cx="50" cy="50" r="48" fill="${bg}"/>
      <g clip-path="url(#${id})">${inner}</g>
      <circle cx="50" cy="50" r="47" fill="none" stroke="rgba(0,0,0,.25)" stroke-width="2"/></svg>`;
  }

  // ---------------------------------------------------------- ihmiset
  function human(o, expr) {
    const skin = o.skin, sk2 = o.skinShade;
    let back = '', front = '', extra = '';
    switch (o.hair) {
      case 'short': // mies: lyhyt ruskea tukka
        front = `<path d="M27 47 Q25 22 50 20 Q75 22 73 47 Q70 33 60 31 Q52 35 40 31 Q31 34 27 47Z" fill="${o.hairCol}"/>`;
        extra = expr === 'sad' ? '' : `<path d="M38 70 Q50 76 62 70" fill="none" stroke="${o.hairCol}" stroke-width="0" />`;
        break;
      case 'long': // nainen: pitkät hiukset
        back = `<path d="M24 50 Q20 16 50 16 Q80 16 76 50 L80 86 Q66 92 50 90 Q34 92 20 86Z" fill="${o.hairCol}"/>`;
        front = `<path d="M27 46 Q28 22 50 21 Q72 22 73 46 Q66 30 52 29 Q44 40 27 46Z" fill="${o.hairCol}"/>`;
        break;
      case 'messy': // nuori mies: pörröinen
        front = `<path d="M26 48 L24 34 L31 37 L30 24 L38 30 L41 18 L48 27 L54 16 L58 27 L66 19 L66 30 L74 26 L71 37 L77 36 L74 48 Q70 34 50 33 Q32 34 26 48Z" fill="${o.hairCol}"/>`;
        break;
      case 'ponytail': // nuori nainen: poninhäntä
        back = `<path d="M70 30 Q90 34 84 62 Q80 74 74 70 Q82 52 70 40Z" fill="${o.hairCol}"/>`;
        front = `<path d="M27 47 Q26 22 50 20 Q74 22 73 47 Q70 30 50 28 Q36 28 33 38 Q30 42 27 47Z" fill="${o.hairCol}"/><circle cx="72" cy="31" r="3.2" fill="#ff6fa8"/>`;
        break;
      case 'bald': // vaari: kalju, harmaat sivut, viikset
        front = `<path d="M26 52 Q24 38 30 34 Q31 46 33 50Z" fill="${o.hairCol}"/><path d="M74 52 Q76 38 70 34 Q69 46 67 50Z" fill="${o.hairCol}"/><ellipse cx="44" cy="28" rx="6" ry="2.6" fill="#fff" opacity=".35"/>`;
        break;
      case 'bun': // mummo: nuttura
        back = `<circle cx="50" cy="15" r="10" fill="${o.hairCol}"/>`;
        front = `<path d="M27 47 Q25 22 50 21 Q75 22 73 47 Q71 31 50 29 Q29 31 27 47Z" fill="${o.hairCol}"/><path d="M38 24 Q50 30 62 24" fill="none" stroke="rgba(0,0,0,.12)" stroke-width="1.4"/>`;
        break;
    }
    const age = o.old ? `<path d="M33 41 q4 -1.5 8 0" stroke="${sk2}" stroke-width="1" fill="none" opacity=".7"/><path d="M59 41 q4 -1.5 8 0" stroke="${sk2}" stroke-width="1" fill="none" opacity=".7"/><path d="M30 55 q2 3 1 6" stroke="${sk2}" stroke-width="1" fill="none" opacity=".6"/><path d="M70 55 q-2 3 -1 6" stroke="${sk2}" stroke-width="1" fill="none" opacity=".6"/>` : '';
    const mous = o.moustache ? `<path d="M40 64 Q45 59 50 62 Q55 59 60 64 Q55 66 50 64.5 Q45 66 40 64Z" fill="${o.hairCol}"/>` : '';
    const earring = o.earring ? `<circle cx="26.5" cy="58" r="1.8" fill="#ffd34d"/><circle cx="73.5" cy="58" r="1.8" fill="#ffd34d"/>` : '';
    const inner = `
      ${back}
      <path d="M14 104 Q16 78 50 76 Q84 78 86 104Z" fill="${o.shirt}"/>
      <path d="M43 70 L43 79 Q50 83 57 79 L57 70Z" fill="${sk2}"/>
      <ellipse cx="26.5" cy="52" rx="4" ry="5.6" fill="${sk2}"/><ellipse cx="73.5" cy="52" rx="4" ry="5.6" fill="${sk2}"/>
      <ellipse cx="50" cy="49" rx="23" ry="26" fill="${skin}"/>
      ${age}
      ${cheeks(expr, skin)}
      ${eyes(expr, 41, 59, 50, { size: 3.8, tear: true })}
      ${brows(expr, 41, 59, 42, o.browCol || o.hairCol)}
      <path d="M50 52 Q47.5 59 50.5 59.5" fill="none" stroke="${sk2}" stroke-width="1.8" stroke-linecap="round"/>
      ${mous}
      ${humanMouth(expr, 50, o.moustache ? 68.5 : 66, o.moustache ? 9 : 11)}
      ${o.glasses ? glasses(50) : ''}
      ${earring}
      ${front}`;
    return wrap(o.bg, inner);
  }

  const HUMANS = {
    mies: { label: 'Mies', hair: 'short', hairCol: '#5a3b22', skin: '#f2c9a0', skinShade: '#d9a679', shirt: '#2f6fb3', bg: '#9fd0f0' },
    nainen: { label: 'Nainen', hair: 'long', hairCol: '#7a3f1d', skin: '#f5cfaa', skinShade: '#dcaa80', shirt: '#c2417a', bg: '#f7c1d6', earring: true },
    nuorimies: { label: 'Nuori mies', hair: 'messy', hairCol: '#e8c25a', browCol: '#b8902f', skin: '#f6d2b0', skinShade: '#ddae86', shirt: '#3aa66b', bg: '#bfe8c8' },
    nuorinainen: { label: 'Nuori nainen', hair: 'ponytail', hairCol: '#c2502a', skin: '#f7d6ba', skinShade: '#dfb08a', shirt: '#7b56c9', bg: '#d9ccf5' },
    vaari: { label: 'Vaari', hair: 'bald', hairCol: '#d9d9d9', browCol: '#bdbdbd', skin: '#ecc19b', skinShade: '#cf9e74', shirt: '#7a6a55', bg: '#f3dfb4', glasses: true, moustache: true, old: true },
    mummo: { label: 'Mummo', hair: 'bun', hairCol: '#e3e3e3', browCol: '#c4c4c4', skin: '#efc8a6', skinShade: '#d3a47c', shirt: '#4f8f9a', bg: '#c9eef0', glasses: true, old: true, earring: true },
  };

  // ---------------------------------------------------------- koirat
  function dogMouth(expr, cx, y, o = {}) {
    const line = o.line || '#2a1a12';
    if (expr === 'happy') {
      return `<path d="M${cx - 9} ${y} Q${cx} ${y + 13} ${cx + 9} ${y} Q${cx} ${y + 3} ${cx - 9} ${y}Z" fill="#5a1d1d"/>
        <path d="M${cx - 4.5} ${y + 5} Q${cx - 5} ${y + 15} ${cx} ${y + 16} Q${cx + 5} ${y + 15} ${cx + 4.5} ${y + 5}Z" fill="#ff7f93" stroke="#d65a6e" stroke-width=".8"/>
        <path d="M${cx} ${y + 7} L${cx} ${y + 13}" stroke="#d65a6e" stroke-width=".8"/>`;
    }
    if (expr === 'sad') return `<path d="M${cx} ${y - 3} L${cx} ${y}" stroke="${line}" stroke-width="1.8"/><path d="M${cx - 7} ${y + 4} Q${cx - 3.5} ${y - 1} ${cx} ${y} Q${cx + 3.5} ${y - 1} ${cx + 7} ${y + 4}" fill="none" stroke="${line}" stroke-width="1.8" stroke-linecap="round"/>`;
    if (expr === 'surprised') return `<path d="M${cx} ${y - 3} L${cx} ${y}" stroke="${line}" stroke-width="1.8"/><ellipse cx="${cx}" cy="${y + 3.5}" rx="3" ry="3.6" fill="#5a1d1d"/>`;
    return `<path d="M${cx} ${y - 3} L${cx} ${y}" stroke="${line}" stroke-width="1.8"/><path d="M${cx - 7} ${y} Q${cx - 3.5} ${y + 4} ${cx} ${y} Q${cx + 3.5} ${y + 4} ${cx + 7} ${y}" fill="none" stroke="${line}" stroke-width="1.8" stroke-linecap="round"/>`;
  }
  function nose(cx, y, w = 9) {
    return `<path d="M${cx - w / 2} ${y - 2.5} Q${cx} ${y - 5} ${cx + w / 2} ${y - 2.5} Q${cx + w / 2} ${y + 1.5} ${cx} ${y + 3} Q${cx - w / 2} ${y + 1.5} ${cx - w / 2} ${y - 2.5}Z" fill="#1b1311"/><ellipse cx="${cx - 1.5}" cy="${y - 2.2}" rx="2" ry="1" fill="#fff" opacity=".45"/>`;
  }
  // korvien asento ilmeen mukaan (riippukorvat ja pystykorvat)
  const earTilt = (expr, type) => type === 'prick'
    ? ({ happy: -4, sad: 24, surprised: -8, neutral: 0 }[expr])
    : ({ happy: -10, sad: 14, surprised: -16, neutral: 0 }[expr]);

  function minni(expr) { // vaalea, kihara havapoo (kuten logossa)
    const fur = '#f0cf9c', curl = '#e2b47a', light = '#f8e6c8', t = earTilt(expr);
    const curls = [[30, 34], [38, 27], [47, 24], [56, 24], [64, 28], [71, 35], [26, 44], [74, 45]]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.5" fill="${fur}" stroke="${curl}" stroke-width="1.4"/>`).join('');
    const ear = (x, side) => `<g transform="rotate(${side * -t} ${x} 40)"><path d="M${x} 38 Q${x + side * 14} 42 ${x + side * 12} 62 Q${x + side * 6} 74 ${x - side * 2} 64 Q${x - side * 4} 50 ${x} 38Z" fill="${curl}"/>
      <circle cx="${x + side * 8}" cy="52" r="4" fill="${fur}" opacity=".7"/><circle cx="${x + side * 5}" cy="62" r="3.5" fill="${fur}" opacity=".7"/></g>`;
    return wrap('#ffd9a8', `
      <path d="M18 104 Q20 82 50 80 Q80 82 82 104Z" fill="${fur}"/>
      <path d="M33 80 Q50 88 67 80 L66 86 Q50 93 34 86Z" fill="#d93a3a"/><circle cx="50" cy="90" r="4" fill="#ffc83d"/>
      ${ear(28, -1)}${ear(72, 1)}
      <ellipse cx="50" cy="52" rx="25" ry="25" fill="${fur}"/>
      ${curls}
      <ellipse cx="50" cy="65" rx="14" ry="10.5" fill="${light}"/>
      ${eyes(expr, 40, 60, 50, { size: 4.4 })}
      ${brows(expr, 40, 60, 42, curl, 6, 2.6)}
      ${nose(50, 60, 9)}
      ${dogMouth(expr, 50, 65)}`);
  }

  function nita(expr) { // musta tiibetinterrieri: pitkä karva, otsatukka silmillä
    const fur = '#2b2725', strand = '#4b4542', hi = '#6e655f', t = earTilt(expr);
    const ear = (x, side) => `<g transform="rotate(${side * -t * 0.6} ${x} 38)"><path d="M${x} 36 Q${x + side * 16} 40 ${x + side * 15} 66 Q${x + side * 14} 80 ${x + side * 8} 84 L${x + side * 6} 76 L${x + side * 3} 84 L${x} 74 Q${x - side * 3} 54 ${x} 36Z" fill="${fur}" stroke="${strand}" stroke-width="1.2"/>
      <path d="M${x + side * 5} 46 Q${x + side * 9} 62 ${x + side * 7} 76" stroke="${hi}" stroke-width="1" fill="none"/></g>`;
    const fringeY = expr === 'surprised' ? 40 : expr === 'happy' ? 43 : 45;
    return wrap('#b9c3d6', `
      <path d="M16 104 Q18 80 50 78 Q82 80 84 104Z" fill="${fur}"/>
      ${ear(27, -1)}${ear(73, 1)}
      <path d="M26 50 Q24 24 50 22 Q76 24 74 50 L76 70 L70 66 L68 78 L62 72 L58 84 L50 76 L42 84 L38 72 L32 78 L30 66 L24 70Z" fill="${fur}"/>
      <path d="M34 34 Q38 28 44 30 M52 27 Q58 26 62 31 M40 70 Q42 76 40 80 M60 70 Q58 76 60 80" stroke="${hi}" stroke-width="1.2" fill="none"/>
      <ellipse cx="50" cy="64" rx="13" ry="10" fill="${strand}"/>
      ${eyes(expr, 40, 60, 50, { size: 4, color: '#120c0a' })}
      <circle cx="40" cy="50" r="6.5" fill="none" stroke="${strand}" stroke-width="1" opacity=".6"/><circle cx="60" cy="50" r="6.5" fill="none" stroke="${strand}" stroke-width="1" opacity=".6"/>
      <path d="M27 ${fringeY - 8} Q30 26 50 25 Q70 26 73 ${fringeY - 8} L70 ${fringeY} L65 ${fringeY - 4} L61 ${fringeY + 1} L56 ${fringeY - 5} L50 ${fringeY} L44 ${fringeY - 5} L39 ${fringeY + 1} L35 ${fringeY - 4} L30 ${fringeY}Z" fill="${fur}" stroke="${strand}" stroke-width="1.2"/>
      <path d="M38 32 L40 ${fringeY - 4} M50 28 L50 ${fringeY - 3} M62 32 L60 ${fringeY - 4}" stroke="${hi}" stroke-width="1" />
      <path d="M40 72 L42 80 L45 74 L48 82 L50 75 L52 82 L55 74 L58 80 L60 72" fill="${fur}" stroke="${strand}" stroke-width="1"/>
      ${nose(50, 60, 9)}
      ${dogMouth(expr, 50, 65, { line: hi })}
`);
  }

  function lucky(expr) { // hoikka, pystykorvainen, musta-ruskea (dobermannimainen)
    const blk = '#221c1b', tan = '#b5652c', inner = '#8a4b3a', t = earTilt(expr, 'prick');
    const ear = (x, side) => `<g transform="rotate(${side * t} ${x} 34)"><path d="M${x - side * 6} 36 L${x + side * 4} 4 L${x + side * 12} 34Z" fill="${blk}"/><path d="M${x - side * 2} 33 L${x + side * 4} 12 L${x + side * 8} 33Z" fill="${inner}"/></g>`;
    const browY = expr === 'surprised' ? 39 : expr === 'sad' ? 43 : 41.5;
    const browTilt = expr === 'sad' ? 18 : 0;
    return wrap('#e8c9a6', `
      <path d="M24 104 Q28 80 50 78 Q72 80 76 104Z" fill="${blk}"/>
      <path d="M40 80 Q50 90 60 80 L58 104 L42 104Z" fill="${tan}"/>
      ${ear(32, -1)}${ear(68, 1)}
      <path d="M31 46 Q30 24 50 23 Q70 24 69 46 Q68 60 60 72 Q55 80 50 80 Q45 80 40 72 Q32 60 31 46Z" fill="${blk}"/>
      <path d="M38 60 Q40 76 50 80 Q60 76 62 60 Q56 64 50 64 Q44 64 38 60Z" fill="${tan}"/>
      <path d="M50 26 Q52 40 50 52" stroke="#3a302e" stroke-width="1.5" fill="none"/>
      <ellipse cx="39.5" cy="${browY}" rx="3.6" ry="2.4" fill="${tan}" transform="rotate(${browTilt} 39.5 ${browY})"/>
      <ellipse cx="60.5" cy="${browY}" rx="3.6" ry="2.4" fill="${tan}" transform="rotate(${-browTilt} 60.5 ${browY})"/>
      ${eyes(expr, 40, 60, 49, { size: 3.8, color: '#2a140c' })}
      <circle cx="40" cy="49" r="5.6" fill="none" stroke="${tan}" stroke-width="1.2" opacity="${expr === 'happy' ? 0 : 0.6}"/><circle cx="60" cy="49" r="5.6" fill="none" stroke="${tan}" stroke-width="1.2" opacity="${expr === 'happy' ? 0 : 0.6}"/>
      ${nose(50, 64, 8)}
      ${dogMouth(expr, 50, 69)}`);
  }

  function tara(expr) { // saksanpaimenkoira
    const tan = '#c98a4b', blk = '#2a221e', cream = '#ecd0a6', t = earTilt(expr, 'prick');
    const ear = (x, side) => `<g transform="rotate(${side * t} ${x} 36)"><path d="M${x - side * 8} 40 L${x + side * 4} 6 L${x + side * 15} 36Z" fill="${blk}"/><path d="M${x - side * 3} 36 L${x + side * 4} 14 L${x + side * 10} 35Z" fill="${cream}"/><path d="M${x - side * 1} 35 L${x + side * 4} 20 L${x + side * 7} 35Z" fill="#e3a98c" opacity=".7"/></g>`;
    return wrap('#cfe3c0', `
      <path d="M14 104 Q16 78 50 76 Q84 78 86 104Z" fill="${tan}"/>
      <path d="M30 104 Q34 84 50 82 Q66 84 70 104Z" fill="${cream}"/>
      ${ear(30, -1)}${ear(70, 1)}
      <path d="M26 50 Q24 26 50 25 Q76 26 74 50 Q74 66 64 76 Q57 82 50 82 Q43 82 36 76 Q26 66 26 50Z" fill="${tan}"/>
      <path d="M36 30 Q50 22 64 30 Q60 42 50 44 Q40 42 36 30Z" fill="${blk}" opacity=".85"/>
      <path d="M36 62 Q38 80 50 82 Q62 80 64 62 Q58 58 50 58 Q42 58 36 62Z" fill="${blk}"/>
      <ellipse cx="40" cy="48" rx="7" ry="5.5" fill="${blk}" opacity=".35"/><ellipse cx="60" cy="48" rx="7" ry="5.5" fill="${blk}" opacity=".35"/>
      ${eyes(expr, 40, 60, 49, { size: 4, color: '#3b2208' })}
      ${brows(expr, 40, 60, 41, cream, 6, 2.4)}
      ${nose(50, 63, 10)}
      ${dogMouth(expr, 50, 68, { line: '#b08560' })}`);
  }

  function duffe(expr) { // beagle
    const tan = '#c8813f', dark = '#7d4a22', white = '#fbf5ea', t = earTilt(expr);
    const ear = (x, side) => `<g transform="rotate(${side * -t} ${x} 40)"><path d="M${x} 36 Q${x + side * 16} 38 ${x + side * 15} 62 Q${x + side * 13} 80 ${x + side * 2} 76 Q${x - side * 4} 56 ${x} 36Z" fill="${dark}"/></g>`;
    return wrap('#f6e2a0', `
      <path d="M16 104 Q18 80 50 78 Q82 80 84 104Z" fill="${white}"/>
      <path d="M33 79 Q50 86 67 79 L66 85 Q50 91 34 85Z" fill="#2f6fb3"/>
      ${ear(28, -1)}${ear(72, 1)}
      <path d="M28 50 Q26 26 50 24 Q74 26 72 50 Q72 68 62 76 Q56 80 50 80 Q44 80 38 76 Q28 68 28 50Z" fill="${tan}"/>
      <path d="M46 26 Q50 24 54 26 L56 50 Q64 60 64 68 Q60 79 50 80 Q40 79 36 68 Q36 60 44 50Z" fill="${white}"/>
      ${eyes(expr, 39, 61, 49, { size: 4.2, color: '#2a140c' })}
      ${brows(expr, 39, 61, 41, dark, 6, 2.4)}
      ${nose(50, 62, 10)}
      ${dogMouth(expr, 50, 67)}
      <circle cx="44" cy="70" r=".9" fill="#9a7a60"/><circle cx="41" cy="67.5" r=".9" fill="#9a7a60"/><circle cx="56" cy="70" r=".9" fill="#9a7a60"/><circle cx="59" cy="67.5" r=".9" fill="#9a7a60"/>`);
  }

  const DOGS = { minni, nita, lucky, tara, duffe };

  window.faceSVG = function (id, expr) {
    expr = expr || 'neutral';
    if (DOGS[id]) return DOGS[id](expr);
    return human(HUMANS[id] || HUMANS.mies, expr);
  };
  window.HUMAN_FACES = Object.entries(HUMANS).map(([id, o]) => ({ id, label: o.label }));
})();
