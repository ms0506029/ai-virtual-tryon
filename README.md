# AI Virtual Try-On — Full-Stack Production Module

> A production AI virtual try-on feature: customer selfie + garment image → photorealistic composited try-on image, built on Google's Gemini image model with a cost-aware retry queue, concurrency guards, per-user quota, and an analytics dashboard.
>
> 顧客自拍 ＋ 商品圖 → 由 Gemini 影像模型合成「真人試穿」圖。內含成本感知重試佇列、並發守衛、每人額度控管與後台分析儀表板。

> ℹ️ **About this repo / 關於本倉庫**
> These are the **core extracted modules** of a virtual try-on feature shipped inside a larger cross-border fashion e-commerce platform (Next.js 15 + Payload CMS 3 + MongoDB, iOS app via Capacitor). This showcase spans **both the React UI layer and the backend pipeline** (full-stack). It is a **read-only code showcase**, not a standalone runnable app — internal `@/...` imports resolve inside the parent application. Client identifiers and secrets have been removed; all credentials load from environment variables.
>
> 這是某跨境時尚電商平台（Next.js 15 + Payload CMS 3 + MongoDB，iOS App 以 Capacitor 打包）中「虛擬試穿」功能的**核心模組抽取**，涵蓋**前端 React UI ＋ 後端管線（全端）**，作為**唯讀程式展示**，非可獨立執行的 App。已移除客戶識別資訊與密鑰，所有憑證皆由環境變數載入。

---

## The Problem / 問題

Online fashion shoppers can't tell how a garment will actually look on *them* → hesitation, low conversion, high returns. The goal: let a customer upload one selfie and see a **photorealistic** image of themselves wearing any product, fast and cheap enough to run at store scale.

線上買衣服最大的痛點是「穿在我身上到底好不好看」無從得知 → 猶豫、轉換率低、退貨率高。目標：顧客只要上傳一張自拍，就能看到**自己穿上任一商品**的擬真合成圖，且要快、要便宜到能在門市規模常態運行。

## The Solution / 解法

A backend pipeline that takes `(selfie, garment image, garment metadata)` and returns a composited try-on image, designed around the real-world constraints of a **paid, rate-limited, occasionally-failing** generative image API.

一條後端管線：輸入 `(自拍, 商品圖, 商品分類)`，輸出合成試穿圖，整個設計圍繞著「**付費、有速率上限、偶爾會失敗**」的生成式影像 API 之真實限制。

## Architecture / 架構

```mermaid
flowchart LR
    U[Customer selfie + product] --> Q[Try-On Queue]
    Q -->|in-flight slot guard| RL[Redis concurrency / quota]
    Q --> GT[Garment-type resolver<br/>top / bottom / full]
    GT --> PA[Prompt assembler]
    PA --> GC[Gemini image client<br/>gemini-3.1-flash-image]
    GC -->|safety / no-image / transient| Q
    GC --> R[(Composited image)]
    Q --> A[Analytics: tokens / cost / latency]
    A --> D[Admin dashboard]
```

Flow: **enqueue → immediate attempt → cron batch retry** for transient failures; terminal failures (safety-blocked / dead-letter) **refund the user's quota**.

流程：**入列 → 立即嘗試 → cron 批次重試**（暫時性失敗）；終端失敗（被安全政策擋下 / 進 dead-letter）會**退還使用者額度**。

## Engineering highlights / 工程亮點

These are the parts that matter in production, not in a demo:

- **Typed error taxonomy for retry decisions** — `TryOnSafetyError` (e.g. swimwear, no retry), `TryOnNoImageError` (no retry), `TryOnTransientError` (429/5xx/network → queue retry). Retry logic is driven by *which* error, not blind retries.
  針對重試決策的**型別化錯誤分類**：安全擋／無回傳／暫時性，重試由「錯誤類型」驅動，而非盲目重試。
- **Cost control** — every generation costs ~$0.067, so images are normalized to 1024px JPEG before upload (fewer tokens), `MAX_ATTEMPTS = 3`, and input/output tokens are tracked per job.
  **成本控制**：每次生成約 $0.067，故上傳前先正規化到 1024px JPEG（降 token），重試上限 3 次，並逐筆追蹤 token。
- **Concurrency guard against API tier limits** — a Redis in-flight slot guard ensures calls never exceed the model's Tier-1 images-per-minute ceiling, even under burst load.
  **並發守衛**：用 Redis in-flight slot 確保呼叫不超過模型 Tier-1 的每分鐘上限，即使尖峰也不爆量。
- **Quota with refund-on-failure** — per-user quota is decremented on attempt and **refunded** when a job terminally fails, so users are never charged for the system's failures.
  **可退還的額度機制**：終端失敗會退還額度，使用者不會為系統失敗付費。
- **Idempotency / caching** — identical inputs map to a stable cache key to avoid paying twice for the same result.
  **冪等／快取**：相同輸入對應穩定 cache key，避免重複付費。
- **Feature-flagged rollout** + **analytics dashboard** (tokens, cost, latency, success rate) for safe launch and ongoing cost monitoring.
  **Feature flag 漸進式上線** ＋ **後台分析儀表板**（token／成本／延遲／成功率）。

## Measured results / 實測數據 (POC, 2026-06)

| Metric | Value |
|---|---|
| Latency per generation | ~14–19 s |
| Cost per generation | ~$0.0672 |
| Model | `gemini-3.1-flash-image` (multi-image input) |
| Retry strategy | error-type driven, max 3 |

## Tech stack / 技術棧

`TypeScript` · `Next.js 15` (App Router) · `Payload CMS 3` · `MongoDB` · `Redis` · `@google/genai` (Gemini) · `sharp`

## Code map / 檔案導覽

| File | Responsibility |
|---|---|
| `src/lib/try-on/gemini-client.ts` | Gemini image client, image normalization, typed errors, token accounting |
| `src/lib/try-on/queue.ts` | Enqueue + immediate attempt + cron retry, dead-letter, quota refund |
| `src/lib/try-on/rate-limit.ts` | Per-user quota, Redis in-flight concurrency slots, refunds |
| `src/lib/try-on/prompt-assembler.ts` | Builds the try-on prompt from inputs |
| `src/lib/try-on/garment-type.ts` | Infers garment type (top/bottom/full) from product/ERP category data |
| `src/lib/try-on/image-resolver.ts` | Resolves source images for generation |
| `src/lib/try-on/cache-key.ts` | Stable cache key for idempotent results |
| `src/lib/try-on/feature-flag.ts` | Gated rollout |
| `src/lib/try-on/types.ts` · `variant-display.ts` | Shared types & display helpers |
| `src/collections/TryOnJobs.ts` | Payload collection (job records / status) |
| `src/app/api/tryon-analytics/route.ts` | Analytics ingestion endpoint |

### Frontend (UI layer) / 前端 UI 層
| File | Responsibility / 役割・職責 |
|---|---|
| `src/components/try-on/SelfieUpload.tsx` · `SelfieManager.tsx` · `CurrentSelfieRow.tsx` | 自撮りのアップロード・管理 UI / 自拍上傳・管理 |
| `src/components/try-on/OutfitTray.tsx` · `OutfitTrayProvider.tsx` · `AddToOutfitTrayButton.tsx` · `OutfitTrayTrigger.tsx` | 「試着カゴ」の状態管理（Context Provider）と UI / 「試穿籃」狀態管理與 UI |
| `src/components/try-on/TryOnButton.tsx` · `FittingRoomGrid.tsx` | 試着トリガーと結果グリッド / 觸發試穿與結果格狀展示 |
| `src/components/try-on/TryOnResultViewer.tsx` | 生成結果ビューア / 生成結果檢視 |
| `src/components/try-on/TryOnQuotaBadge.tsx` · `AiTryOnReminder.tsx` | 残額バッジ・導線 / 額度徽章・提示 |

---

*Extracted and sanitized for portfolio use. Secrets and client-identifying data removed. / 為作品集用途抽取並去敏感化，已移除密鑰與客戶識別資料。*
