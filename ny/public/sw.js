// 店員通知：收到推播後去問有哪一筆待確認，再跳出來
addEventListener('install', () => skipWaiting());
addEventListener('activate', e => e.waitUntil(clients.claim()));
addEventListener('push', e => e.waitUntil((async () => {
  let E = [], t = '泰銷魂', b = '通知已經開啟，有新的訂位或訂單會在這裡跳出來', tag = 'tai', n = 0;
  try {
    const r = await fetch('/api/pending', { cache: 'no-store' });
    if (r.status === 401) b = '有新的訂位或訂單，請登入店員頁確認';
    else { const j = await r.json(), o = j.last; n = j.n; E = j.ev || []; if (o && Date.now() - o.created < 6e5) { const d = new Date(o.date + 'T00:00'); t = `新${o.mode === '內用' ? '訂位' : o.mode}：${o.name}${o.size ? ` ${o.size} 位` : ''}`; b = `${o.branch.slice(0, 2)}店 ${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）${o.time}${n > 1 ? `，共 ${n} 筆待確認` : '，等您確認'}`; tag = o.id; } }
  } catch { b = '有新的訂位或訂單，請打開店員頁確認'; }
  try { n ? await navigator.setAppBadge?.(n) : await navigator.clearAppBadge?.(); } catch {}
  const I = { icon: '/icon-192.png', badge: '/icon-192.png' };
  if (E.length) { for (const e of E.reverse()) await registration.showNotification(e.title, { body: e.body, tag: e.tag, ...I }); return; }
  await registration.showNotification(t, { body: b, tag, icon: '/icon-192.png', badge: '/icon-192.png' });
})()));
// 年菜的單（編號 n 開頭）打開年菜登記表
addEventListener('notificationclick', e => { e.notification.close(); const P = /^n/.test(e.notification.tag || '') ? '/nystaff' : '/staff'; e.waitUntil((async () => { for (const c of await clients.matchAll({ type: 'window', includeUncontrolled: true })) if (new URL(c.url).pathname.startsWith(P)) { c.postMessage('orders'); return c.focus(); } return clients.openWindow(P + '#orders'); })()); });
