// פרופיל כל ליגה מהמשחקים שנגמרו ב-matches.json: ממוצעים, חלוקת תוצאות, קרנות/בעיטות, ויציבות בין שני חצאי התקופה.
// פלט: data/knowledge/league-profiles.md + league-profiles.json. תיאורי בלבד: לא מתקנים בהם את המודל (ראו postmortem-2026-12-06.md).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { LEAGUES } from './config.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const M = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cache/matches.json'), 'utf8')).matches;
const all = (Array.isArray(M) ? M : Object.values(M)).filter(m => m.g && m.g[0] != null && m.g[1] != null);
const names = Object.fromEntries(LEAGUES.map(l => [l.id, l.he]));
const by = {}; for (const m of all) (by[m.lg] = by[m.lg] || []).push(m);
const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const pct = (a, f) => a.length ? a.filter(f).length / a.length : null;
const f1 = x => x == null ? '-' : x.toFixed(2), p0 = x => x == null ? '-' : Math.round(x * 100) + '%';
function prof(a) {
  const st = a.filter(m => m.s && m.s.h && m.s.a && m.s.h.c != null && m.s.a.c != null);
  const sh = a.filter(m => m.s && m.s.h && m.s.a && m.s.h.sh != null && m.s.a.sh != null);
  const tot = m => m.g[0] + m.g[1];
  const ht = a.filter(m => m.ht && m.ht[0] != null);
  return { n: a.length, goals: avg(a.map(tot)), home: avg(a.map(m => m.g[0])), away: avg(a.map(m => m.g[1])),
    hw: pct(a, m => m.g[0] > m.g[1]), dr: pct(a, m => m.g[0] === m.g[1]), aw: pct(a, m => m.g[0] < m.g[1]),
    btts: pct(a, m => m.g[0] > 0 && m.g[1] > 0), o25: pct(a, m => tot(m) >= 3), u25: pct(a, m => tot(m) <= 2), o35: pct(a, m => tot(m) >= 4), zero: pct(a, m => tot(m) === 0),
    nC: st.length, corners: avg(st.map(m => m.s.h.c + m.s.a.c)), cH: avg(st.map(m => m.s.h.c)), cA: avg(st.map(m => m.s.a.c)),
    c95: pct(st, m => m.s.h.c + m.s.a.c >= 10), nS: sh.length, shots: avg(sh.map(m => m.s.h.sh + m.s.a.sh)), sot: avg(sh.filter(m => m.s.h.sot != null && m.s.a.sot != null).map(m => m.s.h.sot + m.s.a.sot)),
    fhShare: ht.length ? avg(ht.map(m => (m.ht[0] + m.ht[1]) / Math.max(1, tot(m)))) : null };
}
const rows = []; const lines = [];
for (const [lg, a] of Object.entries(by).sort((x, y) => y[1].length - x[1].length)) {
  if (a.length < 25) continue; a.sort((x, y) => x.ts - y.ts); const h = a.length >> 1, p = prof(a), p1 = prof(a.slice(0, h)), p2 = prof(a.slice(h));
  const stab = (k, tol) => p1[k] != null && p2[k] != null && Math.abs(p1[k] - p2[k]) <= tol ? 'יציב' : 'לא יציב';
  const name = names[lg] || ('ליגה ' + lg); rows.push({ lg: +lg, name, ...p, stab: { goals: stab('goals', 0.3), corners: stab('corners', 1.0) } });
  lines.push(`## ${name} (${lg}) · ${p.n} משחקים\n- שערים: ${f1(p.goals)} למשחק (בית ${f1(p.home)}, חוץ ${f1(p.away)}); ${stab('goals', 0.3)} בין החצאים (${f1(p1.goals)} / ${f1(p2.goals)}).\n- תוצאה: בית ${p0(p.hw)}, תיקו ${p0(p.dr)}, חוץ ${p0(p.aw)}; שתי הקבוצות כובשות ${p0(p.btts)}; 3 שערים ומעלה ${p0(p.o25)}; 4 ומעלה ${p0(p.o35)}; 0-0 ${p0(p.zero)}.\n- קרנות (${p.nC} משחקים עם נתונים): ${f1(p.corners)} למשחק (בית ${f1(p.cH)}, חוץ ${f1(p.cA)}); 10 ומעלה ${p0(p.c95)}; ${stab('corners', 1.0)} (${f1(p1.corners)} / ${f1(p2.corners)}).\n- בעיטות: ${f1(p.shots)} למשחק, למסגרת ${f1(p.sot)}; חלק המחצית הראשונה בשערים ${p0(p.fhShare)}.\n`);
}
fs.writeFileSync(path.join(ROOT, 'data/knowledge/league-profiles.md'), '# פרופילי ליגות מהמשחקים שנגמרו\n\nנוצר ב-`node scripts/league-profiles.mjs`. תיאורי: לא מתקנים בו את המודל (ראו postmortem-2026-12-06.md).\n\n' + lines.join('\n'));
fs.writeFileSync(path.join(ROOT, 'data/knowledge/league-profiles.json'), JSON.stringify({ updated: new Date().toISOString(), leagues: rows }, null, 1));
console.log(rows.length, 'ליגות');
for (const r of rows) console.log(r.name.padEnd(22), r.n, 'goals', f1(r.goals), 'hw', p0(r.hw), 'dr', p0(r.dr), 'btts', p0(r.btts), 'c', f1(r.corners), 'sh', f1(r.shots));
