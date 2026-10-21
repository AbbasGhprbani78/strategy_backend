const prisma = require("../prismaClient");
const {
  buildRetryContextFromJob,
  inferRetryContextFromProject,
  normalizeRetryContext,
} = require("./analysisRetryContext");

const DEFAULT_ANALYSIS_ERROR_MESSAGE = "تحلیل با خطا مواجه شد";

const markProjectAnalysisFailed = async (projectId, job = null) => {
  let retryContext = buildRetryContextFromJob(job);

  if (!retryContext) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        initialAnalysis: true,
        finalAnalysis: true,
        summaryAnalysis: true,
        directFinalAnalysis: true,
        analysisRetryContext: true,
      },
    });

    if (project) {
      retryContext =
        normalizeRetryContext(project.analysisRetryContext) ||
        inferRetryContextFromProject(project);
    }
  }

  await prisma.project.update({
    where: { id: projectId },
    data: {
      status: "FAILED",
      analysisRetryContext: retryContext,
    },
  });
};

const clearProjectAnalysisRetryContext = async (projectId) => {
  try {
    await prisma.project.update({
      where: { id: projectId },
      data: { analysisRetryContext: null },
    });
  } catch {
    // Non-critical cleanup.
  }
};

const buildAnalysisStatusPayload = (project) => {
  if (
    project.status === "AI_PROCESSING" ||
    project.status === "ANALYSIS_PENDING"
  ) {
    return {
      status: "AI_PROCESSING",
      isShowText: project.isShowText,
    };
  }

  if (project.status === "FAILED") {
    const retryContext = normalizeRetryContext(project.analysisRetryContext);

    return {
      status: "FAILED",
      error: DEFAULT_ANALYSIS_ERROR_MESSAGE,
      errorMessage: DEFAULT_ANALYSIS_ERROR_MESSAGE,
      retryPhase: retryContext?.phase ?? null,
    };
  }

  if (project.status === "FINAL_ANALYSIS") {
    return {
      // Schema enum uses FINAL_ANALYSIS (there is no COMPLETED status).
      status: "FINAL_ANALYSIS",
      directFinalAnalysis: project.directFinalAnalysis,
      isShowText: project.isShowText,
      initialAnalysis: project.initialAnalysis,
      finalAnalysis: project.finalAnalysis,
      summaryAnalysis: project.summaryAnalysis,
      riskPercentage: project.riskPercentage,
      riskAnalysis: project.riskAnalysis ?? null,
      keyStrategicInsights: project.keyStrategicInsights ?? null,
    };
  }

  return {
    status: project.status,
    directFinalAnalysis: project.directFinalAnalysis,
    isShowText: project.isShowText,
    initialAnalysis: project.initialAnalysis,
    finalAnalysis: project.finalAnalysis,
    summaryAnalysis: project.summaryAnalysis,
    riskPercentage: project.riskPercentage,
    riskAnalysis: project.riskAnalysis ?? null,
    keyStrategicInsights: project.keyStrategicInsights ?? null,
  };
};

module.exports = {
  DEFAULT_ANALYSIS_ERROR_MESSAGE,
  markProjectAnalysisFailed,
  clearProjectAnalysisRetryContext,
  buildAnalysisStatusPayload,
};
