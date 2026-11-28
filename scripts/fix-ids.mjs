// מתקן מזהי משחקים שהשתנו: קובץ היום נבנה מחדש לפעמים עם מזהה אחר לאותו משחק (מספר של 365Scores לעומת מזהה מסוג "I1|28/11/2026|Inter").
// אז הטפסים, יחסי fivebet וחוות הדעת, שנשמרו עם המזהה הישן, לא מתחברים למשחק: הם לא מופיעים בלייב ולא נבדקים אחרי המשחק.
// הסקריפט מוצא לכל מזהה יתום את המשחק לפי מזהה 365 (inputs-DATE.json) או לפי שם המשחק, וכותב את המזהה הנוכחי. רץ בכל פרסום (publish-git.mjs).
//   node scripts/fix-ids.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const clean = x => String(x || '').replace(/[⁦-⁩]/g, '').trim();
const ilToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());

export function fixIds({ root = ROOT, log = () => {} } = {}) {
  const slipsFile = path.join(root, 'data', 'slips.json'), slips = readJson(slipsFile, { days: [] });
  let fixed = 0, slipsChanged = false;
  for (const sd of slips.days) {
    if (!sd.date || sd.date < ilToday.slice(0, 8) + '01') continue;   // רק החודש הנוכחי
    const day = readJson(path.join(root, 'data', 'days', sd.date + '.json')); if (!day || !day.fixtures) continue;
    const ids = new Set(day.fixtures.map(f => String(f.id))), byName = new Map(day.fixtures.map(f => [clean(f.home.name) + ' – ' + clean(f.away.name), String(f.id)]));
    const inv = new Map(); const inp = readJson(path.join(root, 'data', 'cache', `inputs-${sd.date}.json`));
    if (inp && inp.ids365) for (const [fid, n] of Object.entries(inp.ids365)) if (ids.has(fid) && !/^\d+$/.test(fid)) inv.set(String(n), fid);   // 365 -> מזהה נוכחי (מעדיפים את המזהה הלא מספרי)
    const map = new Map();   // מזהה ישן -> מזהה נוכחי
    const legs = []; const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o.legs)) { o.legs.forEach(l => legs.push(l)); return; } Object.values(o).forEach(walk); }; walk(sd.k || {});
    for (const l of legs) { if (l.sport !== 'f' || ids.has(String(l.id))) continue; const nid = inv.get(String(l.id)) || byName.get(l.game); if (nid) { map.set(String(l.id), nid); l.id = nid; fixed++; slipsChanged = true; } }
    // יתר הקבצים לפי מזהה: מוסיפים גם מיפוי מ-365 לכל מזהה מספרי שאינו קיים
    for (const [n, fid] of inv) if (!ids.has(n) && !map.has(n)) map.set(n, fid);
    if (!map.size) continue;
    const ef = path.join(root, 'data', 'expert', sd.date + '.json'), ex = readJson(ef);   // חוות דעת המנתח
    if (ex) { let ch = false; for (const [o, n] of map) if (o in ex && !(n in ex)) { ex[n] = ex[o]; delete ex[o]; ch = true; fixed++; } if (ch) fs.writeFileSync(ef, JSON.stringify(ex, null, 1)); }
    const of = path.join(root, 'data', 'fbodds', sd.date + '.json'), od = readJson(of);   // יחסי fivebet והמלצות
    if (od) { let ch = false; for (const [o, n] of map) if (od.odds && o in od.odds) { od.odds[n] = { ...od.odds[o], ...(od.odds[n] || {}) }; delete od.odds[o]; ch = true; fixed++; }
      for (const r of od.recs || []) { const n = map.get(String(r.id)); if (n) { r.id = n; ch = true; } } if (ch) fs.writeFileSync(of, JSON.stringify(od)); }
  }
  if (slipsChanged) fs.writeFileSync(slipsFile, JSON.stringify(slips));
  log('fix-ids: ' + fixed + ' תיקונים');
  return fixed;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log('תוקנו', fixIds({ log: console.log }), 'מזהים');
