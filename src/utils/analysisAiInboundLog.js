const {
  isAnalysisAiRawInboundLogEnabled,
} = require("../config/analysisAiConfig");

const DEFAULT_FINAL_OUTPUT_PREVIEW_CHARS = 600;
const DEFAULT_INSIGHT_PREVIEW_CHARS = 400;

const FINAL_ANALYSIS_RAW_TRANSITION_REASONS = new Set([
  "FINAL_ANALYSIS_APPROVED",
  "FINAL_ANALYSIS_AFTER_USER_CORRECTION",
  "DIRECT_FINAL_ANALYSIS",
]);

const EXTRACTOR_RAW_TRANSITION_REASONS = new Set(["FINAL_OUTPUT_EXTRACTOR"]);

const tryParseJson = (value) => {
  if (value == null) return null;
  if (typeof value === "object") return value;
  if (typeof value !== "string") return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

const truncateText = (value, maxChars) => {
  if (value == null) return null;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (!maxChars || text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars)}…(+${text.length - maxChars} chars)`;
};

const summarizeFinalOutput = (finalOutput) => {
  if (finalOutput == null) {
    return null;
  }
  const text =
    typeof finalOutput === "string"
      ? finalOutput
      : JSON.stringify(finalOutput);
  return {
    chars: text.length,
    preview: truncateText(text, DEFAULT_FINAL_OUTPUT_PREVIEW_CHARS),
  };
};

const resolveConversationStepLabel = (transitionReason) => {
  switch (transitionReason) {
    case "INITIAL_ANALYSIS_GENERATED":
      return "initial_issue_assumptions";
    case "FINAL_ANALYSIS_APPROVED":
      return "final_insight_and_analysis";
    case "FINAL_ANALYSIS_AFTER_USER_CORRECTION":
      return "final_insight_and_analysis_with_correction";
    case "DIRECT_FINAL_ANALYSIS":
      return "direct_final_analysis";
    default:
      return transitionReason || "analyze";
  }
};

/**
 * Safe summary of analyze/full_analyze AI response (lengths + truncated previews).
 */
const summarizeAnalysisAiInbound = (aiResponse, meta = {}) => {
  const body =
    aiResponse && typeof aiResponse === "object"
      ? aiResponse
      : tryParseJson(aiResponse);

  const summary = {
    ...meta,
    conversationStep: resolveConversationStepLabel(meta.transitionReason),
    responseKind: body ? "json" : typeof aiResponse,
    topLevelKeys: body && typeof body === "object" ? Object.keys(body) : [],
  };

  if (!body || typeof body !== "object") {
    summary.rawChars =
      typeof aiResponse === "string"
        ? aiResponse.length
        : JSON.stringify(aiResponse || "").length;
    return summary;
  }

  if (body.final_output != null) {
    summary.final_output = summarizeFinalOutput(body.final_output);
  } else if (body.final != null) {
    summary.final = summarizeFinalOutput(body.final);
  } else if (body.sections) {
    summary.final_output = summarizeFinalOutput(body);
    summary.usedSectionsFallback = true;
  }

  const insight = body.insight_summary;
  if (insight != null && insight !== "") {
    const insightText = typeof insight === "string" ? insight : String(insight);
    summary.insight_summary = {
      chars: insightText.length,
      preview: truncateText(insightText, DEFAULT_INSIGHT_PREVIEW_CHARS),
    };
  }

  const rawConfidence =
    body.output_confidence_rate ?? body.metadata?.confidenceScore ?? null;
  if (rawConfidence != null) {
    summary.output_confidence_rate = Number(rawConfidence);
  }

  summary.approxResponseChars = JSON.stringify(body).length;

  return summary;
};

const serializeAnalysisAiRawBody = (aiResponse) => {
  if (aiResponse == null) return "";
  if (typeof aiResponse === "string") return aiResponse;
  try {
    return JSON.stringify(aiResponse);
  } catch {
    return String(aiResponse);
  }
};

const shouldLogAnalysisAiInboundRaw = (meta = {}) => {
  if (meta.endpoint === "extractor" || meta.callKind === "extractor") {
    return true;
  }
  if (
    meta.transitionReason &&
    FINAL_ANALYSIS_RAW_TRANSITION_REASONS.has(meta.transitionReason)
  ) {
    return true;
  }
  if (
    meta.transitionReason &&
    EXTRACTOR_RAW_TRANSITION_REASONS.has(meta.transitionReason)
  ) {
    return true;
  }
  return false;
};

const logAnalysisAiInboundRaw = (aiResponse, meta = {}) => {
  if (!isAnalysisAiRawInboundLogEnabled()) return;
  if (!shouldLogAnalysisAiInboundRaw(meta)) return;

  const rawBody = serializeAnalysisAiRawBody(aiResponse);
  console.info("[analysis AI] inbound response raw", {
    ...meta,
    conversationStep: resolveConversationStepLabel(meta.transitionReason),
    rawChars: rawBody.length,
    rawBody,
  });
};

const logAnalysisAiInbound = (aiResponse, meta = {}) => {
  logAnalysisAiInboundRaw(aiResponse, meta);
};

module.exports = {
  summarizeAnalysisAiInbound,
  logAnalysisAiInbound,
  logAnalysisAiInboundRaw,
  serializeAnalysisAiRawBody,
  shouldLogAnalysisAiInboundRaw,
  resolveConversationStepLabel,
};
