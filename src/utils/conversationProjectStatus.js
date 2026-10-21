/**
 * Project status helpers for conversation-step coordination (backend-only).
 */

const TERMINAL_SKIP_STATUSES = new Set(["FAILED", "ARCHIVED"]);

/**
 * After a stale job skip, avoid leaving the project stuck in AI_PROCESSING.
 */
const resolveStatusAfterStaleJobSkip = (project) => {
  if (!project || TERMINAL_SKIP_STATUSES.has(project.status)) {
    return null;
  }

  if (project.finalAnalysis?.trim()) {
    return "FINAL_ANALYSIS";
  }

  if (project.initialAnalysis?.trim()) {
    return "REVIEWING";
  }

  if (project.status === "AI_PROCESSING") {
    return "ANALYSIS_PENDING";
  }

  return null;
};

module.exports = {
  TERMINAL_SKIP_STATUSES,
  resolveStatusAfterStaleJobSkip,
};
