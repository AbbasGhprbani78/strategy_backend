const { resolveConversationAnalysisPhase } = require("./analysisRetryContext");

const STALE_SKIP_REASON = "STALE_JOB_PHASE";

/**
 * Loads fields required to validate a conversation-step job against live project state.
 */
const projectSelectForConversationGuard = {
  status: true,
  directFinalAnalysis: true,
  initialAnalysis: true,
  finalAnalysis: true,
};

/**
 * Returns true when the job was enqueued for a phase that no longer matches the project.
 */
const isStaleConversationJob = (job, project) => {
  const declaredPhase = job?.data?.analysisPhase;
  if (!declaredPhase) {
    return false;
  }

  const expectedPhase = resolveConversationAnalysisPhase(
    project,
    job.data?.userInput ?? "",
  );

  return declaredPhase !== expectedPhase;
};

module.exports = {
  STALE_SKIP_REASON,
  projectSelectForConversationGuard,
  isStaleConversationJob,
  resolveConversationAnalysisPhase,
};
