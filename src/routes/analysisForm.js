const express = require("express");
const auth = require("../middleware/auth");
const {
  getAnalysisModes,
  submitFormAnswers,
  handleConversationStep,
  handleFinalOutputExtractor,
  getAnalysisJobStatus,
  getAnalysisPipelineDiagnostics,
  getCompanyAnalysisStatistics,
  getCompanyAnalysisTiers,
} = require("../controllers/analysisFormController");

const {
  getFormForUser,
} = require("../controllers/submitFormAnalysisController");
const {
  validateFormSubmission,
} = require("../validations/submitFormAnalysisValidation");

const router = express.Router();

// امار تحلیل
router.get("/analysis-statistics", auth, getCompanyAnalysisStatistics);

// طبقه‌بندی تحلیل‌های شرکت
router.get("/tiers", auth, getCompanyAnalysisTiers);

// لیست دسته‌بندی‌های تحلیل (تکی و چندگانه در هر دسته)
router.get("/modes", auth, getAnalysisModes);

// Dev: mock AI + Redis/queue sanity (404 in production unless ENABLE_ANALYSIS_DEV_ROUTES=true)
router.get("/dev/pipeline-diagnostics", auth, getAnalysisPipelineDiagnostics);

//گرفتن فرم
router.get("/:formId", auth, getFormForUser);

//پرکردن فرم
router.post("/", auth, validateFormSubmission, submitFormAnswers);

// وضعیت job صف تحلیل (polling پس از extractor یا conversation-step)
router.get("/:id/jobs/:jobId", auth, getAnalysisJobStatus);

// استخراج ریسک و بینش استراتژیک پس از تحلیل نهایی (مسیر غیر مستقیم)
router.post("/:id/extractor", auth, handleFinalOutputExtractor);

//گرفتن تحلیل نهایی و ریسک
router.post("/:id", auth, handleConversationStep);

module.exports = router;
