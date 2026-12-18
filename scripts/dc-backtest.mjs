// הליכה קדימה: לכל יום מתאימים את המודל על כל מה שלפניו וחוזים את משחקי היום. משווים log-loss ל-1X2 ול"מעל 2.5" מול המודל הקיים ומול מחיר השוק (מה-fivebet, בלי מרווח).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { loadAll, fit, predict } from './dc-model.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), { games, canon } = loadAll();
const args = Object.fromEntries(process.argv.slice(2).map(a => a.split('=')));
const OPT = { tau: +(args.tau || 120), k: +(args.k || 6) }, RHO = +(args.rho || 0);
const days = fs.readdirSync(path.join(ROOT, 'data/days')).filter(x => /^\d{4}-\d\d-\d\d\.json$/.test(x) && x >= '2026-11-20').sort();
const R = []; let cache = null;
for (const f of days) { const date = f.slice(0, 10), day = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/days', f), 'utf8')); let od = {}; try { od = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/fbodds', f), 'utf8')).odds || {}; } catch {}
  const fx = (day.fixtures || []).filter(x => x.result && x.result.g && x.character && x.character.mw); if (!fx.length) continue;
  const asOf = Math.min(...fx.map(x => x.ts)); const model = fit(games, asOf - 3 * 3600, OPT);
  for (const x of fx) { const m = od[String(x.id)] || {}, oh = m['g|1x2|home|'], oa = m['g|1x2|away|'], o1x = m['g|dc|1x|'], ox2 = m['g|dc|x2|'], ou = m['g|total|over|2.5'], uu = m['g|total|under|2.5'];
    const p = predict(model, canon(x.home.id), canon(x.away.id), { rho: RHO }); if (!p.known) continue; const [g0, g1] = x.result.g, y = g0 > g1 ? 'h' : g0 === g1 ? 'd' : 'a', mw = x.character.mw;
    let mk = null; if (oh && oa && o1x && ox2) { const s1 = 1 / oh + 1 / oa, s2 = 1 / o1x + 1 / ox2, d = (s2 - s1) / (s2 + s1), M = (s1 + s2) / 2; mk = { h: 1 / oh / M, a: 1 / oa / M, d }; const t = mk.h + mk.a + mk.d; mk.h /= t; mk.a /= t; mk.d /= t; }
    let mo = null; if (ou && uu) mo = (1 / ou) / (1 / ou + 1 / uu);
    R.push({ date, y, ours: { h: mw.h, d: mw.d, a: mw.a }, dc: p, mk, o25: g0 + g1 >= 3 ? 1 : 0, mo, ourO: x.probs && x.probs.o25 }); } }
const ll = (r, P) => -Math.log(Math.max(1e-6, P[r.y])), mean = a => a.reduce((p, q) => p + q, 0) / a.length, blend = (A, B, w) => ({ h: A.h * (1 - w) + B.h * w, d: A.d * (1 - w) + B.d * w, a: A.a * (1 - w) + B.a * w });
const S = R.filter(r => r.mk), half = S.length >> 1, parts = [['כל התקופה', S], ['חצי א', S.slice(0, half)], ['חצי ב', S.slice(half)]];
console.log('opts', JSON.stringify(OPT), 'rho', RHO, '| משחקים עם מחיר שוק ומודל:', S.length, '(מתוך', R.length + ' עם מודל)');
for (const [nm, L] of parts) { console.log('\n' + nm + ' n=' + L.length + ' log-loss 1X2 (נמוך=טוב):');
  const row = (t, f) => console.log('  ' + t.padEnd(36), mean(L.map(r => ll(r, f(r)))).toFixed(4));
  row('בסיס קבוע (43/24/33)', () => ({ h: .43, d: .24, a: .33 })); row('המודל הקיים שלנו', r => r.ours); row('מודל עוצמות חדש (DC)', r => r.dc); row('מחיר השוק (fivebet)', r => r.mk);
  row('שוק 60% + קיים 40%', r => blend(r.mk, r.ours, .4)); row('שוק 60% + DC 40%', r => blend(r.mk, r.dc, .4)); row('שוק 50% + קיים 25% + DC 25%', r => blend(blend(r.mk, r.ours, .5), r.dc, .33)); row('קיים 50% + DC 50%', r => blend(r.ours, r.dc, .5)); }
const O = R.filter(r => r.mo != null); console.log('\nמעל 2.5 (n=' + O.length + ') log-loss:'); const lo = (f) => mean(O.map(r => { const p = Math.min(.97, Math.max(.03, f(r))); return -Math.log(r.o25 ? p : 1 - p); })).toFixed(4);
console.log('  שוק', lo(r => r.mo), '| DC', lo(r => r.dc.o25), '| קיים', O.some(r => r.ourO != null) ? lo(r => r.ourO) : '-', '| שוק+DC 70/30', lo(r => .7 * r.mo + .3 * r.dc.o25));
