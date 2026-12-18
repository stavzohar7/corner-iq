// האם כושר/מומנטום/בית-חוץ/סוג יריבה מוסיפים משהו מעל הצפי שלנו? משווים שאריות (בפועל פחות צפי) מול המאפיינים, בשני חצאי התקופה.
// ללא דליפה: היומן של כל קבוצה מסונן ל-ts < זמן המשחק.   node scripts/form-backtest.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = path.join(ROOT, 'data/days');
const pts = (g, v) => { const [a, b] = v === 'H' ? g : [g[1], g[0]]; return a > b ? 3 : a === b ? 1 : 0; };
const mean = a => a.length ? a.reduce((p, q) => p + q, 0) / a.length : null;
function feats(log, ts, isHome, oppTier) {
  const L = (log || []).filter(m => m.ts < ts && m.g && m.g[0] != null).sort((a, b) => b.ts - a.ts); if (L.length < 6) return null;
  const p = m => pts(m.g, m.v), last4 = L.slice(0, 4), prev = L.slice(4);
  const venue = L.filter(m => m.v === (isHome ? 'H' : 'A')), vs = oppTier ? L.filter(m => m.tier === oppTier) : [];
  const gf = m => m.v === 'H' ? m.g[0] : m.g[1], ga = m => m.v === 'H' ? m.g[1] : m.g[0];
  const w = L.map((m, k) => Math.pow(0.82, k)), W = w.reduce((a, b) => a + b, 0);
  return { mom: mean(last4.map(p)) - mean(prev.map(p)), ppg: mean(L.map(p)), ppgV: venue.length >= 3 ? mean(venue.map(p)) : null, ppgT: vs.length >= 2 ? mean(vs.map(p)) : null,
    gfRec: L.reduce((s, m, k) => s + gf(m) * w[k], 0) / W - mean(L.map(gf)), gaRec: L.reduce((s, m, k) => s + ga(m) * w[k], 0) / W - mean(L.map(ga)), n: L.length };
}
const rows = [];
for (const f of fs.readdirSync(dir).filter(x => /^\d{4}-\d\d-\d\d\.json$/.test(x))) { const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const x of d.fixtures || []) { if (!x.result || !x.result.g || !x.exp || !x.exp.g || !x.character || !x.character.mw) continue; const mw = x.character.mw, ht = x.home.tier, at = x.away.tier;
    const H = feats(x.home.log, x.ts, true, at), A = feats(x.away.log, x.ts, false, ht); if (!H || !A) continue; const [g0, g1] = x.result.g, e = x.exp.g, t = e.total;
    const tot2 = t + 0.75 * (1.07 + 0.685 * t - t);   // צפי שערים אחרי התיקון הנוכחי
    rows.push({ d: f.slice(0, 10), mwH: mw.h, mwA: mw.a, yH: g0 > g1 ? 1 : 0, yA: g1 > g0 ? 1 : 0, resTot: g0 + g1 - tot2, resH: g0 - e.h * tot2 / t, resA: g1 - e.a * tot2 / t, H, A }); } }
rows.sort((a, b) => a.d < b.d ? -1 : 1); const half = rows.length >> 1, S = [rows.slice(0, half), rows.slice(half)];
function corr(L, fx, fy) { const P = L.map(r => [fx(r), fy(r)]).filter(p => p[0] != null && p[1] != null && isFinite(p[0]) && isFinite(p[1])), n = P.length; if (n < 30) return [null, n]; const mx = mean(P.map(p => p[0])), my = mean(P.map(p => p[1])); let sxy = 0, sxx = 0, syy = 0; for (const [a, b] of P) { sxy += (a - mx) * (b - my); sxx += (a - mx) ** 2; syy += (b - my) ** 2; } return [sxy / Math.sqrt(sxx * syy), n]; }
const show = (name, fx, fy) => { const c = S.map(L => corr(L, fx, fy)); const f = x => x[0] == null ? '  -  ' : (x[0] >= 0 ? '+' : '') + x[0].toFixed(2); const stable = c[0][0] != null && c[1][0] != null && Math.sign(c[0][0]) === Math.sign(c[1][0]) && Math.abs(c[0][0]) > 0.08 && Math.abs(c[1][0]) > 0.08; console.log(name.padEnd(46), 'A', f(c[0]), '(n' + c[0][1] + ')  B', f(c[1]), '(n' + c[1][1] + ')', stable ? '  <== יציב' : ''); };
console.log('fixtures', rows.length, rows[0].d, '..', rows.at(-1).d, '(noise band ±' + (2 / Math.sqrt(half)).toFixed(2) + ')\n-- שארית 1X2 (בית ניצח פחות הסיכוי שלנו) מול הפרשים --');
const dH = k => r => r.H[k] != null && r.A[k] != null ? r.H[k] - r.A[k] : null;
show('מומנטום נקודות (בית פחות חוץ)', dH('mom'), r => r.yH - r.mwH); show('נקודות למשחק כללי', dH('ppg'), r => r.yH - r.mwH);
show('נק\' בבית של הבית פחות נק\' בחוץ של החוץ', r => r.H.ppgV != null && r.A.ppgV != null ? r.H.ppgV - r.A.ppgV : null, r => r.yH - r.mwH);
show('נק\' מול סוג היריבה (הבית פחות החוץ)', r => r.H.ppgT != null && r.A.ppgT != null ? r.H.ppgT - r.A.ppgT : null, r => r.yH - r.mwH);
show('מומנטום שערים (בית כובשת-לאחרונה פחות רגיל)', r => r.H.gfRec - r.A.gfRec, r => r.yH - r.mwH);
console.log('-- שארית שערים כוללת --');
show('מומנטום כיבוש שתי הקבוצות', r => r.H.gfRec + r.A.gfRec, r => r.resTot); show('מומנטום ספיגה שתי הקבוצות', r => r.H.gaRec + r.A.gaRec, r => r.resTot);
show('מומנטום כיבוש בית -> שארית בית', r => r.H.gfRec, r => r.resH); show('מומנטום ספיגת חוץ -> שארית בית', r => r.A.gaRec, r => r.resH);
show('מומנטום כיבוש חוץ -> שארית חוץ', r => r.A.gfRec, r => r.resA); show('מומנטום ספיגת בית -> שארית חוץ', r => r.H.gaRec, r => r.resA);
