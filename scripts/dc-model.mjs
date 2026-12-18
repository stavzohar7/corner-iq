// מודל עוצמות קבוצה (Maher/Dixon-Coles פשוט): התקפה והגנה לכל קבוצה + יתרון בית, שקלול זמן (דעיכה), כיווץ לממוצע. מתאים על כל משחקי matches.json לפני תאריך נתון.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export function loadAll() {
  const M = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cache/matches.json'), 'utf8')), names = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/names-he.json'), 'utf8')), fd = names.fd || {};
  const canon = id => { const k = String(id); return fd[k] != null ? String(fd[k]) : k; };
  const games = Object.values(M.matches).filter(m => m.g && m.g[0] != null && m.g[1] != null && m.ts).map(m => ({ ts: m.ts, lg: m.lg, h: canon(m.h), a: canon(m.a), gh: m.g[0], ga: m.g[1] })).sort((x, y) => x.ts - y.ts);
  return { games, canon };
}
// opts: tau (חצי-חיים בימים), k (חוזק כיווץ), iters
export function fit(games, asOfTs, { tau = 120, k = 6, iters = 40 } = {}) {
  const G = games.filter(g => g.ts < asOfTs), w = G.map(g => Math.pow(0.5, (asOfTs - g.ts) / 86400 / tau));
  const teams = new Map(); const idx = id => { if (!teams.has(id)) teams.set(id, teams.size); return teams.get(id); };
  const H = G.map(g => idx(g.h)), A = G.map(g => idx(g.a)), n = teams.size, att = new Float64Array(n).fill(1), def = new Float64Array(n).fill(1);
  let W = 0, SH = 0, SA = 0; G.forEach((g, i) => { W += w[i]; SH += w[i] * g.gh; SA += w[i] * g.ga; }); const mh = SH / W, ma = SA / W; let ha = mh / ma;   // ממוצע שערים לבית ולחוץ
  const base = Math.sqrt(mh * ma);
  for (let it = 0; it < iters; it++) {
    const num = new Float64Array(n), den = new Float64Array(n), numD = new Float64Array(n), denD = new Float64Array(n);
    G.forEach((g, i) => { const h = H[i], a = A[i], x = w[i];
      // שערי הבית = base*sqrt(ha)*att[h]*def[a]; שערי החוץ = base/sqrt(ha)*att[a]*def[h]
      num[h] += x * g.gh; den[h] += x * base * Math.sqrt(ha) * def[a]; num[a] += x * g.ga; den[a] += x * base / Math.sqrt(ha) * def[h];
      numD[a] += x * g.gh; denD[a] += x * base * Math.sqrt(ha) * att[h]; numD[h] += x * g.ga; denD[h] += x * base / Math.sqrt(ha) * att[a]; });
    for (let t = 0; t < n; t++) { att[t] = (num[t] + k * 1) / (den[t] + k * 1); def[t] = (numD[t] + k * 1) / (denD[t] + k * 1); }
    let s = 0, c = 0; for (let t = 0; t < n; t++) { s += att[t]; c++; } const ms = s / c; for (let t = 0; t < n; t++) att[t] /= ms;
    let sh = 0, ch = 0; G.forEach((g, i) => { const e = base * Math.sqrt(ha) * att[H[i]] * def[A[i]]; sh += w[i] * g.gh; ch += w[i] * e; }); ha *= Math.pow(sh / ch, 0.5);
  }
  return { teams, att, def, base, ha, mh, ma };
}
export function predict(model, h, a, { rho = 0 } = {}) {
  const th = model.teams.get(h), ta = model.teams.get(a);
  const lh = model.base * Math.sqrt(model.ha) * (th != null ? model.att[th] : 1) * (ta != null ? model.def[ta] : 1), la = model.base / Math.sqrt(model.ha) * (ta != null ? model.att[ta] : 1) * (th != null ? model.def[th] : 1);
  const P = (m, N = 12) => { const p = []; let v = Math.exp(-m); p.push(v); for (let i = 1; i < N; i++) { v = v * m / i; p.push(v); } return p; }, ph = P(lh), pa = P(la);
  let H = 0, D = 0, Aw = 0, o25 = 0, bt = 0;
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) { let p = ph[i] * pa[j]; if (rho) { if (i === 0 && j === 0) p *= 1 - lh * la * rho; else if (i === 0 && j === 1) p *= 1 + lh * rho; else if (i === 1 && j === 0) p *= 1 + la * rho; else if (i === 1 && j === 1) p *= 1 - rho; }
    if (i > j) H += p; else if (i === j) D += p; else Aw += p; if (i + j >= 3) o25 += p; if (i > 0 && j > 0) bt += p; }
  const s = H + D + Aw; return { lh, la, h: H / s, d: D / s, a: Aw / s, o25: o25 / s, btts: bt / s, known: th != null && ta != null };
}
