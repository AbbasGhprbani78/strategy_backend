const DEFAULT_RATORAI_AI_BASE_URL = "https://staging.ratorai.com/ai";

/**
 * Shared base URL for Rator AI HTTP services (analysis, chat, insights, strategy, …).
 * Set RATORAI_AI_URL in .env; ANALYSIS_AI_URL is a legacy alias.
 */
const getRatorAiBaseUrl = () => {
  const configured = String(
    process.env.RATORAI_AI_URL || process.env.ANALYSIS_AI_URL || "",
  ).trim();
  return (configured || DEFAULT_RATORAI_AI_BASE_URL).replace(/\/+$/, "");
};

const buildRatorAiUrl = (pathname = "") => {
  const base = getRatorAiBaseUrl();
  const path = String(pathname).replace(/^\/+/, "");
  return path ? `${base}/${path}` : base;
};

module.exports = {
  DEFAULT_RATORAI_AI_BASE_URL,
  getRatorAiBaseUrl,
  buildRatorAiUrl,
};
