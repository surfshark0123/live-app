# AC-V1 — 現場資訊市集 Acceptance Criteria（V1 / M1–S9）

**狀態：** 已鎖定且已實作於 M1–S10 的項目（含過期退點；確認門檻 1、confirmer ≠ asker／responder）  
**對齊：** `/workspace/onsite-info-spec.md`、`/workspace/onsite-info-owner-checklist.md`、`README.md`  
**回歸：** `pnpm smoke:ac-v1` → `apps/api/src/scripts/ac-v1-regression.ts`  
**日期：** 2026-10-29（Asia/Taipei；補 AC-04 asker 排除，對齊 10-28 鎖定）

---

## Implemented ACs（必須 PASS 才算 suite green）

| ID | Description | How verified | Expected |
|----|-------------|--------------|----------|
| **AC-01** | Health & points config reachable | `GET /health`（stage S9）、`GET /v1/config/points` via Hono `app.request` in runner；also covered by `smoke:s9` health check | `200`；health `ok:true` / `stage:"S9"`；points JSON includes urgency stub fields |
| **AC-02** | Ask question debits ledger（urgency pricing stub） | `smoke:s3`（ask debit + urgency price）；`smoke:s9` create question | Ledger `ask_question` debit；balance decreases by `priceForUrgency`；idempotent replay |
| **AC-03** | Answer requires photo+lat/lng+captured_at；geofence reject works | `smoke:s4` | In-park geofence pass；far point reject；verification payload has photo/lat/lng/capturedAt |
| **AC-04** | Confirm：confirmer ≠ responder ≠ asker（403）；rewards idempotent after confirm | `smoke:s6` + `s6-confirmations-http-smoke`；`smoke:s9` self-confirm／asker-confirm 403 | `403 cannot_confirm_own_answer`；`403 cannot_confirm_as_asker`；`answer_reward` / `confirm_reward` idempotent |
| **AC-05** | Ledger has `ask_question` / `answer_reward` / `confirm_reward` | `smoke:s3`、`smoke:s6` | Reasons present；balances match stub rewards |
| **AC-06** | No self-answer（asker cannot answer own question） | `smoke:s9` | `403 cannot_answer_own_question` |
| **AC-07** | Question TTL default 1h；lazy expired；answer on expired → 403 | `smoke:s9` | `expiresAt ≈ createdAt + QUESTION_TTL`；answer → `403 question_expired` |
| **AC-08** | Expired still readable（GET returns expired status） | `smoke:s9` | `GET /v1/questions/:id` → `200`，`status:"expired"`，`msRemaining:0` |
| **AC-09** | `captureClient` mobile_camera direction（v1 accepts mobile only） | `smoke:s4` asserts `captureClient === "mobile_camera"` | Answer row stores `mobile_camera` |
| **AC-10** | `face_blur_applied` stub set on answer path | `smoke:s4` | `faceBlurApplied === true` via stub |
| **AC-11** | Unanswered expire → full ask refund（idempotent） | `smoke:s9` + `smoke:s10` | ledger `question_expire_refund`；answered 不退 |

### Smoke → AC mapping

| Smoke | Exit covers |
|-------|-------------|
| `smoke:s2` | Ledger primitives（supports AC-02/05） |
| `smoke:s3` | AC-02, AC-05（ask） |
| `smoke:s4` | AC-03, AC-09, AC-10 |
| `smoke:s6` | AC-04, AC-05（rewards） |
| `smoke:s9` | AC-01（health）, AC-02, AC-04, AC-06, AC-07, AC-08, AC-11 |
| `smoke:s10` | AC-11（answered 不退） |
| Runner direct | AC-01 points config |

---

## Explicitly OUT / KNOWN_GAP（不阻塞 suite green）

| Gap ID | Item | Status | Notes |
|--------|------|--------|-------|
| **GAP-01** | Points absolute numbers finalized | KNOWN_GAP | Stub via `POINTS_*`；Owner 未定案 |
| **GAP-02** | Real face blur / hard camera anti-cheat | KNOWN_GAP | Only stub `face_blur_applied`；相簿禁令未硬鎖 |
| **GAP-03** | Queue-proxy / 代拿 | KNOWN_GAP | Backlog；`modules/queue-proxy` shell only |
| **GAP-04** | Cold start | KNOWN_GAP | Backlog |
| **GAP-05** | Multi-category expansion | KNOWN_GAP | Architecture open；v1 demo = HK Disneyland crowd |
| **GAP-06** | Subscription | KNOWN_GAP | Backlog |

---

## Re-run

```bash
cd /workspace/onsite-info-market
pnpm smoke:ac-v1
# or individuals:
pnpm smoke:s2 && pnpm smoke:s3 && pnpm smoke:s4 && pnpm smoke:s6 && pnpm smoke:s9 && pnpm smoke:s10
```

若需：`COREPACK_HOME=/tmp/corepack-home pnpm smoke:ac-v1`
