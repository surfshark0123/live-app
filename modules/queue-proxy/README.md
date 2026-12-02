# QueueProxy（代客登記等位）

**狀態：** 空殼 · 可選模組 · **不進 M1 核心路徑**

## 用途（未來）

獨立 bounded context：代客登記等位（`QueueRequest`：venue、party_size、status…）。

## 約束

- 不與核心「提問 → 回答 → 確認 → 帳本」耦合
- API／UI 入口以 feature-flag 關閉，待核心路徑穩定後再接
- 本目錄僅占位；S0 不做實作

## 參考

- `/workspace/onsite-info-v1-tech-sketch.md` §1.7
- `/workspace/onsite-info-v1-scaffold-plan.md`（可選模組）
