const DEFAULT_STEP_PREVIEW_CHARS = 400;
const DEFAULT_INITIAL_ANALYSIS_PREVIEW_CHARS = 500;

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
  const text = typeof value === "string" ? value : String(value);
  if (!maxChars || text.length <= maxChars) {
    return text;
  }
  return `${text.slice(0, maxChars)}…(+${text.length - maxChars} chars)`;
};

const summarizeRecipeSteps = (recipes) => {
  if (!Array.isArray(recipes) || !recipes.length) {
    return { stepCount: 0, steps: [] };
  }

  const steps = [];
  for (const recipeBlock of recipes) {
    if (!recipeBlock || typeof recipeBlock !== "object") continue;
    for (const [stepKey, content] of Object.entries(recipeBlock)) {
      const text = typeof content === "string" ? content : "";
      steps.push({
        stepKey,
        chars: text.length,
        preview: truncateText(text, DEFAULT_STEP_PREVIEW_CHARS),
      });
    }
  }

  return { stepCount: steps.length, steps };
};

const countTopLevelKeys = (obj, key) => {
  const value = obj?.[key];
  if (value == null) return 0;
  if (Array.isArray(value)) return value.length;
  if (typeof value === "object") return Object.keys(value).length;
  return 1;
};

/**
 * Safe, readable summary of the JSON body sent to analysis AI (no secrets — lengths + truncated previews).
 */
const summarizeAnalysisAiOutbound = (payload, meta = {}) => {
  const body = tryParseJson(payload) ?? (typeof payload === "object" ? payload : null);

  const summary = {
    ...meta,
    payloadKind: body ? "json" : typeof payload,
    topLevelKeys: body && typeof body === "object" ? Object.keys(body) : [],
  };

  if (!body || typeof body !== "object") {
    summary.rawChars =
      typeof payload === "string" ? payload.length : JSON.stringify(payload || "").length;
    return summary;
  }

  summary.analysisTitle = body["Analysis title"] ?? null;
  summary.temperature = body.temperature ?? null;
  summary.domain = body.domain ?? null;
  summary.userClarificationChars =
    typeof body["User Clarification"] === "string"
      ? body["User Clarification"].length
      : 0;
  summary.selectedGoalsCount = Array.isArray(body["Selected goals"])
    ? body["Selected goals"].length
    : 0;
  summary.formResponsesFieldCount = countTopLevelKeys(body, "Form responses");
  summary.sourceExtractorOutputsCount = Array.isArray(
    body["Source extractor outputs"],
  )
    ? body["Source extractor outputs"].length
    : 0;
  summary.recipes = summarizeRecipeSteps(body.Recipes);

  const initial = body.initialAnalysis;
  if (initial != null && initial !== "") {
    const initialText = typeof initial === "string" ? initial : JSON.stringify(initial);
    summary.initialAnalysis = {
      chars: initialText.length,
      preview: truncateText(initialText, DEFAULT_INITIAL_ANALYSIS_PREVIEW_CHARS),
    };
  }

  summary.approxBodyChars = JSON.stringify(body).length;

  return summary;
};

const logAnalysisAiOutbound = (meta = {}) => {
  const { url, method = "POST", ...rest } = meta;
  console.log("[AnalysisAI] outbound request", {
    method,
    url: url ?? null,
    ...rest,
  });
};

module.exports = {
  summarizeAnalysisAiOutbound,
  logAnalysisAiOutbound,
  truncateText,
};
