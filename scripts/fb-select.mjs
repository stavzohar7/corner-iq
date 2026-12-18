// בוחר הימורי כדורגל מיחסי fivebet (בלבד, בלי יחס משוער) מול הצפי של המודל, ובונה את כל סוגי הטפסים של היום.
// שימוש: node scripts/fb-select.mjs [DATE]
//   קלט: data/cache/siteodds/fb-DATE-*.json  (מערכי משחקים מ-window.__fbExport() של scripts/fivebet-fb.js, קובץ לכל ליגה)
//   פלט: data/cache/fb-spec-DATE.json (ל-fivebet-write.mjs) + טבלה בטרמינל. אחר כך המנתח (Claude) עובר על ההימורים, מתקן ומשלים "why".
// טפסים: חזק + שני (מכל המשחקים), טפסי שעות (צבר של עד שעה וחצי), טפסים קבועים (בונדסליגה שבת 16:30, פרמייר ליג שבת 17:00), וטופס חזק לכל ליגה.
// כללי בחירה: הסתברות משולבת (חצי מודל, חצי מחיר האתר) 0.58 ומעלה (ובליגות קטנות יורדים עד 0.5 כדי שיהיה טופס), פער מודל/אתר עד 0.2,
// ועדיפות לפי הלקחים: בעיטות "מעל", בעיטות למסגרת, כפולה (X2/12), "לא מפסידה" + סך שערים, שערים "מעל", קבוצה כובשת. פחות: שערים/קרנות "מתחת", הנדיקאפ שערים, בעיטות "מתחת".
import { teamForm, moAdj } from './teamform.mjs';
import { loadStories, teamId365, profile as storyProfile } from './storyprofile.mjs';
let STORIES = null; try { STORIES = loadStories(); if (!STORIES.n) STORIES = null; } catch (e) { /* בלי סיפורי משחק */ }
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildResolver } from './context.mjs';
import { profile, styleFit } from './style.mjs';
import { LEAGUES } from './config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const date = process.argv[2] || new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date());
const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const clean = x => String(x || '').replace(/[⁦-⁩]/g, '');
const dir = path.join(ROOT, 'data', 'cache', 'siteodds');
// כל קבצי fb-*.json (קובץ לליגה, יכול להכיל כמה ימים). לכל משחק יש date בפורמט DD.MM: לוקחים רק את התאריך המבוקש, ובכפילות (אותו gid בכמה קבצים) הקובץ החדש יותר מנצח
const DDMM = date.slice(8, 10) + '.' + date.slice(5, 7);
const files = fs.readdirSync(dir).filter(f => /^fb-\d{4}-\d{2}-\d{2}.*\.json$/.test(f)).sort((x, y) => fs.statSync(path.join(dir, x)).mtimeMs - fs.statSync(path.join(dir, y)).mtimeMs);
const byGid = new Map(); for (const f of files) for (const g of readJson(path.join(dir, f))) if (!g.date || g.date === DDMM) { const k = g.gid || (g.h + g.a), prev = byGid.get(k); if (prev) for (const st of ['sh', 'sot']) if (!g[st] && prev[st]) g[st] = prev[st]; byGid.set(k, g); }   // 6.12: קריאה חדשה שלא קיבלה את טאב הבעיטות לא מוחקת בעיטות שנקראו קודם
const games = [...byGid.values()];
if (!games.length) { console.error('אין משחקי ' + DDMM + ' בקבצי fb-*.json ב-data/cache/siteodds'); process.exit(1); }
const day = readJson(path.join(ROOT, 'data', 'days', `${date}.json`));
const teams = Object.fromEntries(Object.entries(readJson(path.join(ROOT, 'data', 'cache', 'matches.json')).teams).filter(([k]) => String(k).includes(':')));
const resolve = buildResolver(teams);
const resolveAny = buildResolver(readJson(path.join(ROOT, 'data', 'cache', 'matches.json')).teams);   // גם קבוצות שמזהה שלהן מ-365 (בלי football-data), כדי שמשחק לא ידולג
// כיול מהתוצאות האמיתיות שלנו (data/knowledge/calibration.json): לכל סוג הימור, כמה פעמים עבר מול כמה שהמודל צפה.
// תיקון הסיכוי לפי ההפרש, מוקטן כשיש מעט דוגמאות. סוג שאין עליו היסטוריה מקבל הורדה קטנה ("לא הוכח").
let CAL = {}; try { CAL = readJson(path.join(ROOT, 'data', 'knowledge', 'calibration.json')).sports.f.kinds || {}; } catch (e) {}

// ---------- התפלגויות ----------
const PHI = { g: 1.15, c: 1.45, c1: 1.4, sh: 1.5, sot: 1.4 };
const nb = (m, phi, n = 70) => { const p = []; if (!(m > 0)) return [1]; if (phi <= 1.01) { let v = Math.exp(-m); p.push(v); for (let k = 1; k < n; k++) { v = v * m / k; p.push(v); } return p; }
  const r = m / (phi - 1), q = (phi - 1) / phi; let v = Math.pow(1 - q, r); p.push(v); for (let k = 1; k < n; k++) { v = v * (k - 1 + r) / k * q; p.push(v); } return p; };
const conv = (a, b) => { const o = Array(a.length + b.length - 1).fill(0); a.forEach((x, i) => b.forEach((y, j) => { o[i + j] += x * y; })); return o; };
const fair2 = (a, b) => (1 / a) / (1 / a + 1 / b);
const MARGIN = 1.07;
// משקל המודל מול מחיר השוק בסיכוי הסופי. בדיקה על 181 הימורים שנגמרו: הסיכוי שהמודל טען (בממוצע 0.8) מול מה שעבר בפועל (0.65) הראה ביטחון יתר, והמחיר של fivebet חזה טוב יותר. לכן השוק מקבל את רוב המשקל.
// 3.12: בדיקה על 39 אלף שוקים של fivebet מ-277 משחקים (scripts/market-backtest.mjs): ההימורים שבחרנו הפסידו לא פחות מבחירה אקראית באותו יחס,
// ותיקונים לפי סוג הימור או ליגה שנלמדו מהעבר לא ניבאו כלום קדימה. לכן הוסרו, והמחיר של fivebet מקבל כמעט את כל המשקל.
const PM_W = 0.2;
// 6.12 בדיקה לאחור על 365 משחקים (scripts/postmortem.mjs): בהסתברות לתוצאה (מנצחת / לא מפסידה) השילוב של המודל שלנו עם המחיר משפר את הדיוק לעומת המחיר לבדו
// (משקל 35%-50% למודל הכי טוב, ובשני חצאי התקופה), ולכן בשוקי התוצאה המודל מקבל משקל גבוה יותר. בשערים (מעל/מתחת, שתי הקבוצות כובשות) המודל לא הוסיף כלום מעל המחיר, ולכן שם המשקל נשאר נמוך.
const PM_W_RES = 0.4;
// 7.12: מה על הפרק במפעלים האירופיים (data/cache/euro-stakes.json מ-scripts/eurostakes.mjs). תיקון קטן ולא מכויל (עד 0.04): גיבוי קבוצה שאין לה על מה לשחק או שכמעט עלתה (ניהול כוחות) יורד,
// וקבוצה שחייבת לנצח מול יריבה רגועה עולה מעט. שתי קבוצות לוחצות: קצת יותר לכיוון של שערים.
const EURO = (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'cache', 'euro-stakes.json'), 'utf8')); } catch (e) { return {}; } })();
const stakeAdj = (fid, key) => { const E = EURO[String(fid)]; if (!E || !E.h || !E.a) return { d: 0, note: '' };
  const [st, grp, side] = key.split('|'), calm = s => s === 'safe8' || s === 'out' || s === 'almost8';
  let back = null; if ((grp === '1x2' || grp === 'ah') && (side === 'home' || side === 'away')) back = side === 'home' ? 'h' : 'a'; else if (grp === 'dc' && side !== '12') back = side === '1x' ? 'h' : 'a'; else if (grp === 'combo') { const r = side.split('_')[0]; back = r === '1x' || r === 'home' ? 'h' : r === 'x2' || r === 'away' ? 'a' : null; } else if ((grp === 'home' || grp === 'away') && side === 'over') back = grp === 'home' ? 'h' : 'a';
  let d = 0, note = '';
  if (back) { const me = E[back].state, op = E[back === 'h' ? 'a' : 'h'].state;
    if (calm(me)) { d -= me === 'almost8' ? 0.015 : 0.03; note = 'הקבוצה שההימור תומך בה פחות לחוצה בטבלה (ייתכן ניהול כוחות).'; }
    else if (me === 'mustwin' && (calm(op) || op === 'mid')) { d += 0.02; note = 'הקבוצה שההימור תומך בה חייבת לנצח, והיריבה רגועה יותר.'; }
    if (op === 'mustwin' && calm(me)) d -= 0.01; }
  else if (st === 'g' && grp === 'total' && side === 'over' && E.tension === 'high') { d += 0.01; }
  return { d: Math.max(-0.04, Math.min(0.04, d)), note }; };
// 6.12: בדיקה על 49 אלף שוקים של fivebet מ-364 משחקים (scripts/market-backtest.mjs), יציב בכל שלוש תקופות ועם אלפי הימורים בכל קבוצה:
// הימורי "מעל" בשערים (כולל שתי הקבוצות כובשות ושילובי מעל) הפסידו 14.7% מכל שקל, ואילו "מתחת" בשערים כמעט לא הפסידו (0.9%).
// בקרנות ההפרש דומה: "מתחת" בקרנות הפסידו כ-16% ו"מעל" כמעט לא. המחיר של fivebet מכיל שולי רווח כבדים יותר בצד הזה, ולכן הסיכוי הנגזר מהמחיר מתוקן לפי מה שקרה בפועל (מוקטן כלפי הממוצע).
// 11.12: שוקים שהפסידו מעל 10% בשני חצאי התקופה על אלפי שוקים (market-edge.json): שערים "מעל" (כולל קבוצה, שתי כובשות, שילובי מעל) וקרנות "מתחת" (כולל לקבוצה). מחיר ה-fivebet שם יקר מדי, אז הם לא נכנסים לטפסים בכלל (NO_EDGE_BLOCK=1 מבטל).
const NEG_EDGE = key => { const [st, grp, side] = key.split('|'); if (process.env.BLOCK_GOALS_SHOTS) { if (st === 'g') return (side === 'over' && ['total', 'home', 'away'].includes(grp)) || (grp === 'btts' && side === 'yes') || (grp === 'combo' && /_over$/.test(side)); if (st === 'sh' || st === 'sot') return side === 'under' && ['total', 'home'].includes(grp); } if (st === 'c') return side === 'under' && ['total', 'home'].includes(grp); if (st === 'c1') return side === 'over' && ['home', 'away'].includes(grp); return false; };   // 18.12 (המשתמש): שערים (גם מעל) ובעיטות (בודדות במשחק) חוזרים להיבחר; נשארו חסומות רק קרנות מתחת/מחצית-מעל. BLOCK_GOALS_SHOTS=1 מחזיר את החסימה
const MKT_ROI = (key) => { const [st, grp, side] = key.split('|'); if (st === 'g') { if ((grp === 'total' || grp === 'home' || grp === 'away') && side === 'over') return -0.13; if (grp === 'btts' && side === 'yes') return -0.12; if (grp === 'combo' && /_over$/.test(side)) return -0.15; if ((grp === 'total' || grp === 'home' || grp === 'away') && side === 'under') return -0.03; if (grp === 'btts' && side === 'no') return -0.03; } else if (st === 'c' && (grp === 'total' || grp === 'home')) { if (side === 'under') return -0.12; } return null; };
// תיקון הצפי של המודל עצמו לפי כל השווקים שנגמרו (calibration.json): סוג שהמודל העריך ביתר מורידים, סוג שהעריך בחסר מעלים
const pmFix = key => { const K = CAL[key.split('|').slice(0, 3).join('|')]; return K && K.n >= 8 ? Math.max(-0.2, Math.min(0.1, (K.hit - K.expected) * K.n / (K.n + 15))) : 0; };
// מנצחת / מפסידה / החזר (קו שלם)
const wl = (probFn, vals) => { let w = 0, l = 0; for (const [x, p] of vals) { const r = probFn(x); if (r > 0) w += p; else if (r < 0) l += p; } return w / Math.max(1e-9, w + l); };

// ---------- התאמת משחקי fivebet לשלנו ----------
// קבוצות שאין להן מזהה football-data (בעיקר קבוצות קטנות באירופה): שם ב-fivebet באנגלית -> מזהה הקבוצה אצלנו. להוסיף כשיש "לא הותאמו"
const EXTRA_IDS = { 'inter descaldes': 6913, 'bodo glimt': 1978, 'lask linz': 1743, 'slovan bratislava': 2112,
  // הליגה הלאומית (ישראל) וליגת העל
  'hapoel acre': 581, 'maccabi herzliya': 568, 'fc andorra': 9256,'maccabi ahinazareth': 577, 'sc kiryat yam': 71360, 'maccabi bnei raina': 45617, 'maccabi kiryat gat': 7954, 'maccabi kabilio jaffa': 671, 'kfar kasem': 7959, 'hapoel rishon lezion': 578, 'ironi modiin': 7871,
  'portugalete': 198, 'deportivo la coruna': 148, 'zamora': 185, 'valladolid': 141 };
const bySig = new Map();
for (const f of day.fixtures) bySig.set(String(f.home.id) + '|' + String(f.away.id), f);
const unmatched = [], matched = [];
for (const G of games) {
  const xid = n => EXTRA_IDS[String(n).toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim()] || resolveAny(n), hid = resolve(G.h) || xid(G.h), aid = resolve(G.a) || xid(G.a), f = bySig.get(String(hid) + '|' + String(aid));
  if (!f) { unmatched.push(`${G.h} - ${G.a}`); continue; }
  matched.push({ G, f });
}

let EXPERT = {}; try { EXPERT = readJson(path.join(ROOT, 'data', 'expert', date + '.json')); } catch (e) {}   // דעות המנתח על משחקים (take + adj לכל הימור)
// ---------- למידת קבוצות: איך כל קבוצה באמת התנהגה מול הקו המדויק ----------
// לכל קבוצה: המשחקים האחרונים שלה בבית ובחוץ מתוך מאגר המשחקים. לכל הימור (סך / קבוצה, שערים/קרנות/בעיטות) בודקים באיזה שיעור מהמשחקים האלה הקו עבר,
// ומערבבים עם הסיכוי של המודל (משקל עד 0.3, גדל עם מספר המשחקים). כך קבוצה שתמיד חורגת מהצפי (או תמיד נשארת מתחתיו) מתוקנת לפי ההתנהגות האמיתית שלה.
const TEAM_RECS = (() => { const by = new Map(); try { const all = Object.values(readJson(path.join(ROOT, 'data', 'cache', 'matches.json')).matches || {}).filter(r => r.g && r.g[0] != null && r.ts * 1000 < Date.now()).sort((x, y) => y.ts - x.ts);
  for (const r of all) for (const [id, v] of [[r.h, 'h'], [r.a, 'a']]) { const k = String(id) + '|' + v, L = by.get(k) || by.set(k, []).get(k); if (L.length < 14) L.push(r); } } catch (e) {} return by; })();
const statOf = (r, stat, side) => { const i = side === 'h' ? 0 : 1; if (stat === 'g') return r.g[i]; if (stat === 'c1') return r.h1 && r.h1.c ? r.h1.c[i] : null; const v = r.s && r.s[side === 'h' ? 'h' : 'a']; return v ? v[stat] : null; };
const bothOf = (r, stat) => { const x = statOf(r, stat, 'h'), y = statOf(r, stat, 'a'); return x == null || y == null ? null : x + y; };
function empRate(f, stat, grp, side, ln, hid, aid) {
  if (!['g', 'c', 'c1', 'sh', 'sot'].includes(stat) || !['total', 'home', 'away'].includes(grp) || !['over', 'under'].includes(side) || !(ln >= 0)) return null;
  const H = TEAM_RECS.get(String(hid) + '|h') || [], A = TEAM_RECS.get(String(aid) + '|a') || [], xs = [];
  if (grp === 'total') { for (const r of H) xs.push(bothOf(r, stat)); for (const r of A) xs.push(bothOf(r, stat)); }
  else if (grp === 'home') for (const r of H) xs.push(statOf(r, stat, 'h'));
  else for (const r of A) xs.push(statOf(r, stat, 'a'));
  const v = xs.filter(x => x != null && x !== ln); if (v.length < 6) return null;
  const hit = v.filter(x => side === 'over' ? x > ln : x < ln).length; return { p: hit / v.length, n: v.length };
}

// ---------- הימורים ----------
const cands = [];
const hn = f => clean(f.home.name), an = f => clean(f.away.name);
const STAT_HE = { g: 'שערים', c: 'קרנות', c1: 'קרנות במחצית הראשונה', sh: 'בעיטות', sot: 'בעיטות למסגרת' };
const fbAll = {};   // כל יחסי fivebet שנקראו (כל השוקים, בלי סינון), לתצוגה באתר
for (const { G, f } of matched) {
  if ((!process.env.RECS_ALL && f.ts * 1000 < Date.now() + 10 * 60e3) || !f.exp) continue;
  const E = { ...f.exp }, dist = {}, FH = teamForm(f.home.log, true), FA = teamForm(f.away.log, false), SPH = STORIES ? storyProfile(STORIES, teamId365(STORIES, f.home), true) : null, SPA = STORIES ? storyProfile(STORIES, teamId365(STORIES, f.away), false) : null;   // מה באמת קורה בכל קבוצה: מומנטום, ביצוע בבית/בחוץ, שליטה מול תוצאה
  { const mw = f.character && f.character.mw, fp = mw ? Math.max(mw.h, mw.a) : 0;
    if (fp >= 0.75 && E.c && E.c.h != null) { const homeFav = mw.h >= mw.a, up = 1.5, dn = 1.1; E.c = { ...E.c, h: Math.max(0.5, E.c.h + (homeFav ? up : -dn)), a: Math.max(0.5, E.c.a + (homeFav ? -dn : up)) }; E.c.total = E.c.h + E.c.a; f.__dom = homeFav ? 'h' : 'a'; } } if (E.g && E.g.h != null && E.g.a != null && E.g.total > 0 && !process.env.NO_GOALS_SHRINK) { const t = E.g.total, fit = 1.07 + 0.685 * t, t2 = t + 0.75 * (fit - t), k = t2 / t; E.g = { ...E.g, h: E.g.h * k, a: E.g.a * k, total: t2 }; }
  if (E.g && E.g.total > 0 && !process.env.NO_CTX_GOALS) { const cup = [45, 48, 137, 143, 81, 384].includes(Number(f.lg)), rest = f.ctx && f.ctx.rest, gap = rest && rest.h && rest.a ? Math.abs(rest.h.days - rest.a.days) : 0, add = cup ? 0.9 : gap >= 3 ? 0.4 : 0; if (add) { const k2 = (E.g.total + add) / E.g.total; E.g = { ...E.g, h: E.g.h * k2, a: E.g.a * k2, total: E.g.total + add }; } }   // 18.12 (context-backtest.mjs, 723 משחקים): בגביעים מקומיים יש יותר שערים מהצפי (פלוס 1.26 ופלוס 0.79 בשני החצאים, 83 משחקים), ובפער מנוחה של 3 ימים ומעלה פלוס 0.58 ופלוס 0.55 (65 משחקים). מוסיפים 0.9 ו-0.4 (מוקטן)   // 18.12: על 733 משחקים הצפי לשערים מפוזר מדי (שיפוע 0.74 בחצי הראשון, 0.64 בשני): משחקים שנראו דלי שערים הסתיימו ביותר שערים, ומשחקים עתירי שערים בפחות. מקרבים 75% מהדרך לקו ההתאמה. בבדיקה על החצי השני: שגיאה 3.79 ל-3.72, ו-logloss למעל 2.5 מ-0.6752 ל-0.6705
  if (E.sh && E.sh.h != null && E.sh.a != null) E.sh = { ...E.sh, h: E.sh.h + 0.25, a: E.sh.a + 0.4, total: E.sh.total != null ? E.sh.total + 0.65 : E.sh.total };   // בעיטות: הצפי שלנו נמוך בממוצע בכ-0.9 בעיטות למשחק מול מה שקרה (יציב בשתי תקופות); מתקנים שני שליש מהפער
  for (const st of ['g', 'c', 'c1', 'sh', 'sot']) if (E[st] && E[st].h != null && E[st].a != null) { const h = nb(E[st].h, PHI[st]), a = nb(E[st].a, PHI[st]); dist[st] = { h, a, t: conv(h, a), e: E[st] }; }
  const LGA = Object.fromEntries(["g", "c", "c1", "sh", "sot"].map(k => [k, E[k] && E[k].lg])), PH = profile(f.home, true, LGA), PA = profile(f.away, false, LGA);
  const add = (stat, key, label, odds, pm, ps, cat, why) => { if (odds > 0) (fbAll[String(f.id)] = fbAll[String(f.id)] || {})[key] = odds; if (pm == null || !(odds >= 1.2 && odds <= 5)) return; const gap = Math.abs(pm - ps); if (gap > 0.2) return; if (!process.env.NO_EDGE_BLOCK && NEG_EDGE(key)) return; { const mr = MKT_ROI(key); if (mr != null) ps = (1 + mr) / odds; } const sf = styleFit(key, hn(f), an(f), PH, PA); if (sf.block) return; const mo = moAdj(FH, FA, key, SPH || SPA ? { H: SPH, A: SPA } : null), sk = stakeAdj(f.id, key); pm = Math.min(0.97, Math.max(0.03, pm + pmFix(key))); const pmw = /^g|(1x2|dc)|/.test(key) ? PM_W_RES : PM_W; let pb = Math.min(0.95, Math.max(0.05, pmw * pm + (1 - pmw) * ps + 0.5 * (sf.d + mo.d))); pb = Math.min(ps + 0.05, Math.max(ps - 0.08, pb)); pb = Math.min(0.95, Math.max(0.05, pb + sk.d)); { const xa = EXPERT[String(f.id)] && EXPERT[String(f.id)].adj && EXPERT[String(f.id)].adj[key]; if (xa && typeof xa.d === 'number') pb = Math.min(0.95, Math.max(0.05, pb + 0.04 * Math.max(-3, Math.min(2, xa.d)))); }   // דעת המנתח (data/expert/DATE.json): כל נקודה = 0.04 בסיכוי
    { const kp = key.split('|'), er = empRate(f, stat, kp[1], kp[2], parseFloat(kp[3]), f.home.id, f.away.id); if (er) { const w = Math.min(0.3, er.n / (er.n + 14)); pb = Math.min(0.95, Math.max(0.05, (1 - w) * pb + w * er.p)); } }   // למידת קבוצות: איך הקבוצה באמת התנהגה מול הקו המדויק
    const adj = { 'sh-over': .03, 'sot-over': .02, 'sot-under': .02, 'dc-x2': .03, 'dc-12': .03, 'combo-not-lose-under': .03, 'combo-not-lose-over': .02, 'team-score': .02, 'g-over': .01, 'g-under': -.04, 'c-under': -.06, 'sh-under': -.05, 'hc-g': -.05, 'dc-1x': -.02 }[cat] || 0;
    cands.push({ f, G, stat, key, label, odds, pm: +pm.toFixed(3), ps: +ps.toFixed(3), pb: +pb.toFixed(3), rank: pb + adj + (stat === 'c' || stat === 'c1' ? -0.1 : (stat === 'sh' || stat === 'sot') ? 0.04 : 0.02), corner: stat === 'c' || stat === 'c1', cat, why, note: [sk.note, sf.note, mo.note].filter(Boolean).join(' '), sd: sf.d, dist: stat === 'g' ? dist.g : null }); };
  const ahWhy = (name, opp, v, nm) => v > 0 ? `${name} מקבלת יתרון התחלתי של ${v} ${nm}, ולכן ההימור מפסיד רק אם ${opp} מנצחת בהפרש של יותר מ-${v} ${nm}.` : v < 0 ? `${name} צריכה לנצח בהפרש של יותר מ-${-v} ${nm} כדי שההימור יעבור.` : `${name} צריכה לנצח ב${nm} (תיקו = החזר).`;
  const ladders = (stat, L) => {
    const D = dist[stat]; if (!D || !L) return; const e = D.e, nm = STAT_HE[stat];
    const sum = (arr, fn) => arr.reduce((s, p, i) => s + fn(i) * p, 0);
    for (const [ln, o, u] of L.tot || []) { const T = D.t.map((p, i) => [i, p]), pov = wl(x => Math.sign(x - ln), T);
      add(stat, `${stat}|total|over|${ln}`, `מעל ${ln} ${nm} במשחק`, o, pov, fair2(o, u), stat + '-over', `הצפי שלנו הוא ${e.total != null ? e.total : (e.h + e.a).toFixed(1)} ${nm} בסך הכל, והליין באתר הוא ${ln}.`);
      add(stat, `${stat}|total|under|${ln}`, `מתחת ל-${ln} ${nm} במשחק`, u, 1 - pov, fair2(u, o), stat + '-under', `הצפי שלנו הוא ${e.total != null ? e.total : (e.h + e.a).toFixed(1)} ${nm} בסך הכל, פחות מהליין באתר (${ln}).`); }
    for (const [side, arr, name, mu] of [['home', L.t1, hn(f), e.h], ['away', L.t2, an(f), e.a]]) for (const [ln, o, u] of arr || []) { const T = D[side === 'home' ? 'h' : 'a'].map((p, i) => [i, p]), pov = wl(x => Math.sign(x - ln), T);
      add(stat, `${stat}|${side}|over|${ln}`, `${name} מעל ${ln} ${nm}`, o, pov, fair2(o, u), ln <= 0.5 && stat === 'g' ? 'team-score' : stat + '-over', `הצפי שלנו ל${name} הוא ${(+mu).toFixed(1)} ${nm}, והליין באתר הוא ${ln}.`);
      add(stat, `${stat}|${side}|under|${ln}`, `${name} מתחת ל-${ln} ${nm}`, u, 1 - pov, fair2(u, o), stat + '-under', `הצפי שלנו ל${name} הוא ${(+mu).toFixed(1)} ${nm}, פחות מהליין באתר (${ln}).`); }
    for (const [ln, o1, o2] of L.hc || []) { const diff = new Map(); D.h.forEach((x, i) => D.a.forEach((y, j) => { diff.set(i - j, (diff.get(i - j) || 0) + x * y); }));
      const pHome = wl(d => Math.sign(d + ln), [...diff.entries()]), pAway = 1 - pHome, cat = stat === 'g' ? 'hc-g' : 'hc-o';
      const hl = (name, v) => v === 0 ? `${name} מנצחת ב${nm} (תיקו = החזר)` : `${name} ${v > 0 ? '+' : ''}${v} הנדיקאפ ${nm}`;
      add(stat, `${stat}|ah|home|${ln}`, hl(hn(f), ln), o1, pHome, fair2(o1, o2), cat, ahWhy(hn(f), an(f), ln, nm));
      add(stat, `${stat}|ah|away|${-ln}`, hl(an(f), -ln), o2, pAway, fair2(o2, o1), cat, ahWhy(an(f), hn(f), -ln, nm)); }
  };
  ladders('g', G.main); ladders('c', G.c); ladders('c1', G.c1); ladders('sh', G.sh); ladders('sot', G.sot);
  // תוצאה בקרנות (מי תקבל יותר קרנות): שלוש אפשרויות
  if (G.cr && dist.c) { const Hc = dist.c.h, Ac = dist.c.a; let ph = 0, pd = 0, pa = 0; Hc.forEach((x, i) => Ac.forEach((y, j) => { if (i > j) ph += x * y; else if (i === j) pd += x * y; else pa += x * y; }));
    const [r1, rx, r2] = G.cr; add('c', 'c|1x2|home|', `${hn(f)} תקבל יותר קרנות`, r1, ph, 1 / r1 / MARGIN, 'c-res', `לפי הממוצעים שלנו ${hn(f)} צפויה לקבל יותר קרנות מ${an(f)}.`); add('c', 'c|1x2|draw|', 'אותו מספר קרנות לשתי הקבוצות', rx, pd, 1 / rx / MARGIN, 'c-res', 'לפי החישוב שלנו הקרנות ייצאו שוות.'); add('c', 'c|1x2|away|', `${an(f)} תקבל יותר קרנות`, r2, pa, 1 / r2 / MARGIN, 'c-res', `לפי הממוצעים שלנו ${an(f)} צפויה לקבל יותר קרנות מ${hn(f)}.`); }
  // ----- שערים: תוצאה, כפולה, שתיהן כובשות, צירופים -----
  const D = dist.g; if (!D) continue;
  const M = G.main || {}, H = D.h, A = D.a;
  const joint = fn => { let p = 0; H.forEach((ph, i) => A.forEach((pa, j) => { if (fn(i, j)) p += ph * pa; })); return p; };
  const DC = { '1X': (i, j) => i >= j, X2: (i, j) => i <= j, '12': (i, j) => i !== j }, DCN = { '1X': () => `${hn(f)} לא מפסידה`, X2: () => `${an(f)} לא מפסידה`, '12': () => 'בלי תיקו (יש מנצחת)' };
  for (const [k, o] of Object.entries(M.dc || {})) { if (!DC[k]) continue; const pm = joint(DC[k]); add('g', `g|dc|${k.toLowerCase()}|`, `${DCN[k]()} (${k})`, o, pm, 1 / o / MARGIN, k === '1X' ? 'dc-1x' : 'dc-' + k.toLowerCase(), (k === '1X' ? `ההימור מפסיד רק אם ${an(f)} מנצחת.` : k === 'X2' ? `ההימור מפסיד רק אם ${hn(f)} מנצחת.` : 'ההימור מפסיד רק אם המשחק נגמר בתיקו.')); }
  if (M.r) { const [w1, , w2] = M.r; add('g', 'g|1x2|home|', `${hn(f)} מנצחת`, w1, joint((i, j) => i > j), 1 / w1 / MARGIN, 'res', `לפי החישוב שלנו ${hn(f)} הפייבוריטית.`); add('g', 'g|1x2|away|', `${an(f)} מנצחת`, w2, joint((i, j) => i < j), 1 / w2 / MARGIN, 'res', `לפי החישוב שלנו ${an(f)} הפייבוריטית.`); }
  if (M.btts) { const py = joint((i, j) => i > 0 && j > 0); add('g', 'g|btts|yes|', 'שתי הקבוצות כובשות', M.btts[0], py, fair2(M.btts[0], M.btts[1]), 'btts', 'לפי החישוב שלנו לשתי הקבוצות יש סיכוי טוב לכבוש.'); add('g', 'g|btts|no|', 'לפחות קבוצה אחת לא כובשת', M.btts[1], 1 - py, fair2(M.btts[1], M.btts[0]), 'btts', 'לפי החישוב שלנו יש סיכוי טוב שלפחות קבוצה אחת לא תכבוש.'); }
  for (const [grp, arr, tag] of [['dct', M.dct, 'dc'], ['rt', M.rt, 'rt']]) for (const [r, ou, ln, o] of arr || []) {
    const res = { '1X': DC['1X'], X2: DC.X2, '12': DC['12'], Win1: (i, j) => i > j, Win2: (i, j) => i < j, Draw: (i, j) => i === j }[r]; if (!res) continue;
    const pm = joint((i, j) => res(i, j) && (ou === 'O' ? i + j > ln : i + j < ln)); const side = ({ '1X': '1x', X2: 'x2', '12': '12', Win1: 'home', Win2: 'away', Draw: 'draw' })[r] + '_' + (ou === 'O' ? 'over' : 'under');
    const who = ({ '1X': `${hn(f)} לא מפסידה`, X2: `${an(f)} לא מפסידה`, '12': 'יש מנצחת', Win1: `${hn(f)} מנצחת`, Win2: `${an(f)} מנצחת`, Draw: 'תיקו' })[r];
    const cat = ['1X', 'X2'].includes(r) && ou === 'U' ? 'combo-not-lose-under' : ['1X', 'X2'].includes(r) ? 'combo-not-lose-over' : 'combo';
    add('g', `g|combo|${side}|${ln}`, `${who} וגם ${ou === 'O' ? 'מעל' : 'מתחת ל-'}${ou === 'O' ? ' ' : ''}${ln} שערים`, o, pm, 1 / o / (MARGIN + 0.02), cat, `צירוף: ${who}, והצפי שלנו הוא ${E.g.total != null ? E.g.total : (E.g.h + E.g.a).toFixed(1)} שערים בסך הכל (הקו ${ln}).`);
  }
}

// ---------- בניית טפסים ----------
const ilMin = ts => { const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(ts * 1000)); return +p.find(x => x.type === 'hour').value * 60 + +p.find(x => x.type === 'minute').value; };
const hhmm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const ilDow = ts => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', weekday: 'short' }).format(new Date(ts * 1000));
const gid = c => String(c.f.id), legSig = c => gid(c) + '|' + c.key;
const famOf = c => c.stat === 'g' ? (c.key.startsWith('g|combo') || c.key.startsWith('g|dc') || c.key.startsWith('g|1x2') || c.key.startsWith('g|btts') ? 'res' : 'goals') : c.stat;
// בוחר 3 הימורים מרשימת מועמדים: קודם ממשחקים שונים, אחר כך (אם צריך) הימור שני מאותו משחק על מדד אחר; מוריד את הרף בהדרגה
function pick3(pool0, avoid = new Set(), avoidGames = new Set()) {
  const pool = pool0.filter(c => c.odds >= 1.4);   // הימור בודד במשחק: יחס 1.4 לפחות
  for (const min of [0.58, 0.55, 0.52, 0.5]) {
    const L = pool.filter(c => c.pb >= min && !avoid.has(legSig(c))).sort((a, b) => b.rank - a.rank), out = [], games = new Set();
    for (const c of L) { if (out.length === 3) break; if (games.has(gid(c)) || avoidGames.has(gid(c))) continue; out.push(c); games.add(gid(c)); }
    for (const c of L) { if (out.length === 3) break; if (games.has(gid(c)) && avoidGames.has(gid(c))) continue; if (out.some(x => legSig(x) === legSig(c))) continue; if (out.some(x => gid(x) === gid(c) && famOf(x) === famOf(c))) continue; if (out.filter(x => gid(x) === gid(c)).length >= 2) continue; out.push(c); games.add(gid(c)); }
    if (out.length === 3) return out;
  }
  return [];
}
// נימוק שמבין את המשחק: איזה משחק זה, מה הנתונים של הקבוצות (תמיד "בממוצע"), חיסורים, ולמה דווקא ההימור הזה
const cl = x => String(x || '').replace(/[⁦-⁩]/g, '').trim(), endDot = x => /[.!?]$/.test(x) ? x : x + '.';
function whyOf(c) {
  const S = (c.f.story || []).map(cl), pick = re => S.find(x => re.test(x)) || '';
  const nature = S[0] || '', goals = pick(/^בשערים/), corners = pick(/קרנות/), shots = pick(/^בבעיטות/), inj = pick(/^חיסורים/), form = pick(/ניצחונות ב-|בלי ניצחון|מרגישה/);
  const parts = c.stat === 'g' ? [nature, goals, c.note, inj, c.why] : c.stat === 'c' ? [nature, corners, c.note, c.why] : [shots, c.note, c.why];
  const seen = new Set(), out = [];
  for (const p of parts) { const t = cl(p); if (!t || seen.has(t)) continue; seen.add(t); out.push(endDot(t)); }
  return out.slice(0, 4).join(' ');
}
const toLeg = c => ({ sport: 'f', id: c.f.id, key: c.key, label: c.label, odds: c.odds, score: (pb => pb >= 0.8 ? 10 : pb >= 0.74 ? 9 : pb >= 0.69 ? 8 : pb >= 0.62 ? 7 : 6)(c.pb), fb: c.G.url, p: c.pb, ev: +(c.pb * c.odds - 1).toFixed(3), why: whyOf(c) });
if (process.env.FB_DUMP) fs.writeFileSync(path.join(ROOT, 'data', 'cache', 'fb-cands-' + date + '.json'), JSON.stringify(cands.filter(c => c.pb >= 0.55 || c.stat === "sh" || c.stat === "sot").map(c => toLeg(c)), null, 1));
if (process.env.FB_DEBUG) { const m = {}; for (const c of cands) { const k = c.f.home.name + '-' + c.f.away.name; (m[k] = m[k] || []).push(c); } for (const [k, L] of Object.entries(m)) if (new RegExp(process.env.FB_DEBUG === '1' ? 'XXXX' : process.env.FB_DEBUG).test(k)) console.log(k, L.length, 'pb>=.6:', L.filter(c => c.pb >= 0.6).length, L.filter(c => c.pb >= 0.55 && c.odds >= 1.2).sort((x, y) => y.pb - x.pb).slice(0, 14).map(c => c.label + '@' + c.odds + ' pb' + c.pb + ' ev' + (c.pb * c.odds - 1).toFixed(2)).join(' ; ')); }
const total = L => Math.round(L.reduce((p, c) => p * c.odds, 1) * 100) / 100;
console.log('FX', [...new Map(matched.map(m => [String(m.f.id), m.f])).values()].sort((a, b) => a.ts - b.ts).map(f => hhmm(ilMin(f.ts)) + ' ' + f.home.name + '–' + f.away.name).join(' | '));
const spec = { date, strong: {}, second: {}, win: [], fixed: [] }, seen = new Set(), sigOf = L => L.map(legSig).sort().join(',');
// טפסים חזקים: 3 משחקים. בכל משחק נבחר ההימור החזק ביותר, מכל סוג (תוצאה, שערים, קרנות, בעיטות, צירופים).
// הימור שני באותו משחק נוסף רק אם הוא גם חזק (רף גבוה יותר), מסוג שונה (לא שני הימורי תוצאה, ולא שני הימורים על אותו מדד), לא סותר את הראשון, ושניהם יחד עדיין סבירים.
// אם אין הימור שני חזק, המשחק נשאר עם הימור אחד, ובמשחק אחר אפשר שיהיו שניים.
const CAP_WIN = 4, CAP_LEAGUE = 3, CAP_HIGH = 1, MAX_EXPO = 2;
const PAIR_MIN = 0.6, PAIR_JOINT_MIN = 0.36;
const grpOf = c => c.key.split('|')[1], resFam = c => ['dc', '1x2', 'combo'].includes(grpOf(c));
const famKey = c => resFam(c) ? 'res' : c.stat + '|' + grpOf(c);
const predOf = key => { const [st, grp, side, ln] = key.split('|'), L = parseFloat(ln);
  if (st !== 'g') return null;
  if (grp === 'total') return side === 'over' ? (i, j) => i + j > L : (i, j) => i + j < L;
  if (grp === 'home') return side === 'over' ? (i) => i > L : (i) => i < L;
  if (grp === 'away') return side === 'over' ? (i, j) => j > L : (i, j) => j < L;
  if (grp === 'ah') return side === 'home' ? (i, j) => i - j + L > 0 : (i, j) => j - i + L > 0;
  if (grp === 'dc') return { '1x': (i, j) => i >= j, x2: (i, j) => i <= j, '12': (i, j) => i !== j }[side] || null;
  if (grp === '1x2') return side === 'home' ? (i, j) => i > j : (i, j) => i < j;
  if (grp === 'btts') return side === 'yes' ? (i, j) => i > 0 && j > 0 : (i, j) => !(i > 0 && j > 0);
  if (grp === 'combo') { const [r, ou] = side.split('_'), res = { '1x': (i, j) => i >= j, x2: (i, j) => i <= j, '12': (i, j) => i !== j, home: (i, j) => i > j, away: (i, j) => i < j, draw: (i, j) => i === j }[r]; return res ? (i, j) => res(i, j) && (ou === 'over' ? i + j > L : i + j < L) : null; }
  return null; };
// סיכוי שני ההימורים יחד: בשערים לפי חישוב משותף של התוצאה, אחרת כפל (קרנות ובעיטות בלתי תלויות בשערים בקירוב)
function pairProb(x, y) {
  if (x.dist && y.dist) { const px = predOf(x.key), py = predOf(y.key); if (px && py) { let p = 0; x.dist.h.forEach((ph, i) => x.dist.a.forEach((pa, j) => { if (px(i, j) && py(i, j)) p += ph * pa; }));
    const mx = Math.max(0.01, x.pm), my = Math.max(0.01, y.pm); return Math.min(0.95, p * (x.pb / mx) * (y.pb / my)); } }
  return x.pb * y.pb; }
// שני הימורי שערים באותו משחק שאחד כמעט גורר את השני (למשל "מעל 2.5 שערים" ו"יש מנצחת וגם מעל 2.5 שערים") הם אותו הימור פעמיים: היחס עולה מעט והסיכוי כמעט לא יורד. לא באותו טופס.
const impliedPair = (x, y) => { if (!x.dist || !y.dist) return false; const px = predOf(x.key), py = predOf(y.key); if (!px || !py) return false; let a = 0, b = 0, ab = 0;
  x.dist.h.forEach((ph, i) => x.dist.a.forEach((pa, j) => { const w = ph * pa, X = px(i, j), Y = py(i, j); if (X) a += w; if (Y) b += w; if (X && Y) ab += w; }));
  return ab >= 0.9 * Math.min(a, b); };
function pickGames(pool, avoidGames = new Set(), nGames = 3) {
  // כללי יחס: הימור בודד במשחק לפחות 1.4. שני הימורים באותו משחק: כל אחד לפחות 1.2 ויחד לפחות 1.8.
  for (const min of [0.6, 0.57, 0.54, 0.5]) {
    const byGame = new Map();
    for (const c of pool.filter(c => c.pb >= min && !avoidGames.has(gid(c)))) (byGame.get(gid(c)) || byGame.set(gid(c), []).get(gid(c))).push(c);
    const opts = [];
    for (const L of byGame.values()) {
      L.sort((x, y) => y.rank - x.rank);
      let pair = null;
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const x = L[i], y = L[j];
        if (x.key === y.key || famKey(x) === famKey(y) || impliedPair(x, y) || Math.min(x.pb, y.pb) < PAIR_MIN || x.odds * y.odds < 1.8) continue;
        const p = pairProb(x, y); if (p < PAIR_JOINT_MIN) continue; if (!pair || p > pair.p) pair = { p, legs: [x, y] }; }
      const single = L.find(c => c.odds >= 1.4);
      if (pair && (!single || pair.legs.some(c => c === single) || pair.p >= single.pb * 0.62)) opts.push({ sc: Math.max(pair.legs[0].pb, pair.legs[1].pb) + 0.04, legs: pair.legs });
      else if (single) opts.push({ sc: single.pb, legs: [single] });
    }
    opts.sort((x, y) => y.sc - x.sc);
    if (opts.length >= nGames) return opts.slice(0, nGames).flatMap(o => o.legs);
  }
  return [];
}

// טופס עם יחס כולל 3 לפחות (יעד 4-5): לכל משחק אפשרות של הימור בודד או זוג, ובוחרים את השילוב החזק ביותר שמגיע לטווח
// אותו כיוון באותו משחק (למשל "מתחת ל-2.5 קרנות במחצית" ו"מתחת ל-4.5 קרנות" של אותה קבוצה) הוא הימור כמעט זהה: לא בשני הימורים של אותו משחק ולא בשני טפסים
const effTok = c => { const [st, p2, p3, p4] = c.key.split('|'), opp = s => s === 'home' ? 'away' : 'home', fam = st === 'c1' ? 'c' : st; if (!['c', 'sot', 'sh', 'g'].includes(fam)) return null; if (p2 === 'ah') { const ln = Number(p4); if (!(Math.abs(ln) >= 1)) return null; return gid(c) + '|' + fam + '|' + (ln < 0 ? p3 : opp(p3)); } if (fam === 'g' || !['home', 'away'].includes(p2)) return null; return gid(c) + '|' + fam + '|' + (p3 === 'over' ? p2 : opp(p2)); };
const EV_MIN = -0.065, sideOf = c => c.key.split('|')[2];
// 7.12: שני הימורי שערים באותו כיוון (למשל "מתחת ל-2.5" עם "לפחות קבוצה אחת לא כובשת", "מעל 2.5" עם "יש מנצחת וגם מעל 1.5", או סך המשחק עם שערי קבוצה) הם כמעט אותו הימור, ולכן לעולם לא באותו משחק
const goalsDir = c => { const [st, grp, side] = c.key.split('|'); if (st !== 'g') return null; if (grp === 'total' || grp === 'home' || grp === 'away') return side; if (grp === 'btts') return side === 'yes' ? 'over' : 'under'; if (grp === 'combo') { const m = /(over|under)/.exec(c.key.slice(8)); return m ? m[1] : null; } return null; };
const goalsDup = (x, y) => { const a = goalsDir(x); return !!a && a === goalsDir(y); };
const redundant = (x, y) => (x.corner && y.corner) || goalsDup(x, y) || impliedPair(x, y) || (!globalThis.__LOOSE && effTok(x) && effTok(x) === effTok(y)) || (x.stat === 'g' && y.stat === 'g' && (grpOf(x) === 'ah' || grpOf(y) === 'ah')) || x.stat === y.stat && x.stat !== 'g' && sideOf(x) === sideOf(y) || (x.stat === 'g' && y.stat === 'g' && famKey(x) === famKey(y)) || (x.stat === 'g' && grpOf(x) === 'total' && grpOf(y) === 'home' && sideOf(x) === sideOf(y)) || (x.stat === 'g' && grpOf(y) === 'total' && grpOf(x) === 'home' && sideOf(x) === sideOf(y)) || (x.stat === 'g' && ['home','away'].includes(grpOf(x)) && grpOf(y) === 'total' && sideOf(x) === sideOf(y));
// העדפה לפי סוג הימור (הנחיית המשתמש 29.11: פחות קרנות, יותר מנצחת / לא מפסידה / שערים / בעיטות)
// אופי המשחק קובע אילו הימורים מתאימים: פייבוריטית ברורה (מנצחת / לא מפסידה / שערים שלה), משחק שקול (כפולה לצד החזק יותר), משחק פתוח (מעל שערים) או סגור (מתחת). המשקל לא משנה את הסיכוי, רק את העדיפות בבחירה
const typePref = c => { const ch = c.f.character, mw = ch && ch.mw; if (!mw || c.stat !== 'g') return 1; const [, grp, side] = c.key.split('|'), fav = Math.max(mw.h, mw.a), favHome = mw.h >= mw.a, o25 = ch.o25;
  if (grp === '1x2') return side === (favHome ? 'home' : 'away') ? (fav >= 0.5 ? 1.25 : 1.05) : 0.6;
  if (grp === 'dc') { const withFav = side === (favHome ? '1x' : 'x2'); if (side === '12') return fav >= 0.5 && o25 >= 0.55 ? 1.1 : 1; return fav >= 0.45 ? (withFav ? 1.2 : 0.8) : 1; }
  if ((grp === 'home' || grp === 'away') && side === 'over') return (grp === 'home') === favHome ? (fav >= 0.5 ? 1.12 : 1.04) : 0.9;
  if (grp === 'total' && o25 != null) return side === 'over' ? (o25 >= 0.62 ? 1.1 : o25 <= 0.45 ? 0.85 : 1) : (o25 <= 0.45 ? 1.1 : o25 >= 0.62 ? 0.85 : 1);
  if (grp === 'btts' && o25 != null) return side === 'yes' ? (o25 >= 0.62 ? 1.08 : 0.9) : (o25 <= 0.45 ? 1.05 : 0.9);
  return 1; };
for (const c of cands) c.rank += 0.1 * Math.log(typePref(c));   // גם סדר ההימורים בתוך משחק לפי אופי המשחק
const PREF = c => (c.corner ? 0.35 : (['sh', 'sot'].includes(c.stat) ? 1.25 : ['res', 'dc-1x', 'dc-x2', 'dc-12'].includes(c.cat) || c.key.split('|')[1] === '1x2' || c.key.split('|')[1] === 'dc' ? 1.2 : 1.05)) * typePref(c);   // 6.12 (משתמש): מעט קרנות; יותר שערים, מנצחת/לא מפסידה ובעיטות (בעיטות ובעיטות למסגרת: של שתי הקבוצות יחד ושל כל אחת לבד)
const BAND_MIN = 3, BAND_MAX = 5.3, BAND_MID = 4.4;
function gameOptions(pool, min) {
  const byGame = new Map();
  for (const c of pool.filter(c => c.pb >= (c.key.split('|')[1] === '1x2' ? min - 0.06 : min) && c.pb * c.odds - 1 >= (globalThis.__EVFLOOR != null ? globalThis.__EVFLOOR : globalThis.__EVLOW ? -0.2 : EV_MIN) - (c.stat === 'sh' || c.stat === 'sot' ? 0.025 : 0))) (byGame.get(gid(c)) || byGame.set(gid(c), []).get(gid(c))).push(c);
  const res = [];
  for (const L of byGame.values()) {
    L.sort((x, y) => y.rank - x.rank);
    const ch = []; const single = L.find(c => c.odds >= (['1x2', 'dc', 'combo'].includes(c.key.split('|')[1]) ? 1.3 : 1.4));   // מנצחת / לא מפסידה / צירוף: הימור בודד מ-1.3 (הפייבוריטיות מתומחרות נמוך)
    if (single) ch.push({ sc: single.pb, pj: single.pb, legs: [single], o: single.odds });
    let pair = null;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const x = L[i], y = L[j];
      if (x.key === y.key || ['sh', 'sot'].includes(x.stat) || ['sh', 'sot'].includes(y.stat) || famKey(x) === famKey(y) || redundant(x, y) || Math.min(x.pb, y.pb) < PAIR_MIN || x.odds * y.odds < 1.8) continue;
      const p = pairProb(x, y); if (p < PAIR_JOINT_MIN) continue; if (!pair || p > pair.p) pair = { p, legs: [x, y] }; }
    if (pair && globalThis.__TRIPLE) { let t3 = null; for (const z of L) { if (pair.legs.includes(z) || ['sh', 'sot'].includes(z.stat) || z.pb < PAIR_MIN || pair.legs.some(q => q.key === z.key || famKey(q) === famKey(z) || redundant(q, z))) continue; const pj = pair.p * z.pb * 0.95; if (pj >= 0.3 && (!t3 || pj > t3.pj)) t3 = { z, pj }; } if (t3) ch.push({ sc: Math.max(...pair.legs.map(c => c.pb), t3.z.pb), pj: t3.pj, legs: [...pair.legs, t3.z], o: pair.legs[0].odds * pair.legs[1].odds * t3.z.odds }); }
    if (pair) ch.push({ sc: Math.max(pair.legs[0].pb, pair.legs[1].pb) + 0.04, pj: pair.p, legs: pair.legs, o: pair.legs[0].odds * pair.legs[1].odds });
    for (const o of ch) o.pw = o.pj * o.legs.reduce((p, l) => p * PREF(l), 1);   // משקל העדפה: קרנות פחות, מנצחת/לא מפסידה/שערים/בעיטות יותר (הסיכוי האמיתי pj לא משתנה)
    if (ch.length) res.push({ best: Math.max(...ch.map(c => c.sc)), ch });
  }
  return res.sort((a, b) => b.best - a.best).slice(0, 8);
}
const riskFam = c => { const p = c.key.split('|'); if (p[2] === 'over' || (p[0] === 'sh' || p[0] === 'sot') && p[2] === 'over') return p[0] + '-over'; if (p[2] === 'under') return p[0] + '-under'; return null; };
// קודם בלי שני הימורים בכיוון זהה באותו משחק; רק אם אי אפשר להגיע ליחס 3 (למשל שני משחקים בלבד), מתירים אותם
function bandPick(...a) { for (const ml of [3, 4, 99]) { globalThis.__MAXLEGS = ml; const L = bandPickCaps(...a); globalThis.__MAXLEGS = 0; if (L.length) return L; } return []; }   // טופס של עד 3 הימורים; 4 ויותר רק אם אי אפשר אחרת
function bandPickCaps(...a) { for (const cap of (globalThis.__CAPS || [0.5, 1])) { globalThis.__CCAP = cap; try { const L = bandPickChain(...a); if (L.length) return L; } finally { globalThis.__CCAP = 0; } } return []; }   // 7.12: לכל היותר הימור קרנות אחד בטופס (קודם בלי בכלל). אין טופס כזה: לא בונים עוד טופס. שני הימורי קרנות מאותו משחק אסורים תמיד
function bandPickChain(...a) { let L = bandPick0(...a); if (!L.length) { globalThis.__LOOSE = true; try { L = bandPick0(...a); if (!L.length) { globalThis.__TRIPLE = true; L = bandPick0(...a); } if (!L.length) { globalThis.__EVLOW = true; L = bandPick0(...a); } } finally { globalThis.__LOOSE = false; globalThis.__TRIPLE = false; globalThis.__EVLOW = false; } } return L; }
function bandPick0(pool, avoidGames = new Set(), maxGames = 4, minG = 2) {
  pool = pool.filter(c => !avoidGames.has(gid(c)));
  for (const min of [0.6, 0.57, 0.54, 0.5]) {
    const G = gameOptions(pool, min); if (G.length < minG) continue;
    let best = null;
    const rec = (i, pick, tot, n) => {
      if (i === G.length) { if (n >= minG && tot >= (globalThis.__BMIN || BAND_MIN)) { const sc = pick.reduce((s, o) => s + Math.log(o.pw || o.pj), 0) - 0.06 * pick.reduce((t, q) => t + q.legs.length, 0) + (globalThis.__COVER || 0) * n; if (!best || sc > best.sc) best = { sc, pick: pick.slice(), tot }; } return; }
      rec(i + 1, pick, tot, n);
      if (n < maxGames) for (const o of G[i].ch) { if (!globalThis.__BMIN && pick.reduce((t, q) => t + q.legs.length, 0) + o.legs.length > (globalThis.__MAXLEGS || 99)) continue; if (pick.reduce((t, q) => t + q.legs.filter(l => l.corner).length, 0) + o.legs.filter(l => l.corner).length > (globalThis.__CCAP || 99)) continue; const fam = o.legs.map(riskFam).filter(Boolean), cnt = {}; for (const q of pick) for (const l of q.legs) { const r = riskFam(l); if (r) cnt[r] = (cnt[r] || 0) + 1; }
        if (fam.some(x => (cnt[x] || 0) + fam.filter(y => y === x).length > 1)) continue;   // לא יותר מהימור אחד מאותה משפחה מתואמת בטופס (למשל מעל קרנות)
        pick.push(o); rec(i + 1, pick, tot * o.o, n + 1); pick.pop(); }
    };
    rec(0, [], 1, 0);
    if (best) return best.pick.flatMap(o => o.legs);
  }
  return [];
}
// יום ליגת האלופות: טפסי חזק/שני רק מליגת האלופות של 22:00; טופס 19:45 נפרד (קבוע); שאר הליגות בטפסים נפרדים (שעות + טופס ליגה)
// מפעלי אירופה (ליגת האלופות, הליגה האירופית, קונפרנס ליג): כל מפעל בנפרד, ובכל מפעל טופס חזק לפחות לכל שעת משחקים (19:45 ו-22:00). המפעל הראשי של היום (אלופות, אחרת אירופית, אחרת קונפרנס) בונה את החזק והשני ממשחקי 22:00 שלו.
const CUPS = [{ lg: 2, he: 'ליגת האלופות' }, { lg: 3, he: 'הליגה האירופית' }, { lg: 848, he: 'קונפרנס ליג' }], CUP_LG = new Set(CUPS.map(c => c.lg));
const futureCup = lg => matched.some(m => Number(m.f.lg) === lg && m.f.ts * 1000 > Date.now()), activeCups = CUPS.filter(c => futureCup(c.lg)), cupDay = activeCups.length > 0, MAIN = activeCups[0];
const SLOTS = [{ from: 19 * 60 + 15, to: 20 * 60 + 15, label: '19:45' }, { from: 21 * 60 + 30, to: 22 * 60 + 30, label: '22:00' }];
const isMain = c => MAIN && Number(c.f.lg) === MAIN.lg, lateMain = c => isMain(c) && ilMin(c.f.ts) >= SLOTS[1].from;
const mainPool = !cupDay ? cands : (cands.filter(lateMain).length >= 6 ? cands.filter(lateMain) : cands.filter(isMain));
// הטופס החזק והשני: רק הימורים שהסיכוי שלנו מכסה את המחיר (שווי לא שלילי). הימור ביחס נמוך שנבחר רק לפי סטטיסטיקה, בלי שהסיכוי מצדיק את היחס, לא נכנס אליהם
const bandPickStrict = (pool, avoid) => { for (const fl of [-0.045, -0.065]) { globalThis.__EVFLOOR = fl; try { const L = bandPick(pool, avoid); if (L.length) return L; } finally { globalThis.__EVFLOOR = null; } } return []; };
let strong = bandPickStrict(mainPool);
if (strong.length) { spec.strong.f = strong.map(toLeg); seen.add(sigOf(strong)); }
const strongGames = new Set(strong.map(gid));
let second = bandPickStrict(mainPool, strongGames);
// כלל: אותו הימור (משחק+סוג+קו) לא מופיע בשני טפסים באותו יום. אחרי החזק והשני, כל טופס אחר נבנה בלי ההימורים שכבר נבחרו
// אותו כיוון באותו משחק בשני טפסים נחשב כפילות (למשל "ברצלונה -3 קרנות" ו"סבאח מתחת ל-3.5 קרנות" = שניהם "ברצלונה שולטת בקרנות")
const USED = new Set(), TOK = new Set(), markUsed = L => L.forEach(c => { USED.add(legSig(c)); const k = effTok(c); if (k) TOK.add(k); });
const notUsed = c => { if (USED.has(legSig(c))) return false; const k = effTok(c); return !(k && TOK.has(k)); };
{ // הימורים שכבר בטפסים נעולים (שמשחק שלהם התחיל) לא חוזרים בטפסים חדשים של אותו יום
  try { const sd = (readJson(path.join(ROOT, 'data', 'slips.json')).days || []).find(d => d.date === date), lk = new Set(), walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o.legs)) { if (o.legs.some(l => l.ts * 1000 < Date.now())) o.legs.forEach(l => lk.add(String(l.id) + '|' + l.key)); return; } Object.values(o).forEach(walk); }; if (sd) { walk(sd.k || {}); markUsed(cands.filter(c => lk.has(gid(c) + '|' + c.key))); } } catch (e) { /* בלי נעולים */ } }
markUsed([...strong, ...second]);
if (second.length) { spec.second.f = second.map(toLeg); seen.add(sigOf(second)); }
// טפסי שעות: צברים של עד שעה וחצי בין תחילות המשחקים
{ const fx = [...new Map(matched.map(m => [String(m.f.id), m.f])).values()].filter(f => f.ts * 1000 > Date.now() && !(cupDay && CUP_LG.has(Number(f.lg)))).sort((a, b) => a.ts - b.ts);   // ביום אלופות: ליגת האלופות רק בטפסים הקבועים (19:45 / 22:00)
  const starts = [...new Set(fx.map(f => f.ts))], usedG = new Set(), tsOf = new Map(fx.map(f => [String(f.id), f.ts]));
  // כל משחק מופיע בטופס שעות אחד בלבד (בלי הימורים או משחקים שחוזרים בין טפסים)
  for (const st of [...starts, ...starts]) { const ids = new Set(fx.filter(f => f.ts >= st && f.ts - st <= 60 * 60).map(f => String(f.id)).filter(x => !usedG.has(x)));
    if (ids.size < 2) continue;
    const L = bandPick(cands.filter(c => ids.has(gid(c)) && notUsed(c))); if (!L.length) continue; markUsed(L);
    const gs = [...new Set(L.map(gid))]; gs.forEach(x => usedG.add(x)); seen.add(sigOf(L));
    const tm = gs.map(x => ilMin(tsOf.get(x))), a = Math.min(...tm), b = Math.max(...tm);
    spec.win.push({ label: (cupDay ? 'ליגות אחרות · ' : '') + (a === b ? 'משחקי ' + hhmm(a) : 'משחקי ' + hhmm(a) + '–' + hhmm(b)), legs: L.map(toLeg) }); } }
{ const cnt = {}; for (const w of spec.win) { cnt[w.label] = (cnt[w.label] || 0) + 1; if (cnt[w.label] > 1) w.label += ' (' + cnt[w.label] + ')'; } }
spec.win.sort((x, y) => x.label.localeCompare(y.label));
// טפסים קבועים: בונדסליגה שבת 16:30, פרמייר ליג שבת 17:00
for (const R of [{ lg: 78, dow: 'Sat', from: 16 * 60 + 15, to: 16 * 60 + 45, label: 'בונדסליגה · שבת 16:30' }, { lg: 39, dow: 'Sat', from: 16 * 60 + 45, to: 17 * 60 + 15, label: 'פרמייר ליג · שבת 17:00' }]) {
  const poolR = cands.filter(c => notUsed(c) && Number(c.f.lg) === R.lg && (!R.dow || ilDow(c.f.ts) === R.dow) && ilMin(c.f.ts) >= R.from && ilMin(c.f.ts) <= R.to); let L = bandPick(poolR); if (!L.length && poolR.length) { globalThis.__TRIPLE = true; L = bandPick(poolR); globalThis.__TRIPLE = false; } if (L.length && !seen.has(sigOf(L))) { spec.fixed.push({ label: R.label, legs: L.map(toLeg) }); seen.add(sigOf(L)); markUsed(L); } }
// מפעלי אירופה: טופס חזק לכל מפעל בכל שעה (19:45 ו-22:00), כל מפעל בנפרד. במפעל הראשי טפסי 22:00 הם החזק והשני (בלי העתק נוסף)
if (cupDay) spec.labels = { strong: MAIN.he + ' · משחקי 22:00', second: MAIN.he + ' · משחקי 22:00' };
// כמה טפסים בכל שעה: לא מתקמצנים. לפי מספר המשחקים בשעה: 5+ משחקים עד 3 טפסים, 2-4 משחקים עד 2, משחק אחד טופס אחד. כל טופס נוסף בנוי מהימורים שעוד לא נבחרו (בלי כפילויות), ובעדיפות למשחקים שעוד לא הופיעו בטופס של אותה שעה.
for (const C of activeCups) for (const S of SLOTS) {
  const inSlot = c => Number(c.f.lg) === C.lg && ilMin(c.f.ts) >= S.from && ilMin(c.f.ts) <= S.to, nGames = new Set(cands.filter(inSlot).map(gid)).size;
  if (!nGames) continue;
  const mainLate = C === MAIN && S.label === '22:00' && cands.filter(lateMain).length >= 6;   // שם החזק והשני כבר שני טפסים
  const target = nGames >= 5 ? 3 : nGames >= 2 ? 2 : 1; let have = mainLate ? 2 : 0, slotGames = new Set(mainLate ? [...strong, ...second].map(gid) : []);
  for (let n = have; n < target; n++) {
    const pool = cands.filter(c => notUsed(c) && inSlot(c)); if (!pool.length) break;
    const pick = avoid => { let L = bandPick(pool, avoid); if (!L.length) { globalThis.__TRIPLE = true; L = bandPick(pool, avoid); globalThis.__TRIPLE = false; } if (!L.length && !avoid.size) { globalThis.__TRIPLE = true; L = bandPick(pool, new Set(), 4, 1); globalThis.__TRIPLE = false; } return L; };
    let L = slotGames.size ? pick(slotGames) : []; if (!L.length) L = pick(new Set()); if (!L.length && n === 0) { globalThis.__CAPS = [2]; try { L = pick(new Set()); } finally { globalThis.__CAPS = null; } }
    if (!L.length || seen.has(sigOf(L))) break;
    spec.fixed.push({ label: C.he + ' · משחקי ' + S.label + (n > 0 ? ' (' + (n + 1) + ')' : ''), legs: L.map(toLeg) }); seen.add(sigOf(L)); markUsed(L); L.forEach(c => slotGames.add(gid(c))); }
}
// טופס חזק לכל ליגה (גם אם יש רק שלושה משחקים; בליגה עם פחות משלושה משחקים משלימים מהימור שני באותו משחק)
// ליגת העל והליגה הלאומית של ישראל באותו טופס ליגה (שתיהן ביחד, כי לכל אחת יש רק כמה משחקים באותה שעה)
const lgGroup = lg => lg === 383 ? 382 : lg;
for (const lg of [...new Set(matched.map(m => lgGroup(Number(m.f.lg))))]) {
  if (cupDay && CUP_LG.has(lg)) continue;
  let L; if (lg === 382) { globalThis.__COVER = 0.4; try { L = bandPick(cands.filter(c => lgGroup(Number(c.f.lg)) === lg && notUsed(c)), new Set(), 6, 2); } finally { globalThis.__COVER = 0; } } else L = bandPick(cands.filter(c => lgGroup(Number(c.f.lg)) === lg && notUsed(c))); if (!L.length || seen.has(sigOf(L))) continue; seen.add(sigOf(L)); markUsed(L);
  const lgs = [...new Set(L.map(c => Number(c.f.lg)))], has383 = matched.some(m => Number(m.f.lg) === 383), has382 = matched.some(m => Number(m.f.lg) === 382), info = LEAGUES.find(l => l.id === lg);
  const name = lg === 382 && has383 && has382 ? 'ליגת העל והליגה הלאומית' : lg === 382 && has383 && !has382 ? 'ליגת העל' : (info ? info.he : 'ליגה ' + lg);
  spec.fixed.push({ kind: 'league', label: name + ' · כל משחקי היום', legs: L.map(toLeg) }); }
// טפסי יחס גבוה (בלי תקרה ליחס): משחקים רבים יותר, כל הימור מהסוגים הטובים והסבירים ביותר שנשארו. הסיכוי שלהם נמוך מטבעו, ולכן רק שניים ביום
for (const H of [{ min: 8, max: 5, label: 'יחס גבוה · כל משחקי היום' }, { min: 16, max: 7, label: 'יחס גבוה (2) · כל משחקי היום' }]) {
  const pool = cands.filter(c => notUsed(c) && !(cupDay && CUP_LG.has(Number(c.f.lg))) && c.f.ts * 1000 > Date.now()); if (new Set(pool.map(gid)).size < 4) continue;
  const avoid = new Set(spec.fixed.filter(x => /^יחס גבוה/.test(x.label)).flatMap(x => x.legs.map(l => String(l.id))));
  globalThis.__BMIN = H.min; globalThis.__CAPS = [1, 2]; let L = []; try { L = bandPick(pool, avoid, H.max, 3); } finally { globalThis.__BMIN = 0; globalThis.__CAPS = null; }
  if (L.length && !seen.has(sigOf(L))) { spec.fixed.push({ label: H.label, legs: L.map(toLeg) }); seen.add(sigOf(L)); markUsed(L); } }
// פחות טפסים, טובים יותר (29.11): מאזן הטפסים ירד כי בנינו יותר מדי טפסים בינוניים. כל טופס הוא הימור עם יתרון שלילי לבית, ולכן כל טופס מיותר מגדיל את ההפסד.
// משאירים את הטפסים הסבירים ביותר: עד 4 טפסי שעות, עד 3 טפסי ליגה, וטופס יחס גבוה אחד. החזק, השני, טפסי המפעלים האירופיים והקבועים של שבת נשארים תמיד.
{ const pj = w => w.legs.reduce((p, l) => p * (l.p > 0 ? l.p : 0.6), 1), dropped = [], expo = new Map(), gids = w => [...new Set(w.legs.map(l => String(l.id)))];
  const isCup = x => /משחקי \d{1,2}:\d{2}/.test(x.label || '') || /שבת/.test(x.label || '');   // טפסי מפעלים אירופיים והקבועים של שבת: לא נוגעים
  const bump = w => gids(w).forEach(g => expo.set(g, (expo.get(g) || 0) + 1)), fits = w => gids(w).every(g => (expo.get(g) || 0) < MAX_EXPO);
  // משחק לא מופיע ביותר מ-2 טפסים (30.11: ביום עם 9 משחקים הופיעו 8 טפסים, והמשחקים חזרו שוב ושוב). סדר עדיפות: חזק, שני, מפעלים, שעות, ליגה, יחס גבוה
  [...(spec.strong.f ? [{ legs: spec.strong.f }] : []), ...(spec.second.f ? [{ legs: spec.second.f }] : []), ...spec.fixed.filter(isCup)].forEach(bump);
  const nGames = new Set([...matched].filter(m => m.f.ts * 1000 > Date.now()).map(m => String(m.f.id))).size, budget = Math.max(4, Math.ceil(nGames * 0.45));   // תקרה לכמות הטפסים לפי מספר המשחקים
  let count = (spec.strong.f ? 1 : 0) + (spec.second.f ? 1 : 0) + spec.fixed.filter(isCup).length;
  const take = (L, cap) => { let n = 0; const kept = []; for (const w of L.slice().sort((x, y) => pj(y) - pj(x))) { if (n >= cap) { dropped.push(w); continue; } if (!fits(w) || count >= budget) { dropped.push(w); continue; } bump(w); n++; count++; kept.push(w); } return new Set(kept); };
  const keepWin = take(spec.win, CAP_WIN), keepLg = take(spec.fixed.filter(x => x.kind === 'league' && !isCup(x)), CAP_LEAGUE), keepHi = take(spec.fixed.filter(x => /^יחס גבוה/.test(x.label)), CAP_HIGH);
  spec.win = spec.win.filter(w => keepWin.has(w)); spec.fixed = spec.fixed.filter(x => isCup(x) || keepLg.has(x) || keepHi.has(x) || (x.kind !== 'league' && !/^יחס גבוה/.test(x.label)));
  if (dropped.length) console.log('טפסים שהוסרו (חזרה על אותם משחקים או עודף טפסים):', dropped.map(w => w.label).join(' | ')); }
fs.writeFileSync(path.join(ROOT, 'data', 'cache', `fb-spec-${date}.json`), JSON.stringify(spec, null, 1));
// יחסי fivebet האמיתיים לכל הימור (לפי משחק ומפתח הימור): האתר מציג רק אותם, בלי יחס משוער
{ const dir = path.join(ROOT, 'data', 'fbodds'), file = path.join(dir, date + '.json'); fs.mkdirSync(dir, { recursive: true });
  let old = {}; try { old = readJson(file).odds || {}; } catch (e) {}
  for (const [id, O] of Object.entries(fbAll)) old[id] = { ...(old[id] || {}), ...O };
  let oldRecs = []; try { oldRecs = readJson(file).recs || []; } catch (e) {}
  let oldLean = {}; try { oldLean = readJson(file).lean || {}; } catch (e) {}
  const lean = { ...oldLean }; for (const m of matched) { const id = String(m.f.id); if (m.f.ts * 1000 < Date.now() + 10 * 60e3 && !process.env.RECS_ALL) continue; lean[id] = cands.filter(c => gid(c) === id && c.pb >= 0.5 && c.odds >= 1.25).sort((x, y) => (y.pb * y.odds) - (x.pb * x.odds)).slice(0, 3).map(c => ({ key: c.key, label: c.label, odds: c.odds, ev: +(c.pb * c.odds - 1).toFixed(3), corner: !!c.corner })); }   // ההימורים הכי קרובים להמלצה בכל משחק (גם אם לא נכנסו): לדוח המשחק
  const startedIds = new Set(matched.filter(m => m.f.ts * 1000 <= Date.now()).map(m => String(m.f.id))), freshIds = new Set(cands.map(gid));
  const seenR = new Set(), pool0 = cands.filter(c => c.pb >= (c.key.split('|')[1] === '1x2' ? 0.52 : 0.6) && (c.odds >= 1.4 || (c.odds >= 1.25 && ['1x2', 'dc', 'combo'].includes(c.key.split('|')[1]))) && c.pb * c.odds - 1 >= EV_MIN).sort((x, y) => y.rank - x.rank).filter(c => { const k = gid(c) + '|' + c.key; if (seenR.has(k)) return false; seenR.add(k); return true; });
  // המלצות מאוזנות: קודם כל הסוגים שאינם קרנות (עד 2 למשחק), ואז קרנות: לכל היותר אחת למשחק, ולא יותר מכ-30% מהרשימה
  const perG = {}, perGC = {}, nonC = [], cor = [];
  for (const c of pool0) { const g = gid(c); if (!c.corner) { if ((perG[g] || 0) >= 2) continue; perG[g] = (perG[g] || 0) + 1; nonC.push(c); } }
  const capC = Math.max(2, Math.ceil(nonC.length * 0.18));
  for (const c of pool0) { if (!c.corner) continue; const g = gid(c); if ((perG[g] || 0) >= 2 || (perGC[g] || 0) >= 1 || cor.length >= capC) continue; perG[g] = (perG[g] || 0) + 1; perGC[g] = 1; cor.push(c); }
  const recs = [...nonC, ...cor].sort((x, y) => y.pb - x.pb).map(c => ({ id: c.f.id, key: c.key, label: c.label, odds: c.odds, p: c.pb, ev: +(c.pb * c.odds - 1).toFixed(3), sc: (pb => pb >= 0.84 ? 10 : pb >= 0.78 ? 9 : pb >= 0.72 ? 8 : pb >= 0.64 ? 7 : 6)(c.pb), why: whyOf(c) }));
  { let up = 0; for (let i = 0; i < recs.length; i++) { if (startedIds.has(String(recs[i].id))) continue; if (++up > 60) { recs.splice(i, 1); i--; } } }
  // המלצות של משחקים שכבר התחילו או נגמרו נשארות כמו שהיו, לא נמחקות
  for (const r of oldRecs) if (!freshIds.has(String(r.id)) || startedIds.has(String(r.id))) { const k = r.id + '|' + r.key; if (!seenR.has(k)) { seenR.add(k); recs.push(r); } }
  fs.writeFileSync(file, JSON.stringify({ updated: new Date().toISOString(), odds: old, recs, lean })); }

console.log(`משחקים מ-fivebet: ${games.length}, הותאמו: ${matched.length}${unmatched.length ? ', לא הותאמו: ' + unmatched.join('; ') : ''}`);
console.log(`הימורים אפשריים: ${cands.length}`);
const show = (n, L) => console.log(n.padEnd(34), L ? 'x' + (L.legs || L).length : '-');
const row = (n, legs) => console.log(`${n} (${total(legs)}):\n   ` + legs.map(c => `${c.label} [${c.f.home.name}–${c.f.away.name}] @${c.odds} pb${c.pb}`).join('\n   '));
if (strong.length) row('חזק', strong); if (second.length) row('שני', second);
console.log(`טפסי שעות: ${spec.win.length} · קבועים וליגות: ${spec.fixed.length} (${spec.fixed.map(x => x.label).join(' | ')})`);
