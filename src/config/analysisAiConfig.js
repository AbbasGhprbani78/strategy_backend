const {
  DEFAULT_RATORAI_AI_BASE_URL,
  getRatorAiBaseUrl,
} = require("./ratorAiUrl");

const DEFAULT_ANALYSIS_AI_BASE_URL = DEFAULT_RATORAI_AI_BASE_URL;

const ANALYSIS_AXIOS_TIMEOUT_MS = 300000;

const isAnalysisAiMockEnabled = () =>
  process.env.ANALYSIS_AI_MOCK === "true" ||
  process.env.ANALYSIS_AI_MOCK === "1";

/** Full raw AI response bodies for final analyze + extractor (see analysisAiInboundLog). */
const isAnalysisAiRawInboundLogEnabled = () => {
  const flag = process.env.ANALYSIS_AI_LOG_RAW;
  if (flag === "false" || flag === "0") return false;
  return flag === "true" || flag === "1";
};

const getAnalysisAiBaseUrl = () => getRatorAiBaseUrl();

const getAnalysisAiRuntimeInfo = () => ({
  mockEnabled: isAnalysisAiMockEnabled(),
  baseUrl: getAnalysisAiBaseUrl(),
  axiosTimeoutMs: ANALYSIS_AXIOS_TIMEOUT_MS,
});

module.exports = {
  DEFAULT_ANALYSIS_AI_BASE_URL,
  ANALYSIS_AXIOS_TIMEOUT_MS,
  isAnalysisAiMockEnabled,
  isAnalysisAiRawInboundLogEnabled,
  getAnalysisAiBaseUrl,
  getAnalysisAiRuntimeInfo,
};
