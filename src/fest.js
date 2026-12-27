// 節日限定（母親節、父親節、過年、其他）：老闆在帳本裡設定，客人用 /fest.html?e=<id> 預訂
import { HOLIDAY, BR, now, addDay } from './booking.js';
const pad = n => String(n).padStart(2, '0'), W = '日一二三四五六', okD = d => /^\d{4}-\d\d-\d\d$/.test(d || '');
const wk = d => '週' + W[new Date(d + 'T12:00:00Z').getUTCDay()];
// 母親節＝5 月第二個星期日，前一天星期六也算；父親節＝8/8 當天；過年、其他＝老闆自己選起訖
export function festDays(e) {
  const y = +e.year;
  if (e.kind === 'mom' && y > 2000) { const w = new Date(Date.UTC(y, 4, 1)).getUTCDay(), sun = 1 + (7 - w) % 7 + 7; return [['週六', `${y}-05-${pad(sun - 1)}`], ['母親節', `${y}-05-${pad(sun)}`]]; }
  if (e.kind === 'dad' && y > 2000) return [['父親節', `${y}-08-08`]];
  const L = []; if (!okD(e.from) || !okD(e.to) || e.from > e.to) return L;
  for (let d = e.from; d <= e.to && L.length < 31; d = addDay(d, 1)) L.push([wk(d), d]);
  return L;
}
const S = (v, n = 40) => String(v ?? '').trim().slice(0, n), lines = v => String(v || '').split('\n').map(x => S(x, 200)).filter(Boolean);
// 客人看得到的：有打開、還沒過、有套餐
export function festLive(col) {
  const t = now().day;
  return col.map(e => ({ e, days: festDays(e) })).filter(({ e, days }) => e.on && days.length && days[days.length - 1][1] >= t && (e.sets || []).length);
}
export const festBrief = col => festLive(col).map(({ e, days }) => ({ name: S(e.name), days: days.map(x => x[1]), url: '/fest.html?e=' + encodeURIComponent(e.id) }));
export function festCfg(e) {
  const days = festDays(e), name = S(e.name) || '節日';
  return {
    name, tt: '🌸 泰銷魂' + name, rule: lines(e.rule).slice(0, 30), days, open: {}, pay: e.pay !== false,
    dine: Object.fromEntries(BR.map((b, i) => [b, HOLIDAY[i]])),
    out: ['11:20', '11:40', '12:00', '12:20', '12:40', '13:00', '13:20', '17:50', '18:10', '18:30', '18:50', '19:10', '19:30', '19:50', '20:10', '20:30'],
    sets: (e.sets || []).slice(0, 12).map((x, i) => ({ id: i + 1, name: S(x.name) || `套餐 ${i + 1}`, price: Math.max(0, Math.round(+x.price || 0)), dr: Math.max(1, Math.round(+x.dr || 1)), ic: Math.max(1, Math.round(+x.dr || 1)), fix: lines(Array.isArray(x.fix) ? x.fix.join('\n') : x.fix).slice(0, 20), g: (x.g || []).slice(0, 6).map((g, j) => ({ k: 'g' + j, t: S(g.t) || '選菜', n: Math.max(1, Math.round(+g.n || 1)), l: lines(Array.isArray(g.l) ? g.l.join('\n') : g.l).slice(0, 40) })).filter(g => g.l.length) })),
  };
}
