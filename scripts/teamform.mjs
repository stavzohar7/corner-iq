// "מה באמת קורה" בקבוצה, מתוך יומן המשחקים שלה (team.log): מומנטום (משחקים אחרונים במשקל גבוה), ביצוע בבית/בחוץ, תמונת משחק (שליטה בבעיטות, בבעיטות למסגרת ובקרנות מול התוצאה),
// ו"מזל": האם התוצאות טובות/גרועות ממה שהמצבים שהקבוצה יצרה מצדיקים. הנתונים האלה נכנסים לבחירת ההימורים (fb-select) ולדוח המשחק (report.mjs).
const DECAY = 0.82, ST = ['g', 'c', 'c1', 'sh', 'sot'];
const val = (m, st, i) => { const v = st === 'g' ? m.g : st === 'c1' ? (m.h1 && m.h1.c) : m[st]; return v && v[i] != null ? v[i] : null; };
const wmean = (L, st, i, decay = DECAY) => { let s = 0, w = 0; L.forEach((m, k) => { const v = val(m, st, i); if (v == null) return; const x = Math.pow(decay, k); s += v * x; w += x; }); return w ? s / w : null; };
const mean = (L, st, i) => { const a = L.map(m => val(m, st, i)).filter(v => v != null); return a.length ? a.reduce((p, x) => p + x, 0) / a.length : null; };
const pts = m => m.g[0] > m.g[1] ? 3 : m.g[0] === m.g[1] ? 1 : 0;

// הערכת שליטה במשחק אחד: 0 עד 1 (מעל 0.5 = השליטה אצל הקבוצה)
export function dominance(m) {
  const sh = m.sh, so = m.sot, c = m.c, sr = (a, b) => (a != null && b != null && a + b > 0) ? a / (a + b) : null, parts = [[sr(sh && sh[0], sh && sh[1]), 0.4], [sr(so && so[0], so && so[1]), 0.4], [sr(c && c[0], c && c[1]), 0.2]].filter(x => x[0] != null);
  if (!parts.length) return null; const w = parts.reduce((p, x) => p + x[1], 0); return parts.reduce((p, x) => p + x[0] * x[1], 0) / w;
}
export function verdict(m) {
  const d = dominance(m), r = m.g[0] > m.g[1] ? 'W' : m.g[0] === m.g[1] ? 'D' : 'L'; if (d == null) return { d: null, r, txt: '' };
  const level = d >= 0.62 ? 'שלטה' : d >= 0.54 ? 'הייתה עדיפה' : d >= 0.46 ? 'משחק שקול' : d >= 0.38 ? 'הייתה נחותה' : 'הושפלה';
  let note = '';
  if (r === 'W' && d < 0.46) note = ' (ניצחון בלי שליטה: יעילות או מזל, פחות סימן לכוח)'; else if (r === 'L' && d >= 0.56) note = ' (הפסידה למרות שליטה: לא מצבים אלא יעילות)'; else if (r === 'W' && d >= 0.58) note = ' (ניצחון מוצדק)'; else if (r === 'L' && d < 0.44) note = ' (הפסד מוצדק)';
  return { d, r, txt: level + note };
}

// פרופיל מלא: log = משחקי הקבוצה מהחדש לישן, isHome = היא המארחת במשחק הקרוב
export function teamForm(log, isHome) {
  const L = (log || []).filter(m => m && m.g && m.g[0] != null && m.g[1] != null); if (L.length < 4) return null;
  const venue = L.filter(m => m.v === (isHome ? 'H' : 'A')), V = venue.length >= 3 ? venue : null, F = { n: L.length, nVenue: venue.length, isHome };
  F.w = {}; F.s = {}; F.wv = {};
  for (const st of ST) for (const [i, k] of [[0, 'for'], [1, 'ag']]) { (F.w[st] ||= {})[k] = wmean(L, st, i); (F.s[st] ||= {})[k] = mean(L, st, i); if (V) (F.wv[st] ||= {})[k] = wmean(V, st, i); }
  const last4 = L.slice(0, 4), prev = L.slice(4); F.pts4 = last4.reduce((p, m) => p + pts(m), 0) / last4.length; F.ptsPrev = prev.length ? prev.reduce((p, m) => p + pts(m), 0) / prev.length : null; F.ptsAll = L.reduce((p, m) => p + pts(m), 0) / L.length;
  F.mom = F.ptsPrev == null ? 0 : F.pts4 - F.ptsPrev;   // מומנטום נקודות: 4 אחרונים מול שאר העונה
  const six = L.slice(0, 6), lk = (m, i) => (m.sot && m.sot[i] != null) ? m.g[i] - 0.3 * m.sot[i] : 0; F.luckFor = six.reduce((p, m) => p + lk(m, 0), 0) / six.length; F.luckAg = six.reduce((p, m) => p + lk(m, 1), 0) / six.length;   // שערים בפועל פחות שערים שמצבים למסגרת מצדיקים
  const dm = six.map(dominance).filter(x => x != null); F.dom6 = dm.length ? dm.reduce((p, x) => p + x, 0) / dm.length : null;
  const tg = L.map(m => m.g[0] + m.g[1]), mt = tg.reduce((p, x) => p + x, 0) / tg.length; F.sdTotal = Math.sqrt(tg.reduce((p, x) => p + (x - mt) ** 2, 0) / tg.length);
  F.recent = L.slice(0, 4).map(m => ({ ...m, vd: verdict(m) }));
  return F;
}

// תיקון קטן (עד ±0.05) לסיכוי של הימור לפי מה שקורה עכשיו בשתי הקבוצות: מומנטום בשערים/קרנות/בעיטות, מומנטום נקודות להימורי תוצאה, ו"מזל" שמתחיל להתיישר.
const SC = { g: 0.5, c: 1.5, c1: 0.8, sh: 3, sot: 1.2 }, NM = { g: 'שערים', c: 'קרנות', c1: 'קרנות במחצית', sh: 'בעיטות', sot: 'בעיטות למסגרת' };
const cl = (x, a, b) => Math.max(a, Math.min(b, x)), r1 = x => Math.round(x * 10) / 10;
export function moAdj(FH, FA, key, SP) {
  if (!FH || !FA) return { d: 0, note: '' };
  const [st, grp, side, ln] = key.split('|'), dir = side === 'over' ? 1 : side === 'under' ? -1 : 0; let d = 0, note = '';
  const lvl = (T, O, k) => { const a = T.w[k] && T.w[k].for, b = O.w[k] && O.w[k].ag, sa = T.s[k] && T.s[k].for, sb = O.s[k] && O.s[k].ag; return (a == null || b == null || sa == null || sb == null) ? null : { now: (a + b) / 2, base: (sa + sb) / 2 }; };
  if (ST.includes(st) && dir && (grp === 'total' || grp === 'home' || grp === 'away')) {
    let now, base;
    if (grp === 'total') { const x = lvl(FH, FA, st), y = lvl(FA, FH, st); if (!x || !y) return { d: 0, note: '' }; now = x.now + y.now; base = x.base + y.base; }
    else { const x = grp === 'home' ? lvl(FH, FA, st) : lvl(FA, FH, st); if (!x) return { d: 0, note: '' }; now = x.now; base = x.base; }
    const dev = (now - base) / SC[st]; d += dir * 0.03 * cl(dev, -1.5, 1.5);
    if (Math.abs(dev) >= 0.4) note = `מומנטום: בשקלול המשחקים האחרונים הצפי ל${NM[st]} ${grp === 'total' ? 'במשחק' : ''} עומד על ${r1(now)} לעומת ${r1(base)} בממוצע העונה, ${dev * dir > 0 ? 'וזה תומך בהימור' : 'וזה סותר קצת את ההימור'}.`;
    if (st === 'g') { const lk = grp === 'total' ? (FH.luckFor + FA.luckFor + FH.luckAg + FA.luckAg) / 4 : grp === 'home' ? (FH.luckFor + FA.luckAg) / 2 : (FA.luckFor + FH.luckAg) / 2; if (lk >= 0.35) d += dir * -0.015; else if (lk <= -0.35) d += dir * 0.015; if (Math.abs(lk) >= 0.5) note += (note ? ' ' : '') + (lk > 0 ? 'שימו לב: התוצאות האחרונות טובות מהמצבים שנוצרו (יעילות גבוהה), ולכן סביר שיתיישר כלפי מטה.' : 'שימו לב: התוצאות האחרונות גרועות מהמצבים שנוצרו, ולכן סביר שיתיישר כלפי מעלה.'); }
  } else {
    let fav = 0; const g = key;   // כיוון ההימור: +1 לטובת הבית, -1 לטובת החוץ
    if (/^g\|dc\|1x/.test(g) || /^g\|1x2\|home/.test(g) || /^c\|1x2\|home/.test(g) || /^[gc]\|ah\|home/.test(g) || /^g\|combo\|(1x|home)_/.test(g)) fav = 1;
    else if (/^g\|dc\|x2/.test(g) || /^g\|1x2\|away/.test(g) || /^[gc]\|ah\|away/.test(g) || /^g\|combo\|(x2|away)_/.test(g)) fav = -1;
    if (fav && SP) {   // מבט מהיציע: תלות בשער הראשון ושמירה על יתרון של הקבוצה שההימור תומך בה
      const T = fav > 0 ? SP.H : SP.A, nm = fav > 0 ? 'הקבוצה המארחת' : 'הקבוצה האורחת';
      if (T && T.scoredFirst + T.concededFirst >= 5) { const sf = T.ptsSF / Math.max(1, T.scoredFirst), cf = T.ptsCF / Math.max(1, T.concededFirst); if (cf <= 0.6 && sf - cf >= 1.5 && T.concededFirst / T.n >= 0.35) { d -= 0.02; note = nm + ' תלויה בשער הראשון: כשהיא סופגת ראשונה היא לוקחת ' + r1(cf) + ' נקודות למשחק בלבד, וסופגת ראשונה ב-' + T.concededFirst + ' מתוך ' + T.n + ' משחקים.'; } else if (cf >= 1.2 && T.concededFirst >= 3) { d += 0.01; note = nm + ' יודעת לחזור גם כשהיא סופגת ראשונה (' + r1(cf) + ' נקודות למשחק במקרים כאלה).'; } }
      if (T && T.lead >= 4 && T.leadWon / T.lead <= 0.5) { d -= 0.015; note += (note ? ' ' : '') + nm + ' מפסידה יתרונות: רק ' + T.leadWon + ' ניצחונות מתוך ' + T.lead + ' משחקים שבהם הובילה.'; } }
    if (fav) { const dm = FH.mom - FA.mom, dd = (FH.dom6 != null && FA.dom6 != null) ? FH.dom6 - FA.dom6 : 0; d += fav * (0.02 * cl(dm / 1.5, -1, 1) + 0.02 * cl(dd / 0.15, -1, 1));
      if (Math.abs(dm) >= 0.8 || Math.abs(dd) >= 0.08) note = `מומנטום: ${dm * fav >= 0 ? 'הכיוון של הפרשי הכושר והשליטה בשבועות האחרונים תומך בהימור' : 'הכיוון של הפרשי הכושר והשליטה בשבועות האחרונים סותר קצת את ההימור'}.`; }
  }
  return { d: cl(d, -0.05, 0.05), note };
}
