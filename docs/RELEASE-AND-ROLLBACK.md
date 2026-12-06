# Live 發佈與回滾

**產品：** Live（香港網頁版）  
**App：** `live-hk`（Fly.io，區域 `sin`）  
**公開網址：** https://live-hk.fly.dev/  
**Git 遠端：** https://github.com/surfshark0123/live-app  
**本機路徑：** `/workspace/onsite-info-market`  
**核對基準：** `flyctl` v0.5.23（2026-12-02）；本文件指令已對照該版本的 `flyctl releases --help`、`flyctl deploy --help`，以及 `fly rollback`／`fly releases rollback` 均不存在。  
**時區：** 下列鐘點均為台北時間（UTC+8）。`fly releases --json` 的 `CreatedAt` 為 UTC（字尾 `Z`），需自行加 8 小時。

本文件只談發佈標籤與回滾。不要把 Fly secrets、API 金鑰或憑證寫進來。

---

## 專家四題（本任務）

1. **專家還會留意什麼？**  
   回滾的是容器映像，不是 SQLite。`/data/live.db` 在 volume `live_data` 上，佈新版加的欄位／資料不會跟映像一起退回去。本產品曾因對既有資料庫跑 `drizzle-kit push` 觸發 `SQLITE_CONSTRAINT_FOREIGNKEY` 而無法開機，因此 **v0.0.3（72e3aca）之前的映像不應用來回滾現有 volume**。Fly 也不保證舊映像永久留在 registry。另外，只改 secrets／config／machine 的 Fly release 常沿用同一個 `ImageRef`，不能假設「退一個版號」就等於退一版程式。

2. **用哪些具體方法？**  
   以 Git annotated tag 作為可還原的版本錨點，並推到 `origin`。先看 `fly releases -a live-hk --image`（或 `--json` 的 `ImageRef`），再以 `fly deploy --image <ImageRef> --rollback --ha=false -a live-hk` 重佈舊映像（本版 flyctl **沒有** `fly releases rollback`）。若映像已被清掉、或不確定映像對應哪次提交，就 `git checkout <tag>` 後用既有指令重建：`fly deploy --ha=false --depot=false --remote-only -a live-hk`。單機 + 單一 volume，**一定要**加 `--ha=false`（flyctl 預設 `--ha` 為 true）。

3. **怎樣算回滾成功？**  
   新的 Fly release 狀態為 `complete`，且 `ImageRef`（或重建後的 `/health` `version`）是預期的舊版，而不是「版號比較小但映像相同」。`curl https://live-hk.fly.dev/health` 仍為 `ok: true`、`stage: "S10"`，網站打得開。同時看 `fly logs -a live-hk`，確認沒有開機循環或 `SQLITE_CONSTRAINT_FOREIGNKEY`。若該版含登入／OTP，抽測行為符合該 tag 的預期，而不是只看 HTTP 200。

4. **第一手資料是什麼？**  
   `fly releases -a live-hk --image`／`--json`、`fly image show -a live-hk`、`curl /health`、`fly logs`、`git show <tag>` 與 GitHub tags。目前正式映像 **沒有 git SHA label**（2026-12-06 當下 `Labels` 為空），因此下表「映像 → SHA」是依發佈時間與提交時間對照的判斷，不是從映像 metadata 讀出來的確定值。時間接近不足以當成證明。

---

## 版本標籤

使用 **annotated tag**，語意化版本：

| 標籤 | 完整 SHA | 意義 |
|------|----------|------|
| `v0.1.0` | `16488bf1ae5e89846b88f86bffdc76be0d0ee918` | 現行正式版：電郵 OTP、歡迎點數鎖定 40、OAuth 標誌 |
| `v0.0.3` | `72e3aca14c1d623e3cb701dc7283e7ffb9093ed2` | 正式環境開機修正：既有 `/data/live.db` 時跳過 `drizzle-kit push`。**現有 volume 的安全回滾下限** |
| `v0.0.2` | `bda8db5d56c8ba62da1c9b6223167153d624e3e1` | 會員登入、Profile，並閘起 Request／View API |
| `v0.0.1` | `f455f6740179bc1395b5410a4b5116ee85c1f127` | 第一次 Fly 正式部署的 git 里程碑（新加坡） |

之後發佈：在要上線的 commit 上打下一號（修補 `v0.1.1`，功能 `v0.2.0`），`git push origin <tag>`，並在 `fly deploy` 加上 `--image-label <tag>` 與 `--build-arg LIVE_VERSION=<tag>`，讓 Fly 映像標籤、git tag、`/health` 的 `version` 一致。

```bash
git tag -a v0.1.1 <sha> -m "簡短說明這次正式版包含什麼"
git push origin v0.1.1
```

---

## 查看 Fly 發佈紀錄

```bash
fly releases -a live-hk --image
fly releases -a live-hk --json
fly image show -a live-hk
```

`--image` 會顯示每個 release 的 Docker `ImageRef`，回滾時把這個值傳給 `--image`。若相鄰兩個版號（例如現行 v8 與 v7）的 `ImageRef` 相同，代表其中一次很可能只是 secrets／config／machine 變更或重佈同一映像，**回退那個版號不會改變程式映像**。

---

## 首選回滾：重佈既有映像（不重建）

這是最快的做法，前提是該映像還在 Fly registry。

```bash
# 1. 找出上一版「不同映像」的 ImageRef（不要選到與現行相同的映像）
fly releases -a live-hk --image

# 2. 重佈該映像，並標記為 rollback
#    --ha=false 必加（單一 volume 不能開高可用）
#    使用 --image 時不會重建，不必加 --depot / --remote-only
#    若沒有終端機互動，再加 --yes
fly deploy --ha=false -a live-hk \
  --image registry.fly.io/live-hk:deployment-01M93NTFKPQ1HAFS80MAJW4KYT \
  --rollback
```

上面例子是回到 v0.0.3／Fly v5–v6 的映像（開機修正版，現有資料庫的安全下限）。若要回到現行 OTP 版，映像為 `registry.fly.io/live-hk:deployment-01M95MZ802S1MPE0CM6W0YFKW9`。

`--rollback` 只是把這次發佈記錄成 rollback，**仍然必須**搭配 `--image`。這不會還原資料庫，也不會還原之後才改的 secrets／`fly.toml`。

---

## 何時改 checkout 標籤再部署

在這些情況改用重建，而不是 `--image`：

- `fly deploy --image` 失敗，提示映像不存在（registry 可能已清理舊映像）
- 映像與 git SHA 對應不確定，必須從已知 tag 重編
- 要在舊 tag 上修補後再上線（先開分支，不要直接改 tag）

```bash
git fetch origin --tags
git checkout v0.0.3
fly deploy --ha=false --depot=false --remote-only -a live-hk
```

含本文件這次 `/health` `version` 變更的提交（在 `v0.1.0` **之後**，且尚未因此單獨上線）起，重建時請同時帶上版本資訊：

```bash
fly deploy --ha=false --depot=false --remote-only -a live-hk \
  --build-arg LIVE_VERSION=v0.1.1 \
  --image-label v0.1.1
```

舊標籤（`v0.1.0` 及更早）的 Dockerfile 還沒有 `LIVE_VERSION`，重建後 `/health` 不會出現 `version` 欄位，這是預期行為。

---

## SQLite volume 與 schema（務必先讀）

| 項目 | 事實 |
|------|------|
| Volume | `live_data`（1GB，`sin`）掛載於 `/data` |
| 資料庫 | `file:/data/live.db` |
| 回滾映像 | **不會**回滾 schema，也**不會**回滾使用者資料 |
| 開機腳本 | `v0.0.3` 起：若 `/data/live.db` 已存在，只做冪等 `db:ensure` + seed，不再跑 `drizzle-kit push` |

實務限制：

- **不要**把現有正式資料庫回滾到 `v0.0.2`／`v0.0.1` 或 Fly v1–v4 映像。那些映像會對既有 DB 執行 `drizzle-kit push`，先前已造成無法開機。
- 現有 volume 的安全回滾下限是 **`v0.0.3`**（Fly 映像 `deployment-01M93NTFKPQ1HAFS80MAJW4KYT`）。
- `v0.1.0` 以 `db:ensure` **新增** OTP 相關欄位／資料表（既有會員回填為已驗證）。退到 `v0.0.3` 時，這些欄位仍會留在 DB；舊程式通常會忽略多餘欄位，但不會再執行 OTP 閘門。這不是資料回滾。
- **禁止**用刪除 `/data/live.db` 的方式「還原資料庫」——那會毀掉正式使用者資料。

---

## 標籤與已知 Fly 映像對照（2026-12-06）

現行正式環境是 Fly **v8**（2026-12-06 20:35 台北時間）。`fly image show` 顯示映像 `deployment-01M95MZ802S1MPE0CM6W0YFKW9`，digest `sha256:582449ccbef173988b70e9a896857fd7d56c5f46545a0e93f4d4e4780426b7d6`，**沒有 git label**。因此 SHA 對應是時間對照後的判斷，已在「把握」欄標明。

| Git tag | SHA | 意義 | Fly release（台北時間） | ImageRef（deployment-…） | 把握 |
|---------|-----|------|-------------------------|---------------------------|------|
| `v0.1.0` | `16488bf`（18:17） | OTP、點數 40、OAuth 標誌（現行程式） | **v8** 20:35（現行）；**v7** 20:25 起首次出現同一映像 | `01M95MZ802S1MPE0CM6W0YFKW9` | 高（18:17 之後唯一新映像），但非映像 metadata 證明 |
| `v0.0.3` | `72e3aca`（01:59） | 開機修正 | **v5** 02:01 起該映像；**v6** 02:43 沿用 | `01M93NTFKPQ1HAFS80MAJW4KYT` | 高（提交後約 2 分鐘），非映像 metadata 證明 |
| `v0.0.2` | `bda8db5`（00:18） | 會員登入 | **v3** 00:20 起該映像；**v4** 01:54 沿用 | `01M93G0AP5QA2QT534ZT03DA7T` | 高（提交後約 2 分鐘），非映像 metadata 證明 |
| （未打 tag） | `aa3726e`（12-05 23:41） | Airbnb 風格介面 | **v2** 12-05 23:39 | `01M93DNNHFA7REPZ1V4AYTMFRA` | 中：部署比提交早約 2 分鐘，無法由映像證明 |
| `v0.0.1` | `f455f67`（12-02 17:24） | 首次 Fly 部署里程碑 | **v1** 12-02 17:21 | `01M8V0V9PNK6EHD25WJNVQRJVX` | 中：部署比該 commit 早約 3 分鐘；`f455f67` 只改了 `.dockerignore`／README／`fly.toml`，映像內容更可能接近父提交 `d046640`，無法由映像證明 |

無法確定、也不要當成已證明的對應：任何「ImageRef → git SHA」都沒有映像 label 可直接讀出。`aa3726e` 與 `v0.0.1`／v1 尤其只能算時間相近。

---

## `/health` 的 `version` 欄位

現行已上線的映像（`v0.1.0`／Fly v8）**還沒有** `version` 欄位，此次也**沒有**為了加欄位而另做一次正式發佈。下一次含此變更的 `main` 部署之後，健康檢查會多一個非破壞欄位，例如：

```json
{"ok":true,"service":"live-api","product":"Live","stage":"S10","version":"v0.1.1","ts":"..."}
```

- 值來自建置時的 `LIVE_VERSION`（Dockerfile `ARG`／`ENV`）。未傳入時為 `"dev"`。
- 既有 smoke（`stage === "S10"`，AC-V1 允許 S9）只檢查 `stage`，多這個欄位不應造成失敗。
- 在欄位尚未出現於正式環境前，不要把「沒有 version」當成故障。

---

## 發佈時建議順便做的事

1. 在該次 commit 打 annotated tag 並推到 `origin`。  
2. 用 `--ha=false --depot=false --remote-only` 部署，並加上 `--build-arg LIVE_VERSION=<tag> --image-label <tag>`。  
3. 把新的 `ImageRef` 補進上表（或發佈說明），之後就不必再靠時間猜測。  
4. `curl https://live-hk.fly.dev/health` 確認 `stage` 與 `version`。
