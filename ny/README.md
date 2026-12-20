# 泰銷魂 2027 年菜網站

跟平常的訂位網站（上一層資料夾）分開，資料也分開存。

- `/` 客人年菜預訂頁　`/staff` 年菜登記表（店員用）
- 年菜的套餐、菜單、日期、時間在 `src/ny.js`
- 店員密碼：在 Cloudflare 這個 Worker（taixiaohun-ny）的 Variables and Secrets 新增 Secret `STAFF_PASSWORD`
- 部署：Cloudflare 連接這個 GitHub repo，Root directory 填 `ny`，Deploy command 用 `npx wrangler deploy`
