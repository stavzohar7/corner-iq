// "מה על הפרק" במפעלים האירופיים (אלופות / אירופית / ועידה): טבלת שלב הליגה מ-365Scores, כמה חסר לכל קבוצה ל-8 הראשונות ול-24 הראשונות, והמשחק הבא שלה (שיקול של רוטציה).
// נשמר ב-data/cache/euro-stakes.json לפי מזהה משחק, כדי ש-report.mjs (הדוח באתר) ו-fb-select.mjs (הבחירה) יקראו אותו גם אחרי עדכון של קובץ היום.
//   node scripts/eurostakes.mjs [DATE...]     (בלי תאריך: מהיום ועד 4 ימים קדימה)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadStories, teamId365 } from './storyprofile.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data', 'cache', 'euro-stakes.json');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const clean = x => String(x || '').replace(/[⁦-⁩]/g, '').trim();
const norm = x => clean(x).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zא-ת0-9]/g, '');
// t8 / t24: בערך כמה נקודות הספיקו בעונות קודמות ל-8 הראשונות (עולות ישר לשמינית) ול-24 הראשונות (פלייאוף). אלה הערכות, לא כלל.
const COMP = { 2: { id: 572, total: 8, t8: 16, t24: 10, he: 'ליגת האלופות' }, 3: { id: 573, total: 8, t8: 15, t24: 10, he: 'הליגה האירופית' }, 848: { id: 7685, total: 6, t8: 11, t24: 7, he: 'ליגת הוועידה' } };
const get = async url => { const r = await fetch(url, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
const BASE = 'https://webws.365scores.com/web';

export function stakeState(row, rows, C) {
  const rem = C.total - row.played, pts = row.pts, max = pts + 3 * rem, others = rows.filter(r => r.id !== row.id);
  const canPass = others.filter(o => o.pts + 3 * (C.total - o.played) >= pts).length, above = others.filter(o => o.pts > max).length;
  const need24 = C.t24 - pts, need8 = C.t8 - pts, left = rem === 1 ? 'משחק אחד' : rem + ' משחקים';
  const head = `מקום ${row.pos} עם ${pts} נקודות, נשארו לה ${left}`;
  let state, text;
  if (above >= 24 || need24 > 3 * rem) { state = 'out'; text = `${head}. כמעט מחוץ להמשך: גם ניצחונות לא צפויים להספיק, ולכן המוטיבציה והרוטציה לא ברורות.`; }
  else if (canPass < 8) { state = 'safe8'; text = `${head}. כבר מובטח לה מקום ב-8 הראשונות: אפשר רוטציה ומשחק רגוע.`; }
  else if (need24 > 0 && need24 >= 3 * rem - 3) { state = 'mustwin'; text = `${head}. חייבת לנצח: כדי להגיע לפלייאוף (בערך ${C.t24} נקודות) חסרות לה ${need24}, וכמעט אין מקום לטעות.`; }
  else if (need24 > 0) { state = 'fight24'; text = `${head}. נלחמת על מקום בפלייאוף (24 הראשונות): חסרות לה בערך ${need24} נקודות.`; }
  else if (need8 <= 0) { state = 'safe8'; text = `${head}. כבר יש לה כמות נקודות שבדרך כלל מספיקה ל-8 הראשונות: אפשר שתנהל את הכוחות.`; }
  else if (need8 <= 1) { state = 'almost8'; text = `${head}. כמעט מובטחת ב-8 הראשונות: נקודה אחת אמורה להספיק, ולכן ייתכן ניהול כוחות.`; }
  else if (need8 <= 3 * rem - 1) { state = 'fight8'; text = `${head}. הפלייאוף כמעט בכיס, והיא נלחמת על 8 הראשונות (עלייה ישירה לשמינית): חסרות לה בערך ${need8} נקודות.`; }
  else { state = 'mid'; text = `${head}. הפלייאוף כמעט בכיס, ו-8 הראשונות כמעט מחוץ להישג יד: פחות לחץ.`; }
  return { state, text, pos: row.pos, pts, played: row.played, rem, max };
}
const HOT = new Set(['mustwin', 'fight24', 'fight8']);

export async function buildEuroStakes(dates, { log = () => {} } = {}) {
  const store = readJson(FILE, {}) || {}, T = (() => { try { return loadStories(); } catch { return null; } })(), tables = {}, nextCache = new Map();
  const table = async lg => { if (tables[lg]) return tables[lg]; const C = COMP[lg];
    const [en, he] = await Promise.all([1, 2].map(l => get(`${BASE}/standings/?appTypeId=5&langId=${l}&competitions=${C.id}&live=false`)));
    const heName = new Map(((he.standings || [])[0]?.rows || []).map(r => [r.competitor.id, r.competitor.name]));
    return (tables[lg] = ((en.standings || [])[0]?.rows || []).map(r => ({ id: r.competitor.id, en: r.competitor.name, he: heName.get(r.competitor.id) || r.competitor.name, pos: r.position, pts: r.points, played: r.gamePlayed }))); };
  const FIXED = { 'פסז': 480, 'פריזסןזרמן': 480 };
  const findRow = (rows, team) => {
    { const fx = FIXED[norm(team.name)]; const r0 = fx && rows.find(r => r.id === fx); if (r0) return r0; }
    const id = T ? teamId365(T, team) : null; let row = id ? rows.find(r => r.id === id) : null; if (row) return row;
    const keys = [norm(team.name), norm(String(team.id || '').split(':').slice(1).join(':'))].filter(k => k.length >= 4);
    for (const k of keys) { row = rows.find(r => norm(r.he) === k || norm(r.en) === k); if (row) return row; }
    for (const k of keys) { const c = rows.filter(r => [norm(r.he), norm(r.en)].some(n => n.length >= 4 && (n.includes(k) || k.includes(n)))); if (c.length === 1) return c[0]; }
    return null; };
  const nextGame = async (teamId, ts) => { if (!nextCache.has(teamId)) { try { nextCache.set(teamId, (await get(`${BASE}/games/fixtures/?appTypeId=5&langId=2&competitors=${teamId}`)).games || []); } catch { nextCache.set(teamId, []); } }
    const g = nextCache.get(teamId).filter(x => Date.parse(x.startTime) / 1000 > ts + 36 * 3600).sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime))[0]; if (!g) return null;
    const home = g.homeCompetitor.id === teamId, opp = home ? g.awayCompetitor : g.homeCompetitor, days = Math.round((Date.parse(g.startTime) / 1000 - ts) / 86400);
    return { opp: opp.name, home, days, comp: g.competitionDisplayName }; };
  let n = 0; const missing = [];
  for (const date of dates) {
    const day = readJson(path.join(ROOT, 'data', 'days', date + '.json')); if (!day) continue;
    for (const f of day.fixtures || []) {
      const C = COMP[f.lg]; if (!C || !f.home || !f.away || f.result) continue;
      try {
        const rows = await table(f.lg), out = { date, comp: C.he, lines: [] };
        for (const [side, team] of [['h', f.home], ['a', f.away]]) {
          const row = findRow(rows, team); if (!row) { missing.push(clean(team.name)); continue; }
          const s = stakeState(row, rows, C), nx = await nextGame(row.id, f.ts); s.next = nx; out[side] = s;
          out.lines.push(`${clean(team.name)}: ${s.text}` + (nx && nx.days <= 6 ? ` המשחק הבא שלה בעוד ${nx.days} ימים: ${nx.home ? 'בבית מול' : 'בחוץ מול'} ${nx.opp} (${nx.comp}).` : ''));
        }
        if (out.h && out.a) { const h = HOT.has(out.h.state), a = HOT.has(out.a.state);
          out.tension = h && a ? 'high' : h || a ? 'mixed' : 'low';
          out.verdict = out.tension === 'high' ? 'משחק קריטי לשתי הקבוצות: צפויה רצינות מלאה משני הצדדים.' : out.tension === 'mixed' ? `המשחק חשוב בעיקר ל${clean((h ? f.home : f.away).name)}: צד אחד לוחץ יותר מהשני.` : 'לאף אחת אין לחץ גדול: רוטציה וקצב נמוך אפשריים, וקשה יותר לסמוך על הכושר הרגיל.';
          out.lines.push(out.verdict); }
        if (out.lines.length) { store[String(f.id)] = out; n++; }
      } catch (e) { log(`מה על הפרק ${f.id}: ${e.message}`); }
    }
  }
  fs.writeFileSync(FILE, JSON.stringify(store));
  log(`מה על הפרק: ${n} משחקים אירופיים` + (missing.length ? ` (לא נמצאו בטבלה: ${[...new Set(missing)].join(', ')})` : ''));
  return n;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const il = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(ms));
  const dates = process.argv.slice(2).length ? process.argv.slice(2) : Array.from({ length: 5 }, (_, i) => il(Date.now() + i * 86400e3));
  buildEuroStakes(dates, { log: console.log }).catch(e => { console.error(e.message); process.exit(1); });
}
