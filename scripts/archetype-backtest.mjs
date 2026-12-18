// איזה סוג הימור מתאים לאיזה סוג משחק? ROI של שוקי fivebet לפי (אופי המשחק x סוג הימור) ו-(עוצמת הפייבוריטית x סוג הימור), בשני חצאי התקופה.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { loadOutcomes, roi } from './market-backtest.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), info = new Map();
for (const f of fs.readdirSync(path.join(ROOT, 'data/days')).filter(x => /^\d{4}-\d\d-\d\d\.json$/.test(x))) for (const x of JSON.parse(fs.readFileSync(path.join(ROOT, 'data/days', f), 'utf8')).fixtures || []) { const mw = x.character && x.character.mw; info.set(f.slice(0, 10) + x.id, { label: x.character && x.character.label, fav: mw ? Math.max(mw.h, mw.a) : null, euro: [2, 3, 848].includes(x.lg) }); }
const rows = loadOutcomes().filter(r => r.odds >= 1.3 && r.odds <= 1.9).map(r => ({ ...r, ...info.get(r.date + r.id) })), dates = [...new Set(rows.map(r => r.date))].sort(), mid = dates[dates.length >> 1];
const pct = x => (x >= 0 ? '+' : '') + (100 * x).toFixed(1) + '%', favB = f => f == null ? null : f >= 0.62 ? 'פייבוריטית ברורה' : f >= 0.48 ? 'עדיפות קלה' : 'משחק שקול';
function table(title, keyFn, minHalf) { const g = new Map(); for (const r of rows) { const k = keyFn(r); if (!k) continue; (g.get(k) || g.set(k, []).get(k)).push(r); }
  const out = [...g].map(([k, L]) => { const a = L.filter(r => r.date < mid), b = L.filter(r => r.date >= mid); return { k, n: L.length, na: a.length, nb: b.length, ra: roi(a), rb: roi(b), r: roi(L) }; }).filter(x => x.na >= minHalf && x.nb >= minHalf);
  const good = out.filter(x => x.ra > 0 && x.rb > 0).sort((x, y) => y.r - x.r), bad = out.filter(x => x.ra < -0.1 && x.rb < -0.1).sort((x, y) => x.r - y.r);
  console.log('\n' + title + ' (' + out.length + ' תאים בדוקים)\n  חיוביים בשני החצאים:'); good.slice(0, 12).forEach(x => console.log('   ', x.k.padEnd(46), 'n' + x.n, 'A', pct(x.ra), 'B', pct(x.rb)));
  console.log('  שליליים (<-10%) בשני החצאים:'); bad.slice(0, 8).forEach(x => console.log('   ', x.k.padEnd(46), 'n' + x.n, 'A', pct(x.ra), 'B', pct(x.rb))); return out; }
console.log('שוקים', rows.length, 'חצי A עד', mid);
table('אופי משחק x סוג הימור', r => r.label && r.label + ' | ' + r.kind, 40);
table('עוצמת פייבוריטית x סוג הימור', r => favB(r.fav) && favB(r.fav) + ' | ' + r.kind, 60);
table('אירופי/מקומי x סוג הימור', r => (r.euro ? 'אירופה' : 'מקומי') + ' | ' + r.kind, 60);
