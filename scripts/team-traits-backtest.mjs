// מאפיינים נוספים של קבוצות שלא נבדקו: מנוחה, חיסורים משמעותיים, נטייה לתיקו, נטייה לשערים/שתי כובשות, שונות. מול שאריות הצפי, שני חצאים.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = path.join(ROOT, 'data/days');
const mean = a => a.length ? a.reduce((p, q) => p + q, 0) / a.length : null;
const hist = (log, ts) => (log || []).filter(m => m.ts < ts && m.g && m.g[0] != null);
const rows = [];
for (const f of fs.readdirSync(dir).filter(x => /^\d{4}-\d\d-\d\d\.json$/.test(x))) { const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const x of d.fixtures || []) { if (!x.result || !x.result.g || !x.exp || !x.exp.g || !x.character || !x.character.mw) continue; const mw = x.character.mw, [g0, g1] = x.result.g, t = x.exp.g.total, tot2 = t + 0.75 * (1.07 + 0.685 * t - t);
    const HL = hist(x.home.log, x.ts), AL = hist(x.away.log, x.ts); if (HL.length < 6 || AL.length < 6) continue;
    const draw = L => mean(L.map(m => m.g[0] === m.g[1] ? 1 : 0)), o25 = L => mean(L.map(m => m.g[0] + m.g[1] >= 3 ? 1 : 0)), btts = L => mean(L.map(m => m.g[0] > 0 && m.g[1] > 0 ? 1 : 0)), sd = L => { const T = L.map(m => m.g[0] + m.g[1]), mu = mean(T); return Math.sqrt(mean(T.map(v => (v - mu) ** 2))); };
    const rest = x.ctx && x.ctx.rest, imp = s => ((x.news && x.news.items) || []).filter(i => i.side === s && i.impact === 'high').length;
    rows.push({ d: f.slice(0, 10), yD: g0 === g1 ? 1 : 0, mwD: mw.d, yH: g0 > g1 ? 1 : 0, mwH: mw.h, resTot: g0 + g1 - tot2, o25: (g0 + g1 >= 3) ? 1 : 0, btts: g0 > 0 && g1 > 0 ? 1 : 0, ehO: 1,
      restD: rest && rest.h && rest.a ? rest.h.days - rest.a.days : null, impH: imp('h'), impA: imp('a'), drawP: (draw(HL) + draw(AL)) / 2, o25P: (o25(HL) + o25(AL)) / 2, bttsP: (btts(HL) + btts(AL)) / 2, sdP: (sd(HL) + sd(AL)) / 2, t: tot2 }); } }
rows.sort((a, b) => a.d < b.d ? -1 : 1); const half = rows.length >> 1, S = [rows.slice(0, half), rows.slice(half)];
function corr(L, fx, fy) { const P = L.map(r => [fx(r), fy(r)]).filter(p => p[0] != null && p[1] != null && isFinite(p[0]) && isFinite(p[1])), n = P.length; if (n < 30) return [null, n]; const mx = mean(P.map(p => p[0])), my = mean(P.map(p => p[1])); let sxy = 0, sxx = 0, syy = 0; for (const [a, b] of P) { sxy += (a - mx) * (b - my); sxx += (a - mx) ** 2; syy += (b - my) ** 2; } return [sxy / Math.sqrt(sxx * syy || 1), n]; }
const show = (name, fx, fy) => { const c = S.map(L => corr(L, fx, fy)), f = x => x[0] == null ? '  -  ' : (x[0] >= 0 ? '+' : '') + x[0].toFixed(2), st = c[0][0] != null && c[1][0] != null && Math.sign(c[0][0]) === Math.sign(c[1][0]) && Math.abs(c[0][0]) > 0.1 && Math.abs(c[1][0]) > 0.1; console.log(name.padEnd(48), 'A', f(c[0]), '(n' + c[0][1] + ') B', f(c[1]), '(n' + c[1][1] + ')', st ? ' <== יציב' : ''); };
console.log('fixtures', rows.length, '(noise ±' + (2 / Math.sqrt(half)).toFixed(2) + ')');
show('נטיית תיקו של הקבוצות -> תיקו פחות הסיכוי שלנו', r => r.drawP, r => r.yD - r.mwD);
show('נטיית מעל 2.5 -> מעל 2.5 בפועל', r => r.o25P, r => r.o25); show('נטיית מעל 2.5 -> שארית שערים', r => r.o25P, r => r.resTot);
show('נטיית שתי כובשות -> שארית שערים', r => r.bttsP, r => r.resTot); show('שונות שערים -> שארית שערים', r => r.sdP, r => r.resTot);
show('מנוחה (בית פחות חוץ, ימים) -> בית ניצח פחות סיכוי', r => r.restD, r => r.yH - r.mwH);
show('חיסורים משמעותיים (חוץ פחות בית) -> בית ניצח פחות סיכוי', r => r.impA - r.impH, r => r.yH - r.mwH);
show('חיסורים משמעותיים סה"כ -> שארית שערים', r => r.impA + r.impH, r => r.resTot);
