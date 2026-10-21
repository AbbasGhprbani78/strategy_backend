const {
  getAnalysisModesService,
  submitFormAnswersService,
  getCompanyAnalysisStatisticsService,
} = require("../services/analysisFormService");
const {
  getCompanyAnalysisTiersService,
} = require("../services/companyAnalysisTierService");
const {
  processConversationStepService,
  processFinalOutputExtractorService,
} = require("../services/analysisProcessor.service");
const {
  getConversationJobStatusService,
} = require("../services/conversation.queue.service");
const {
  isAnalysisDevDiagnosticsAllowed,
  getAnalysisPipelineDiagnosticsService,
} = require("../services/analysisPipelineDiagnosticsService");
const { successResponse } = require("../utils/responses");

exports.submitFormAnswers = async (req, res, next) => {
  try {
    const { projectId, answers } = req.body;
    const result = await submitFormAnswersService(projectId, req.user, answers);
    return successResponse(res, 201, result);
  } catch (err) {
    console.error(err);
    next(err);
  }
};

exports.getAnalysisPipelineDiagnostics = async (req, res, next) => {
  try {
    if (!isAnalysisDevDiagnosticsAllowed()) {
      return res.status(404).json({ success: false, message: "Not found" });
    }

    const result = await getAnalysisPipelineDiagnosticsService();
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    console.error(err);
    next(err);
  }
};

exports.getAnalysisJobStatus = async (req, res, next) => {
  try {
    const { id: projectId, jobId } = req.params;
    const result = await getConversationJobStatusService({
      jobId,
      projectId,
      user: req.user,
    });

    if (result?.emptyBody) {
      return res.status(200).json({});
    }

    return res.status(200).json(result);
  } catch (err) {
    console.error(err);
    next(err);
  }
};

exports.handleFinalOutputExtractor = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { jobId, status } = await processFinalOutputExtractorService({
      projectId: id,
      user: req.user,
    });

    return res.status(202).json({
      success: true,
      message: "Final output extractor job queued",
      jobId,
      status,
    });
  } catch (err) {
    console.error(err);
    next(err);
  }
};

exports.handleConversationStep = async (req, res, next) => {
  try {
    const { userInput = "", understood = false } = req.body || {};
    const { id } = req.params;
    const { jobId, status } = await processConversationStepService({
      projectId: id,
      user: req.user,
      userInput,
      understood,
    });

    return res.status(202).json({
      success: true,
      message: "Analysis job queued",
      jobId,
      status,
    });
  } catch (err) {
    console.error(err);
    next(err);
  }
};

exports.getAnalysisModes = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const companyId = req.user.companyId;
    const result = await getAnalysisModesService(userId, companyId);
    return successResponse(res, 200, result);
  } catch (err) {
    console.error(err);
    next(err);
  }
};

exports.singleFormGoals = async (req, res, next) => {
  try {
  } catch (error) {
    next(error);
  }
};

exports.getCompanyAnalysisTiers = async (req, res, next) => {
  try {
    const result = await getCompanyAnalysisTiersService(req.user.companyId);
    return successResponse(res, 200, result);
  } catch (err) {
    next(err);
  }
};

exports.getCompanyAnalysisStatistics = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const result = await getCompanyAnalysisStatisticsService(userId);

    res.status(200).json({
      success: true,

      data: result,
    });
  } catch (error) {
    next(error);
  }
};
