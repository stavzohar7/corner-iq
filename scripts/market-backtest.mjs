// בדיקה לאחור על כל השוקים שקראנו מ-fivebet (לא רק על מה שהמלצנו): לכל הימור שהופיע באתר, האם עבר, ומה היה מרוויח או מפסיד בשקל אחד.
// מראה איפה המחיר של fivebet טוב יותר או גרוע יותר מהמציאות, ומה הבחירה שלנו מוסיפה (אם בכלל) מעל בחירה אקראית באותו יחס.
//   node scripts/market-backtest.mjs        (קורא data/fbodds ו-data/days, כותב data/knowledge/market-edge.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

export function grade(key, R) {
  const [stat, group, side, ln] = String(key).split('|'), line = ln === '' || ln == null ? null : Number(ln);
  const v = stat === 'g' ? R.g : R.stats && R.stats[stat]; if (!v || v[0] == null || v[1] == null) return null;
  const h = v[0], a = v[1], cmp = (x, over) => x === line ? 'p' : ((over ? x > line : x < line) ? 'w' : 'l'), tf = b => b ? 'w' : 'l';
  if (group === 'total') return cmp(h + a, side === 'over');
  if (group === 'home') return cmp(h, side === 'over');
  if (group === 'away') return cmp(a, side === 'over');
  if (group === 'ah') { const d = (side === 'home' ? h - a : a - h) + line; return d === 0 ? 'p' : tf(d > 0); }
  if (group === 'dc') return tf(side === '1x' ? h >= a : side === 'x2' ? h <= a : h !== a);
  if (group === '1x2') { if (h === a) return side === 'draw' ? 'w' : (stat === 'g' ? 'l' : 'p'); return tf((h > a) === (side === 'home')); }
  if (group === 'btts') return tf((h > 0 && a > 0) === (side === 'yes'));
  if (group === 'combo') { const [rs, ou] = side.split('_'), d = h - a, t = h + a, ok = rs === '1x' ? d >= 0 : rs === 'x2' ? d <= 0 : rs === '12' ? d !== 0 : rs === 'home' ? d > 0 : rs === 'away' ? d < 0 : d === 0; return tf(ok && (ou === 'over' ? t > line : t < line)); }
  return null;
}
export const kindOf = k => k.split('|').slice(0, 3).join('|');
export const bandOf = o => o < 1.25 ? '<1.25' : o < 1.4 ? '1.25-1.40' : o < 1.55 ? '1.40-1.55' : o < 1.8 ? '1.55-1.80' : o < 2.5 ? '1.80-2.50' : '2.50+';

export function loadOutcomes(root = ROOT) {
  const rows = [], dir = path.join(root, 'data', 'fbodds');
  for (const f of fs.readdirSync(dir).filter(x => /^\d{4}-\d\d-\d\d\.json$/.test(x))) {
    const date = f.slice(0, 10), od = readJson(path.join(dir, f), {}).odds || {}, day = readJson(path.join(root, 'data', 'days', f), { fixtures: [] });
    const fx = new Map(day.fixtures.map(x => [String(x.id), x]));
    for (const [id, markets] of Object.entries(od)) { const g = fx.get(id); if (!g || !g.result || !g.result.g) continue;
      for (const [key, odds] of Object.entries(markets)) { if (!(odds >= 1.15 && odds <= 4)) continue; const r = grade(key, g.result); if (!r) continue; rows.push({ date, id, lg: g.lg, key, kind: kindOf(key), odds, r }); } }
  }
  return rows;
}
export const roi = L => L.length ? L.reduce((t, x) => t + (x.r === 'w' ? x.odds - 1 : x.r === 'l' ? -1 : 0), 0) / L.length : 0;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const rows = loadOutcomes(), dates = [...new Set(rows.map(x => x.date))].sort(), mid = dates[Math.floor(dates.length / 2)];
  const A = rows.filter(x => x.date < mid), B = rows.filter(x => x.date >= mid), games = L => new Set(L.map(x => x.date + x.id)).size, pct = x => (x >= 0 ? '+' : '') + (100 * x).toFixed(1) + '%';
  console.log('markets graded:', rows.length, 'games:', games(rows), '| first half', dates[0], '..', mid, '(' + games(A) + ' games) | second half (' + games(B) + ' games)');
  console.log('betting everything: ROI', pct(roi(rows)), '| A', pct(roi(A)), 'B', pct(roi(B)));
  const table = (title, fn, minN, minG) => { const g = new Map(); for (const x of rows) { const k = fn(x); if (!g.has(k)) g.set(k, []); g.get(k).push(x); }
    const out = [...g.entries()].map(([k, L]) => { const a = L.filter(x => x.date < mid), b = L.filter(x => x.date >= mid); return { k, n: L.length, g: games(L), roi: roi(L), ra: roi(a), rb: roi(b), na: a.length, nb: b.length }; }).filter(x => x.n >= minN && x.g >= minG).sort((x, y) => y.roi - x.roi);
    console.log('\n' + title); for (const x of out) console.log(' ', String(x.k).padEnd(30), 'bets', String(x.n).padStart(5), 'games', String(x.g).padStart(3), 'ROI', pct(x.roi).padStart(7), '| A', pct(x.ra).padStart(7), 'B', pct(x.rb).padStart(7)); return out; };
  table('by odds band', x => bandOf(x.odds), 100, 20);
  const kinds = table('by market kind', x => x.kind, 150, 40);
  table('by league', x => x.lg, 300, 12);
  // מה הבחירה שלנו מוסיפה: ההימורים שבטפסים מול כל השוק באותו תחום יחס
  const slips = readJson(path.join(ROOT, 'data', 'slips.json'), { days: [] }), picked = new Map();
  for (const d of slips.days) { const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o.legs)) { o.legs.forEach(l => { if (l.sport === 'f') picked.set(d.date + '|' + l.id + '|' + l.key, 1); }); return; } Object.values(o).forEach(walk); }; walk(d.k || {}); }
  const P = rows.filter(x => picked.has(x.date + '|' + x.id + '|' + x.key));
  const base = new Map(); for (const x of rows) { const k = bandOf(x.odds); if (!base.has(k)) base.set(k, []); base.get(k).push(x); }
  const expRoi = P.reduce((t, x) => t + roi(base.get(bandOf(x.odds))), 0) / Math.max(1, P.length);
  console.log('\nOUR picks:', P.length, 'bets, ROI', pct(roi(P)), '| random bets at the same odds:', pct(expRoi), '| A', pct(roi(P.filter(x => x.date < mid))), 'B', pct(roi(P.filter(x => x.date >= mid))));
  // סוגים שטובים או גרועים בשתי המחציות (לא מקרה של יום אחד)
  const good = kinds.filter(x => x.ra > -0.02 && x.rb > -0.02), bad = kinds.filter(x => x.ra < -0.08 && x.rb < -0.08);
  console.log('\nconsistently NOT losing in both halves:', good.map(x => x.k + ' ' + pct(x.roi)).join(', ') || 'none');
  console.log('consistently losing in both halves:', bad.map(x => x.k + ' ' + pct(x.roi)).join(', ') || 'none');
  fs.writeFileSync(path.join(ROOT, 'data', 'knowledge', 'market-edge.json'), JSON.stringify({ updated: new Date().toISOString(), mid, games: games(rows), all: roi(rows), kinds: Object.fromEntries(kinds.map(x => [x.k, { n: x.n, g: x.g, roi: +x.roi.toFixed(4), a: +x.ra.toFixed(4), b: +x.rb.toFixed(4) }])) }, null, 1));
}
