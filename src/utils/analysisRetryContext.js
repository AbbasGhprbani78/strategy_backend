const ANALYSIS_RETRY_PHASE = {
  INITIAL: "INITIAL",
  DIRECT_FINAL: "DIRECT_FINAL",
  FINAL_APPROVED: "FINAL_APPROVED",
  FINAL_CORRECTION: "FINAL_CORRECTION",
  EXTRACTOR: "EXTRACTOR",
};

const normalizeRetryContext = (context) => {
  if (!context || typeof context !== "object") {
    return null;
  }

  const phase = context.phase;
  if (!Object.values(ANALYSIS_RETRY_PHASE).includes(phase)) {
    return null;
  }

  return {
    phase,
    userInput:
      phase === ANALYSIS_RETRY_PHASE.FINAL_CORRECTION
        ? String(context.userInput || "")
        : "",
  };
};

const resolveConversationAnalysisPhase = (project, userInput = "") => {
  const trimmed = String(userInput || "").trim();
  const status = project.status;

  if (
    status === "REVIEWING" ||
    (status === "AI_PROCESSING" && project.initialAnalysis)
  ) {
    return trimmed
      ? ANALYSIS_RETRY_PHASE.FINAL_CORRECTION
      : ANALYSIS_RETRY_PHASE.FINAL_APPROVED;
  }

  if (project.directFinalAnalysis) {
    return ANALYSIS_RETRY_PHASE.DIRECT_FINAL;
  }

  return ANALYSIS_RETRY_PHASE.INITIAL;
};

const inferRetryContextFromProject = (project) => {
  if (
    project.finalAnalysis?.trim() &&
    project.summaryAnalysis?.trim() &&
    !project.directFinalAnalysis
  ) {
    return { phase: ANALYSIS_RETRY_PHASE.EXTRACTOR, userInput: "" };
  }

  if (project.initialAnalysis?.trim()) {
    return { phase: ANALYSIS_RETRY_PHASE.FINAL_APPROVED, userInput: "" };
  }

  if (project.directFinalAnalysis) {
    return { phase: ANALYSIS_RETRY_PHASE.DIRECT_FINAL, userInput: "" };
  }

  return { phase: ANALYSIS_RETRY_PHASE.INITIAL, userInput: "" };
};

const resolveRetryContextForProject = (project) => {
  const stored = normalizeRetryContext(project.analysisRetryContext);
  if (stored) {
    return stored;
  }

  return inferRetryContextFromProject(project);
};

const resumeStatusForRetryPhase = (phase) => {
  if (phase === ANALYSIS_RETRY_PHASE.EXTRACTOR) {
    return "FINAL_ANALYSIS";
  }

  if (
    phase === ANALYSIS_RETRY_PHASE.FINAL_APPROVED ||
    phase === ANALYSIS_RETRY_PHASE.FINAL_CORRECTION
  ) {
    return "REVIEWING";
  }

  return "ANALYSIS_PENDING";
};

const buildRetryContextFromJob = (job) => {
  if (!job) {
    return null;
  }

  if (job.name === "final-output-extractor") {
    return { phase: ANALYSIS_RETRY_PHASE.EXTRACTOR, userInput: "" };
  }

  const fromData = normalizeRetryContext({
    phase: job.data?.analysisPhase,
    userInput: job.data?.userInput,
  });

  if (fromData) {
    return fromData;
  }

  return null;
};

module.exports = {
  ANALYSIS_RETRY_PHASE,
  normalizeRetryContext,
  resolveConversationAnalysisPhase,
  inferRetryContextFromProject,
  resolveRetryContextForProject,
  resumeStatusForRetryPhase,
  buildRetryContextFromJob,
};
