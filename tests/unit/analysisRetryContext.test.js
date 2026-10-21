const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  ANALYSIS_RETRY_PHASE,
  resolveConversationAnalysisPhase,
  resolveRetryContextForProject,
  resumeStatusForRetryPhase,
  buildRetryContextFromJob,
} = require("../../src/utils/analysisRetryContext");

describe("analysisRetryContext", () => {
  it("resolveConversationAnalysisPhase picks correction when reviewing with input", () => {
    const phase = resolveConversationAnalysisPhase(
      { status: "REVIEWING", initialAnalysis: "x", directFinalAnalysis: false },
      "fix this",
    );
    assert.equal(phase, ANALYSIS_RETRY_PHASE.FINAL_CORRECTION);
  });

  it("resolveRetryContextForProject prefers stored context", () => {
    const ctx = resolveRetryContextForProject({
      analysisRetryContext: {
        phase: ANALYSIS_RETRY_PHASE.EXTRACTOR,
      },
      initialAnalysis: "a",
      finalAnalysis: "b",
      summaryAnalysis: "c",
      directFinalAnalysis: false,
    });
    assert.equal(ctx.phase, ANALYSIS_RETRY_PHASE.EXTRACTOR);
  });

  it("resumeStatusForRetryPhase maps extractor to FINAL_ANALYSIS", () => {
    assert.equal(
      resumeStatusForRetryPhase(ANALYSIS_RETRY_PHASE.EXTRACTOR),
      "FINAL_ANALYSIS",
    );
  });

  it("buildRetryContextFromJob reads extractor job name", () => {
    const ctx = buildRetryContextFromJob({
      name: "final-output-extractor",
      data: {},
    });
    assert.equal(ctx.phase, ANALYSIS_RETRY_PHASE.EXTRACTOR);
  });
});
