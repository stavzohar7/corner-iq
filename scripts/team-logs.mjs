// יומן העונה של כל קבוצה במאגר: כל משחק שנגמרה (תאריך, בית/חוץ, יריבה, תוצאה, קרנות, בעיטות, למסגרת) + שורת סיכום. קריא וניתן לחיפוש.
// פלט: data/knowledge/team-logs.md ו-team-logs.json.   node scripts/team-logs.mjs
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import { LEAGUES } from './config.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), M = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/cache/matches.json'), 'utf8'));
const he = {}; try { Object.assign(he, JSON.parse(fs.readFileSync(path.join(ROOT, 'data/names-he.json'), 'utf8'))); } catch {}
const lgName = Object.fromEntries(LEAGUES.map(l => [l.id, l.he])), nm = id => { const t = M.teams[id] || M.teams[String(id)]; const n = t && t.n; return (n && (he[n] || (he.teams && he.teams[n]))) || n || ('#' + id); };
const all = (Array.isArray(M.matches) ? M.matches : Object.values(M.matches)).filter(m => m.g && m.g[0] != null).sort((a, b) => a.ts - b.ts);
const logs = new Map(); const add = (id, e) => { if (!logs.has(id)) logs.set(id, []); logs.get(id).push(e); };
const d = ts => new Date(ts * 1000).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit' });
for (const m of all) { const s = m.s || {}; for (const [side, me, op, oid] of [['H', 0, 1, m.a], ['A', 1, 0, m.h]]) { const x = side === 'H' ? s.h : s.a, y = side === 'H' ? s.a : s.h, id = side === 'H' ? m.h : m.a;
  add(id, { ts: m.ts, lg: m.lg, v: side, opp: oid, gf: m.g[me], ga: m.g[op], c: x && x.c != null ? [x.c, y && y.c] : null, sh: x && x.sh != null ? [x.sh, y && y.sh] : null, sot: x && x.sot != null ? [x.sot, y && y.sot] : null }); } }
const avg = (a, f) => { const v = a.map(f).filter(x => x != null); return v.length ? (v.reduce((p, q) => p + q, 0) / v.length).toFixed(1) : '-'; };
const teams = [...logs].filter(([, L]) => L.length >= 3).sort((a, b) => nm(a[0]).localeCompare(nm(b[0]), 'he'));
let out = '# יומן משחקי העונה של כל קבוצה\n\n' + teams.length + ' קבוצות, ' + all.length + ' משחקים שנגמרו. בכל שורה: תאריך, בית/חוץ, יריבה, תוצאה (שלנו קודם), קרנות (שלנו:יריבה), בעיטות, בעיטות למסגרת.\n';
for (const [id, L] of teams) { const w = L.filter(x => x.gf > x.ga).length, dr = L.filter(x => x.gf === x.ga).length, l = L.length - w - dr, lgs = [...new Set(L.map(x => lgName[x.lg] || ('ליגה ' + x.lg)))].join(', ');
  out += `\n## ${nm(id)} · ${lgs}\n${L.length} משחקים: ${w} ניצחונות, ${dr} תיקו, ${l} הפסדים. בממוצע למשחק: כובשת ${avg(L, x => x.gf)}, סופגת ${avg(L, x => x.ga)}; קרנות ${avg(L, x => x.c && x.c[0])} לטובתה מול ${avg(L, x => x.c && x.c[1])}; בעיטות ${avg(L, x => x.sh && x.sh[0])} מול ${avg(L, x => x.sh && x.sh[1])}.\n`;
  for (const x of L) out += `- ${d(x.ts)} ${x.v === 'H' ? 'בית' : 'חוץ'} ${nm(x.opp)} ${x.gf}:${x.ga} ${x.gf > x.ga ? '✔' : x.gf < x.ga ? '✘' : '='}${x.c ? ` · קרנות ${x.c[0]}:${x.c[1] ?? '?'}` : ''}${x.sh ? ` · בעיטות ${x.sh[0]}:${x.sh[1] ?? '?'}` : ''}${x.sot ? ` · למסגרת ${x.sot[0]}:${x.sot[1] ?? '?'}` : ''}\n`; }
fs.writeFileSync(path.join(ROOT, 'data/knowledge/team-logs.md'), out); console.log(teams.length, 'קבוצות', (out.length / 1e6).toFixed(1) + 'MB');
