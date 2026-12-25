// כמה מרווח fivebet לוקח בכל סוג הימור ובכל תחום יחס, ומה קרה בפועל מול ההסתברות "נקייה" (בלי מרווח).
import fs from 'node:fs';
import path from 'node:path';
import { loadOutcomes, roi } from './market-backtest.mjs';
const stat = k => k.split('|')[0], shape = k => k.split('|')[1];
const fam = k => stat(k) + ' ' + shape(k);
// מפתח הצד הנגדי (שוק דו-צדדי)
function opposite(k) {
  const p = k.split('|');
  if (p[2] === 'over' || p[2] === 'under') { p[2] = p[2] === 'over' ? 'under' : 'over'; return +p[3] % 1 === 0.5 ? p.join('|') : null; }
  if (p[1] === 'ah') { const h = +p[3]; if (Math.abs(h % 1) !== 0.5) return null; return [p[0], 'ah', p[2] === 'home' ? 'away' : 'home', String(-h)].join('|'); }
  return null;
}
const margins = new Map(), fairP = new Map();   // fairP: date|id|key -> הסתברות בלי מרווח
for (const f of fs.readdirSync('data/fbodds').filter(x => /^\d{4}-\d\d-\d\d\.json$/.test(x))) {
  const od = JSON.parse(fs.readFileSync(path.join('data/fbodds', f), 'utf8')).odds || {};
  for (const [id, M] of Object.entries(od)) for (const [k, o] of Object.entries(M)) {
    const q = opposite(k); if (!q || !(M[q] > 1)) continue;
    const s = 1 / o + 1 / M[q]; if (s < 0.98 || s > 1.3) continue;
    fairP.set(f.slice(0, 10) + '|' + id + '|' + k, (1 / o) / s);
    (margins.get(fam(k)) || margins.set(fam(k), []).get(fam(k))).push({ m: s - 1, o });
  }
}
const rows = loadOutcomes().map(r => ({ ...r, q: fairP.get(r.date + '|' + r.id + '|' + r.key) })).filter(r => r.r !== 'p' && r.r !== 'push');
const dates = [...new Set(rows.map(r => r.date))].sort(), mid = dates[dates.length >> 1];
const pct = x => (x * 100).toFixed(1);
const med = a => [...a].sort((x, y) => x - y)[a.length >> 1];
console.log('== מרווח חציוני לפי סוג (שוקים דו-צדדיים), והתוצאה בפועל ביחסים 1.25-1.8');
for (const [k, a] of [...margins].sort((x, y) => med(x[1].map(v => v.m)) - med(y[1].map(v => v.m)))) {
  if (a.length < 300) continue;
  const L = rows.filter(r => fam(r.key) === k && r.odds >= 1.25 && r.odds <= 1.8);
  console.log(k.padEnd(12), 'margin', pct(med(a.map(v => v.m))), 'n', L.length, 'roi', pct(roi(L)), 'A', pct(roi(L.filter(r => r.date < mid))), 'B', pct(roi(L.filter(r => r.date >= mid))));
}
console.log('\n== לפי תחום יחס: פגיעה בפועל מול ההסתברות הנקייה (כל השוקים הדו-צדדיים)');
for (const [lo, hi] of [[1.15, 1.25], [1.25, 1.35], [1.35, 1.45], [1.45, 1.6], [1.6, 1.8], [1.8, 2.2], [2.2, 4]]) {
  const L = rows.filter(r => r.q && r.odds >= lo && r.odds < hi);
  const part = a => pct(a.filter(r => r.r === 'w').length / a.length - a.reduce((s, r) => s + r.q, 0) / a.length);
  console.log(lo + '-' + hi, 'n', L.length, 'fair', pct(L.reduce((s, r) => s + r.q, 0) / L.length), 'hit-fair', part(L), 'A', part(L.filter(r => r.date < mid)), 'B', part(L.filter(r => r.date >= mid)), 'roi', pct(roi(L)));
}
