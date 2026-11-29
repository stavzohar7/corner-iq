// "מבט מהיציע": מתוך סיפורי המשחקים (matchstories.mjs) בונה לכל קבוצה פרופיל של איך היא משחקת בכל פעם: מי כובש ראשון, באיזה חלק של המשחק נכנסים שעריה ושערי היריבות,
// מה קורה אחרי שהיא מובילה או מפגרת, איך נכנסים השערים (קרן, מתפרצת, פנדל), כרטיסים, חילופים ומי הכובש המרכזי. מחזיר גם משפטים בעברית לדוח המשחק.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const norm = n => String(n || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b\d+\.\s*/g, '').replace(/\b(fc|cf|sc|ac|as|afc|cd|sv|fk|if|bk|ssc|rc|us|ud|sd|1899|04|05|1907|1846|ev|fsv)\b/g, '').replace(/[^a-z0-9]/g, '');
const r1 = x => Math.round(x * 10) / 10;

export function loadStories() {
  const db = readJson(path.join(ROOT, 'data', 'cache', 'stories.json'), { games: {} }), s365 = readJson(path.join(ROOT, 'data', 'cache', 's365.json'), { games: {} }).games;
  const byTeam = new Map(), names = new Map();   // מזהה קבוצה ב-365 -> משחקים (חדש לישן); שם מנורמל -> מזהה
  for (const s of Object.values(db.games)) { for (const [side, id] of [[0, s.h], [1, s.a]]) { if (!byTeam.has(id)) byTeam.set(id, []); byTeam.get(id).push({ ...s, side }); } }
  for (const g of Object.values(s365)) { if (g.hn) names.set(norm(g.hn), g.h); if (g.an) names.set(norm(g.an), g.a); }
  for (const L of byTeam.values()) L.sort((a, b) => b.ts - a.ts);
  return { byTeam, names, n: Object.keys(db.games).length };
}
// מוצא את מזהה הקבוצה ב-365 לפי השם האנגלי שבמזהה שלנו ("D2:Holstein Kiel") או לפי שם
export function teamId365(T, team) {
  const raw = String(team.id || ''); if (/^\d+$/.test(raw)) return Number(raw);   // קבוצות שמזהה שלהן הוא כבר מזהה 365
  const ALIAS = { espanol: 'espanyol', "m'gladbach": 'monchengladbach', 'man city': 'manchester city', "nott'm forest": 'nottingham forest', 'ein frankfurt': 'eintracht frankfurt', 'man united': 'manchester united', 'ath madrid': 'atletico madrid', 'ath bilbao': 'athletic club', 'sp lisbon': 'sporting cp', 'sp braga': 'braga', 'paris sg': 'paris saint germain', 'leverkusen': 'bayer leverkusen', 'bayern munich': 'bayern munchen' };
  let en0 = raw.includes(':') ? raw.split(':').slice(1).join(':') : ''; const en = ALIAS[en0.toLowerCase()] || en0, keys = [norm(en), norm(en0), norm(team.name)].filter(k => k && k.length >= 3);
  for (const k of keys) if (T.names.has(k)) return T.names.get(k);
  for (const k of keys) { let best = null; for (const [n, id] of T.names) { if (n.length >= 4 && k.length >= 4 && (n.includes(k) || k.includes(n))) { const diff = Math.abs(n.length - k.length); if (!best || diff < best.diff) best = { id, diff }; } } if (best && best.diff <= 8) return best.id; }
  return null;
}

const per = m => m < 16 ? 0 : m < 31 ? 1 : m < 46 ? 2 : m < 61 ? 3 : m < 76 ? 4 : 5;
export function profile(T, id, isHome) {
  const L = (T.byTeam.get(id) || []).slice(0, 14); if (L.length < 5) return null;
  const P = { n: L.length, scoredFirst: 0, concededFirst: 0, noGoals: 0, ptsSF: 0, ptsCF: 0, lead: 0, leadWon: 0, trail: 0, trailPts: 0, forP: [0, 0, 0, 0, 0, 0], agP: [0, 0, 0, 0, 0, 0], goalsFor: 0, goalsAg: 0, yc: 0, red: 0, pensFor: 0, pensAg: 0, setFor: 0, fastFor: 0, cornerFor: 0, setAg: 0, firstSub: [], scorers: {}, fm: {}, early15Ag: 0, late76For: 0, late76Ag: 0, h1For: 0, h1Ag: 0, throwsFor: 0 };
  for (const s of L) { const me = s.side, op = 1 - me, goals = s.ev.filter(e => e[3] === 'G' || e[3] === 'P' || e[3] === 'O');
    const mine = goals.filter(e => (e[3] === 'O' ? e[2] !== me : e[2] === me)), theirs = goals.filter(e => (e[3] === 'O' ? e[2] === me : e[2] === op)), pts = s.g[me] > s.g[op] ? 3 : s.g[me] === s.g[op] ? 1 : 0;
    if (mine.length && (!theirs.length || (mine[0][0] + mine[0][1] / 100) < (theirs[0][0] + theirs[0][1] / 100))) { P.scoredFirst++; P.ptsSF += pts; } else if (theirs.length && (!mine.length || (theirs[0][0] + theirs[0][1] / 100) < (mine[0][0] + mine[0][1] / 100))) { P.concededFirst++; P.ptsCF += pts; } else P.noGoals++;
    let lead = false, trail = false, a = 0, b = 0; goals.slice().sort((x, y) => (x[0] + x[1] / 100) - (y[0] + y[1] / 100)).forEach(e => { const mineG = e[3] === 'O' ? e[2] !== me : e[2] === me; mineG ? a++ : b++; if (a > b) lead = true; if (b > a) trail = true; });
    if (lead) { P.lead++; if (pts === 3) P.leadWon++; } if (trail) { P.trail++; P.trailPts += pts; }
    for (const e of mine) { const m = Math.min(90, e[0]); P.forP[per(m)]++; P.goalsFor++; if (m <= 45) P.h1For++; if (m >= 76) P.late76For++; if (e[3] === 'P') P.pensFor++; if (e[4] === 74) P.cornerFor++; else if (e[4] === 73 || e[4] === 75) P.setFor++; else if (e[4] === 72) P.fastFor++; else if (e[4] === 80) P.throwsFor++; if (e[5] && e[3] === 'G') P.scorers[e[5]] = (P.scorers[e[5]] || 0) + 1; }
    for (const e of theirs) { const m = Math.min(90, e[0]); P.agP[per(m)]++; P.goalsAg++; if (m <= 45) P.h1Ag++; if (m <= 15) P.early15Ag++; if (m >= 76) P.late76Ag++; if (e[3] === 'P') P.pensAg++; if (e[4] === 74 || e[4] === 73 || e[4] === 75) P.setAg++; }
    P.yc += s.ev.filter(e => e[3] === 'Y' && e[2] === me).length; P.red += s.ev.filter(e => e[3] === 'R' && e[2] === me).length;
    const subs = s.ev.filter(e => e[3] === 'S' && e[2] === me); if (subs.length) P.firstSub.push(subs[0][0]); const f = s.fm && s.fm[me]; if (f) P.fm[f] = (P.fm[f] || 0) + 1; }
  P.fsMin = P.firstSub.length ? Math.round(P.firstSub.reduce((x, y) => x + y, 0) / P.firstSub.length) : null; P.topFm = Object.entries(P.fm).sort((x, y) => y[1] - x[1])[0]; P.top = Object.entries(P.scorers).sort((x, y) => y[1] - x[1]).slice(0, 2);
  return P;
}

// משפטים בעברית על איך הקבוצה משחקת (רק דברים משמעותיים)
export function fanLines(nm, P) {
  if (!P) return [];
  const o = [], N = P.n, pl = (x, one, many) => x === 1 ? one : x + ' ' + many;
  if (P.goalsFor >= 4) { const early = P.forP[0] + P.forP[1] + P.forP[2], late = P.forP[4] + P.forP[5]; if (P.h1For / P.goalsFor >= 0.62) o.push(`${nm} פותחת חזק: ${P.h1For} מתוך ${P.goalsFor} השערים שלה ב-${N} המשחקים האחרונים נכנסו במחצית הראשונה.`); else if (P.h1For / P.goalsFor <= 0.3) o.push(`${nm} מתעוררת מאוחר: רק ${P.h1For} מתוך ${P.goalsFor} שעריה נכנסו במחצית הראשונה.`); if (late / P.goalsFor >= 0.4) o.push(`${nm} מסיימת חזק: ${late} מתוך ${P.goalsFor} השערים שלה נכנסו אחרי דקה 60 (מזה ${P.late76For} אחרי דקה 75).`); }
  if (P.goalsAg >= 4) { const late = P.agP[4] + P.agP[5]; if (P.agP[0] >= 2 && P.early15Ag >= 2) o.push(`${nm} נכנסת למשחקים בלי ריכוז: ${P.early15Ag} שערים נספגו ב-15 הדקות הראשונות.`); if (late / P.goalsAg >= 0.5) o.push(`${nm} דועכת בסוף: ${late} מתוך ${P.goalsAg} השערים שהיא סופגת נכנסים אחרי דקה 60 (${P.late76Ag} אחרי דקה 75), ולכן שערי הסוף מסוכנים נגדה.`); }
  const dec = P.scoredFirst + P.concededFirst; if (dec >= 5) { o.push(`כשהיא מבקיעה ראשונה (${P.scoredFirst} משחקים) היא לוקחת ${r1(P.ptsSF / Math.max(1, P.scoredFirst))} נקודות למשחק; כשהיא סופגת ראשונה (${P.concededFirst}) רק ${r1(P.ptsCF / Math.max(1, P.concededFirst))}.`.replace(/^/, `${nm}: `)); }
  if (P.lead >= 3) o.push(`${nm}: מתוך ${P.lead} משחקים שבהם הובילה הסתיימו בניצחון ${P.leadWon}${P.leadWon < P.lead * 0.6 ? ' (מפסידה יתרונות)' : P.leadWon === P.lead ? ' (שומרת על יתרון)' : ''}.`);
  if (P.trail >= 3) o.push(`${nm}: ב-${P.trail} משחקים שבהם פיגרה היא לקחה ${r1(P.trailPts / P.trail)} נקודות למשחק${P.trailPts / P.trail >= 1 ? ' (יודעת לחזור)' : ' (מתקשה לחזור)'}.`);
  if (P.goalsFor >= 5) { const sp = P.cornerFor + P.setFor + P.pensFor; if (sp / P.goalsFor >= 0.35) o.push(`${nm} מסתמכת על כדורים נייחים: ${sp} מתוך ${P.goalsFor} שעריה (קרנות, בעיטות חופשיות ופנדלים).`); if (P.fastFor / P.goalsFor >= 0.25) o.push(`${nm} מסוכנת במתפרצות: ${P.fastFor} מתוך ${P.goalsFor} שעריה הגיעו ממתפרצת.`); }
  if (P.top[0] && P.goalsFor >= 5 && P.top[0][1] / P.goalsFor >= 0.3) o.push(`הכובש המרכזי של ${nm}: ${P.top[0][0]} (${P.top[0][1]} שערים מתוך ${P.goalsFor}). חיסור שלו משנה הרבה.`);
  if (P.pensAg >= 2) o.push(`${nm} נשפטה ל-${pl(P.pensAg, 'פנדל אחד', P.pensAg + ' פנדלים')} נגדה ב-${N} משחקים.`);
  if (P.red >= 2) o.push(`${nm} הורחקה ${P.red} פעמים ב-${N} משחקים: משמעת בעייתית.`);
  if (P.fsMin != null && (P.fsMin <= 56 || P.fsMin >= 68)) o.push(`${P.fsMin <= 56 ? 'המאמן של ' + nm + ' מחליף מוקדם (חילוף ראשון בדקה ' + P.fsMin + ' בממוצע): נוטה לשנות את המשחק מהר' : 'המאמן של ' + nm + ' מחכה עם החילופים (חילוף ראשון בדקה ' + P.fsMin + ' בממוצע)'}.`);
  return o;
}
