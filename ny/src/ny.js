// 2027 年菜：客人頁（/ny）和送單檢查共用同一份資料。要改套餐、菜單、時間就改這裡
const MAIN = ['打拋豬（辣）', '九層塔炒肉', '金茄豆腐', '綠咖哩雞（辣）', '瑪莎曼牛肉（辣）'];
const SPECIAL = ['泰式豬腳', '火山排骨（辣）', '蒜酥排骨', '金沙軟殼蟹'];
export const NYC = {
  open: { 新竹三民店: '2027-02-07' },
  sets: [
    { id: '2', name: '2 人套餐', price: 1980, dr: 2, ic: 2, fix: ['泰式鮮味三拼', '金錢蝦餅', '海鮮炒時蔬', '芥菜雞湯'], g: [{ k: 'main', t: '人氣主食', n: 1, l: MAIN }] },
    { id: '4', name: '4 人套餐', price: 3800, dr: 4, ic: 4, fix: ['泰式鮮味三拼', '金錢蝦餅', '海鮮炒時蔬', '銷魂炸魚', '芥菜雞湯'], g: [{ k: 'main', t: '人氣主食', n: 2, l: MAIN }, { k: 'special', t: '特色菜', n: 1, l: ['泰式豬腳', '火山排骨（辣）', '火山排骨（辣）大份', '蒜酥排骨', '金沙軟殼蟹'], up: [{ n: '火山排骨（辣）大份', p: 200 }] }] },
    { id: '8', name: '8 人套餐', price: 7200, dr: 8, ic: 8, big: true, fix: ['泰式鮮味三拼', '金錢蝦餅（大）', '海鮮炒時蔬', '銷魂炸魚', '芥菜雞湯'], g: [{ k: 'main', t: '人氣主食', n: 3, l: MAIN }, { k: 'special', t: '特色菜', n: 2, l: SPECIAL }] }
  ],
  days: [['除夕', '2027-02-05'], ['初一', '2027-02-06'], ['初二', '2027-02-07'], ['初三', '2027-02-08'], ['初四', '2027-02-09'], ['初五', '2027-02-10']],
  dine: { 竹北嘉政店: ['11:00', '12:30', '12:40', '17:30', '17:45', '18:00', '19:00', '19:15', '19:30'], 新竹三民店: ['11:30', '12:00', '13:00', '17:30', '19:00', '19:30'] },
  // 外帶取餐：11:00–11:15、17:00–17:15（除夕到初五每天都有）
  out: ['11:00', '17:00'],
  // 某幾天的外帶時間跟上面不一樣才寫這裡
  outDay: {},
  menu: {
    涼拌: [['銷魂生蝦', 320], ['涼拌海鮮（辣）', 280], ['銷魂酥酥蛋', 180], ['銷魂調皮蛋', 180]],
    炸物: [['金錢蝦餅', 350]],
    烤物: [['孜孜串牛肉', 260], ['嗲嗲串雞肉', 260], ['香烤松阪豬', 380]],
    主菜: [['打拋豬（辣）', 240], ['九層塔炒肉', 240], ['金茄豆腐', 240], ['綠咖哩雞（辣）', 280], ['綠咖哩牛（辣）', 300], ['金沙海鮮（辣）', 260], ['黃咖哩軟殼蟹', 480], ['金沙軟殼蟹', 480], ['瑪莎曼牛肉（辣）', 380], ['泰式豬腳', 680], ['火山排骨（辣）中份', 680], ['火山排骨（辣）大份', 880], ['蒜酥排骨', 420]],
    時蔬: [['蝦醬空心菜', 160], ['蝦醬高麗菜', 160], ['蒜香空心菜', 160], ['蒜香高麗菜', 160]],
    魚湯: [['銷魂檸檬魚', 420], ['炸魚', 580], ['泰式酸辣椰奶海鮮湯（中）', 300], ['泰式酸辣椰奶海鮮湯（大）', 440]],
    飯類: [['鳳梨炒飯（限量）', 480], ['白飯', 20]],
    飲料: [['泰式奶茶', 120], ['泰逗', 120], ['泰式奶綠', 120], ['泰式檸檬紅茶', 120], ['冷泡茶（無糖）', 120], ['熱烏龍茶（無糖）', 100], ['椰子汁', 100], ['山竹汁', 100], ['羅望子汁', 100], ['維他豆奶', 100], ['可樂', 80]]
  }
};
// 幾位大人可以點哪幾種套餐（跟客人頁一樣）
const CAN = { 0: [8], 1: [8], 2: [2, 8], 3: [2, 4, 8], 4: [4, 8], 5: [4, 8], 6: [2, 4, 8], 7: [4, 8] }, C1 = { 1: [2], 2: [2], 3: [2, 4], 4: [4], 5: [4, 8], 6: [2, 4, 8], 7: [2, 4, 8], 8: [8] };
const can = n => C1[n] || CAN[n % 8];
// 訂單裡存一份當時的套餐內容和價格，之後改套餐不會影響舊單
export const snap = d => ({ name: d.name, price: d.price, dr: d.dr, ic: d.ic, big: !!d.big, fix: d.fix.map(n => ({ n, q: 1 })), g: d.g.map(({ k, t, n, up }) => ({ k, t, n, up: (up || []).map(x => ({ ...x })) })) });
const upP = (g, n) => (g.up || []).find(x => x.n === n)?.p || 0;

// 檢查客人送來的年菜內容，算好價錢。錯了回傳 { error }
export function nyOrder(B, out) {
  const M = B.mode === '外帶' ? '外帶' : B.mode === '內用' ? '內用' : '', BR = ['竹北嘉政店', '新竹三民店'], br = BR[+B.b];
  if (!M || !br) return { error: '請選內用或外帶、分店' };
  const d = String(B.date || ''), t = String(B.time || '');
  if (!NYC.days.some(x => x[1] === d)) return { error: '請選除夕到初五的日期' };
  if (d < (NYC.open[br] || '')) return { error: `${br}初二才開始營業` };
  if (!(M === '外帶' ? (NYC.outDay[d] || NYC.out) : NYC.dine[br]).includes(t)) return { error: '這個時間沒有開放，請重新選時間' };
  const adult = Math.floor(+B.adult) || 0, kid = Math.floor(+B.kid) || 0;
  if (M === '內用' && (adult < 1 || adult > 40 || kid < 0 || kid > 20)) return { error: '請選人數' };
  const PR = new Map(); for (const c in NYC.menu) for (const [n, p] of NYC.menu[c]) PR.set(n, [p, c]);
  const gone = n => (out || []).includes(n) || /啤酒/.test(n) || M === '外帶' && /生蝦|熱烏龍/.test(n);
  const sets = [];
  for (const x of Array.isArray(B.sets) ? B.sets.slice(0, 21) : []) {
    const D = NYC.sets.find(s => s.id === String(x?.pk)); if (!D) return { error: '套餐不對，請重新整理頁面' };
    const s = { pk: D.id, def: snap(D), main: [], special: [], g3: [], g4: [], dr: {}, ic: {}, sp: {} };
    for (const g of D.g) {
      const L = Array.isArray(x[g.k]) ? x[g.k].map(String) : [];
      if (L.length !== g.n || new Set(L).size !== L.length || L.some(n => !g.l.includes(n))) return { error: `${D.name}的${g.t}要選 ${g.n} 道` };
      s[g.k] = L;
    }
    let k = 0; for (const [n, q0] of Object.entries(x.dr && typeof x.dr === 'object' ? x.dr : {})) { const q = Math.floor(+q0) || 0; if (q < 1) continue; if (PR.get(n)?.[1] !== '飲料' || gone(n)) return { error: `「${String(n).slice(0, 20)}」不能選，請換一種飲料` }; s.dr[n] = q; k += q; }
    if (k > D.dr) return { error: `${D.name}附 ${D.dr} 杯飲料，選太多了` };
    sets.push(s);
  }
  if (sets.length > 20) return { error: '套餐太多了，請用 LINE 跟店家說' };
  if (M === '內用' && !sets.length) return { error: '過年內用要先點套餐，不能只單點' };
  const n = adult, z = sets.map(s => s.def.dr), left = Math.max(0, n - z.reduce((a, b) => a + b, 0));
  if (M === '內用') {
    if (z.some(k => !can(n).includes(k))) return { error: `${n} 位不能點這種套餐，請重新選` };
    const e = z.filter(k => k === 8).length;
    if (left > 3 || n < 3 && left || n >= 8 && e < Math.floor(n / 8) || n >= 4 && n < 8 && !z.some(k => k >= 4)) return { error: `${n} 位的套餐不夠，請重新選` };
  }
  const adds = [];
  for (const x of Array.isArray(B.items) ? B.items.slice(0, 60) : []) {
    const nm = String(x?.n || ''), q = Math.floor(+x?.q) || 0; if (q < 1) continue; if (q > 99) return { error: '數量太多了，請用 LINE 跟店家說' };
    if (M === '內用' && nm === '白飯') continue; // 內用的白飯由下面照人數加
    if (!PR.has(nm) || gone(nm)) return { error: `「${nm.slice(0, 20)}」剛剛售完了，請換一樣`, sold: true };
    adds.push({ name: nm, price: String(PR.get(nm)[0]), qty: q, sp: '' });
  }
  if (M === '內用') {
    const big = adds.reduce((a, x) => a + (+x.price >= 120 ? x.qty : 0), 0);
    if (left > big) return { error: `還有 ${left - big} 位要單點，每位一份 $120 以上的餐點或飲料` };
    if (left) adds.push({ name: '白飯', price: '20', qty: left, sp: '' });
  }
  if (!sets.length && !adds.length) return { error: '請選套餐或單點的餐點' };
  const sub = sets.reduce((a, s) => a + s.def.price + s.def.g.reduce((b, g) => b + s[g.k].reduce((c, n) => c + upP(g, n), 0), 0), 0) + adds.reduce((a, x) => a + x.qty * +x.price, 0);
  const tot = sub + (M === '內用' ? Math.round(sub * 0.1) : 0);
  return { M, br, d, t, adult: M === '內用' ? adult : 0, kid: M === '內用' ? kid : 0, sets, adds, tot };
}
