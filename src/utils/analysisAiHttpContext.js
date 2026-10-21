/**
 * Observability-only HTTP metadata for analysis AI calls.
 * Does NOT affect backend correctness. AI is not required to dedupe on this header.
 */

const ANALYSIS_REQUEST_ID_HEADER = "X-Analysis-Request-Id";

const buildAnalysisRequestId = ({
  projectId,
  jobId,
  attemptsMade = 0,
  endpoint = "analyze",
}) => {
  const safeProject = String(projectId || "unknown-project");
  const safeJob = String(jobId ?? "direct");
  const attempt = Number.isFinite(Number(attemptsMade))
    ? Number(attemptsMade)
    : 0;
  const safeEndpoint = String(endpoint || "analyze");

  return `${safeProject}:${safeJob}:${attempt}:${safeEndpoint}`;
};

const buildAnalysisHttpHeaders = (aiHttpContext) => {
  const headers = { "Content-Type": "application/json" };

  if (!aiHttpContext?.projectId) {
    return headers;
  }

  headers[ANALYSIS_REQUEST_ID_HEADER] = buildAnalysisRequestId({
    projectId: aiHttpContext.projectId,
    jobId: aiHttpContext.jobId,
    attemptsMade: aiHttpContext.attemptsMade,
    endpoint: aiHttpContext.endpoint,
  });

  return headers;
};

module.exports = {
  ANALYSIS_REQUEST_ID_HEADER,
  buildAnalysisRequestId,
  buildAnalysisHttpHeaders,
};
