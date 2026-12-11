// הרצה אוטומטית בלי Claude (מתזמן של Windows, כל שעה): מעדכן תוצאות, בודק הימורים, ובונה ניתוח וטפסים להיום ולמחר.
// שימוש: node scripts/auto.mjs        יומן: data/cache/auto.log
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOG = path.join(ROOT, 'data', 'cache', 'auto.log'), LOCK = path.join(ROOT, 'data', 'cache', 'auto.lock');
fs.mkdirSync(path.dirname(LOG), { recursive: true });
const note = m => { const l = `[${new Date().toISOString()}] ${m}\n`; process.stdout.write(l); fs.appendFileSync(LOG, l); };
const ilDate = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(ms));

// נעילה נחשבת פעילה רק אם התהליך שיצר אותה עדיין חי (נעילה יתומה אחרי קריסה לא חוסמת)
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
try { if (fs.existsSync(LOCK) && Date.now() - fs.statSync(LOCK).mtimeMs < 20 * 60e3 && alive(Number(fs.readFileSync(LOCK, 'utf8')))) { note('הרצה קודמת עדיין פעילה, מדלג'); process.exit(0); } } catch { /* */ }
fs.writeFileSync(LOCK, String(process.pid));
process.on('exit', () => { try { fs.unlinkSync(LOCK); } catch { /* */ } });
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK']) process.on(sig, () => { note('הופסקה על ידי ' + sig); process.exit(1); });
note('התחלה');

const today = ilDate(Date.now()), DAYS_AHEAD = 4, ahead = Array.from({ length: DAYS_AHEAD }, (_, i) => ilDate(Date.now() + (DAYS_AHEAD - i) * 86400e3));   // ניתוח לכמה ימים קדימה (4 ימים), כדי שאפשר יהיה לבנות טפסים מראש
let failed = 0;
const runDay = date => {
  const reuse = fs.existsSync(path.join(ROOT, 'data', 'cache', `inputs-${date}.json`));
  const env = { ...process.env, DATE: date }; if (reuse) env.REUSE_INPUTS = '1'; else delete env.REUSE_INPUTS;
  const r = spawnSync(process.execPath, ['scripts/update.mjs'], { cwd: ROOT, env, encoding: 'utf8', timeout: 12 * 60e3, windowsHide: true });
  const out = (r.stdout || '').trim().split(String.fromCharCode(10)).pop();
  if (r.status === 0) note(`${date} ${reuse ? '(רענון)' : '(מלא)'} הצליח: ${out}`);
  else { failed++; note(`${date} נכשל: ${(r.stderr || r.error || '').toString().trim().split(String.fromCharCode(10)).pop()}`); }
};
const publish = why => { const r = spawnSync(process.execPath, ['scripts/publish-git.mjs'], { cwd: ROOT, encoding: 'utf8', timeout: 3 * 60e3, windowsHide: true }); note('פרסום ל-GitHub (' + why + '): ' + ((r.stdout || '') + (r.stderr || '')).trim().split(String.fromCharCode(10)).pop()); };
// קודם היום (תוצאות של משחקים שנגמרו) ומפרסמים מיד, כדי שהתוצאות לא יחכו לניתוח של הימים הבאים. אחר כך הימים הבאים, ושוב היום (רענון מהיר) כדי ש-last-run.json ישקף את היום
// ימים שעברו עם משחקים שנגמרו ועוד בלי תוצאה (למשל משחקי ערב שנגמרו אחרי העדכון האחרון של אותו יום): מרעננים גם אותם, אחרת הם נשארים "ממתינים" לתמיד
const pastPending = [1, 2, 3].map(n => ilDate(Date.now() - n * 86400e3)).filter(d => { try { const day = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'days', d + '.json'), 'utf8')); return fs.existsSync(path.join(ROOT, 'data', 'cache', 'inputs-' + d + '.json')) && (day.fixtures || []).some(x => !x.result && x.ts * 1000 < Date.now() - 150 * 60e3); } catch { return false; } });
runDay(today); for (const d of pastPending) runDay(d);
try { spawnSync(process.execPath, ['scripts/league-profiles.mjs'], { cwd: ROOT, encoding: 'utf8', timeout: 60e3, windowsHide: true }); } catch (e) { note('פרופילי ליגות נכשלו: ' + e.message); }   // לפני הדוחות: סעיף "המשחק מול הליגה" קורא ממנו
try { const { runReports } = await import('./report.mjs'); runReports([today], { log: note }); } catch (e) { note('דוחות משחק נכשלו: ' + e.message); }
publish('תוצאות היום');
for (const date of ahead) runDay(date);
runDay(today);
try { const { fetchStories } = await import('./matchstories.mjs'); await fetchStories({ limit: 300, log: note }); } catch (e) { note('סיפורי משחק נכשלו: ' + e.message); }   // משחקים חדשים שנגמרו: שערים לפי דקה, כרטיסים, חילופים
try { const { buildEuroStakes } = await import('./eurostakes.mjs'); await buildEuroStakes(Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => ilDate(Date.now() + i * 86400e3)), { log: note }); } catch (e) { note('מה על הפרק נכשל: ' + e.message); }
try { const { runReports } = await import('./report.mjs'); runReports([today, ...Array.from({ length: DAYS_AHEAD }, (_, i) => ilDate(Date.now() + (i + 1) * 86400e3))], { log: note }); } catch (e) { note('דוחות משחק נכשלו: ' + e.message); }   // דוח מלא לכל משחק (נכתב אחרי שכל העדכונים סיימו, כי העדכון מחליף את קבצי היום)
try { const { runNotify } = await import('./notify.mjs'); await runNotify({ root: ROOT, today, log: note }); } catch (e) { note('התראות נכשלו: ' + e.message); }
publish('סיום');
process.exit(failed >= ahead.length + 2 ? 1 : 0);
