# راهنمای Frontend — API تحلیل، extractor و retry

Base path: `/api` — همه endpointها **cookie auth** (`credentials: include`).

---

## 1) وضعیت تحلیل (منبع اصلی UI)

### `GET /api/project/:projectId/analysis-status`

**200** — همیشه wrapper:

```json
{
  "success": true,
  "...payload"
}
```

`payload` بسته به `project.status`:

### A) در حال پردازش AI

`status` = `AI_PROCESSING` یا `ANALYSIS_PENDING`

```json
{
  "success": true,
  "status": "AI_PROCESSING",
  "isShowText": false
}
```

### B) خطا — فقط manual retry

```json
{
  "success": true,
  "status": "FAILED",
  "error": "تحلیل با خطا مواجه شد",
  "errorMessage": "تحلیل با خطا مواجه شد",
  "retryPhase": "INITIAL" | "FINAL_APPROVED" | "FINAL_CORRECTION" | "DIRECT_FINAL" | "EXTRACTOR" | null
}
```

### C) تحلیل نهایی آماده (بعد از تأیید مسئله/فرضیات و conversation)

`status` = `FINAL_ANALYSIS` — **flat** (بدون آبجکت `analysis`):

```json
{
  "success": true,
  "status": "FINAL_ANALYSIS",
  "directFinalAnalysis": false,
  "isShowText": false,
  "initialAnalysis": "<string | null>",
  "finalAnalysis": "<string — معمولاً JSON stringify>",
  "summaryAnalysis": "<string | null>",
  "riskPercentage": 85,
  "riskAnalysis": null,
  "keyStrategicInsights": null
}
```

**نمایش UI:** `finalAnalysis`, `summaryAnalysis`, `riskPercentage`, … از همین endpoint.

**بعد از extractor:** همین فیلدها **تغییر نمی‌کنند** (extractor فقط `extractorAiOutput` در DB می‌نویسد — در API نیست).

### D) سایر statusها (مثلاً `REVIEWING`)

```json
{
  "success": true,
  "status": "REVIEWING",
  "directFinalAnalysis": false,
  "isShowText": false,
  "initialAnalysis": "...",
  "finalAnalysis": null,
  "summaryAnalysis": null,
  "riskPercentage": null,
  "riskAnalysis": null,
  "keyStrategicInsights": null
}
```

---

## 2) Enqueue تحلیل (صف conversation)

همهٔ مسیرهای زیر (به‌جز poll فقط `analysis-status`) در نهایت **`GET /api/analysis/:projectId/jobs/:jobId`** و سپس **`GET analysis-status`** را دنبال می‌کنند.

### 2a) Submit فرم — `POST /api/analysis/`

Body (طبق validation فرم):

```json
{
  "projectId": "<uuid>",
  "answers": { "<questionKey>": "<value>", "...": "..." }
}
```

Backend پاسخ‌ها را ذخیره می‌کند، `project.status` → `ANALYSIS_PENDING`، سپس همان صف conversation را enqueue می‌کند (`startAnalysisProcessing`).

**201** — wrapper استاندارد `successResponse`:

```json
{
  "status": 201,
  "success": true,
  "data": {
    "project": { "...": "..." },
    "jobId": "281",
    "status": "AI_PROCESSING"
  }
}
```

**فرانت (قرارداد):**

- اگر **`data.jobId`** وجود داشت → poll job (همان helper مشترک conversation / retry) → بعد **`GET analysis-status`**
- اگر **`jobId` نبود** (خطای نادر / legacy) → فقط poll **`analysis-status`** تا خارج از `AI_PROCESSING` / `ANALYSIS_PENDING`

`jobId` در **`data`** است (نه سطح root مثل conversation step).

### 2b) Conversation step — `POST /api/analysis/:projectId`

Body (اختیاری):

```json
{
  "userInput": "",
  "understood": false
}
```

- تأیید بدون اصلاح: `userInput` خالی
- اصلاح: `userInput` متن اصلاحیه

**202:**

```json
{
  "success": true,
  "message": "Analysis job queued",
  "jobId": "281",
  "status": "AI_PROCESSING"
}
```

**phase نفرست** — backend از DB تعیین می‌کند.

### Poll: `GET /api/analysis/:projectId/jobs/:jobId`

| حالت | HTTP | Body |
|------|------|------|
| در حال اجرا | 200 | `{ "success": true, "jobId": "281", "status": "PROCESSING" }` |
| موفق (conversation) | 200 | `{ "success": true, "jobId": "281", "status": "COMPLETED" }` |
| خطا | 200 | `{ "success": false, "jobId": "281", "status": "FAILED", "message": "..." }` |

بعد از `COMPLETED` → **`GET analysis-status`** برای محتوا.

---

## 3) Extractor (بعد از `FINAL_ANALYSIS`)

### `POST /api/analysis/:projectId/extractor`

Body: خالی یا `{}`.

**202:**

```json
{
  "success": true,
  "message": "Final output extractor job queued",
  "jobId": "283",
  "status": "FINAL_ANALYSIS"
}
```

**هیچ خروجی AI در این پاسخ نیست.**

### Poll: `GET /api/analysis/:projectId/jobs/:jobId`

| حالت | HTTP | Body |
|------|------|------|
| در حال اجرا | 200 | `{ "success": true, "jobId": "283", "status": "PROCESSING" }` |
| **extractor موفق** | **200** | **`{}`** |
| خطا | 200 | `{ "success": false, "jobId": "283", "status": "FAILED", "message": "..." }` |

### Flow فرانت

```text
POST /extractor → jobId
→ poll تا 200 {}
→ GET /api/project/:id/analysis-status
→ همان finalAnalysis / summaryAnalysis قبلی را نشان بده
```

**نکن:** parse کردن extractor AI یا انتظار `finalAnalysis` در body poll.

---

## 4) Manual retry (`FAILED`)

### `POST /api/project/:projectId/analysis-retry`

- فقط وقتی **`analysis-status.status === "FAILED"`**
- **مالک پروژه**
- Body: **خالی** — **`phase` نفرست**

**202:**

```json
{
  "success": true,
  "message": "تحلیل مجدداً در صف پردازش قرار گرفت.",
  "data": {
    "projectId": "...",
    "previousStatus": "FAILED",
    "resumeStatus": "AI_PROCESSING" | "FINAL_ANALYSIS",
    "retryPhase": "INITIAL" | "FINAL_APPROVED" | "FINAL_CORRECTION" | "DIRECT_FINAL" | "EXTRACTOR",
    "jobId": "284",
    "status": "AI_PROCESSING" | "FINAL_ANALYSIS",
    "deduplicated": false
  }
}
```

### Dedupe

اگر job فعال روی صف باشد (`waiting|active|delayed|paused|prioritized`):

```json
"deduplicated": true,
"jobId": "<همان job موجود>"
```

job جدید ساخته **نمی‌شود**.

### Poll بعد از retry

- conversation retry → poll تا `COMPLETED` → `analysis-status`
- extractor retry → poll تا **`{}`** → `analysis-status`

**برای FAILED از `POST /api/analysis/:id` استفاده نکن** — فقط `analysis-retry`.

---

## 5) چیزهایی که API نمی‌فرستد

| مورد | توضیح |
|------|--------|
| `extractorAiOutput` | فقط DB |
| خروجی خام AI در poll extractor | فقط `{}` |
| nested `analysis: { ... }` | حذف شده — فیلدها flat |

---

## 6) Header اختیاری (observability)

Backend به AI ممکن است `X-Analysis-Request-Id` بزند — **فرانت کاری ندارد**.

---

## 7) یادداشت هم‌ترازی فرانت (پیاده‌سازی)

| قرارداد backend | تفاوت / انتخاب رایج در فرانت |
|-----------------|-------------------------------|
| Poll job / status | فاصله ~۲–۳s در spec؛ در UI اغلب **۵s** (یکسان برای job و status) |
| `activeJobId` + `jobGeneration` | معادل: **`pollingSessionRef`** + `AbortController` (invalidate poll قدیمی) |
| Refresh بدون `jobId` | فقط poll `analysis-status` تا خارج از پردازش |
| `ANALYSIS_PENDING` | داخل `PROCESSING_STATUSES` هنگام poll status |
| Retry | `pollingSessionRef++` قبل از poll جدید؛ برچسب از `retryPhase` در payload retry |
| `extractorAiOutput` | در API نیست — استفاده نشود |

فایل‌های مرجع در ریپوی فرانت (نام‌ها از آخرین sync): `pollAnalysisJob.js`, `projectAnalysisService.js` (`extractAnalysisSubmitJobId`, `runQueuedAnalysisJobPoll`), `useProjectAnalysisStatus`, `ContainerSteps` / `analysisWorkflow.js`.

مرحلهٔ بعد (اختیاری): استخراج hook مشترک `useAnalysisJobPoll({ projectId, jobGeneration })` از `ContainerSteps`.
