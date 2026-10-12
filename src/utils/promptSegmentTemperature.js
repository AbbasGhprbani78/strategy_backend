const DEFAULT_PROMPT_SEGMENT_TEMPERATURE = 0.7;

const normalizePromptSegmentTemperature = (value) => {
  const numeric =
    typeof value === "number" ? value : Number.parseFloat(String(value ?? ""));

  if (!Number.isFinite(numeric)) {
    return DEFAULT_PROMPT_SEGMENT_TEMPERATURE;
  }

  if (numeric < 0.1) {
    return 0.1;
  }

  if (numeric > 1) {
    return 1;
  }

  return numeric;
};

module.exports = {
  DEFAULT_PROMPT_SEGMENT_TEMPERATURE,
  normalizePromptSegmentTemperature,
};
