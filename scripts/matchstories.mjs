// "לראות את כל המשחקים": לכל משחק שנגמר (מהמאגר data/cache/s365.json) מביא מ-365Scores את מה שקרה בו בפועל: כל שער (דקה, מי כבש, סוג: פנדל, קרן, מתפרצת, בעיטה חופשית),
// כרטיסים, חילופים, קורות (עץ), הרכב (מערך) ושופט. נשמר בצורה דחוסה ב-data/cache/stories.json, וממנו נבנה פרופיל "איך הקבוצה משחקת בכל פעם" (storyprofile.mjs).
//   node scripts/matchstories.mjs [מקסימום משחקים בריצה, ברירת מחדל 400]     (מתקדם בהדרגה: כל ריצה משלימה משחקים שחסרים)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { http, pool } from './source-365.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data', 'cache', 'stories.json');
const BASE = 'https://webws.365scores.com/web', Q = 'appTypeId=5&langId=1&timezoneName=Asia/Jerusalem&userCountryId=6';
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

// קוד קצר לכל סוג אירוע: G שער, P פנדל, O שער עצמי, Y צהוב, R אדום, S חילוף, W קורה, M פנדל שהוחמץ
const kindOf = e => { const n = String(e.eventType && e.eventType.name || '').toLowerCase(), sn = String(e.eventType && e.eventType.subTypeName || '').toLowerCase();
  if (n.includes('goal') && !n.includes('disallow')) return sn.includes('penalty') ? 'P' : sn.includes('own') ? 'O' : 'G';
  if (n.includes('yellow') && n.includes('red')) return 'R'; if (n.includes('second yellow')) return 'R'; if (n.includes('red')) return 'R'; if (n.includes('yellow')) return 'Y';
  if (n.includes('substitution')) return 'S'; if (n.includes('woodwork')) return 'W'; if (n.includes('penalty') && (n.includes('miss') || n.includes('saved'))) return 'M'; return null; };
const SUB = { 72: 'מתפרצת', 73: 'כדור נייח', 74: 'מקרן', 75: 'בעיטה חופשית', 79: 'בישול', 80: 'זריקת אאוט' };

export function compress(G, brief) {
  const names = new Map((G.members || []).map(m => [m.id, m.name])), hid = G.homeCompetitor.id, ev = [];
  for (const e of G.events || []) { const k = kindOf(e); if (!k) continue; const side = e.competitorId === hid ? 0 : 1, sub = e.eventType && e.eventType.subTypeId > 1 ? e.eventType.subTypeId : 0;   // 1 = שער שדה רגיל
    ev.push([e.gameTime, e.addedTime || 0, side, k, sub, (k === 'G' || k === 'P' || k === 'O' || k === 'R') ? (names.get(e.playerId) || '') : '']); }
  ev.sort((x, y) => (x[0] + x[1] / 100) - (y[0] + y[1] / 100));
  return { id: G.id, ts: Math.floor(new Date(G.startTime).getTime() / 1000), comp: G.competitionId, h: hid, a: G.awayCompetitor.id, g: [G.homeCompetitor.score, G.awayCompetitor.score], fm: [G.homeCompetitor.lineups && G.homeCompetitor.lineups.formation || '', G.awayCompetitor.lineups && G.awayCompetitor.lineups.formation || ''], ref: G.officials && G.officials[0] ? G.officials[0].name : '', att: G.venue && G.venue.attendance || null, ev, ...(brief || {}) };
}

export async function fetchStories({ limit = 400, log = console.log } = {}) {
  const s365 = readJson(path.join(ROOT, 'data', 'cache', 's365.json'), { games: {} }), db = readJson(FILE, { v: 1, games: {} });
  const todo = Object.values(s365.games).filter(g => g.sg === 4 && g.g && g.g[0] >= 0 && g.g[1] >= 0 && !db.games[g.id]).sort((a, b) => b.ts - a.ts).slice(0, limit);   // מהחדש לישן
  let n = 0, fail = 0; const save = () => fs.writeFileSync(FILE, JSON.stringify(db));
  await pool(todo, async g => { const j = await http(`${BASE}/game/?${Q}&gameId=${g.id}&topBookmaker=14`); if (!j || !j.game) { fail++; return; } db.games[g.id] = compress(j.game); n++; if (n % 100 === 0) { save(); log('סיפורי משחק: ' + n + ' / ' + todo.length); } }, 3);
  save(); log(`סיפורי משחק: נוספו ${n}, נכשלו ${fail}, סה"כ במאגר ${Object.keys(db.games).length}`); return n;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await fetchStories({ limit: Number(process.argv[2] || 400) });
