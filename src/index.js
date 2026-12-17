import { BR, MAX, slots, slotOf, now, okDay } from './booking.js';
const J = (o, s = 200, h = {}) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const err = (m, s = 400) => J({ error: m }, s);
const rnd = n => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const one = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const PATH = /^[a-z]{2,8}\/[A-Za-z0-9_\-]{1,200}$/;

export default {
  async fetch(q, env) {
    if (!new URL(q.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(q);
    return env.STORE.get(env.STORE.idFromName('main')).fetch(q);
  }
};

// 全部資料放在同一個地方依序處理，兩個客人同時搶同一桌也只會有一個成功
export class Store {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env; this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS docs(path TEXT PRIMARY KEY, data TEXT NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS sess(id TEXT PRIMARY KEY, exp INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS hits(k TEXT NOT NULL, at INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS codes(c TEXT PRIMARY KEY, id TEXT NOT NULL)');
  }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }
  get(p) { const r = this.all('SELECT data FROM docs WHERE path=?', p)[0]; return r ? JSON.parse(r.data) : null; }
  col(c) { return this.all('SELECT path,data FROM docs WHERE path>=? AND path<?', c + '/', c + '0').map(r => ({ ...JSON.parse(r.data), id: r.path.slice(c.length + 1) })); }
  put(p, d) {
    if (d) this.sql.exec('INSERT INTO docs(path,data,at) VALUES(?,?,?) ON CONFLICT(path) DO UPDATE SET data=excluded.data, at=excluded.at', p, JSON.stringify(d), Date.now());
    else this.sql.exec('DELETE FROM docs WHERE path=?', p);
    const m = JSON.stringify({ path: p, data: d || null });
    for (const w of this.ctx.getWebSockets()) try { w.send(m); } catch {}
  }
  // 同一個來源在一段時間內最多幾次
  limit(k, n, sec) {
    const t = Date.now(); this.sql.exec('DELETE FROM hits WHERE at<?', t - 864e5);
    if (this.all('SELECT COUNT(*) n FROM hits WHERE k=? AND at>?', k, t - sec * 1000)[0].n >= n) return false;
    this.sql.exec('INSERT INTO hits(k,at) VALUES(?,?)', k, t); return true;
  }
  async staff(q) {
    const c = /(?:^|;\s*)sid=([\w-]+)/.exec(q.headers.get('cookie') || '')?.[1]; if (!c) return false;
    return !!this.all('SELECT 1 x FROM sess WHERE id=? AND exp>?', await sha(c), Date.now())[0];
  }
  day(b, d) { return this.col('orders').filter(o => o.mode === '內用' && o.branch === BR[b] && o.date === d && !o.cancel && !o.wait); }
  free(b, d, n) {
    const caps = Object.fromEntries(this.col('caps').map(x => [x.id, x]));
    return slots({ b, d, n, orders: this.day(b, d), caps, web: this.get('take/web')?.list || [], dine: this.get('take/dine')?.list });
  }
  async fetch(q) { try { return await this.route(q); } catch (e) { console.error(e); return err('系統忙碌中，請再試一次', 500); } }
  async route(q) {
    const u = new URL(q.url), p = u.pathname.slice(5), ip = q.headers.get('cf-connecting-ip') || 'local', post = q.method === 'POST';
    if (post || p === 'ws') { const o = q.headers.get('origin'); if (o && new URL(o).host !== u.host) return err('不允許', 403); }
    let B = {};
    if (post) { if (!/application\/json/.test(q.headers.get('content-type') || '')) return err('格式不對', 415); const t = await q.text(); if (t.length > 4e5) return err('資料太大', 413); try { B = JSON.parse(t) || {}; } catch { return err('格式不對'); } }

    // ---- 客人 ----
    if (p === 'slots' && !post) {
      const b = +u.searchParams.get('b'), n = +u.searchParams.get('n') || 1, d = u.searchParams.get('d') || '';
      if (!BR[b] || !okDay(d)) return err('請選分店和日期');
      return J(this.free(b, d, n));
    }
    if (p === 'book' && post) {
      if (B.web) return J({ code: rnd(9) }); // 機器人填的隱藏欄位
      const b = +B.b, adult = Math.floor(+B.adult) || 0, kid = Math.floor(+B.kid) || 0, n = adult + kid, name = one(B.name, 20), phone = one(B.phone, 20), d = String(B.date || ''), t = String(B.time || '');
      const key = one(B.key, 40), done = key && this.all('SELECT c FROM codes WHERE id=?', 'w' + key.replace(/[^\w-]/g, ''))[0]; if (done) return J({ code: done.c });
      if (!BR[b] || !okDay(d) || !/^\d\d:\d\d$/.test(t)) return err('請選分店、日期和時間');
      if (adult < 1 || kid < 0) return err('請選大人人數');
      if (n > MAX) return err(`${MAX + 1} 位以上請用 LINE 跟店家訂位`);
      const ph = phone.replace(/\D/g, ''); if (!name) return err('請填姓名'); if (ph.length < 8 || ph.length > 15) return err('電話好像不對，請再看一下');
      if (!this.limit('book:' + ip, 10, 3600)) return err('送出太多次了，請稍後再試，或用 LINE 跟店家訂位', 429);
      const t0 = now(), mine = this.col('orders').filter(o => o.web && !o.cancel && o.date >= t0.day && String(o.phone).replace(/\D/g, '') === ph);
      if (mine.some(o => o.date === d && slotOf(o.time) === slotOf(t))) return err('這支電話在這個時段已經有訂位了，要修改請用 LINE 跟店家說', 409);
      if (mine.length >= 3) return err('這支電話已經有 3 筆訂位，要再訂請用 LINE 跟店家說', 409);
      if (!this.free(b, d, n).times.find(x => x.t === t)?.ok) return err('這個時間剛剛被訂走了，請選其他時間', 409);
      const id = 'w' + (key.replace(/[^\w-]/g, '') || rnd(12)), code = rnd(16), chair = one(B.chair, 8);
      const note = [/^(\d 張|3 張以上)$/.test(chair) ? '兒童座椅 ' + chair : '', one(B.note, 150)].filter(Boolean).join('、');
      this.sql.exec('INSERT INTO codes(c,id) VALUES(?,?)', code, id);
      this.put('orders/' + id, { id, table: '', branch: BR[b], mode: '內用', name, phone, date: d, slot: slotOf(t), time: t, adult, kid, source: '網路訂位', sets: [], adds: [], note, stay: 0, left: '', wait: false, pend: true, web: true, created: Date.now() });
      return J({ code });
    }
    if (p === 'menu' && !post) return J({ items: this.col('menu').map(e => ({ cat: String(e.cat), name: String(e.name), price: +e.price || 0, hidden: !!e.hidden })), out: [0, 1].map(b => this.get('take/out' + b)?.list || []) });
    if (p === 'my') {
      const c = post ? B.c : u.searchParams.get('c'), r = /^[\w-]{10,40}$/.test(c || '') && this.all('SELECT id FROM codes WHERE c=?', c)[0], o = r && this.get('orders/' + r.id);
      if (!r) return err('找不到這筆訂位', 404);
      if (!o) return J({ state: 'gone' });
      if (post && B.cancel && !o.cancel) { if (o.date < now().day) return err('這筆訂位已經過了'); o.cancel = true; o.gc = true; this.put('orders/' + r.id, o); }
      return J({ state: o.gc ? 'mine' : o.cancel ? 'no' : o.pend ? 'wait' : 'ok', branch: o.branch, date: o.date, time: o.time, adult: o.adult, kid: o.kid, name: o.name, note: o.note || '' });
    }

    // ---- 店員 ----
    if (p === 'login' && post) {
      const pw = one(this.env.STAFF_PASSWORD, 200); if (!pw) return err('網站還沒設定店員密碼，請到 Cloudflare 新增 STAFF_PASSWORD', 503); if (pw.length < 8) return err('店員密碼太短，請到 Cloudflare 改成 8 個字以上', 503);
      if (!this.limit('login:' + ip, 8, 900)) return err('試太多次了，請 15 分鐘後再試', 429);
      if (await sha('a' + one(B.pw, 200)) !== await sha('a' + pw)) return err('密碼不對', 401);
      const c = rnd(24); this.sql.exec('DELETE FROM sess WHERE exp<?', Date.now());
      this.sql.exec('INSERT INTO sess(id,exp) VALUES(?,?)', await sha(c), Date.now() + 90 * 864e5); this.sql.exec('DELETE FROM hits WHERE k=?', 'login:' + ip);
      return J({ ok: 1 }, 200, { 'set-cookie': `sid=${c}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${90 * 86400}` });
    }
    if (!await this.staff(q)) return err('請先登入', 401);
    if (p === 'me') return J({ ok: 1 });
    if (p === 'logout' && post) { this.sql.exec('DELETE FROM sess' + (B.all ? '' : ' WHERE id=?'), ...(B.all ? [] : [await sha(/sid=([\w-]+)/.exec(q.headers.get('cookie'))[1])])); for (const w of this.ctx.getWebSockets()) if (B.all) w.close(4001, 'logout'); return J({ ok: 1 }, 200, { 'set-cookie': 'sid=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0' }); }
    if (p === 'ws') {
      if (q.headers.get('upgrade') !== 'websocket') return err('需要 websocket', 426);
      const { 0: a, 1: s } = new WebSocketPair(); this.ctx.acceptWebSocket(s);
      s.send(JSON.stringify({ all: Object.fromEntries(this.all('SELECT path,data FROM docs').map(r => [r.path, JSON.parse(r.data)])) }));
      return new Response(null, { status: 101, webSocket: a });
    }
    if (p === 'write' && post) {
      if (!PATH.test(B.path || '')) return err('路徑不對');
      const ok = B.data && typeof B.data === 'object' && !Array.isArray(B.data);
      if (B.op === 'delete') this.put(B.path, null);
      else if (B.op === 'set' && ok) this.put(B.path, B.data);
      else if (B.op === 'update' && ok) { const o = this.get(B.path); if (!o) return err('這筆資料已經不在了', 404); this.put(B.path, { ...o, ...B.data }); }
      else return err('格式不對');
      return J({ ok: 1 });
    }
    return err('沒有這個功能', 404);
  }
  webSocketMessage(w, m) { if (m === 'ping') w.send('pong'); }
  webSocketClose(w) { try { w.close(); } catch {} }
  webSocketError() {}
}
