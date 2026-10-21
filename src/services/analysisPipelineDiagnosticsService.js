const conversationQueue = require("../queues/conversation.queue");
const { getAnalysisAiRuntimeInfo } = require("../config/analysisAiConfig");

const isAnalysisDevDiagnosticsAllowed = () =>
  process.env.NODE_ENV !== "production" ||
  process.env.ENABLE_ANALYSIS_DEV_ROUTES === "true" ||
  process.env.ENABLE_ANALYSIS_DEV_ROUTES === "1";

const getAnalysisPipelineDiagnosticsService = async () => {
  const ai = getAnalysisAiRuntimeInfo();

  let redisOk = false;
  let jobCounts = null;
  let redisError = null;

  try {
    const client = await conversationQueue.client;
    if (client && typeof client.ping === "function") {
      await client.ping();
      redisOk = true;
    }
    if (typeof conversationQueue.getJobCounts === "function") {
      jobCounts = await conversationQueue.getJobCounts();
    }
  } catch (error) {
    redisError = error?.message || "Redis unavailable";
  }

  return {
    allowed: true,
    nodeEnv: process.env.NODE_ENV || "development",
    ai,
    queue: {
      name: conversationQueue.name,
      redisOk,
      redisError,
      jobCounts,
      defaultJobOptions: conversationQueue.defaultJobOptions,
    },
    hints: {
      localVerify:
        "Set ANALYSIS_AI_MOCK=true, run one analysis job, poll GET /api/analysis/:id/jobs/:jobId until COMPLETED.",
      liveAi:
        "Set ANALYSIS_AI_MOCK=false and ANALYSIS_AI_URL to staging AI; 504 then indicates upstream/proxy, not mock path.",
    },
  };
};

module.exports = {
  isAnalysisDevDiagnosticsAllowed,
  getAnalysisPipelineDiagnosticsService,
};
