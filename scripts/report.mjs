// דוח מקצועי מלא לכל משחק כדורגל, נבנה מהנתונים בקובץ היום (כושר, סגנון, מאמנים, חיסורים, צפי, מול סוגי יריבות, הימורים שלנו והסיכונים).
// הדוח נכתב ל-fixture.report = { head, sections: [{ t, p: [פסקאות] }] } ומוצג באתר בעמוד המשחק. רץ אוטומטית בכל עדכון (auto.mjs), בלי Claude.
//   node scripts/report.mjs [DATE...]     (בלי תאריך: מהיום ועד 4 ימים קדימה)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { teamForm } from './teamform.mjs';
import { loadStories, teamId365, profile as storyProfile, fanLines } from './storyprofile.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const clean = x => String(x || '').replace(/[⁦-⁩]/g, '').trim();
const r1 = x => Math.round(x * 10) / 10, num = x => (x == null || Number.isNaN(x)) ? null : r1(x);
const TIER = { top: 'עליון', mid: 'אמצעי', bot: 'תחתון' };
const CUPS = new Set([2, 3, 848]);   // מפעלי אירופה
const lm = n => /^[A-Za-z]/.test(n) ? 'ל-' + n : 'ל' + n;
const gw = x => x == null ? '' : r1(x) === 1 ? 'שער אחד' : r1(x) + ' שערים';
const WDL = s => { const a = String(s || '').slice(0, 6).split(''); return { w: a.filter(x => x === 'W').length, d: a.filter(x => x === 'D').length, l: a.filter(x => x === 'L').length, n: a.length }; };
const plural = (n, one, many) => n === 1 ? one : n + ' ' + many;
const win = n => n === 0 ? 'בלי ניצחונות' : n === 1 ? 'ניצחון אחד' : n + ' ניצחונות', dr = n => n === 0 ? 'בלי תיקו' : n === 1 ? 'תיקו אחד' : n + ' תיקו', ls = n => n === 0 ? 'בלי הפסדים' : n === 1 ? 'הפסד אחד' : n + ' הפסדים';
const rec = (w, d, l) => [win(w), dr(d), ls(l)].join(', ');
// התוצאה הסבירה ביותר לפי פואסון (לצפי מקורב)
function modeScore(h, a) { const P = (m, k) => { let v = Math.exp(-m); for (let i = 1; i <= k; i++) v *= m / i; return v; }; let best = [0, 0, 0]; for (let i = 0; i <= 5; i++) for (let j = 0; j <= 5; j++) { const p = P(h, i) * P(a, j); if (p > best[2]) best = [i, j, p]; } return best[0] + '-' + best[1]; }
const posEffect = text => /שוער/.test(text) ? 'שוער חלופי: פחות ביטחון בהגנה ובמשחק האוויר' : /חלוץ|כנף|התקפה/.test(text) ? 'פחות איום בחלק הקדמי' : /קשר/.test(text) ? 'פחות שליטה והתקדמות באמצע' : /מגן|בלם|הגנה/.test(text) ? 'הגנה פחות יציבה' : 'שינוי בהרכב';

export function buildReport(f, ctx = {}) {
  const hn = clean(f.home.name), an = clean(f.away.name), E = f.exp || {}, ch = f.character || {}, mw = ch.mw || null, S = [];
  const lgInfo = (ctx.leagues || []).find(l => l.id === f.lg), lgName = lgInfo ? lgInfo.he : '';
  const sp = t => (t && t.splits) || {}, hr = sp(f.home).role, ar = sp(f.away).role, hall = sp(f.home).all, aall = sp(f.away).all;
  const time = new Date(f.ts * 1000).toLocaleTimeString('he-IL', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit' });
  const fav = mw ? Math.max(mw.h, mw.a) : null, favHome = mw ? mw.h >= mw.a : null, favName = favHome ? hn : an;
  const kind = !mw ? null : fav >= 0.62 ? 'clear' : fav >= 0.48 ? 'slight' : 'open';
  // 1. מסגרת
  { const p = [];
    p.push(`${lgName ? lgName + ' · ' : ''}${f.round ? 'מחזור ' + f.round + ' · ' : ''}${time}${f.venue ? ' · ' + clean(f.venue) : ''}${f.ref ? ' · שופט: ' + clean(f.ref) : ''}.`);
    if (f.home.rank && f.away.rank) p.push(`${CUPS.has(f.lg) ? 'בליגה המקומית: ' : ''}${hn} במקום ${f.home.rank} מתוך ${f.home.nTeams || ''}${f.home.ppg != null ? ' (בממוצע ' + num(f.home.ppg) + ' נקודות למשחק)' : ''}, ${an} במקום ${f.away.rank}${f.away.ppg != null ? ' (בממוצע ' + num(f.away.ppg) + ' נקודות למשחק)' : ''}.`);
    if (kind === 'clear') p.push(`${favName} פייבוריטית ברורה: ${favHome ? 'בבית, מול' : 'גם בחוץ, מול'} ${favHome ? an : hn}, ולכן אנחנו מצפים שתשלוט במשחק ותקבע את הקצב.`);
    else if (kind === 'slight') p.push(`${favName} עדיפה קצת, אבל זה לא משחק שנגמר מראש: ${favHome ? an : hn} יכולה לקחת נקודות.`);
    else p.push('משחק שקול, בלי פייבוריטית ברורה: כל אחת משלוש התוצאות אפשרית, ובמשחק כזה קשה לסמוך על הימור תוצאה ישיר.');
    if (mw && mw.d >= 0.3) p.push('הסיכוי לתיקו גבוה יחסית, ולכן "לא מפסידה" עדיף מ"מנצחת" כשיש יתרון קטן.');
    const rest = f.ctx && f.ctx.rest; if (rest && rest.h && rest.a) { const x = rest.h.days, y = rest.a.days; p.push(`ימי מנוחה מהמשחק הקודם: ${hn} ${x}, ${an} ${y}${Math.abs(x - y) >= 2 ? ' (פער שעשוי להשפיע על הכוח בסוף המשחק)' : ''}.`); }
    const stk = f.ctx && f.ctx.stakes; if (stk && (stk.h || stk.a)) p.push(`מה על הכף: ${[stk.h && hn + ': ' + (stk.h.text || stk.h), stk.a && an + ': ' + (stk.a.text || stk.a)].filter(Boolean).join(' · ')}.`);
    if (ch.label && !/^משחק אירופי$/.test(ch.label)) p.push('אופי המשחק: ' + ch.label + '.'); else if (ch.label && CUPS.has(f.lg) && !ctx.euro) p.push('משחק אירופי: הקבוצות נוטות להיות זהירות יותר, ולפעמים מסובבות שחקנים בין משחקי ליגה.');
    if (ch.lines) ch.lines.slice(1).forEach(x => { const t = clean(x); if (t && !/^משחק שקול/.test(t) && (CUPS.has(f.lg) || !/אירופה/.test(t)) && !(ctx.euro && /מסובבות/.test(t))) p.push(t); });
    S.push({ t: '🏟 מסגרת המשחק', p }); }
  // 1b. המשחק מול הליגה: המשחק הזה מול משחק רגיל באותה ליגה (מפרופיל הליגה שנבנה מהמשחקים שנגמרו), ומי מהקבוצות מושכת את המשחק לכיוון
  { const LP = (readJson(path.join(ROOT, 'data', 'knowledge', 'league-profiles.json'), {}).leagues || []).find(l => l.lg === f.lg), p = [];
    if (LP && LP.n >= 60 && E.g && E.c) {
      const tl = (v, base, d, hi, lo) => v >= base + d ? hi : v <= base - d ? lo : null, gT = E.g.total, cT = E.c.total, sT = E.sh && E.sh.total;
      const g = tl(gT, LP.goals, 0.45, 'פתוח יותר מהרגיל', 'סגור יותר מהרגיל'), c = tl(cT, LP.corners, 1.2, 'עם יותר קרנות מהרגיל', 'עם פחות קרנות מהרגיל'), sh = sT && LP.shots ? tl(sT, LP.shots, 3.5, 'עם הרבה בעיטות', 'עם מעט בעיטות') : null;
      p.push(`במשחק רגיל ב${lgName || 'ליגה הזאת'} (${LP.n} משחקים שנגמרו) יש בממוצע ${num(LP.goals)} שערים, ${num(LP.corners)} קרנות${LP.shots ? ' ו-' + num(LP.shots) + ' בעיטות' : ''} למשחק. הצפי שלנו למשחק הזה: ${num(gT)} שערים, ${num(cT)} קרנות${sT ? ' ו-' + num(sT) + ' בעיטות' : ''}.`);
      const bits = [g, c, sh].filter(Boolean); if (bits.length) p.push('לכן אנחנו רואים כאן משחק ' + bits.join(', ') + ': ההבדל בא מהשילוב בין הקבוצות ולא מהליגה לבד.'); else p.push('המשחק צפוי להיראות כמו משחק רגיל בליגה: הליגה והקבוצות מצביעות לאותו כיוון, ולכן אין סיבה לחפש כאן הימור חריג.');
      // מי מושכת: ההתקפה של הקבוצה מול הממוצע של הליגה לצד
      const pull = (nm, v, base, what) => v != null && base ? (v >= base * 1.25 ? nm + ' מושכת למעלה ' + what : v <= base * 0.75 ? nm + ' מושכת למטה ' + what : null) : null;
      const pl = [pull(hn, E.g.h, LP.home, 'את השערים (צפי ' + num(E.g.h) + ' לעומת ' + num(LP.home) + ' בממוצע של בית בליגה)'), pull(an, E.g.a, LP.away, 'את השערים (צפי ' + num(E.g.a) + ' לעומת ' + num(LP.away) + ' בממוצע של חוץ בליגה)'), pull(hn, E.c.h, LP.cH, 'את הקרנות (צפי ' + num(E.c.h) + ' לעומת ' + num(LP.cH) + ')'), pull(an, E.c.a, LP.cA, 'את הקרנות (צפי ' + num(E.c.a) + ' לעומת ' + num(LP.cA) + ')')].filter(Boolean);
      if (pl.length) p.push(pl.join('. ') + '.');
      if (LP.hw != null && mw) { const hHome = LP.hw - LP.aw; if (kind === 'clear' && favHome && hHome <= 0.05) p.push('שימו לב: בליגה הזאת יתרון הבית חלש (ניצחונות בית כמעט כמו ניצחונות חוץ), ולכן גם פייבוריטית בבית צריכה להיזהר מהימור מנצחת לבדו.'); else if (kind === 'clear' && !favHome && hHome >= 0.15) p.push('בליגה הזאת יתרון הבית חזק, ולכן העדיפות של האורחת צריכה להיות ברורה באמת כדי שנסמוך עליה בחוץ.'); }
    }
    S.push({ t: '🧬 המשחק מול הליגה', p }); }
  // 2. כושר ומצב
  { const p = [], teamLine = (nm, T, R, isHome) => {
      if (!T.form && !(T.all && T.all.n)) return `${nm}: אין לנו נתוני משחקים של הקבוצה (היא לא משחקת בליגה שבמעקב), ולכן אי אפשר לנתח כושר, בית וחוץ. הערכה כללית בלבד: לפי רמת הליגה שלה והדירוג.`;
      const w = WDL(T.form); let s = `${nm}: ב-${w.n || 6} המשחקים האחרונים ${rec(w.w, w.d, w.l)}${T.form ? ' (' + T.form + ')' : ''}.`;
      if (R && R.n && T.role) s += ` ${isHome ? 'בבית' : 'בחוץ'} (${R.n} משחקים): ${rec(T.role.w, T.role.d, T.role.l)}, כובשת בממוצע ${gw(R.st.g[0])} וסופגת ${gw(R.st.g[1])} למשחק.`;
      else if (T.all && T.all.n) s += ` בכל המשחקים: כובשת בממוצע ${gw(T.all.st.g[0])} וסופגת ${gw(T.all.st.g[1])}.`;
      return s; };
    p.push(teamLine(hn, f.home, hr, true)); p.push(teamLine(an, f.away, ar, false));
    (f.story || []).map(clean).filter(x => /מתקשה|מתעוררת|ללא ניצחון|רצף|בלי ניצחון|מאז/.test(x)).slice(0, 3).forEach(x => p.push(x));
    S.push({ t: '📈 כושר ומצב', p }); }
  // 2b. מה באמת קורה: מומנטום ותמונת המשחקים האחרונים (נבנה מיומן המשחקים של כל קבוצה: מי היריבה, בית/חוץ, שליטה בבעיטות ובקרנות מול התוצאה)
  { const FH = teamForm(f.home.log, true), FA = teamForm(f.away.log, false), p = [], dd = ts => new Date(ts * 1000).toLocaleDateString('he-IL', { timeZone: 'Asia/Jerusalem', day: 'numeric', month: 'numeric' });
    const tierWord = t => t === 'top' ? 'מהצמרת' : t === 'bot' ? 'מהתחתית' : 'מהאמצע', rw = r => r === 'W' ? 'ניצחה' : r === 'D' ? 'תיקו' : 'הפסידה';
    const one = (nm, F, isHome) => { if (!F) return;
      const bits = [], g = F.w.g, gs = F.s.g; if (g.for != null && gs.for != null) { const d = g.for - gs.for; bits.push(d >= 0.4 ? 'כובשת לאחרונה יותר מהרגיל (' + gw(g.for) + ' למשחק בשקלול המשחקים האחרונים, לעומת ' + gw(gs.for) + ' בכל העונה)' : d <= -0.4 ? 'מתקשה לכבוש לאחרונה (' + gw(g.for) + ' למשחק בשקלול האחרונים, לעומת ' + gw(gs.for) + ' בכל העונה)' : 'קצב הכיבוש יציב'); const e = g.ag - gs.ag; bits.push(e >= 0.4 ? 'סופגת יותר מהרגיל לאחרונה (' + gw(g.ag) + ')' : e <= -0.4 ? 'ההגנה השתפרה לאחרונה (' + gw(g.ag) + ' סופגת)' : 'ההגנה יציבה'); }
      if (F.ptsPrev != null) bits.push(F.mom >= 0.8 ? 'במגמת עלייה: ' + r1(F.pts4) + ' נקודות למשחק ב-4 האחרונים מול ' + r1(F.ptsPrev) + ' לפני כן' : F.mom <= -0.8 ? 'במגמת ירידה: ' + r1(F.pts4) + ' נקודות למשחק ב-4 האחרונים מול ' + r1(F.ptsPrev) + ' לפני כן' : 'בלי שינוי גדול במומנטום');
      if (F.nVenue >= 3) { const v = F.wv.g; if (v && v.for != null) bits.push((isHome ? 'בבית' : 'בחוץ') + ' (' + F.nVenue + ' משחקים, בשקלול האחרונים): כובשת ' + gw(v.for) + ' וסופגת ' + gw(v.ag)); }
      if (F.dom6 != null) bits.push(F.dom6 >= 0.56 ? 'בשישה האחרונים שלטה בבעיטות ובקרנות (עדיפות ברורה במשחק עצמו)' : F.dom6 <= 0.44 ? 'בשישה האחרונים הייתה נחותה בבעיטות ובקרנות (התמונה במגרש חלשה מהתוצאות)' : 'בשישה האחרונים משחקים שקולים בבעיטות ובקרנות');
      if (F.luckFor >= 0.35) bits.push('יעילות גבוהה מהרגיל: כובשת יותר ממה שהמצבים למסגרת מצדיקים, ולכן סביר שתתיישר כלפי מטה'); else if (F.luckFor <= -0.35) bits.push('חסרת מזל מול השער: כובשת פחות ממה שהמצבים למסגרת מצדיקים, ולכן סביר שתתיישר כלפי מעלה');
      p.push(nm + ': ' + bits.join('. ') + '.');
      F.recent.forEach(m => { const v = m.vd; p.push('  • ' + dd(m.ts) + ' ' + (m.v === 'H' ? 'בבית' : 'בחוץ') + ' מול ' + clean(m.opp) + ' (' + tierWord(m.tier) + '): ' + rw(v.r) + ' ' + m.g[0] + '-' + m.g[1] + (v.txt ? ', ' + v.txt : '') + (m.sh ? '. בעיטות ' + m.sh[0] + '-' + m.sh[1] : '') + (m.sot ? ' (למסגרת ' + m.sot[0] + '-' + m.sot[1] + ')' : '') + (m.c ? ', קרנות ' + m.c[0] + '-' + m.c[1] : '') + '.'); }); };
    one(hn, FH, true); one(an, FA, false);
    if (FH && FA && FH.w.g.for != null && FA.w.g.for != null) { const now = (FH.w.g.for + FA.w.g.ag) / 2 + (FA.w.g.for + FH.w.g.ag) / 2, base = (FH.s.g.for + FA.s.g.ag) / 2 + (FA.s.g.for + FH.s.g.ag) / 2; p.push('קריאה משולבת: ' + (now >= base + 0.3 ? 'בשקלול המשחקים האחרונים שתי הקבוצות ביחד מצביעות על משחק פתוח יותר מהרגיל (צפי של ' + r1(now) + ' שערים לעומת ' + r1(base) + ' בממוצע העונה).' : now <= base - 0.3 ? 'בשקלול המשחקים האחרונים שתי הקבוצות ביחד מצביעות על משחק סגור יותר מהרגיל (צפי של ' + r1(now) + ' שערים לעומת ' + r1(base) + ' בממוצע העונה).' : 'המגמה האחרונה כמעט זהה לממוצע העונה, ואין סיבה להזיז את הצפי.')); }
    if (p.length) S.push({ t: '🎬 מה באמת קורה: מומנטום ותמונת המשחקים האחרונים', p }); }
  // 2c. מבט מהיציע: מה קרה בפועל בכל משחק של הקבוצות (שערים לפי דקה, מי כובש ראשון, מה קורה אחרי יתרון/פיגור, כדורים נייחים, כרטיסים, חילופים), מתוך סיפורי המשחקים
  if (ctx.T) { const idH = teamId365(ctx.T, f.home), idA = teamId365(ctx.T, f.away), PH = idH ? storyProfile(ctx.T, idH, true) : null, PA = idA ? storyProfile(ctx.T, idA, false) : null, p = [...fanLines(hn, PH), ...fanLines(an, PA)];
    if (PH && PA) {
      if (PH.late76For >= 2 && PA.late76Ag >= 2) p.push('שער מאוחר מסתמן: ' + hn + ' כובשת אחרי דקה 75 (' + PH.late76For + ' שערים) ו' + an + ' סופגת אז (' + PA.late76Ag + ').');
      if (PA.late76For >= 2 && PH.late76Ag >= 2) p.push('שער מאוחר מסתמן: ' + an + ' כובשת אחרי דקה 75 (' + PA.late76For + ' שערים) ו' + hn + ' סופגת אז (' + PH.late76Ag + ').');
      if (PH.scoredFirst >= 5 && PA.concededFirst >= 5) p.push('דינמיקת השער הראשון: ' + hn + ' פותחת בשער ב-' + PH.scoredFirst + ' מתוך ' + PH.n + ' משחקים, ו' + an + ' סופגת ראשונה ב-' + PA.concededFirst + ' מתוך ' + PA.n + '. אם ' + hn + ' תבקיע ראשונה, המשחק עלול להיגמר מוקדם.');
      if (PA.scoredFirst >= 5 && PH.concededFirst >= 5) p.push('דינמיקת השער הראשון: ' + an + ' פותחת בשער ב-' + PA.scoredFirst + ' מתוך ' + PA.n + ' משחקים, ו' + hn + ' סופגת ראשונה ב-' + PH.concededFirst + ' מתוך ' + PH.n + '.');
      if (PH.topFm && PA.topFm) p.push('מערכים נפוצים: ' + hn + ' ' + PH.topFm[0] + ', ' + an + ' ' + PA.topFm[0] + '.');
    }
    if (p.length) S.push({ t: '🏟 מבט מהיציע: איך כל קבוצה משחקת בכל פעם', p }); }
  // 3. סגנון
  { const p = [];
    (f.scout && f.scout.lines || []).map(clean).filter(x => x && !/ בבית: | בחוץ: |מול קבוצות מ|מול סוג כזה/.test(x)).slice(0, 5).forEach(x => p.push(x));
    const lg = E.sh && E.sh.lg, sh = (R, nm) => R && R.n && R.st.sh ? `${nm}: בעיטות בממוצע ${num(R.st.sh[0])} למשחק (ומרשה ${num(R.st.sh[1])}), מהן ${num(R.st.sot[0])} למסגרת; קרנות ${num(R.st.c[0])} (ומרשה ${num(R.st.c[1])}).` : null;
    [sh(hr, hn), sh(ar, an)].filter(Boolean).forEach(x => p.push(x));
    if (lg) p.push(`לשם השוואה, ממוצע הליגה הוא ${num(lg.h)} בעיטות לקבוצה בבית ו-${num(lg.a)} בחוץ.`);
    S.push({ t: '🧩 סגנון ושיטה', p }); }
  // 4. מול סוגי יריבות
  { const p = [], mu = f.matchup || {}, one = (nm, T, opp) => { if (!opp || !opp.tier) return null; const X = (T.splits || {})[opp.tier], A = (T.splits || {}).all; if (!X || !X.n || !A || !A.n) return null;
      const dg = X.st.g[0] - A.st.g[0], dc = X.st.c[0] - A.st.c[0];
      return `${nm} מול קבוצות מהשליש ה${TIER[opp.tier]} (${X.n} משחקים): כובשת בממוצע ${gw(X.st.g[0])} (בכל המשחקים ${gw(A.st.g[0])}) ומקבלת ${num(X.st.c[0])} קרנות (בכל המשחקים ${num(A.st.c[0])}). ${dg >= 0.4 ? 'מול יריבה מהסוג הזה היא נפתחת וכובשת יותר.' : dg <= -0.4 ? 'מול יריבה מהסוג הזה היא כובשת פחות מהרגיל.' : 'אין שינוי גדול מול יריבה כזו.'}${dc >= 1.2 ? ' מביאה הרבה יותר קרנות.' : dc <= -1.2 ? ' מביאה פחות קרנות.' : ''}`; };
    [one(hn, f.home, mu.h), one(an, f.away, mu.a)].filter(Boolean).forEach(x => p.push(x));
    if (f.cross && f.cross.lgH !== f.cross.lgA) p.push('הקבוצות מליגות שונות: הסטטיסטיקה של כל אחת נלקחה מהליגה שלה והותאמה לפער העוצמה, ולכן הצפי פחות מדויק מבמשחק ליגה רגיל.');
    if (ch.rivalry && ch.rivalry.derby) p.push('דרבי: במשחק כזה הסטטיסטיקה העונתית פחות משקפת, ויש יותר עצבנות, כרטיסים והפסקות.');
    if (p.length) S.push({ t: '🆚 איך כל אחת מתנהגת מול סוג היריבה', p }); }
  // 5. חיסורים
  { const p = [], items = (f.news && f.news.items) || [], by = { h: [], a: [] }; items.forEach(i => { if (by[i.side]) by[i.side].push(i); });
    for (const [side, nm] of [['h', hn], ['a', an]]) { const L = by[side].filter(i => i.impact !== 'none'); if (!L.length) { p.push(`${nm}: אין חיסורים מהותיים ידועים.`); continue; }
      p.push(`${nm}: ` + L.slice(0, 5).map(i => clean(i.text).replace(/\s*·\s*חזרה צפויה[^·]*$/, '') + (i.impact === 'high' || i.impact === 'medium' ? ' → ' + posEffect(i.text) : '')).join(' | ')); }
    p.push(ctx.lineups ? 'הרכבים: ' + ctx.lineups : 'ההרכבים עדיין לא סופיים: כדאי לבדוק אותם כשעה לפני המשחק, במיוחד כשיש חיסורים בהגנה.');
    S.push({ t: '🚑 חיסורים והרכבים', p }); }
  // 6. צפי ותרחישים
  { const p = [], g = E.g, c = E.c, c1 = E.c1, sh = E.sh, sot = E.sot;
    if (g) { p.push(`שערים: צפי ${num(g.h)} ל${hn} מול ${num(g.a)} ל${an} (סה״כ ${num(g.total)}${g.lg ? ', ממוצע הליגה ' + num(g.lg.total) : ''}). התוצאה הסבירה ביותר לפי הצפי: ${modeScore(g.h, g.a)}.`);
      p.push(g.total >= (g.lg ? g.lg.total : 2.6) + 0.35 ? 'צפי גבוה מהממוצע: משחק שנוטה להיות פתוח, עם שערים משני הצדדים.' : g.total <= (g.lg ? g.lg.total : 2.6) - 0.35 ? 'צפי נמוך מהממוצע: משחק שנוטה להיות סגור וזהיר, עם מעט מצבים.' : 'צפי קרוב לממוצע הליגה: בלי נטייה ברורה לפתוח או לסגור את המשחק.'); }
    if (c) p.push(`קרנות: צפי ${num(c.h)}–${num(c.a)} (סה״כ ${num(c.total)}${c.lg ? ', ממוצע הליגה ' + num(c.lg.total) : ''})${c1 && num(c1.total) != null ? ', במחצית הראשונה בערך ' + num(c1.total) : ''}.${kind === 'clear' ? ' בפייבוריטית ברורה הקרנות נוטות להתחלק באופן לא שווה: הפייבוריטית מקבלת רוב הקרנות והחלשה מאוד מעטות.' : ''}`);
    if (sh && sot) p.push(`בעיטות: צפי ${num(sh.h)}–${num(sh.a)} (סה״כ ${num(sh.total)}), מהן למסגרת ${num(sot.h)}–${num(sot.a)}.`);
    if (kind === 'clear') { p.push(`תרחיש מרכזי: ${favName} שולטת בכדור ומבקיעה ראשונה; ${favHome ? an : hn} מתבצרת ומנסה התקפות מעבר. אם החלשה מבקיעה ראשונה, המשחק מתהפך ויכול להיפתח.`); p.push(`תרחיש מסוכן: ${favName} מפספסת מצבים והמשחק נגמר בהפרש קטן; לכן נזהרים מהנדיקאפ גדול.`); }
    else if (kind === 'open') { p.push('תרחיש מרכזי: משחק צמוד שמוכרע בפרט קטן (כדור נייח, טעות הגנתית).'); p.push('תרחיש מסוכן: תיקו משעמם, ולכן הימורי "מנצחת" מסוכנים וכדאי להעדיף "לא מפסידה" לצד שנראה טוב יותר.'); }
    else { p.push(`תרחיש מרכזי: ${favName} מנצחת בהפרש קטן.`); p.push('תרחיש מסוכן: הקבוצה השנייה מחזיקה מעמד ולוקחת נקודה.'); }
    S.push({ t: '🔮 צפי ותרחישים', p }); }
  // 7. ההימורים שלנו
  const shP = n => /^[A-Za-z]/.test(n) ? 'ש-' + n : 'ש' + n;   // "שסביליה" / "ש-Plymouth"
  const predMain = !mw ? 'אין לנו מספיק נתונים כדי לצפות מי תנצח' : kind === 'clear' ? 'אני צופה ' + shP(favName) + ' תנצח, והיא פייבוריטית ברורה' : kind === 'slight' ? (mw.d >= 0.3 ? 'אני צופה משחק צמוד ' + shP(favName) + ' עדיפה בו, ותיקו אפשרי מאוד (ההימור הסביר יותר: ' + favName + ' לא מפסידה)' : 'אני צופה ' + shP(favName) + ' תנצח, אבל בהפרש קטן') : 'אני צופה משחק צמוד בלי פייבוריטית: כל תוצאה אפשרית, ותיקו אפשרי מאוד';
  const goalsWord = E.g && E.g.total != null ? (E.g.lg && E.g.total >= E.g.lg.total + 0.35 ? 'וצפויים הרבה שערים (בערך ' + num(E.g.total) + ' בסך הכל)' : E.g.lg && E.g.total <= E.g.lg.total - 0.35 ? 'וצפויים מעט שערים (בערך ' + num(E.g.total) + ' בסך הכל)' : 'עם קצב שערים רגיל (בערך ' + num(E.g.total) + ' בסך הכל)') : '';
  const leanSentence = predMain + (goalsWord ? ', ' + goalsWord : '') + '.';
  { const p = [], mine = ctx.mine || [];
    if (mine.length) { const W = x => clean(x || '').split(/\s+/).filter(Boolean); let base = null;   // מוציאים מההימורים הבאים את הפתיחה המשותפת (תיאור המשחק) שכבר הופיעה בהימור הראשון
      mine.forEach(l => { let w = W(l.why); if (base) { let i = 0; while (i < w.length && i < base.length && w[i] === base[i]) i++; if (i >= 8) { const rest = w.slice(i); w = rest.join(' ').length >= 25 ? rest : w.slice(-14); } } else base = w.slice(); p.push(`${l.label} (יחס ${l.odds}): ${w.join(' ').slice(0, 420) || 'נבחר לפי הצפי והממוצעים.'}`); }); }
    else { const L = (ctx.lean || []).filter(x => x && x.label), t = L[0], nm = (x) => x.ev >= -0.03 ? 'הוא גבולי: היחס כמעט שווה את הסיכון, בלי יתרון ברור לנו' : 'היחס נמוך ממה שהסיכון מצדיק';
      if (t) { p.push('אין לנו המלצה במשחק הזה, וזה לא בגלל חוסר ניתוח: ' + leanSentence + ' ההימור הכי קרוב להמלצה היה "' + t.label + '" ביחס ' + t.odds + ', אבל ' + nm(t) + ', ולכן הוא לא נכנס לטפסים.');
        if (L[1]) p.push('אחריו: "' + L[1].label + '" ביחס ' + L[1].odds + (L[1].ev >= -0.03 ? ' (גם הוא גבולי)' : ' (גם הוא לא שווה את הסיכון)') + '.');
        p.push('מה יכול לשנות את התמונה: הרכבים שמתבררים כשעה לפני המשחק, או שינוי ביחסים. אם משהו מזה יזיז את החשבון, נוסיף כאן הימור.'); }
      else if (ctx.hasOdds === false) p.push('אין לנו המלצה במשחק הזה כי fivebet לא מציעה כרגע יחסים עליו (או שהליגה לא מופיעה שם), ולכן אין מה להשוות מולו את הניתוח. הניתוח המלא למעלה נשאר בתוקף, ואם יפתחו יחסים נבדוק שוב: ' + leanSentence);
      else if (ctx.hasOdds === null) p.push('עדיין אין המלצה במשחק הזה: היחסים של fivebet למשחק טרם נקראו (הם נפתחים בדרך כלל יום-יומיים לפני). הניתוח כאן כבר מוכן, וההימורים ייבדקו מולו ברגע שיהיו יחסים.');
      else p.push('אין לנו המלצה במשחק הזה: אף הימור שהיחסים מציעים לא עבר את הרף שלנו, והניתוח למעלה לא מצא נקודה שהיחס מפספס.'); }
    const risks = [];
    if ((f.scout && f.scout.lines || []).some(x => /מאמן חדש/.test(x))) risks.push('מאמן חדש: ההיסטוריה פחות אמינה');
    if (!(f.exp && f.exp.g)) risks.push('אין צפי מלא');
    if ((f.home.games || 0) < 8 || (f.away.games || 0) < 8) risks.push('מעט משחקים העונה');
    if (CUPS.has(f.lg) && !(ctx.euro && ctx.euro.tension === 'high')) risks.push('משחק אירופי: סיבוב שחקנים אפשרי');
    if (risks.length) p.push('מה יכול לשבש: ' + risks.join(', ') + '.');
    S.push({ t: '🎯 ההימורים שלנו במשחק', p }); }
  const head = `${hn} – ${an}: ` + predMain;
  const hasPick = (ctx.mine || []).length > 0, lean0 = (ctx.lean || [])[0];
  const lean = predMain + (hasPick ? '' : lean0 ? ' · לא המלצנו על הימור: היחסים לא שווים את הסיכון' : ctx.hasOdds === false ? ' · אין יחסים ב-fivebet' : ctx.hasOdds === null ? ' · היחסים טרם נקראו' : ' · אין הימור עם ערך');
  // שורה תחתונה בראש הדוח
  { const p = [leanSentence];
    { const FH2 = teamForm(f.home.log, true), FA2 = teamForm(f.away.log, false);
      if (FH2 && FA2) { const dm = FH2.mom - FA2.mom;
        if (Math.abs(dm) >= 0.8) p.push((dm > 0 ? hn : an) + ' בעלייה בכושר לעומת תחילת העונה, ו' + (dm > 0 ? an : hn) + ' פחות טובה מבעבר: הכיוון האחרון תומך ב' + (dm > 0 ? hn : an) + '.'); else p.push('הכיוון של שתי הקבוצות בשבועות האחרונים דומה, ואין מגמה חדה שמשנה את התמונה.');
        if (FH2.dom6 != null && FA2.dom6 != null && Math.abs(FH2.dom6 - FA2.dom6) >= 0.08) p.push('במשחקים האחרונים ' + (FH2.dom6 > FA2.dom6 ? hn : an) + ' שלטה יותר במגרש (בעיטות וקרנות מול היריבות), ולא רק בתוצאות.'); } }
    { const items = (f.news && f.news.items) || [], hi = side => items.filter(i => i.side === side && (i.impact === 'high')).length, a1 = hi('h'), a2 = hi('a'), miss = n => n === 1 ? 'שחקן משמעותי אחד' : n + ' שחקנים משמעותיים';
      if (a1 + a2) p.push('חיסורים: ' + (a1 ? hn + ' ללא ' + miss(a1) : '') + (a1 && a2 ? ', ' : '') + (a2 ? an + ' ללא ' + miss(a2) : '') + '. ההרכבים ייקבעו כשעה לפני המשחק.'); }
    const gap = f.home.rank && f.away.rank ? Math.abs(f.home.rank - f.away.rank) : null; if (gap != null && gap >= 8) p.push('פער גדול בטבלה (' + gap + ' מקומות), אבל פער בטבלה לא תמיד מתורגם למשחק עצמו: צריך לבדוק את הכושר האחרון ואת הבית והחוץ, וזה מפורט למטה.');
    p.push(hasPick ? 'ההימורים שבחרנו מפורטים בסוף הדוח.' : 'לא בחרנו במשחק הזה הימור: הסיבה בסוף הדוח.');
    if (ctx.euro && ctx.euro.verdict) p.splice(1, 0, ctx.euro.verdict);
    S.unshift({ t: '🧭 השורה התחתונה', p });
    if (ctx.euro && ctx.euro.lines && ctx.euro.lines.length) S.splice(1, 0, { t: '🔥 מה על הפרק (' + ctx.euro.comp + ')', p: ctx.euro.lines.concat('כמות הנקודות שדרושה לעלייה היא הערכה לפי עונות קודמות, לא כלל קבוע.') }); }
  return { head, lean, sections: S.filter(s => s.p.length) };
}

export function runReports(dates, { root = ROOT, log = () => {} } = {}) {
  let T = null; try { T = loadStories(); if (!T.n) T = null; } catch (e) { log('סיפורי משחק לא נטענו: ' + e.message); }
  const leagues = readJson(path.join(root, 'data', 'days', 'index.json'), {}).leagues || null;
  const slips = readJson(path.join(root, 'data', 'slips.json'), { days: [] });
  let n = 0;
  for (const date of dates) {
    const file = path.join(root, 'data', 'days', date + '.json'), day = readJson(file); if (!day || !day.fixtures) continue;
    const mine = {}, sd = slips.days.find(x => x.date === date), seen = new Set();
    const walk = o => { if (!o || typeof o !== 'object') return; if (Array.isArray(o.legs)) { o.legs.forEach(l => { if (l.sport !== 'f') return; const k = l.id + '|' + l.key; if (seen.has(k)) return; seen.add(k); (mine[String(l.id)] ||= []).push(l); }); return; } Object.values(o).forEach(walk); }; if (sd) walk(sd.k || {});
    const lgs = day.leagues || leagues || [], fbo = readJson(path.join(root, 'data', 'fbodds', date + '.json'), {}), euro = readJson(path.join(root, 'data', 'cache', 'euro-stakes.json'), {});
    for (const f of day.fixtures) { if (!f.home || !f.away) continue; try { f.report = buildReport(f, { leagues: lgs, mine: mine[String(f.id)], T, lean: (fbo.lean || {})[String(f.id)], euro: euro[String(f.id)], hasOdds: fbo.odds ? Object.keys(fbo.odds[String(f.id)] || {}).length > 0 : null }); n++; } catch (e) { log('report ' + f.id + ': ' + e.message); } }
    fs.writeFileSync(file, JSON.stringify(day));
  }
  log('דוחות משחק: ' + n);
  return n;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const il = ms => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem' }).format(new Date(ms));
  const dates = process.argv.slice(2).length ? process.argv.slice(2) : Array.from({ length: 5 }, (_, i) => il(Date.now() + i * 86400e3));
  console.log('נבנו', runReports(dates, { log: console.log }), 'דוחות');
}
