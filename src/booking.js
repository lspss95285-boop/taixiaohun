// 訂位規則：哪幾個時間還有位子。桌位算法跟店員頁一樣，只多一條：桌子要坐得下
export const BR = ['竹北嘉政店', '新竹三民店'];
export const MAX = 30;       // 超過就請客人用 LINE 問
export const LEAD = 15;      // 最晚幾分鐘前訂（餐期中也能訂）
export const DAYS = 30;      // 最多訂到幾天後
const WEEKDAY = ['11:00', '11:30', '12:00', '12:30', '13:00', '13:15', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00'];
export const HOLIDAY = [['11:00', '12:30', '12:40', '13:00', '13:15', '17:30', '19:00', '19:30'], ['11:30', '11:45', '12:00', '13:00', '13:15', '13:30', '17:30', '19:00', '19:30']];
const HOL = ['2027-01-01'];
export const NEWYEAR = ['2027-02-05', '2027-02-10']; // 過年用年菜預訂，這裡不收
const DEF = ['A1=4 A2=4 A3=4 Y1=4 Y2=4 Y3=4 C1=8 C2=5 C3=8 O1=4 O2=4 O3=4 O4=5 O5=2 A1+Y1=9 Y2+C2=10 A3+Y3=9',
  'O1=4 O2=4 O3=4 O4=2 O5=2 A1=2 A2=2 A3=2 A4=2 B1=2 B3=4 B5=4 B7=4 C1=6 C2=6 V1=8 A1+A2=4 A3+A4=4'];
const num = v => +String(v ?? '').replace(/[^\d]/g, '') || 0;
export const mins = t => +t.slice(0, 2) * 60 + +t.slice(3);
export const slotOf = t => (mins(t) < 960 ? '中午' : '晚上');
const base = t => t.replace(/拆$/, '');
const toks = t => [...new Set(String(t || '').toUpperCase().replace(/拆/g, '').split(/[+＋、,，\s]+/).filter(Boolean))];
const norm = t => String(t || '').toUpperCase().replace(/＝/g, '=').replace(/＋/g, '+').replace(/\s*([=+])\s*/g, '$1').split(/[、,，\s]+/).filter(Boolean);
const size = o => (o.adult || 0) + (o.kid || 0);
// 台灣時間
export const now = (ms = Date.now()) => { const s = new Date(ms + 288e5).toISOString(); return { day: s.slice(0, 10), min: +s.slice(11, 13) * 60 + +s.slice(14, 16) }; };
export const addDay = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
export const okDay = d => /^\d{4}-\d\d-\d\d$/.test(d) && !isNaN(Date.parse(d)) && new Date(Date.parse(d)).toISOString().slice(0, 10) === d;

function tables(b, caps) {
  const c = caps['b' + b] || {}, raw = c.tb && c.tb.includes('=') ? c.tb : DEF[b], opts = [];
  for (const i of norm(raw)) { const [n, v] = i.split('='), t = toks(n); if (t.length) opts.push({ t, c: parseInt(v) || 99 }); }
  opts.sort((a, b) => a.c - b.c || a.t.length - b.t.length);
  return { opts, dur: num(c.dur) || 90 };
}
// 外帶、外送的時間：店員設的清單；新竹假日中午 11:30 開門、14:00 最後點餐
const HNOON = { 外帶: ['11:50','12:10','12:30','12:50','13:10','13:30','13:50'], 外送: ['12:00','12:20','12:40','13:00','13:20','13:40','14:00'] };
export const outTimes = (b, d, mode, list, caps) => b === 1 && isHoliday(d, caps) ? [...HNOON[mode], ...list.filter(t => t >= '16:00')] : list;
export function isHoliday(d, caps) {
  const h = caps.hol || {}, w = Array.isArray(h.w) ? h.w.map(Number) : [0, 6], x = Array.isArray(h.x) ? h.x : [];
  return HOL.includes(d) || x.includes(d) || w.includes(new Date(Date.parse(d)).getUTCDay());
}
// 排得下嗎：已排桌的先占住，還沒排桌的由大到小放進最小的合適桌子；一桌（或併桌）坐不下的大組，由大到小分幾桌坐
function fits(list, me, { opts, dur }) {
  const L = [], stay = o => { const l = o.left && o.time && mins(o.left) > mins(o.time) ? mins(o.left) - mins(o.time) : 0; return l || num(o.stay) || dur; };
  const used = (m, d) => new Set(L.filter(e => m < e.m + e.d && e.m < m + d).flatMap(e => e.u)), un = [];
  for (const x of list) { const t = toks(x.table).map(base); if (t.length) L.push({ m: mins(x.time), d: stay(x), u: t }); else un.push(x); }
  const one = Math.max(...opts.filter(p => p.t.length === 1).map(p => p.c)), split = (n, u) => {
    if (n <= one) return null; // 併桌都被占走時，大組也可以分幾桌坐
    const t = []; let left = n;
    for (const p of opts.filter(p => p.t.length === 1 && !u.has(p.t[0])).sort((a, b) => b.c - a.c)) { if (left <= 0) break; t.push(p.t[0]); left -= p.c; }
    return left > 0 ? null : { t };
  };
  let bad = 0, mine = !me;
  for (const x of [...un, ...(me ? [me] : [])].sort((a, b) => size(b) - size(a) || (a === me) - (b === me))) {
    const m = mins(x.time), d = stay(x), u = used(m, d), p = opts.filter(p => !p.t.some(t => u.has(t))).find(p => p.c >= size(x)) || split(size(x), u);
    if (p) { L.push({ m, d, u: p.t }); if (x === me) mine = true; } else bad++;
  }
  return { mine, bad };
}
// orders：這間店這一天的內用（沒取消、不是候位）；docs：{caps, web, dine}
// 中午最晚可以訂的時間：平日兩店 13:15；假日竹北 13:15、新竹 13:30
export const LAST = (b, hol) => hol && b === 1 ? '13:30' : '13:15';
export const lunchCap = (L, b, hol) => { const c = LAST(b, hol), o = L.filter(t => t >= '16:00' || t <= c); if (L.some(t => t < '16:00') && !o.includes(c)) o.push(c); return o.sort(); };
export function slots({ b, d, n, orders, caps, web = [], dine, ms }) {
  const t0 = now(ms), T = tables(b, caps);
  if (d >= NEWYEAR[0] && d <= NEWYEAR[1]) return { why: 'ny', times: [] };
  if (!okDay(d) || d < t0.day || d > addDay(t0.day, DAYS)) return { why: 'day', times: [] };
  if (web.includes(`${b}|${d}|休`)) return { why: 'off', times: [] };
  if (n > MAX) return { why: 'big', times: [] };
  const hol = isHoliday(d, caps), list = lunchCap(hol ? HOLIDAY[b] : dine?.length ? dine : WEEKDAY, b, hol), c = {};
  const O = orders.filter(o => o.time), was = fits(O, null, T).bad;
  return {
    hol, times: list.filter(t => d > t0.day || mins(t) >= t0.min + LEAD).map(t => {
      const s = slotOf(t), seat = f => O.filter(f).reduce((a, o) => a + size(o), 0);
      const me = { time: t, adult: n, kid: 0 }, party = web.includes(`${b}|${d}|包${s}`), off = party || web.includes(`${b}|${d}|${s}`), k = x => { const r = fits([...O, ...Array(x).fill(0).map(() => ({ ...me }))], me, T); return r.mine && r.bad <= was && !(num(c.t) && seat(o => o.time === t) + n * (x + 1) > num(c.t)) && !(num(c.s) && seat(o => slotOf(o.time) === s) + n * (x + 1) > num(c.s)); };
      const ok = !off && k(0);
      return { t, ok, few: ok && !k(1), full: !off && !ok, ...(party ? { party: 1 } : {}) }; // few：再來一組一樣大的就坐不下了
    })
  };
}
