// קוד לדפדפן (sport.fivebet.vip) לקריאת קווי כדורסל: סך נקודות, סך קבוצה מארחת/אורחת והנדיקאפ. מדביקים ב-javascript_tool.
// NBA: https://sport.fivebet.vip/SportsBook/Upcoming?championshipId=998&championship=NBA   (קבוצה 1 = האורחת)
// יורוליג: https://sport.fivebet.vip/SportsBook/Upcoming?championshipId=1379&championship=Euroleague   (קבוצה 1 = המארחת)
// בעמוד הליגה כל משחק מסומן ב-"+NNNN" (מספר השווקים, לא מזהה: הוא יכול לחזור בכמה משחקים). לכן פותחים לפי אינדקס השורה.
// window.__bbList() בעמוד הליגה מחזיר [{i, key, mk, h, a, date, time, r:[Win1,Win2]}] (h=קבוצה 1, a=קבוצה 2).
// await window.__bbRead([0,1], true) קורא לפי אינדקסים (first=true כשכבר בעמוד הרשימה). 1 עד 2 משחקים בקריאה (javascript_tool נחתך אחרי 45 שניות).
// משחק נשמר רק אם: ה-game= בכתובת וכותרת העמוד מכילים את שתי הקבוצות, יחסי Result בטווח 7% מהרשימה, הנתונים שונים מהמשחק הקודם ויציבים 3 שניות.
// אחרת מוחזר 'timeout' (עם הסיבה) ולא נשמר כלום, כי האפליקציה משאירה את המשחק הקודם על המסך בזמן שהחדש נטען.
// התוצאות נצברות ב-localStorage.__BB (מפתח = "DD.MM|קבוצה 1|קבוצה 2"). אם שומרים את הקוד בדפדפן: localStorage.__code_bb (לא __code, הוא של הכדורגל).
// בסוף: window.__bbExport({ '11.12|Detroit Pistons|Philadelphia 76ers': 4812439, ... }) מחזיר JSON מקוצר (מזהה משחק שלנו → קווים) שכותבים ל-data/cache/siteodds/bb-DATE.json
window.__blocks = () => { const t = document.body.innerText; const i = t.indexOf('\nMain\n'); const j = t.indexOf('LIVE INFO'); return t.slice(i, j).split('\nÙ\nÃ\n'); };
window.__bb = () => {
  const bl = window.__blocks(), num = s => parseFloat(String(s).replace(/[^\d.\-+]/g, '')), D = {}, map = { 'Total': 'tot', 'Total team 1': 't1', 'Total team 2': 't2', 'Handicap': 'hc' };
  for (const b of bl) { const L = b.split('\n'); const title = L[0].trim(); if (!(title in map)) continue; const d = D[map[title]] || (D[map[title]] = {}), rows = L.slice(1).filter(x => x && x !== 'Á');
    for (let k = 0; k + 1 < rows.length; k += 2) { const m = rows[k].match(/^(Over|Under|Handicap 1|Handicap 2)\s*‎?\s*\(([^)]+)\)/); if (!m) continue; d[m[1] + '|' + num(m[2])] = num(rows[k + 1]); } }
  const out = {};
  for (const key of Object.keys(D)) { const d = D[key], o = [];
    for (const k of Object.keys(d)) { const ln = +k.split('|')[1];
      if (key === 'hc') { if (!k.startsWith('Handicap 1|')) continue; const a = d[k], c = d['Handicap 2|' + (-ln)]; if (c != null && ((a >= 1.3 && a <= 3.2) || (c >= 1.3 && c <= 3.2))) o.push([ln, a, c]); }
      else { if (!k.startsWith('Over|')) continue; const a = d[k], c = d['Under|' + ln]; if (c != null && ((a >= 1.3 && a <= 3.2) || (c >= 1.3 && c <= 3.2))) o.push([ln, a, c]); } }
    out[key] = o.sort((x, y) => x[0] - y[0]); }
  const r = bl.find(b => b.startsWith('Result\n')); if (r) out.r = r.split('\n').filter(x => /^[\d.]+$/.test(x)).map(Number);
  return out;
};
window.__rowSel = () => [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && /^\+\d{3,5}$/.test((e.innerText || '').trim()));
const wait = ms => new Promise(r => setTimeout(r, ms));
const onList = () => /\/Upcoming$/i.test(location.pathname);
window.__bbList = () => { if (!onList()) return []; const t = document.body.innerText, out = [], re = /\n([^\n]+)\n([^\n]+)\n#\d+\n(\d\d\.\d\d)\n(\d{1,2}:\d\d)\n(?:[^\n+][^\n]*\n)?(\+\d+)(?:\nWin1\n([\d.]+)\nWin2\n([\d.]+))?/g; let m;
  while ((m = re.exec(t))) { const h = m[1].trim(), a = m[2].trim(); out.push({ i: out.length, key: m[3] + '|' + h + '|' + a, mk: m[5], h, a, date: m[3], time: m[4], r: m[6] ? [+m[6], +m[7]] : null }); } return out; };
// האלמנט הלחיץ של שורה i: עוברים על השורות לפי הסדר ומתאימים כל אחת ל-"+NNNN" הבא עם אותו טקסט
const rowEl = (list, i) => { const els = window.__rowSel(); let p = 0; for (const row of list) { while (p < els.length && els[p].innerText.trim() !== row.mk) p++; if (p >= els.length) return null; if (row.i === i) return els[p]; p++; } return null; };
window.__back = async () => { const url = window.__bbListUrl; if (!onList()) history.back();
  for (let w = 0; w < 20; w++) { await wait(1000); if (window.__bbList().length) return 'ok';
    if (w === 4 && url) { history.pushState({}, '', url); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })); } }
  return 'timeout'; };
const slugKey = x => String(x || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');
// פותחת את משחק מספר i ומחזירה { status:'ok', key, data } רק כשהעמוד באמת שלו, אחרת { status:'timeout', reason }
window.__open = async i => {
  const list = window.__bbList(), row = list[i]; if (!row) return { status: 'norow' };
  if (!row.r) return { status: 'timeout', key: row.key, reason: 'אין יחסי Result ברשימה' };
  const el = rowEl(list, i); if (!el) return { status: 'norow', key: row.key };
  window.__bbListUrl = location.pathname + location.search; el.click();
  let reason = 'לא נפתח', sig = null, since = 0; const t0 = Date.now();
  while (Date.now() - t0 < 25000) {
    await wait(500);
    const slug = slugKey(decodeURIComponent((location.href.match(/game=([^&]+)/) || [])[1] || ''));
    const text = document.body.innerText, main = text.indexOf('\nMain\n'), head = main < 0 ? '' : text.slice(Math.max(0, main - 5000), main);   // באנרים של Bet Builder מרחיקים את שמות הקבוצות מהתפריט
    const bl = window.__blocks(), d = bl.length > 15 ? window.__bb() : null;
    reason = onList() || !slug.includes(slugKey(row.h)) || !slug.includes(slugKey(row.a)) ? 'הכתובת לא של המשחק'
      : !head.includes('\n' + row.h + '\n' + row.a + '\n') ? 'כותרת העמוד של משחק אחר'
      : !d || !(d.hc && d.hc.length) || !(d.tot && d.tot.length) ? 'השווקים עוד לא נטענו'
      : !d.r || d.r.length < 2 || row.r.some((o, k) => Math.abs(d.r[k] / o - 1) > 0.07) ? 'יחסי Result לא תואמים לרשימה'
      : window.__bbLast && window.__bbLast.key !== row.key && window.__bbLast.sig === JSON.stringify(d) ? 'אותם נתונים כמו המשחק הקודם' : null;
    if (reason) { sig = null; continue; }
    const now = JSON.stringify(d);
    if (now !== sig) { sig = now; since = Date.now(); } else if (Date.now() - since >= 3000) { window.__bbLast = { key: row.key, sig }; return { status: 'ok', key: row.key, data: d, still: () => slugKey(decodeURIComponent((location.href.match(/game=([^&]+)/) || [])[1] || '')) === slug }; }
    reason = 'הנתונים לא יציבים';
  }
  return { status: 'timeout', key: row.key, reason };
};
const trim = (arr, w) => { if (!arr || !arr.length) return arr; let best = arr[0]; for (const r of arr) if (Math.abs(r[1] - r[2]) < Math.abs(best[1] - best[2])) best = r; return arr.filter(r => Math.abs(r[0] - best[0]) <= w); };
window.__bbExport = map => { const F = JSON.parse(localStorage.__BB || '{}');
  // מפתח "+NNNN" מתקבל רק אם בדיוק משחק אחד עם התווית הזו נקרא בשלוש השעות האחרונות
  const find = k => { if (!k.startsWith('+')) return F[k]; const m = Object.values(F).filter(g => g.mk === k && Date.now() - g.ts < 3 * 3600e3); return m.length === 1 ? m[0] : null; };
  return JSON.stringify({ games: Object.keys(map).map(k => [map[k], find(k)]).filter(x => x[1]).map(([id, g]) => ({ id, ladders: { hc: trim(g.hc, 8), tot: trim(g.tot, 14), t1: trim(g.t1, 7), t2: trim(g.t2, 7), r: g.r }, ext: g.ext || null })) }); };

// ===== הרחבה: רבעים, מחציות, סטטיסטיקות קבוצה (שלשות, ריבאונדים, אסיסטים) ושחקנים =====
const nx = x => parseFloat(String(x).replace(/[^\d.\-+]/g, ''));
const leaf2 = n => [...document.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.innerText || '').trim() === n);
window.__clickTab = async n => { const els = leaf2(n); if (!els.length) return false; els[els.length - 1].click(); await new Promise(r => setTimeout(r, 2600)); return true; };
const ladderOf = L => { const rows = L.slice(1).filter(x => x && x !== 'Á'), d = {}, hc = /^Handicap/.test(rows[0] || '');
  for (let k = 0; k + 1 < rows.length; k += 2) { const m = rows[k].match(/^(Over|Under|Handicap 1|Handicap 2)\s*‎?\s*\(([^)]+)\)/); if (m) d[m[1] + '|' + nx(m[2])] = nx(rows[k + 1]); }
  const o = []; for (const k of Object.keys(d)) { const ln = +k.split('|')[1];
    if (hc) { if (!k.startsWith('Handicap 1|')) continue; const a = d[k], c = d['Handicap 2|' + (-ln)]; if (c != null && ((a >= 1.3 && a <= 3.2) || (c >= 1.3 && c <= 3.2))) o.push([ln, a, c]); }
    else { if (!k.startsWith('Over|')) continue; const a = d[k], c = d['Under|' + ln]; if (c != null && ((a >= 1.3 && a <= 3.2) || (c >= 1.3 && c <= 3.2))) o.push([ln, a, c]); } }
  o.sort((x, y) => x[0] - y[0]); let bi = 0; o.forEach((r, i) => { if (Math.abs(r[1] - r[2]) < Math.abs(o[bi][1] - o[bi][2])) bi = i; }); return o.slice(Math.max(0, bi - 6), bi + 7); };
const playersOf = L => { const rows = L.slice(1).filter(x => x && x !== 'Á'), by = {};
  for (let k = 0; k + 1 < rows.length; k += 2) { const m = rows[k].match(/^(.+?) - (Over|Under) ([\d.]+)$/); if (!m) continue; const e = by[m[1] + '|' + m[3]] || (by[m[1] + '|' + m[3]] = [m[1], +m[3], null, null]); e[m[2] === 'Over' ? 2 : 3] = nx(rows[k + 1]); }
  return Object.values(by).filter(e => e[2] && e[3]); };
const eqOf = L => { const rows = L.slice(1).filter(x => x && x !== 'Á'), by = {};
  for (let k = 0; k + 1 < rows.length; k += 2) { const m = rows[k].match(/^(.+?) (\d+)$/); if (!m) continue; const o = nx(rows[k + 1]); if (!(o >= 1.3 && o <= 2.3)) continue; (by[m[1]] = by[m[1]] || []).push([+m[2], o]); }
  const out = []; for (const [n, a] of Object.entries(by)) for (const [N, o] of a) out.push([n, N, o]); return out; };
window.__bbExt = async () => {
  const ext = {}, per = { '1st Half': 'h1', '2nd Half': 'h2', '1st Quarter': 'q1', '2nd Quarter': 'q2', '3rd Quarter': 'q3', '4th Quarter': 'q4' }, kinds = { 'Total': 'tot', 'Handicap': 'hc', 'Total team 1': 't1', 'Total team 2': 't2' };
  for (const b of window.__blocks()) { const L = b.split('\n'), m = L[0].trim().match(/^(1st|2nd|3rd|4th) (Half|Quarter): (Total|Handicap|Total team 1|Total team 2)$/); if (!m) continue; const lad = ladderOf(L); if (lad.length) (ext[per[m[1] + ' ' + m[2]]] = ext[per[m[1] + ' ' + m[2]]] || {})[kinds[m[3]]] = lad; }
  for (const [tab, key] of [['3-Points', 'tp3'], ['Rebounds', 'reb'], ['Assists', 'ast']]) { if (!await window.__clickTab(tab)) continue;
    for (const b of window.__blocks()) { const L = b.split('\n'), t = L[0].trim(), m = t.match(/^[\w-]+: (Total|Total team 1|Total team 2)$/); if (!m) continue; const lad = ladderOf(L); if (lad.length) (ext[key] = ext[key] || {})[kinds[m[1]]] = lad; } }
  if (await window.__clickTab('Players')) { const T = { 'Players: Player Total Points': 'pts', 'Players: Assists': 'ast', 'Players: Player Total Rebounds': 'reb', 'Players: Player Total 3-Points Made': 'tpm', 'Players: Points, Assists and Rebound': 'pra' }, pl = {};
    for (const b of window.__blocks()) { const L = b.split('\n'), k = T[L[0].trim()]; if (k) pl[k] = playersOf(L); }
    const E = { 'Players: Points: Equal or More': 'pts', 'Players: Player Assists: Equal or More': 'ast', 'Players: Player Rebounds: Equal or More': 'reb', 'Players: Player 3-Points: Equal or More': 'tpm', 'Players: Player Points+Assists+Rebounds: Equal or More': 'pra' }, eq = {};
    for (const b of window.__blocks()) { const L = b.split('\n'), k = E[L[0].trim()]; if (k) eq[k] = eqOf(L); } if (Object.keys(eq).length) pl.eq = eq;
    if (Object.keys(pl).length) ext.pl = pl; }
  await window.__clickTab('Main'); return ext; };

window.__bbRead = async (rows, first) => {   // rows = אינדקסים מ-__bbList(), או תוויות "+NNNN" רק כשהתווית מופיעה בשורה אחת
  const res = [], idx = [...rows];
  for (let n = 0; n < idx.length; n++) {
    if (!(first && n === 0) && await window.__back() !== 'ok') { res.push([idx[n], 'timeout', 'לא חזרנו לרשימה']); break; }
    const list = window.__bbList(), want = idx[n];
    if (typeof want === 'string') { const m = list.filter(r => r.mk === want); if (m.length !== 1) { res.push([want, m.length ? 'ambiguous' : 'norow']); continue; } idx[n] = m[0].i; }
    const F = JSON.parse(localStorage.__BB || '{}'), row = list[idx[n]];
    if (row) { delete F[row.key]; localStorage.__BB = JSON.stringify(F); }   // קריאה ישנה של אותו משחק לא תיוצא אם הקריאה הזו נכשלת
    const o = await window.__open(idx[n]);
    if (o.status !== 'ok') { res.push([idx[n], o.status, o.key, o.reason]); continue; }
    const g = o.data; try { g.ext = await window.__bbExt(); } catch (e) { g.ext = null; }
    if (!o.still()) { res.push([idx[n], 'timeout', o.key, 'העמוד התחלף באמצע הקריאה']); continue; }
    g.mk = row.mk; g.ts = Date.now(); F[o.key] = g; localStorage.__BB = JSON.stringify(F); res.push([idx[n], 'ok', o.key]);
  }
  return res;
};
