// סקירת שבוע: הימורים שנסגרו בטפסים לפי ספורט/סוג/יחס, מול מה שהמחיר מרמז.
// שימוש: node scripts/week-review.mjs FROM TO
import fs from 'node:fs';
const [from = '2026-12-18', to = '2026-12-25'] = process.argv.slice(2);
const days = JSON.parse(fs.readFileSync(new URL('../data/slips.json', import.meta.url), 'utf8')).days.filter(d => d.date >= from && d.date <= to);
const legs = new Map(), slips = new Map();
(function walkAll() {
  for (const d of days) (function w(o) {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o.legs)) {
      if (!o.legs.length) return;
      const k = d.date + o.legs.map(l => l.id + l.key).sort().join();
      slips.set(k, o);
      for (const l of o.legs) legs.set(d.date + l.id + l.key, l);
      return;
    }
    Object.values(o).forEach(w);
  })(d.k);
})();
const done = [...legs.values()].filter(l => l.res === 'win' || l.res === 'lose');
const fam = l => l.key.replace(/^pst\|\d+\|/, 'player|').split('|').filter(x => !/^-?[\d.]+$/.test(x)).join('|');
function table(title, keyFn, min = 3) {
  console.log('\n== ' + title);
  const g = {};
  for (const l of done) { const k = keyFn(l); (g[k] ||= []).push(l); }
  for (const [k, a] of Object.entries(g).sort((x, y) => y[1].length - x[1].length)) {
    if (a.length < min) continue;
    const hit = a.filter(l => l.res === 'win').length;
    const exp = a.reduce((s, l) => s + 0.935 / l.odds, 0); // 0.935 = מרווח fivebet
    const our = a.filter(l => l.p).reduce((s, l) => s + l.p, 0) / (a.filter(l => l.p).length || 1);
    const roi = a.reduce((s, l) => s + (l.res === 'win' ? l.odds - 1 : -1), 0) / a.length;
    console.log(k.padEnd(28), 'n', String(a.length).padStart(3), 'hit', hit, 'exp', exp.toFixed(1), 'ourP', our.toFixed(2), 'roi', (roi * 100).toFixed(0));
  }
}
table('sport', l => l.sport, 1);
table('sport+kind', l => l.sport + ' ' + fam(l));
table('sport+price', l => l.sport + ' ' + (l.odds < 1.35 ? '<1.35' : l.odds < 1.5 ? '1.35-1.5' : l.odds < 1.8 ? '1.5-1.8' : '1.8+'));
const S = [...slips.values()].filter(s => s.legs.every(l => l.res) || s.legs.some(l => l.res === 'lose'));
const by = {};
for (const s of S) { const n = s.legs.length, lost = s.legs.filter(l => l.res === 'lose').length; const b = by[n] ||= { n: 0, won: 0, one: 0 }; b.n++; if (!lost) b.won++; if (lost === 1) b.one++; }
console.log('\n== slips by size (count, won, lost by one leg)', JSON.stringify(by));
// שני הימורים מאותו משחק: כמה פעמים שניהם נפלו יחד
const g = {};
for (const l of done) (g[l.sport + l.id + l.ts] ||= []).push(l);
const pairs = Object.values(g).filter(a => a.length === 2);
const c = { both: 0, one: 0, none: 0 };
for (const [a, b] of pairs) c[(a.res === 'lose') + (b.res === 'lose') === 2 ? 'both' : a.res === 'lose' || b.res === 'lose' ? 'one' : 'none']++;
console.log('same-game pairs', pairs.length, JSON.stringify(c));
