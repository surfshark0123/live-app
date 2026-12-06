# Live 會員登入設定（Owner）

產品網址：https://live-hk.fly.dev/  
Callback 一律用 **App 源**（與 cookie 同源），不要用介紹站 Pages 網域。

## 立刻可用（無需密鑰）

- 電郵 + 密碼註冊／登入
- Profile（顯示名稱、電郵、頭像、已連結登入方式、登出、改顯示名稱）
- 會員閘：Request 全文、發問、回答、確認、帳本、點數（探索列表可公開預覽）

## 共通 callback URLs

請在各開發者後台登記：

| Provider | Redirect / Callback URL |
|----------|-------------------------|
| Google | `https://live-hk.fly.dev/v1/auth/oauth/google/callback` |
| Facebook | `https://live-hk.fly.dev/v1/auth/oauth/facebook/callback` |
| Apple | `https://live-hk.fly.dev/v1/auth/oauth/apple/callback` |

本機開發可另加：`http://localhost:3001/v1/auth/oauth/<provider>/callback`（或你的 API origin）。

## Fly secrets（設定後重新部署或讓機器重啟）

```bash
fly secrets set -a live-hk \
  GOOGLE_CLIENT_ID="..." \
  GOOGLE_CLIENT_SECRET="..." \
  FACEBOOK_APP_ID="..." \
  FACEBOOK_APP_SECRET="..." \
  APPLE_CLIENT_ID="..." \
  APPLE_TEAM_ID="..." \
  APPLE_KEY_ID="..." \
  APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
```

未設定的社群按鈕仍會顯示，並標「尚未設定」；**不會**假裝登入成功。

## Google Cloud Console

1. 建立 OAuth 用戶端 ID（網頁應用程式）。
2. 授權重新導向 URI：上表 Google callback。
3. 授權的 JavaScript 來源：`https://live-hk.fly.dev`
4. 把 Client ID / Secret 寫入 Fly secrets。

## Facebook Meta Developers

1. 建立應用程式 → Facebook 登入。
2. 有效 OAuth 重新導向 URI：上表 Facebook callback。
3. App ID / App Secret → Fly secrets。
4. 若 App 仍在開發模式，只有測試用戶能登入。

## Apple Developer（Sign in with Apple）

1. Identifiers → 建立 **Services ID**（此值＝`APPLE_CLIENT_ID`），啟用 Sign in with Apple。
2. Configure domains：`live-hk.fly.dev`；Return URL：上表 Apple callback。
3. Keys → 建立 Sign in with Apple 金鑰，記下 Key ID；下載 `.p8`。
4. Team ID 在會員中心右上角。
5. `APPLE_PRIVATE_KEY` 可貼整段 PEM，換行用 `\n` 寫進 secret。
6. **注意：** Apple 網頁登入常用 `response_mode=form_post`；首次授權才會回傳姓名；之後可能只有 `sub`。電郵驗證本輪未做。

## 匿名身分遷移

舊版用瀏覽器 `localStorage` + `X-User-Id` 建立匿名使用者。註冊／社群登入時若帶上同一個 `linkUserId`，會**就地升級**該列為 `member`（保留點數與提問／回答／確認身份）。登入已有電郵帳戶時**不會**把別人的匿名點數併入，以免被盜用。


## 電郵註冊 OTP（2026-12-06）

電郵＋密碼**新註冊**必須通過寄至該信箱的一次性驗證碼（約 10 分鐘有效）後，才能使用會員閘功能（Request 全文、發問、回答、確認、帳本、點數）。Google／Facebook 登入不需再做第二道 OTP。既有電郵會員在上線時會被視為已驗證，不會被鎖在門外。

### 寄信（Resend）

Production 需設定：

```bash
fly secrets set -a live-hk \
  RESEND_API_KEY="re_..." \
  EMAIL_FROM="Live <noreply@your-verified-domain>"
```

1. 到 [Resend](https://resend.com) 註冊並建立 API Key。  
2. 驗證寄件網域（未驗證時只能用 Resend 測試收件限制）。  
3. 設定 secrets 後機器會重啟；沒有 `RESEND_API_KEY` 時註冊／重發仍會建立 hashed OTP，但**不會**假裝已寄出。

可選：`OTP_PEPPER`（雜湊驗證碼用；未設則用開發預設，production 建議自訂）。
