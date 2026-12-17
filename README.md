# 泰銷魂訂位網站

- `/` 客人訂位頁　`/staff` 店員頁　`/book` 帳本（專屬連結才打得開）
- 資料存在 Durable Object（SQLite），不用另外開資料庫
- 店員密碼：在 Cloudflare 的 Variables and Secrets 新增 Secret `STAFF_PASSWORD`（至少 8 個字），不要寫在程式裡
- 部署：Cloudflare 連接這個 GitHub repo，Deploy command 用 `npx wrangler deploy`
- 訂位規則在 `src/booking.js`（人數上限、最晚幾分鐘前、假日時間、桌位）
