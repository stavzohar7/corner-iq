// בדיקה לאחור של הצפי שלנו מול מה שקרה בפועל, בכל המשחקים שנגמרו: איפה הצפי טעה (ליגה, קבוצה, סוג משחק, סוג הימור) ומה מזה יציב.
//   node scripts/postmortem.mjs [מתאריך] [עד תאריך]     (ברירת מחדל: כל הימים שיש להם צפי ותוצאה; הדוח המפורט על 10 הימים האחרונים)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const clean = x => String(x || '').replace(/[⁦-⁩]/g, '').trim();
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN, f2 = x => Number.isFinite(x) ? (x >= 0 ? '+' : '') + x.toFixed(2) : 'n/a';
export function loadGames(root = ROOT) {
  const dir = path.join(root, 'data', 'days'), out = [];
  for (const fn of fs.readdirSync(dir).filter(x => /^\d{4}-\d\d-\d\d\.json$/.test(x)).sort()) {
    const D = readJson(path.join(dir, fn), { fixtures: [] });
    for (const f of D.fixtures || []) { if (!f.result || !f.result.g || f.result.g[0] == null || !f.exp || !f.exp.g || f.exp.g.h == null) continue;
      const st = f.result.stats || {}, E = f.exp, mw = f.character && f.character.mw;
      out.push({ date: fn.slice(0, 10), id: f.id, lg: f.lg, home: clean(f.home.name), away: clean(f.away.name), hid: f.home.id, aid: f.away.id, label: f.character && f.character.label, mw, probs: f.probs || {},
        g: f.result.g, c: st.c || [f.result.h, f.result.a], sh: st.sh, sot: st.sot, E }); }
  }
  return out;
}
const STAT = { g: 'שערים', c: 'קרנות', sh: 'בעיטות', sot: 'בעיטות למסגרת' };
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const all = loadGames(), dates = [...new Set(all.map(x => x.date))].sort(), last10 = dates.slice(-11, -1), G = all.filter(x => last10.includes(x.date));
  console.log('games with expectation+result:', all.length, 'days', dates[0], '..', dates.at(-1), '| last-10-days report on', G.length, 'games');
  for (const [nm, L] of [['ALL', all], ['LAST10', G]]) {
    console.log('\n== ' + nm + ': mean error (actual - expected), home/away/total, and error vs league-average baseline');
    for (const st of ['g', 'c', 'sh', 'sot']) { const R = L.filter(x => x[st] && x[st][0] != null && x.E[st] && x.E[st].h != null); if (!R.length) continue;
      const eh = R.map(x => x[st][0] - x.E[st].h), ea = R.map(x => x[st][1] - x.E[st].a), et = R.map((x, i) => eh[i] + ea[i]);
      const base = R.filter(x => x.E[st].lg).map(x => (x[st][0] + x[st][1]) - x.E[st].lg.total), mine = R.filter(x => x.E[st].lg).map(x => (x[st][0] + x[st][1]) - x.E[st].total);
      console.log(' ', STAT[st].padEnd(14), 'n', R.length, 'home', f2(mean(eh)), 'away', f2(mean(ea)), 'total', f2(mean(et)), '| MAE ours', mean(mine.map(Math.abs)).toFixed(2), 'vs league-avg', mean(base.map(Math.abs)).toFixed(2)); }
  }
}

// ---- ניתוח מפורט (שלב 2) ----
export function analyse(all, last10dates) {
  const R = {}, G10 = all.filter(x => last10dates.includes(x.date));
  // 1. מנצחת: כיול ההסתברויות מול מה שקרה
  const W = all.filter(x => x.mw && x.mw.h != null), res = x => x.g[0] > x.g[1] ? 'h' : x.g[0] < x.g[1] ? 'a' : 'd';
  const rate = { h: mean(W.map(x => res(x) === 'h' ? 1 : 0)), d: mean(W.map(x => res(x) === 'd' ? 1 : 0)), a: mean(W.map(x => res(x) === 'a' ? 1 : 0)) };
  const brier = (L, fn) => mean(L.map(x => ['h', 'd', 'a'].reduce((s, k) => s + (fn(x)[k] - (res(x) === k ? 1 : 0)) ** 2, 0)));
  R.winner = { n: W.length, rate, brierOurs: brier(W, x => x.mw), brierNaive: brier(W, () => rate) };
  R.favBins = [[0.34, 0.45], [0.45, 0.55], [0.55, 0.65], [0.65, 1]].map(([a, b]) => { const L = W.filter(x => { const m = Math.max(x.mw.h, x.mw.a); return m >= a && m < b; }); return { bin: a + '-' + b, n: L.length, predFav: mean(L.map(x => Math.max(x.mw.h, x.mw.a))), actualFav: mean(L.map(x => res(x) === (x.mw.h >= x.mw.a ? 'h' : 'a') ? 1 : 0)), predDraw: mean(L.map(x => x.mw.d)), actualDraw: mean(L.map(x => res(x) === 'd' ? 1 : 0)) }; });
  // 2. מעל/מתחת
  const tot = x => x.g[0] + x.g[1], P = all.filter(x => x.probs && x.probs.o25 != null);
  R.o25 = [[0, 0.45], [0.45, 0.55], [0.55, 0.65], [0.65, 1]].map(([a, b]) => { const L = P.filter(x => x.probs.o25 >= a && x.probs.o25 < b); return { bin: a + '-' + b, n: L.length, pred: mean(L.map(x => x.probs.o25)), actual: mean(L.map(x => tot(x) > 2.5 ? 1 : 0)) }; });
  R.btts = [[0, 0.5], [0.5, 0.62], [0.62, 1]].map(([a, b]) => { const L = P.filter(x => x.probs.btts >= a && x.probs.btts < b); return { bin: a + '-' + b, n: L.length, pred: mean(L.map(x => x.probs.btts)), actual: mean(L.map(x => x.g[0] > 0 && x.g[1] > 0 ? 1 : 0)) }; });
  // 3. לפי ליגה
  const byLg = new Map(); for (const x of all) (byLg.get(x.lg) || byLg.set(x.lg, []).get(x.lg)).push(x);
  R.lg = [...byLg.entries()].filter(([, L]) => L.length >= 12).map(([lg, L]) => ({ lg, n: L.length, g: mean(L.map(x => tot(x) - x.E.g.total)), c: mean(L.filter(x => x.c[0] != null && x.E.c).map(x => x.c[0] + x.c[1] - x.E.c.total)), sh: mean(L.filter(x => x.sh && x.sh[0] != null && x.E.sh).map(x => x.sh[0] + x.sh[1] - x.E.sh.total)) }));
  // 4. לפי סוג משחק (התווית שנתנו לו)
  const byLab = new Map(); for (const x of all) if (x.label) (byLab.get(x.label) || byLab.set(x.label, []).get(x.label)).push(x);
  R.label = [...byLab.entries()].filter(([, L]) => L.length >= 15).map(([label, L]) => ({ label, n: L.length, expG: mean(L.map(x => x.E.g.total)), actG: mean(L.map(tot)), expC: mean(L.filter(x => x.E.c).map(x => x.E.c.total)), actC: mean(L.filter(x => x.c[0] != null).map(x => x.c[0] + x.c[1])) }));
  return R;
}
// 5. קבוצות: האם הטעות של קבוצה בחצי הראשון של התקופה חוזרת בחצי השני? (אם לא, תיקון לפי קבוצה הוא רעש)
export function teamPersistence(all, st = 'g') {
  const dates = [...new Set(all.map(x => x.date))].sort(), mid = dates[Math.floor(dates.length / 2)], by = new Map();
  const add = (k, d, r) => { if (!by.has(k)) by.set(k, { a: [], b: [] }); by.get(k)[d < mid ? 'a' : 'b'].push(r); };
  for (const x of all) { const v = x[st]; if (!v || v[0] == null || !x.E[st] || x.E[st].h == null) continue;
    add(x.hid + '|for', x.date, v[0] - x.E[st].h); add(x.aid + '|for', x.date, v[1] - x.E[st].a); add(x.hid + '|ag', x.date, v[1] - x.E[st].a); add(x.aid + '|ag', x.date, v[0] - x.E[st].h); }
  const pairs = [...by.entries()].filter(([, v]) => v.a.length >= 3 && v.b.length >= 3).map(([k, v]) => [k, mean(v.a), mean(v.b)]);
  const ma = mean(pairs.map(p => p[1])), mb = mean(pairs.map(p => p[2])); let sxy = 0, sxx = 0, syy = 0; for (const [, a, b] of pairs) { sxy += (a - ma) * (b - mb); sxx += (a - ma) ** 2; syy += (b - mb) ** 2; }
  const corr = sxy / Math.sqrt(sxx * syy), n = pairs.length; return { mid, teams: n, corr, se: 1 / Math.sqrt(n - 1) };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const all = loadGames(), dates = [...new Set(all.map(x => x.date))].sort(), R = analyse(all, dates.slice(-11, -1)), p = x => (100 * x).toFixed(0) + '%';
  console.log('\n== winner: n', R.winner.n, 'actual rates h/d/a', ['h', 'd', 'a'].map(k => p(R.winner.rate[k])).join('/'), '| Brier ours', R.winner.brierOurs.toFixed(3), 'vs always-base-rate', R.winner.brierNaive.toFixed(3));
  for (const b of R.favBins) console.log('  favourite prob', b.bin, 'n', b.n, 'predicted fav win', p(b.predFav), 'actual', p(b.actualFav), '| predicted draw', p(b.predDraw), 'actual', p(b.actualDraw));
  console.log('\n== over 2.5 goals'); for (const b of R.o25) console.log('  predicted', b.bin, 'n', b.n, 'avg pred', p(b.pred), 'actual', p(b.actual));
  console.log('== both teams score'); for (const b of R.btts) console.log('  predicted', b.bin, 'n', b.n, 'avg pred', p(b.pred), 'actual', p(b.actual));
  console.log('\n== by league (actual - expected, totals)'); for (const l of R.lg.sort((a, b) => b.n - a.n)) console.log('  lg', String(l.lg).padEnd(5), 'n', String(l.n).padStart(3), 'goals', f2(l.g), 'corners', f2(l.c), 'shots', f2(l.sh));
  console.log('\n== by game label'); for (const l of R.label.sort((a, b) => b.n - a.n)) console.log('  ', l.label.padEnd(16), 'n', String(l.n).padStart(3), 'goals exp', l.expG.toFixed(2), 'act', l.actG.toFixed(2), '| corners exp', l.expC.toFixed(1), 'act', l.actC.toFixed(1));
  console.log('\n== do a team\'s errors repeat? (correlation first half vs second half, teams with 3+ games in each; chance level +-' + '2*se)');
  for (const st of ['g', 'c', 'sh']) { const t = teamPersistence(all, st); console.log('  ', STAT[st].padEnd(14), 'teams', t.teams, 'corr', t.corr.toFixed(2), 'noise band +-' + (2 * t.se).toFixed(2), '(split at', t.mid + ')'); }
}
