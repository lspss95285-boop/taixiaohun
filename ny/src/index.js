import { MENU } from './menu.js';
import { NYC, nyOrder } from './ny.js';
import PODEC from './podec.js';
import { readSlip, readTr } from './slip.js';
import { outTimes, BR, MAX, slots, nySlots, slotOf, now, okDay, mins, addDay, DAYS, NEWYEAR } from './booking.js';
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const err = (m, s = 400) => J({ error: m }, s);
const rnd = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const one = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
// 只送給正牌的推播服務
const PUSH = h => /(^|\.)push\.apple\.com$|^fcm\.googleapis\.com$|(^|\.)push\.services\.mozilla\.com$|(^|\.)notify\.windows\.com$/.test(h);
// 登入保留一年，每次打開或收到通知都重新算
const KEEP = 365 * 86400, ck = c => ({ 'set-cookie': `sid=${c}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${KEEP}` });
const when = o => `${o.branch.slice(0, 2)}店 ${+o.date.slice(5, 7)}/${+o.date.slice(8)}（${'日一二三四五六'[new Date(Date.parse(o.date)).getUTCDay()]}）${o.time}`;
const n0 = () => Date.now();
const SLIP12 = [["B",1,2809],["B",2,3705],["B",5,1760],["B",6,5059],["B",8,1520],["B",9,1130],["B",10,1480],["B",11,1400],["B",12,3011],["B",13,4769],["B",15,1170],["B",16,3693],["C",5,322],["C",11,181],["C",12,283],["C",13,115],["F",8,4850],["F",15,3200],["H",9,3810],["H",17,5395],["I",7,2586],["I",7,340],["I",9,660],["I",14,2652],["K",4,5880],["J",9,1480],["K",9,4420],["J",16,1470],["K",16,4410]];
const CLOSE12 = [[1,36501,11536,16623],[2,24306,6454,3549],[3,34784,20614,0],[4,69669,21252,3795],[5,90807,36092,53930],[6,112847,52563,1797],[7,23978,10234,2960],[8,18211,1509,2125],[9,18178,300,0],[10,18266,11921,3210],[11,58423,17575,10845],[12,101069,31778,5851],[13,82242,44226,0],[14,21768,4625,6360],[15,40179,14472,5165],[16,19573,6284,0],[17,24814,4336,5490]];
// 帳本用專屬連結打開，這裡只放連結鑰匙的雜湊
const BOOK = '1b02f63b2a0dd6f714f712d5cfc78ff4ddfbd5836548fe47ea040877bfd16dbd';
// 帳本的資料：只給帳本登入的人，店員頁拿不到也改不了
const LEDGER = p => /^(close|slip)\//.test(p), BKEEP = 180 * 86400, bck = (c, a = BKEEP) => ({ 'set-cookie': `bid=${c}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${a}` });
const PATH = /^[a-z]{2,8}\/[A-Za-z0-9_\-]{1,200}$/;

export default {
  async fetch(q, env) {
    const pn = new URL(q.url).pathname;
    // 年菜預訂頁：用一般訂位頁，放進年菜的套餐、菜單和時間
    if (pn === '/' || pn === '/index.html' || pn === '/ny' || pn === '/ny/') {
      const r = await env.ASSETS.fetch(new Request(new URL('/', q.url), q)); if (!r.ok) return r;
      const h = (await r.text()).replace('const NY=/*NY*/null;', () => 'const NY=' + JSON.stringify(NYC).replace(/</g, '\\u003c') + ';')
        .replace('<h1>泰銷魂</h1><p>內用訂位、外帶、外送都可以</p>','<h1>泰銷魂<br>年菜預訂</h1><p>除夕到初五，內用外帶都可以訂</p>').replace(/<title>[^<]*<\/title>/, '<title>泰銷魂 2027 年菜預訂</title>').replace(/(property="og:title" content=")[^"]*/, '$1泰銷魂 2027 年菜預訂').replace(/(property="og:description" content=")[^"]*/, '$1除夕到初五，內用、外帶年菜預訂');
      return new Response(h, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    }
    // 年菜專用的店員頁：同一個店員頁，只看年菜訂單
    if (pn === '/nystaff' || pn === '/nystaff/') return env.ASSETS.fetch(new Request(new URL('/staff', q.url), q));
    if (!pn.startsWith('/api/')) return env.ASSETS.fetch(q);
    return env.STORE.get(env.STORE.idFromName('main')).fetch(q);
  }
};

// 全部資料放在同一個地方依序處理，兩個客人同時搶同一桌也只會有一個成功
export class Store {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS docs(path TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS sess(id TEXT PRIMARY KEY, exp INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS bsess(id TEXT PRIMARY KEY, exp INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS hits(k TEXT NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS codes(c TEXT PRIMARY KEY, id TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS subs(ep TEXT PRIMARY KEY, sid TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS prn(id TEXT PRIMARY KEY, p TEXT NOT NULL, at INTEGER NOT NULL, t TEXT NOT NULL, png TEXT NOT NULL, n INTEGER NOT NULL, err TEXT NOT NULL)');
    // 12 月竹北已經打好的月結單，只放進去一次
    if (!this.all("SELECT 1 x FROM kv WHERE k='slip12'")[0]) {
      SLIP12.forEach(([c, d, a], i) => { const D = '2026-12-' + String(d).padStart(2, '0'); this.sql.exec('INSERT OR IGNORE INTO docs(path,data,at) VALUES(?,?,?)', `slip/0-${D}-s${i}`, JSON.stringify({ b: 0, d: D, c, a, at: i }), Date.now()); });
      this.sql.exec("INSERT INTO kv(k,v) VALUES('slip12','1')");
    }
    // 12/1～12/17 竹北的結帳，店裡自己存過的那天不動
    if (!this.all("SELECT 1 x FROM kv WHERE k='close12'")[0]) {
      for (const [d, v, t, e] of CLOSE12) this.sql.exec('INSERT OR IGNORE INTO docs(path,data,at) VALUES(?,?,?)', 'close/0-2026-12-' + String(d).padStart(2, '0'), JSON.stringify({ rev: String(v), by: '', tr: t ? [{ n: '', a: String(t) }] : [], ex: e ? [{ n: '支出', a: String(e) }] : [], note: '' }), Date.now());
      this.sql.exec("INSERT INTO kv(k,v) VALUES('close12','1')");
    }
    // 新竹平常沒有 A3、A4（過年才有），存過的桌號設定也拿掉一次
    if (!this.all("SELECT 1 x FROM kv WHERE k='noA34'")[0]) {
      const c = this.get('caps/b1'); if (c?.tb) this.sql.exec('UPDATE docs SET data=? WHERE path=?', JSON.stringify({ ...c, tb: String(c.tb).split(/\s+/).filter(x => !/^(A3|A4|A3\+A4)=/i.test(x)).join(' ') }), 'caps/b1');
      this.sql.exec("INSERT INTO kv(k,v) VALUES('noA34','1')");
    }
    // 外帶、外送改成每 20 分鐘一格，之後店員可以自己增減
    if (!this.all("SELECT 1 x FROM kv WHERE k='t20'")[0]) {
      for (const [k, list] of [['times', ['11:20','11:40','12:00','12:20','12:40','13:00','13:20','17:50','18:10','18:30','18:50','19:10','19:30','19:50','20:10','20:30']], ['deliv', ['11:30','11:50','12:10','12:30','12:50','13:10','13:30','18:00','18:20','18:40','19:00','19:20','19:40','20:00','20:20']]]) this.sql.exec('INSERT INTO docs(path,data,at) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data, at=excluded.at', 'take/' + k, JSON.stringify({ list }), Date.now());
      this.sql.exec("INSERT INTO kv(k,v) VALUES('t20','1')");
    }
    // 打拋豬、綠咖哩改叫（中辣）：菜單修改、套餐、售完清單一起改名
    if (!this.all("SELECT 1 x FROM kv WHERE k='hot2'")[0]) {
      const H = [['打拋豬（辣）', '打拋豬（中辣）'], ['打拋豬餐盒（辣）', '打拋豬餐盒（中辣）'], ['綠咖哩雞（辣）', '綠咖哩雞（中辣）'], ['綠咖哩牛（辣）', '綠咖哩牛（中辣）'], ['綠咖哩雞餐盒（辣）', '綠咖哩雞餐盒（中辣）']];
      for (const r of this.all("SELECT path,data FROM docs WHERE path LIKE 'menu/%' OR path LIKE 'sets/%' OR path LIKE 'take/out%'")) { let d = r.data; for (const [a, b] of H) d = d.split(JSON.stringify(a).slice(1, -1)).join(JSON.stringify(b).slice(1, -1)); if (d !== r.data) this.sql.exec('UPDATE docs SET data=? WHERE path=?', d, r.path); }
      this.sql.exec("INSERT INTO kv(k,v) VALUES('hot2','1')");
    }
    // 海鮮改用「件」算：已經記下的單價、店裡改過的品項一起換算
    if (!this.all("SELECT 1 x FROM kv WHERE k='sea1'")[0]) {
      const F = { b4_0: [12, 275], b4_1: [12, 240], b4_2: [10, 135], b4_4: [6, 270] };
      for (const r of this.all("SELECT path,data FROM docs WHERE path LIKE 'po/%'")) { const d = JSON.parse(r.data); let ch = 0; for (const i of d.items || []) { const f = F[i.id]; if (!f) continue; if (typeof i.p === 'number' && i.p > 0 && i.p < 1000) { i.p = Math.round(i.p * f[0]); ch = 1; } if (typeof i.w === 'number') { i.w = Math.round(i.w / f[0] * 1000) / 1000; ch = 1; } } if (ch) this.sql.exec('UPDATE docs SET data=? WHERE path=?', JSON.stringify(d), r.path); }
      for (const [id, f] of Object.entries(F)) { const x = this.get('poi/' + id); if (!x) continue; const y = { ...x, bu: '件', f: 1, ...(Array.isArray(x.p) ? { p: x.p.map(v => v > 0 && v < 1000 ? Math.round(v * f[0]) : v) } : {}) }; this.sql.exec('UPDATE docs SET data=? WHERE path=?', JSON.stringify(y), 'poi/' + id); }
      this.sql.exec("INSERT INTO kv(k,v) VALUES('sea1','1')");
    }
    if (!this.all("SELECT 1 x FROM kv WHERE k='pr1'")[0]) {
      // 照 2026帳務 的價格改叫貨單價：[id, 店(0竹北 1新竹), 舊價, 新價]；之前的單子保留舊價
      const C = [['b8_1', 0, 550, 620], ['b10_17', 1, 330, 250], ['b10_35', 0, 230, 55], ['b10_64', 1, 250, 45], ['b10_69', 0, 0, 240], ['b10_70', 0, 0, 55], ['b10_71', 0, 0, 220]];
      const BR = ['竹北嘉政店', '新竹三民店'];
      for (const r of this.all("SELECT path,data FROM docs WHERE path LIKE 'po/%'")) { const d = JSON.parse(r.data); let ch = 0; for (const i of d.items || []) for (const [id, b, o] of C) if (i.id === id && d.b === BR[b] && i.p === undefined && o) { i.p = o; ch = 1; } if (ch) this.sql.exec('UPDATE docs SET data=? WHERE path=?', JSON.stringify(d), r.path); }
      for (const [id, b, o, n] of C) { const x = this.get('poi/' + id); if (!x || !Array.isArray(x.p)) continue; const p = [...x.p]; if (p[b] === o) { p[b] = n; this.sql.exec('UPDATE docs SET data=? WHERE path=?', JSON.stringify({ ...x, p }), 'poi/' + id); } }
      this.sql.exec("INSERT INTO kv(k,v) VALUES('pr1','1')");
    }
    if (!this.all("SELECT 1 x FROM kv WHERE k='dec1'")[0]) {
      // 補登 12 月 LINE 群組的叫貨；同一間店同一天已經有的品項就不重複
      const have = new Set();
      for (const r of this.all("SELECT data FROM docs WHERE path LIKE 'po/%'")) { const d = JSON.parse(r.data); for (const i of d.items || []) have.add(d.b + '|' + i.id + '|' + (i.d || d.due || (i.o ? new Date(i.o + 8 * 36e5).toISOString().slice(0, 10) : ''))); }
      for (const { id, ...h } of PODEC) { if (this.get('po/' + id)) continue; const items = h.items.filter(i => !have.has(h.b + '|' + i.id + '|' + i.d)); if (items.length) this.sql.exec('INSERT INTO docs(path,data,at) VALUES(?,?,?)', 'po/' + id, JSON.stringify({ ...h, items }), Date.now()); }
      this.sql.exec("INSERT INTO kv(k,v) VALUES('dec1','1')");
    }
    if (!this.all("SELECT 1 x FROM kv WHERE k='slip1'")[0]) {
      // 照傳芳 12/5、12/11、12/12、12/13 的單子補重量（金額跟單子一樣）
      const W = { line1204z: { b13_2: 2.385 }, line1210z: { b13_2: 1.34 }, line1211z: { b0_2: 11.894, 'xd_豬里肌': 2.096 }, line1212z: { b0_2: 12.87 } };
      for (const [id, M] of Object.entries(W)) { const d = this.get('po/' + id); if (!d) continue; for (const i of d.items) { const w = M[i.id]; if (w === undefined || i.w !== undefined) continue; i.w = w; if (i.id === 'xd_豬里肌' && i.p === undefined) i.p = 135; } this.sql.exec('UPDATE docs SET data=? WHERE path=?', JSON.stringify(d), 'po/' + id); }
      this.sql.exec("INSERT INTO kv(k,v) VALUES('slip1','1')");
    }
    if (!this.all("SELECT 1 x FROM kv WHERE k='cl12'")[0]) {
      // 竹北 12/1–12/17 營業額，從 LINE 記事本補登（已經有結帳的那天不動）
      for (const [d, rev, tr, ex] of [["2026-12-01", 36501, 11536, 16623], ["2026-12-02", 24306, 6454, 3549], ["2026-12-03", 34784, 20614, 0], ["2026-12-04", 69669, 21252, 3795], ["2026-12-05", 90807, 36092, 53930], ["2026-12-06", 112847, 52563, 1797], ["2026-12-07", 23978, 10234, 2960], ["2026-12-08", 18211, 1509, 2125], ["2026-12-09", 18178, 300, 0], ["2026-12-10", 18266, 11921, 3210], ["2026-12-11", 58423, 17575, 10845], ["2026-12-12", 101069, 31778, 5851], ["2026-12-13", 82242, 44226, 0], ["2026-12-14", 21768, 4625, 6360], ["2026-12-15", 40179, 14472, 5165], ["2026-12-16", 19573, 6284, 0], ["2026-12-17", 24814, 4336, 5490]]) { const k = 'close/0-' + d; if (this.get(k)) continue; this.sql.exec('INSERT INTO docs(path,data,at) VALUES(?,?,?)', k, JSON.stringify({ rev: String(rev), by: '', tr: tr ? [{ n: '', a: String(tr) }] : [], ex: ex ? [{ n: '支出', a: String(ex) }] : [], note: '', at: Date.now() }), Date.now()); }
      this.sql.exec("INSERT INTO kv(k,v) VALUES('cl12','1')");
    }
    this.P = {}; // 出單機最後一次來報到的時間和狀態
  }
  // 年菜網站第一次開：放進過年的桌號、時間、售完、冰淇淋口味和限量（之後店員可以自己改）
  nySeed() {
    if (this.all("SELECT 1 x FROM kv WHERE k='nyset'")[0]) return;
    const S = (p, d) => { if (!this.get(p)) this.sql.exec('INSERT OR REPLACE INTO docs(path,data,at) VALUES(?,?,?)', p, JSON.stringify(d), Date.now()); };
    S('caps/b1', { tb: 'O1=4 O2=4 O3=4 O4=2 O5=2 A1=2 A2=2 A3=2 A4=2 B1=2 B3=4 B5=4 B7=4 C1=6 C2=6 V1=8 A1+A2=4 A3+A4=4', dur: 90 });
    S('take/dine', { list: ['11:00', '11:30', '12:00', '12:30', '12:40', '13:00', '17:30', '17:45', '18:00', '19:00', '19:15', '19:30'] });
    S('take/times', { list: ['17:00'] });
    S('take/out0', { list: ['泰式檸檬紅茶', '雷蒙蘇打蝶豆花', '龍眼茶', '冰淇淋・很厲害巧克力（含酒）', '冰淇淋・銷魂巧克力', '冰淇淋・海鹽花生'] });
    S('take/out1', { list: ['雷蒙蘇打蝶豆花', '泰式檸檬紅茶', '龍眼茶'] });
    S('take/ice0', { list: ['純綠開心果', '優格'], more: [] });
    S('take/ice1', { list: ['優格', '純綠開心果'], more: [] });
    S('limits/b1_all_706b5c7163929aa8ff0863db7b974e2d4efdff09', { n: 10 }); S('pins/p706b5c7163929aa8ff0863db7b974e2d4efdff09', { name: '火山排骨（換算中份）', on: true });
    S('limits/b1_all_7a7a5fc383dc', { n: 5 }); S('pins/p7a7a5fc383dc', { name: '空心菜', on: true });
    this.sql.exec("INSERT INTO kv(k,v) VALUES('nyset','1')");
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  get(p) { const r = this.all('SELECT data FROM docs WHERE path=?', p)[0]; return r ? JSON.parse(r.data) : null; }
  col(c) { return this.all('SELECT path,data FROM docs WHERE path>=? AND path<?', c + '/', c + '0').map(r => ({ ...JSON.parse(r.data), id: r.path.slice(c.length + 1) })); }
  put(p, d) {
    if (d) this.sql.exec('INSERT INTO docs(path,data,at) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data, at=excluded.at', p, JSON.stringify(d), Date.now());
    else this.sql.exec('DELETE FROM docs WHERE path=?', p);
    const m = JSON.stringify({ path: p, data: d || null });
    for (const w of p.startsWith('prn/') ? this.ctx.getWebSockets() : this.ctx.getWebSockets(LEDGER(p) ? 'book' : 'staff')) try { w.send(m); } catch {}
  }
  // 同一個來源在一段時間內最多幾次
  limit(k, n, sec) {
    const t = Date.now(); this.sql.exec('DELETE FROM hits WHERE at<?', t - 864e5);
    if (this.all('SELECT COUNT(*) n FROM hits WHERE k=? AND at>?', k, t - sec * 1000)[0].n >= n) return false;
    this.sql.exec('INSERT INTO hits(k,at) VALUES(?,?)', k, t); return true;
  }
  // ---- 出單機（Star CloudPRNT：出單機每隔幾秒自己來問有沒有要印的） ----
  toks() {
    let T = JSON.parse(this.all("SELECT v FROM kv WHERE k='prt'")[0]?.v || 'null');
    if (!T) { T = Object.fromEntries(['0k', '0c', '1k', '1c'].map(k => [rnd(12), k])); this.sql.exec("INSERT INTO kv(k,v) VALUES('prt',?)", JSON.stringify(T)); }
    return T;
  }
  // 超過兩小時沒印的不再自動印，免得隔天開機印出昨天的單
  job(k) { return this.all("SELECT id,n FROM prn WHERE p=? AND err='' AND at>? ORDER BY at,id LIMIT 1", k, Date.now() - 72e5)[0]; }
  async cloud(q, u, tok) {
    const k = /^[\w-]{12,40}$/.test(tok) && this.toks()[tok]; if (!k) return new Response(null, { status: 404 });
    const S = u.searchParams, live = this.P[k] ??= {}; live.seen = Date.now();
    if (q.method === 'POST') {
      let B = {}; try { B = JSON.parse((await q.text()).slice(0, 2e4)) || {}; } catch {}
      let c = String(B.statusCode || '200'); try { c = decodeURIComponent(c); } catch {} live.code = c.slice(0, 40);
      const on = this.get('prn/on')?.list || []; if (!on.includes(k)) this.put('prn/on', { list: [...on, k] });
      const j = /^2/.test(c) && !B.printingInProgress && !B.jobToken && this.job(k);
      return J(j ? { jobReady: true, mediaTypes: ['image/png'], jobToken: j.id + '.' + j.n } : { jobReady: false });
    }
    const t = (S.get('token') || '').split('.')[0], j = t ? this.all('SELECT id,n FROM prn WHERE id=? AND p=?', t, k)[0] : this.job(k);
    if (q.method === 'DELETE') {
      const c = S.get('code') || '';
      if (j && /^(2|OK)/i.test(c)) this.sql.exec('DELETE FROM prn WHERE id=?', j.id);
      else if (j) this.sql.exec('UPDATE prn SET n=n+1, err=? WHERE id=?', /^5/.test(c) && j.n >= 2 ? c.slice(0, 60) : '', j.id); // 缺紙就等補紙再印；檔案印不出來試三次就停
      return new Response(null, { status: 200 });
    }
    if (!S.has('mac') && !S.has('type') && !S.has('token')) return J({ title: 'star_cloudprnt_server_setting', version: '1.0.0', serverSupportProtocol: ['HTTP'] });
    if (!j) return new Response(null, { status: 404 });
    const png = Uint8Array.from(atob(this.all('SELECT png FROM prn WHERE id=?', j.id)[0].png), c => c.charCodeAt(0));
    return new Response(png, { headers: { 'content-type': 'image/png', 'content-length': String(png.length), 'cache-control': 'no-store', 'x-star-cut': 'partial', 'x-star-imageditherpattern': 'none' } });
  }
  // ---- 手機通知 ----
  async vapid() {
    let r = this.all("SELECT v FROM kv WHERE k='vapid'")[0];
    if (!r) {
      const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
      const v = JSON.stringify({ pub: b64(await crypto.subtle.exportKey('raw', k.publicKey)), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) });
      this.sql.exec("INSERT OR IGNORE INTO kv(k,v) VALUES('vapid',?)", v); r = this.all("SELECT v FROM kv WHERE k='vapid'")[0];
    }
    return JSON.parse(r.v);
  }
  async notify(site, only) {
    await this.pwc();
    const S = only ? [{ ep: only }] : this.all('SELECT ep FROM subs'); if (!S.length) return 0;
    const v = await this.vapid(), key = await crypto.subtle.importKey('jwk', v.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), T = new TextEncoder(); let ok = 0;
    await Promise.all(S.map(async ({ ep }) => {
      try {
        const h = b64(T.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64(T.encode(JSON.stringify({ aud: new URL(ep).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: site })));
        const t = h + '.' + b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, T.encode(h)));
        const r = await fetch(ep, { method: 'POST', headers: { authorization: `vapid t=${t}, k=${v.pub}`, ttl: '7200', urgency: 'high' } });
        if (r.ok) ok++; else { console.log('push', r.status); if (r.status === 404 || r.status === 410) this.sql.exec('DELETE FROM subs WHERE ep=?', ep); }
      } catch (e) { console.log('push', String(e)); }
    }));
    return ok;
  }
  // 通知內容先記著，手機收到推播再來拿
  async tell(site, title, body, tag) {
    const L = JSON.parse(this.all("SELECT v FROM kv WHERE k='ev'")[0]?.v || '[]').filter(e => Date.now() - e.at < 12e4 && e.tag !== tag);
    this.sql.exec("INSERT INTO kv(k,v) VALUES('ev',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", JSON.stringify([{ title, body, tag, at: Date.now() }, ...L].slice(0, 5)));
    return this.notify(site);
  }
  // 有訂位空出來：看候補的客人裡誰現在坐得下，通知店員
  vacate(site, was, o) {
    if (!was || was.mode !== '內用' || was.wait || was.cancel || o && !o.cancel && !o.wait && o.branch === was.branch && o.date === was.date && o.time === was.time) return;
    const b = BR.indexOf(was.branch); if (b < 0) return;
    for (const w of this.col('orders').filter(x => x.wl && x.wait && !x.cancel && x.branch === was.branch && x.date === was.date).sort((a, b) => a.created - b.created))
      if (this.free(b, w.date, (w.adult || 0) + (w.kid || 0)).times.find(x => x.t === w.time)?.ok) return this.ctx.waitUntil(this.tell(site, `候補有位子了：${w.name} ${(w.adult || 0) + (w.kid || 0)} 位`, `${when(w)}，請聯絡客人`, 'v' + w.id));
  }
  sid(q) { return /(?:^|;\s*)sid=([\w-]+)/.exec(q.headers.get('cookie') || '')?.[1]; }
  // 店員密碼換過，舊手機全部登出、通知也停
  async pwc() {
    const pw = one(this.env.STAFF_PASSWORD, 200); if (!pw) return;
    const h = await sha('pw:' + pw), r = this.all("SELECT v FROM kv WHERE k='pw'")[0]; if (r && r.v === h) return;
    if (r) { this.sql.exec('DELETE FROM sess'); this.sql.exec('DELETE FROM subs'); for (const w of this.ctx.getWebSockets('staff')) w.close(4001, 'logout'); }
    this.sql.exec("INSERT INTO kv(k,v) VALUES('pw',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", h);
  }
  // 有在用就一直延長
  async keep(q) { const c = this.sid(q); this.sql.exec('UPDATE sess SET exp=? WHERE id=?', Date.now() + KEEP * 1000, await sha(c)); return ck(c); }
  async staff(q) {
    await this.pwc();
    const c = /(?:^|;\s*)sid=([\w-]+)/.exec(q.headers.get('cookie') || '')?.[1]; if (!c) return false;
    return !!this.all('SELECT 1 x FROM sess WHERE id=? AND exp>?', await sha(c), Date.now())[0];
  }
  nyFree(b, d, n) { const caps = Object.fromEntries(this.col('caps').map(x => [x.id, x])); return nySlots({ b, n, orders: this.day(b, d), caps, times: NYC.dine[BR[b]] || [] }); }
  day(b, d) { return this.col('orders').filter(o => o.mode === '內用' && o.branch === BR[b] && o.date === d && !o.cancel && !o.wait); }
  free(b, d, n) {
    const caps = Object.fromEntries(this.col('caps').map(x => [x.id, x]));
    return slots({ b, d, n, orders: this.day(b, d), caps, web: this.get('take/web')?.list || [], dine: this.get('take/dine')?.list });
  }
  // 客人能點的菜：內建菜單＋店員改過的，扣掉售完和酒
  food(b) {
    const m = new Map; for (const c in MENU) for (const [n, p] of MENU[c]) m.set(n, p);
    for (const e of this.col('menu')) if (MENU[e.cat] && !/^(蝦醬|黃豆|蒜香)時蔬$/.test(e.name)) { if (e.hidden || !+e.price) m.delete(String(e.name)); else m.set(String(e.name), +e.price); }
    for (const n of this.get('take/out' + b)?.list || []) m.delete(n);
    for (const n of [...m.keys()]) if (/啤酒|生蝦|熱烏龍/.test(n)) m.delete(n); // 生蝦、熱烏龍不能外帶外送
    return m;
  }
  addJobs(B) {
    const L = Array.isArray(B.jobs) ? B.jobs.slice(0, 6) : []; if (!L.length || L.some(x => !/^[01][kc]$/.test(x.p) || !/^iVBOR[A-Za-z0-9+/]+=*$/.test(x.png || ''))) return err('單子有問題，請再按一次');
    if (this.all('SELECT COUNT(*) n FROM prn')[0].n > 200) { this.sql.exec('DELETE FROM prn WHERE at<?', n0() - 864e5); if (this.all('SELECT COUNT(*) n FROM prn')[0].n > 200) return err('還沒印的單太多了，請先檢查出單機', 409); }
    if (B.order) { // 兩支手機同時按，只出一次
      const o = this.get('orders/' + B.order); if (!o) return err('這筆訂單已經不在了', 404);
      if (JSON.stringify(o.pr || {}) !== JSON.stringify(B.from || {})) return err('剛剛已經有人出過單了，請再看一次', 409);
      this.put('orders/' + B.order, { ...o, pr: B.to || {}, prAt: n0() });
    }
    const t = n0(); L.forEach((x, i) => this.sql.exec("INSERT INTO prn(id,p,at,t,png,n,err) VALUES(?,?,?,?,?,0,'')", t.toString(36) + i + rnd(4).replace(/[-_]/g, 'x'), x.p, t, one(x.t, 60), x.png));
    return J({ ok: 1 });
  }
  async fetch(q) { try { this.nySeed(); return await this.route(q); } catch (e) { console.error(e); return err('系統忙碌中，請再試一次', 500); } }
  async route(q) {
    const u = new URL(q.url), p = u.pathname.slice(5), ip = q.headers.get('cf-connecting-ip') || 'local', post = q.method === 'POST';
    if (p.startsWith('cp/')) return this.cloud(q, u, p.slice(3));
    if (post || p === 'ws') { const o = q.headers.get('origin'); if (o && new URL(o).host !== u.host) return err('不允許', 403); }
    let B = {};
    if (post) { if (!/application\/json/.test(q.headers.get('content-type') || '')) return err('格式不對', 415); const t = await q.text(); if (t.length > (p === 'read' || p === 'readtr' ? 4e6 : p === 'ny' || p === 'pic' ? 1.5e6 : 4e5)) return err('資料太大', 413); try { B = JSON.parse(t) || {}; } catch { return err('格式不對'); } }

    // ---- 客人 ----
    if (p === 'slots' && !post) {
      const b = +u.searchParams.get('b'), n = +u.searchParams.get('n') || 1, d = u.searchParams.get('d') || '';
      if (!BR[b] || !okDay(d)) return err('請選分店和日期');
      return J(this.free(b, d, n));
    }
    if (p === 'nyslots' && !post) {
      const b = +u.searchParams.get('b'), n = Math.max(1, Math.min(60, +u.searchParams.get('n') || 1)), d = u.searchParams.get('d') || '';
      if (!BR[b] || !okDay(d)) return err('請選分店和日期');
      return J({ times: this.nyFree(b, d, n) });
    }
    if (p === 'book' && post) {
      const M = ['內用', '外帶', '外送'].includes(B.mode) ? B.mode : '內用', eat = M === '內用';
      if (B.web) return J({ code: rnd(9) }); // 機器人填的隱藏欄位
      const b = +B.b, adult = Math.floor(+B.adult) || 0, kid = Math.floor(+B.kid) || 0, n = adult + kid, name = one(B.name, 20), phone = one(B.phone, 20), d = String(B.date || ''), t = String(B.time || '');
      const key = one(B.key, 40), done = key && this.all('SELECT c FROM codes WHERE id=?', 'w' + key.replace(/[^\w-]/g, ''))[0]; if (done) return J({ code: done.c });
      if (!BR[b] || !okDay(d) || !/^\d\d:\d\d$/.test(t)) return err('請選分店、日期和時間');
      if (eat && (adult < 1 || kid < 0)) return err('請選大人人數');
      if (eat && n > MAX) return err(`${MAX + 1} 位以上請用 LINE 跟店家訂位`);
      const ph = phone.replace(/\D/g, ''); if (!name) return err('請填姓名'); if (ph.length < 8 || ph.length > 15) return err('電話好像不對，請再看一下');
      const adds = [], food = eat ? null : this.food(b), addr = one(B.addr, 120), ute = ['需要餐具', '不用餐具'].includes(B.ute) ? B.ute : '', want = !eat && !!B.want;
      // 時間滿了可以排候補
      const sl = eat ? this.free(b, d, n).times.find(x => x.t === t) : null, wl = !!(eat && B.wl && sl?.full);
      if ((this.get('take/web')?.list || []).includes(`${b}|${d}|休`)) return err('這天公休，請選其他日期', 409);
      if (!eat) {
        const t0 = now(); if (d < t0.day || d > addDay(t0.day, DAYS)) return err('只能訂今天起 30 天內');
        if (d >= NEWYEAR[0] && d <= NEWYEAR[1]) return err('過年期間請用年菜預訂');
        if (!outTimes(b, d, M, this.get(M === '外送' ? 'take/deliv' : 'take/times')?.list || [], Object.fromEntries(this.col('caps').map(x => [x.id, x]))).includes(t)) return err(`這個時間沒有${M}，請重新打開頁面選時間`, 409);
        if (mins(t) >= 1440 || d === t0.day && mins(t) < t0.min + 20) return err('這個時間太趕了，請選晚一點');
        for (const x of Array.isArray(B.items) ? B.items.slice(0, 60) : []) {
          const nm = String(x?.n || ''), qty = Math.floor(+x?.q) || 0; if (qty < 1) continue; if (qty > 99) return err('數量太多了，請用 LINE 跟店家說');
          if (/生蝦|熱烏龍/.test(nm)) return err(`「${one(nm, 30)}」不能外帶、外送，請換一樣`, 409);
          if (!food.has(nm)) return err(`「${one(nm, 30)}」剛剛售完了，請換一樣`, 409);
          adds.push({ name: nm, price: String(food.get(nm)), qty, sp: '' });
        }
        if (!adds.length && !want) return err('還沒點餐'); if (M === '外送' && !addr) return err('請填外送地址'); if (!ute) return err('請選要不要餐具');
      }
      if (!this.limit('book:' + ip, 10, 3600)) return err('送出太多次了，請稍後再試，或用 LINE 跟店家訂位', 429);
      const t0 = now(), mine = this.col('orders').filter(o => o.web && !o.cancel && o.date >= t0.day && String(o.phone).replace(/\D/g, '') === ph);
      if (eat && mine.some(o => o.mode === '內用' && !!o.wait === wl && o.date === d && slotOf(o.time) === slotOf(t))) return err(`這支電話在這個時段已經${wl ? '排過候補' : '有訂位'}了，要修改請用 LINE 跟店家說`, 409);
      if (mine.length >= 5) return err('這支電話已經有 5 筆還沒到的訂位或訂單，要再訂請用 LINE 跟店家說', 409);
      if (eat && !sl?.ok && !wl) return err('這個時間剛剛被訂走了，請選其他時間', 409);
      const id = 'w' + (key.replace(/[^\w-]/g, '') || rnd(12)), code = rnd(16), chair = one(B.chair, 8);
      const tax = eat || !/^\d{8}$/.test(B.tax || '') ? '' : B.tax, carr = eat || !/^\/[0-9A-Z.+-]{7}$/.test(B.carr || '') ? '' : B.carr, go = M === '外送';
      const note = [eat && /^(\d [張個]|3 [張個]以上)$/.test(chair) ? '兒童椅 ' + chair : '', M === '外帶' ? ute : '', want ? '客人想了解套餐' : '', one(B.note, 150), M === '外帶' && tax ? '統編 ' + tax : '', M === '外帶' && carr ? '載具 ' + carr : ''].filter(Boolean).join('、');
      this.sql.exec('INSERT INTO codes(c,id) VALUES(?,?)', code, id);
      this.put('orders/' + id, { id, table: '', branch: BR[b], mode: M, name, phone, date: d, slot: slotOf(t), time: t, adult: eat ? adult : 0, kid: eat ? kid : 0, source: wl ? '網路候補' : '網路訂位', sets: [], adds, note, ...(go ? { addr, ute, tax, carr, paid: '還沒收', dfee: '' } : {}), stay: 0, left: '', wait: wl, pend: !wl, web: true, ...(wl ? { wl: true } : {}), created: Date.now() });
      const O = this.get('orders/' + id);
      this.ctx.waitUntil(this.tell(u.origin, `新${wl ? '候補' : eat ? '訂位' : M}：${name}${eat ? ` ${n} 位` : ''}`, when(O) + (wl ? '，目前客滿' : '，等您確認'), id));
      return J({ code });
    }
    if (p === 'ny' && post) {
      if (B.web) return J({ code: rnd(9) }); // 機器人填的隱藏欄位
      const key = one(B.key, 40), done = key && this.all('SELECT c FROM codes WHERE id=?', 'n' + key.replace(/[^\w-]/g, ''))[0]; if (done) return J({ code: done.c });
      const b = +B.b, R = nyOrder(B, BR[b] ? this.get('take/out' + b)?.list || [] : []); if (R.error) return err(R.error, R.sold ? 409 : 400);
      if (R.M === '內用' && !this.nyFree(b, R.d, R.adult + R.kid).find(x => x.t === R.t)?.ok) return err(`${R.t} 的桌子已經訂滿了，請換一個時間`, 409);
      const name = one(B.name, 20), phone = one(B.phone, 20), ph = phone.replace(/\D/g, '');
      if (!name) return err('請填姓名'); if (ph.length < 8 || ph.length > 15) return err('電話好像不對，請再看一下');
      if (!B.agree) return err('請先勾選看過訂位規則');
      const ute = ['需要餐具', '不用餐具'].includes(B.ute) ? B.ute : ''; if (R.M === '外帶' && !ute) return err('請選要不要餐具');
      const l5 = /^\d{5}$/.test(B.l5 || '') ? B.l5 : '', tax = /^\d{8}$/.test(B.tax || '') ? B.tax : '', carr = '', dogs = R.M === '內用' ? Math.max(0, Math.min(10, Math.floor(+B.dogs) || 0)) : 0, pic = typeof B.pic === 'string' && B.pic.length < 1.4e6 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(B.pic) ? B.pic.slice(23) : '';
      if (!this.limit('ny:' + ip, 10, 3600)) return err('送出太多次了，請稍後再試，或用 LINE 跟店家說', 429);
      const mine = this.col('orders').filter(o => o.ny && o.web && !o.cancel && String(o.phone).replace(/\D/g, '') === ph);
      if (mine.some(o => o.date === R.d && o.time === R.t)) return err('這支電話這個時間已經訂過了，要修改請用 LINE 跟店家說', 409);
      if (R.M === '外帶') { const hd = o => (o.sets || []).reduce((a, x) => a + (x.def?.dr || 0), 0), used = this.col('orders').filter(o => !o.cancel && o.mode === '外帶' && o.branch === R.br && o.date === R.d && o.time === R.t).reduce((a, o) => a + hd(o), 0), me = R.sets.reduce((a, x) => a + x.def.dr, 0); if (used + me > 32) return err(`這天 ${R.t} 的外帶已經接滿了${used < 32 ? `（只剩 ${32 - used} 人份）` : ''}，請用 LINE 跟店家問其他時間`, 409); }
      if (mine.length >= 5) return err('這支電話已經有 5 筆年菜訂單，要再訂請用 LINE 跟店家說', 409);
      const id = 'n' + (key.replace(/[^\w-]/g, '') || rnd(12)), code = rnd(16);
      const note = [one(B.note, 150), tax ? '統編 ' + tax : '', carr ? '載具 ' + carr : ''].filter(Boolean).join('、');
      this.sql.exec('INSERT INTO codes(c,id) VALUES(?,?)', code, id);
      if (pic) this.sql.exec('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', 'pic/' + id, pic);
      this.put('orders/' + id, { id, table: '', branch: R.br, mode: R.M, name, phone, date: R.d, slot: slotOf(R.t), time: R.t, adult: R.adult, kid: R.kid, source: '網路年菜', sets: R.sets, adds: R.adds, note, ute, tax, carr, dogs, pic: !!pic, deposit: '', last5: l5, stay: 0, left: '', wait: false, pend: true, web: true, ny: true, created: Date.now() });
      const O = this.get('orders/' + id);
      this.ctx.waitUntil(this.tell(u.origin, `新年菜${R.M === '內用' ? '訂位' : '外帶'}：${name}${R.M === '內用' ? ` ${R.adult + R.kid} 位` : ''}`, when(O) + `，NT$ ${R.tot.toLocaleString('en-US')}${l5 ? '，後五碼 ' + l5 : '，還沒匯款'}`, id));
      return J({ code });
    }
    if (p === 'menu' && !post) return J({ items: this.col('menu').map(e => ({ cat: String(e.cat), name: String(e.name), price: +e.price || 0, hidden: !!e.hidden })), out: [0, 1].map(b => this.get('take/out' + b)?.list || []), ot: { 外帶: this.get('take/times')?.list || [], 外送: this.get('take/deliv')?.list || [] }, hx: (this.get('caps/hol')?.x || []).map(String), off: (this.get('take/web')?.list || []).filter(x => /\|休$/.test(x)).map(x => x.slice(0, 12)) });
    if (p === 'my') {
      const c = post ? B.c : u.searchParams.get('c'), r = /^[\w-]{10,40}$/.test(c || '') && this.all('SELECT id FROM codes WHERE c=?', c)[0], o = r && this.get('orders/' + r.id);
      if (!r) return err('找不到這筆訂位', 404);
      if (!o) return J({ state: 'gone' });
      if (post && B.cancel && !o.cancel) { if (o.date < now().day) return err('這一筆已經過了'); if (o.mode !== '內用' && !o.pend) return err('店家已經確認，要取消請直接聯絡店家', 409); const was = { ...o }; o.cancel = true; o.gc = true; this.put('orders/' + r.id, o); this.vacate(u.origin, was, o); if (was.mode === '內用' && !was.wait) this.ctx.waitUntil(this.tell(u.origin, `客人取消訂位：${o.name} ${(o.adult || 0) + (o.kid || 0)} 位`, when(o), 'c' + r.id)); }
      return J({ state: o.gc || o.cancel && !o.rej && !o.wait ? 'mine' : o.cancel ? 'no' : o.wait ? 'list' : o.pend ? 'wait' : 'ok', branch: o.branch, date: o.date, time: o.time, adult: o.adult, kid: o.kid, name: o.name, note: o.note || '', mode: o.mode, addr: o.addr || '', fee: +o.dfee || 0, items: [...(o.ny ? (o.sets || []).filter(s => s.pk && s.def).map(s => ({ n: s.def.name + '：' + (s.def.g || []).flatMap(g => s[g.k] || []).join('、'), q: 1, p: s.def.price + (s.def.g || []).reduce((a, g) => a + (s[g.k] || []).reduce((b, n) => b + ((g.up || []).find(x => x.n === n)?.p || 0), 0), 0), sp: '' })) : []), ...(o.adds || []).filter(a => a.name).map(a => ({ n: a.name, q: a.qty, p: +a.price || 0, sp: a.sp || '' })), ...(o.ny && o.mode === '內用' ? [{ n: '服務費 10%', q: 1, p: Math.round([...(o.sets || []).filter(s => s.def).map(s => s.def.price + (s.def.g || []).reduce((a, g) => a + (s[g.k] || []).reduce((b, n) => b + ((g.up || []).find(x => x.n === n)?.p || 0), 0), 0)), ...(o.adds || []).map(a => a.qty * (+a.price || 0))].reduce((a, b) => a + b, 0) * 0.1), sp: '' }] : [])], ny: !!o.ny, l5: o.last5 || '' });
    }

    if (p === 'ics' && !post) {
      const c = u.searchParams.get('c'), r = /^[\w-]{10,40}$/.test(c || '') && this.all('SELECT id FROM codes WHERE c=?', c)[0], o = r && this.get('orders/' + r.id);
      if (!o || o.cancel || o.wait || !okDay(o.date)) return err('找不到這筆訂位', 404);
      const s = Date.parse(`${o.date}T${o.time}:00+08:00`), z = m => new Date(m).toISOString().replace(/[-:]|\.\d+/g, ''), eat = o.mode === '內用';
      const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//taixiaohun//TW', 'BEGIN:VEVENT', 'UID:' + r.id + '@taixiaohun', 'DTSTAMP:' + z(Date.now()), 'DTSTART:' + z(s), 'DTEND:' + z(s + (eat ? 54e5 : 18e5)), `SUMMARY:泰銷魂${eat ? `用餐 ${(o.adult || 0) + (o.kid || 0)} 位` : o.mode}`, ...(o.mode === '外送' ? [] : ['LOCATION:泰銷魂 ' + o.branch]), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:泰銷魂', 'TRIGGER:-PT2H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''];
      return new Response(L.join('\r\n'), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'inline; filename="taixiaohun.ics"', 'cache-control': 'no-store' } });
    }
    // 現場掃碼候位（店員當天打開才能登記）
    if (p === 'q') {
      const t0 = now(), Q = b => this.col('orders').filter(o => o.wait && !o.cancel && !o.wl && o.branch === BR[b] && o.date === t0.day).sort((a, b) => a.created - b.created);
      const c = post ? B.c : u.searchParams.get('c');
      if (c) {
        const r = /^[\w-]{10,40}$/.test(c) && this.all('SELECT id FROM codes WHERE c=?', c)[0]; let o = r && this.get('orders/' + r.id); if (!o || !o.wq) return err('找不到這筆候位', 404);
        if (post && B.cancel && o.wait && !o.cancel) { o = { ...o, cancel: true, gc: true }; this.put('orders/' + r.id, o); }
        const L = Q(BR.indexOf(o.branch)), i = L.findIndex(x => x.id === r.id);
        return J({ state: o.gc ? 'mine' : o.cancel ? 'no' : !o.wait ? 'in' : o.date < t0.day ? 'old' : o.call ? 'call' : 'wait', ahead: Math.max(0, i), branch: o.branch, name: o.name, n: (o.adult || 0) + (o.kid || 0) });
      }
      const b = +(post ? B.b : u.searchParams.get('b')); if (!BR[b]) return err('請重新掃描 QR');
      const open = (this.get('take/wq')?.list || []).some(x => x === `${b}|on` || x === `${b}|${t0.day}`), L = Q(b);
      if (!post) return J({ open, branch: BR[b], n: L.length });
      const key = one(B.key, 40).replace(/[^\w-]/g, ''), done = key && this.all('SELECT c FROM codes WHERE id=?', 'q' + key)[0]; if (done) return J({ code: done.c });
      if (B.web) return J({ code: rnd(9) });
      if (!open) return err('現在沒有開放候位，請直接找店員', 409);
      const name = one(B.name, 20), phone = one(B.phone, 20), ph = phone.replace(/\D/g, ''), adult = Math.floor(+B.adult) || 0, kid = Math.floor(+B.kid) || 0;
      if (!name) return err('請填姓名'); if (ph.length < 8 || ph.length > 15) return err('電話好像不對，請再看一下'); if (adult < 1 || kid < 0 || adult + kid > MAX) return err('請選人數');
      if (L.some(o => String(o.phone).replace(/\D/g, '') === ph)) return err('這支電話已經在排隊了，要修改請找店員', 409);
      if (L.length >= 60 || !this.limit('q:' + ip, 60, 3600)) return err('現在登記太多了，請直接找店員', 429); // 店內 Wi-Fi 大家同一個位址，放寬一點
      const id = 'q' + (key || rnd(12)), code = rnd(16), s = t0.min < 960 ? '中午' : '晚上';
      this.sql.exec('INSERT INTO codes(c,id) VALUES(?,?)', code, id);
      this.put('orders/' + id, { id, table: '', branch: BR[b], mode: '內用', name, phone, date: t0.day, slot: s, time: '', adult, kid, source: '現場', sets: [], adds: [], note: one(B.note, 80), stay: 0, left: '', wait: true, wq: true, pend: false, created: Date.now() });
      this.ctx.waitUntil(this.tell(u.origin, `現場候位：${name} ${adult + kid} 位`, `${BR[b].slice(0, 2)}店，目前 ${L.length + 1} 組在等`, id));
      return J({ code });
    }

    // ---- 帳本（結帳、月結單）：只有專屬連結打得開，店員登入也看不到 ----
    if (u.searchParams.get('book') === '1') return this.ledger(q, u, p, post, B, ip);

    // ---- 店員 ----
    if (p === 'login' && post) {
      const pw = one(this.env.STAFF_PASSWORD, 200); if (!pw) return err('網站還沒設定店員密碼，請到 Cloudflare 新增 STAFF_PASSWORD', 503); if (pw.length < 8) return err('店員密碼太短，請到 Cloudflare 改成 8 個字以上', 503);
      if (!this.limit('login:' + ip, 8, 900)) return err('試太多次了，請 15 分鐘後再試', 429);
      if (await sha('a' + one(B.pw, 200)) !== await sha('a' + pw)) return err('密碼不對', 401);
      await this.pwc(); const c = rnd(24); this.sql.exec('DELETE FROM sess WHERE exp<?', Date.now());
      this.sql.exec('INSERT INTO sess(id,exp) VALUES(?,?)', await sha(c), Date.now() + KEEP * 1000); this.sql.exec('DELETE FROM hits WHERE k=?', 'login:' + ip);
      return J({ ok: 1 }, 200, ck(c));
    }
    if (!await this.staff(q)) return err('請先登入', 401);
    if (p === 'pic' && post) { const id = String(B.id || ''); if (!/^[\w-]{1,40}$/.test(id)) return err('格式不對'); if (B.del) this.sql.exec('DELETE FROM kv WHERE k=?', 'pic/' + id); else { if (typeof B.pic !== 'string' || B.pic.length > 1.4e6 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(B.pic)) return err('照片格式不對'); this.sql.exec('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', 'pic/' + id, B.pic.slice(23)); } return J({ ok: true }); }
    if (p === 'pic' && !post) { const r = this.all('SELECT v FROM kv WHERE k=?', 'pic/' + (u.searchParams.get('id') || ''))[0]; if (!r) return err('沒有照片', 404); return new Response(Uint8Array.from(atob(r.v), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' } }); }
    if (p === 'me') return J({ ok: 1 }, 200, await this.keep(q));
    if (p === 'push') {
      if (!post) return J({ key: (await this.vapid()).pub });
      let h; try { const e = new URL(B.ep); h = e.protocol === 'https:' && PUSH(e.hostname) && B.ep.length < 1500; } catch {}
      if (!h) return err('這個瀏覽器不支援通知');
      this.sql.exec('INSERT INTO subs(ep,sid) VALUES(?,?) ON CONFLICT(ep) DO UPDATE SET sid=excluded.sid', B.ep, await sha(this.sid(q)));
      return J({ ok: 1, sent: B.keep ? 1 : await this.notify(u.origin, B.ep) });
    }
    if (p === 'pending') {
      const L = this.col('orders').filter(o => o.pend && !o.cancel && o.date >= now().day).sort((a, b) => b.created - a.created), o = L[0];
      return J({ n: L.length, ev: JSON.parse(this.all("SELECT v FROM kv WHERE k='ev'")[0]?.v || '[]').filter(e => Date.now() - e.at < 12e4), last: o ? { id: o.id, name: o.name, branch: o.branch, mode: o.mode, date: o.date, time: o.time, size: (o.adult || 0) + (o.kid || 0), created: o.created } : null }, 200, await this.keep(q));
    }
    if (p === 'print') {
      if (!post) {
        const R = this.all('SELECT id,p,at,t,err FROM prn ORDER BY at,id'), L = {}, n = Date.now();
        for (const [tok, k] of Object.entries(this.toks())) L[k] = { tok, ago: this.P[k]?.seen ? n - this.P[k].seen : -1, code: this.P[k]?.code || '', jobs: R.filter(x => x.p === k).map(x => ({ id: x.id, t: x.t, age: n - x.at, err: x.err })) };
        return J(L);
      }
      if (B.del) { this.sql.exec('DELETE FROM prn WHERE id=?', String(B.del)); return J({ ok: 1 }); }
      if (B.again) { this.sql.exec("UPDATE prn SET err='', n=n+1, at=? WHERE id=?", n0(), String(B.again)); return J({ ok: 1 }); }
      return this.addJobs(B);
    }
    if (p === 'logout' && post) {
      if (B.all) this.sql.exec('DELETE FROM subs'); else this.sql.exec('DELETE FROM subs WHERE sid=?', await sha(this.sid(q)));
      this.sql.exec('DELETE FROM sess' + (B.all ? '' : ' WHERE id=?'), ...(B.all ? [] : [await sha(/sid=([\w-]+)/.exec(q.headers.get('cookie'))[1])])); for (const w of this.ctx.getWebSockets('staff')) if (B.all) w.close(4001, 'logout'); return J({ ok: 1 }, 200, { 'set-cookie': 'sid=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' }); }
    if (p === 'ws') {
      if (q.headers.get('upgrade') !== 'websocket') return err('需要 websocket', 426);
      const { 0: a, 1: s } = new WebSocketPair(); this.ctx.acceptWebSocket(s, ['staff']);
      s.send(JSON.stringify({ all: Object.fromEntries(this.all('SELECT path,data FROM docs').filter(r => !LEDGER(r.path)).map(r => [r.path, JSON.parse(r.data)])) }));
      return new Response(null, { status: 101, webSocket: a });
    }
    if (p === 'write' && post) {
      if (!PATH.test(B.path || '') || LEDGER(B.path)) return err('路徑不對');
      const ok = B.data && typeof B.data === 'object' && !Array.isArray(B.data), od = B.path.startsWith('orders/'), was = od && this.get(B.path);
      if (B.op === 'delete') this.put(B.path, null);
      else if (B.op === 'set' && ok) this.put(B.path, was?.pr ? { ...B.data, pr: was.pr, prAt: was.prAt } : B.data); // 出過的單不會因為修改而忘記
      else if (B.op === 'update' && ok) { const o = this.get(B.path); if (!o) return err('這筆資料已經不在了', 404); this.put(B.path, { ...o, ...B.data }); }
      else return err('格式不對');
      if (was) this.vacate(u.origin, was, this.get(B.path));
      return J({ ok: 1 });
    }
    return err('沒有這個功能', 404);
  }
  async ledger(q, u, p, post, B, ip) {
    // 換過連結，舊連結開過的手機就不能再看
    if (this.all("SELECT v FROM kv WHERE k='bk'")[0]?.v !== BOOK) { this.sql.exec('DELETE FROM bsess'); for (const w of this.ctx.getWebSockets('book')) w.close(4001, 'logout'); this.sql.exec("INSERT INTO kv(k,v) VALUES('bk',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", BOOK); }
    if (p === 'login' && post) {
      if (!this.limit('blogin:' + ip, 20, 900)) return err('試太多次了，請 15 分鐘後再試', 429);
      if (await sha('book:' + one(B.k, 60)) !== BOOK) return err('這條連結不能用', 401);
      this.sql.exec('DELETE FROM hits WHERE k=?', 'blogin:' + ip);
      const c = rnd(24); this.sql.exec('DELETE FROM bsess WHERE exp<?', Date.now()); this.sql.exec('INSERT INTO bsess(id,exp) VALUES(?,?)', await sha(c), Date.now() + BKEEP * 1000);
      return J({ ok: 1 }, 200, bck(c));
    }
    const c = /(?:^|;\s*)bid=([\w-]+)/.exec(q.headers.get('cookie') || '')?.[1], id = c && await sha(c);
    if (!id || !this.all('SELECT 1 x FROM bsess WHERE id=? AND exp>?', id, Date.now())[0]) return err('請用專屬連結打開', 401);
    if (p === 'me') { this.sql.exec('UPDATE bsess SET exp=? WHERE id=?', Date.now() + BKEEP * 1000, id); return J({ ok: 1 }, 200, bck(c)); }
    if (p === 'print' && post) return this.addJobs({ jobs: B.jobs });
    if (p === 'ws') {
      if (q.headers.get('upgrade') !== 'websocket') return err('需要 websocket', 426);
      const { 0: a, 1: s } = new WebSocketPair(); this.ctx.acceptWebSocket(s, ['book']);
      s.send(JSON.stringify({ all: Object.fromEntries(this.all('SELECT path,data FROM docs').filter(r => LEDGER(r.path) || r.path === 'prn/on').map(r => [r.path, JSON.parse(r.data)])) }));
      return new Response(null, { status: 101, webSocket: a });
    }
    if (p === 'read' && post) {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(B.img || '')); if (!m) return err('照片格式不對');
      if (!this.limit('read', 300, 86400)) return err('今天讀太多張了，請用手打或明天再傳', 429);
      const x = await readSlip(this.env, m[1], m[2]); return x.e ? err(x.e, x.s || 502) : J(x);
    }
    if (p === 'readtr' && post) {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(B.img || '')); if (!m) return err('照片格式不對');
      if (!this.limit('read', 300, 86400)) return err('今天讀太多張了，請用手打或明天再傳', 429);
      const x = await readTr(this.env, m[1], m[2]); return x.e ? err(x.e, x.s || 502) : J(x);
    }
    if (p === 'write' && post) {
      if (!PATH.test(B.path || '') || !LEDGER(B.path)) return err('路徑不對');
      if (B.op === 'delete') this.put(B.path, null); else if (B.op === 'set' && B.data && typeof B.data === 'object' && !Array.isArray(B.data)) this.put(B.path, B.data); else return err('格式不對');
      return J({ ok: 1 });
    }
    return err('沒有這個功能', 404);
  }
  webSocketMessage(w, m) { if (m === 'ping') w.send('pong'); }
  webSocketClose(w) { try { w.close(); } catch {} }
  webSocketError() {}
}
