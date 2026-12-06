# Live（現場資訊市集）

用 **Request** 與 **Response** 取得最即時的現場消息。先在香港推出的手機網頁版；舊顯示名 Nowi 僅作對照。尚未上架 App Store 或 Google Play。

## 本輪功能

- 發出 Request（付點）、現場 Response（照片＋定位＋拍攝時間）、經 1 人確認後發點
- 確認者 ≠ 回答者 ≠ 提問者；不可自答、自確認
- 過期未答全額退點；公海 TTL 1 小時
- 真實性審查：可將回答標示為虛假，扣評分；評分過低不能再送出 Response（本輪不扣回已發點數）
- 起步點數（暫定，可依數據調整）：提問 10／20／40／80；回答＝提問價 × 0.6；確認 5 點；歡迎 40 點；演示廣告每則 +5、每日上限 6 則
- 內購檔 HK$8→40、HK$38→200、HK$88→480 只作預告，本輪未接金流

UI 為繁體中文，不出現「邊走邊賺」。

## 技術棧

| 層 | 選擇 |
|----|------|
| Monorepo | pnpm workspaces |
| API | Hono + TypeScript |
| Web | Next.js App Router |
| 本機／單機部署 | SQLite（better-sqlite3） |

開發時 API 在 **3001**、Web 在 **3000**。正式單行程：`SERVE_WEB=1` 同一埠提供網站與 `/v1` API。

## 本機

```bash
cd /workspace/onsite-info-market
pnpm install
cp .env.example .env   # 若尚未有
pnpm db:setup          # 或 SEED_RESET=1 重置演示帳號
pnpm dev               # API :3001 + Web :3000
```

演示帳號：`user_ask_a`（500 點）、`user_ans_b`（100）、`user_cfm_c`（100）——僅煙測種子，**不是**新用戶預設。新註冊歡迎點數為 **40**；電郵註冊須 OTP 驗證（見 OWNER-AUTH.md）。

驗收：`pnpm smoke:s10`（含 s9）。

## 正式單行程（需先 build 前端）

```bash
NEXT_PUBLIC_API_BASE_URL= pnpm --filter @onsite/web build
SERVE_WEB=1 NODE_ENV=production PORT=8080 DATABASE_URL=file:./data/live.db pnpm start:prod
```

瀏覽 http://localhost:8080 ；API 與網站同源。

公開部署已在 Fly.io 上線（免費方案、單一機器 + 1GB volume，`fly deploy --ha=false`）：**https://live-hk.fly.dev/**。App 名稱 `live-hk`，org `personal`。Fly 目前沒有香港區域（`hkg`），因此 `primary_region` 用新加坡 `sin`（相對東京 `nrt`，從香港延遲通常較低）。若預設 Depot builder 逾時，可用 `fly deploy --ha=false --depot=false --remote-only`。不要開高可用（單一 volume 不能掛兩台機器），亦不要為本部署加信用卡或付費 Postgres。版本標籤與回滾手順見 [docs/RELEASE-AND-ROLLBACK.md](docs/RELEASE-AND-ROLLBACK.md)。

## 路由

| 路由 | 畫面 |
|------|------|
| `/` | 首頁（Request & Response） |
| `/ask` | 發出 Request |
| `/questions` | 公海 |
| `/questions/[id]` | 詳情、標示虛假 |
| `/questions/[id]/answer` | 送出 Response |
| `/confirm` | 待確認 |
| `/ledger` | 帳本 |
| `/points` | 領點（演示廣告／內購預告） |
