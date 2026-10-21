const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  isStaleConversationJob,
  STALE_SKIP_REASON,
} = require("../../src/utils/conversationJobGuard");
const { ANALYSIS_RETRY_PHASE } = require("../../src/utils/analysisRetryContext");

describe("conversationJobGuard", () => {
  it("detects stale INITIAL job when project is ready for FINAL_APPROVED", () => {
    const job = {
      data: {
        analysisPhase: ANALYSIS_RETRY_PHASE.INITIAL,
        userInput: "",
      },
    };
    const project = {
      status: "AI_PROCESSING",
      directFinalAnalysis: false,
      initialAnalysis: "already generated",
    };

    assert.equal(isStaleConversationJob(job, project), true);
  });

  it("allows INITIAL job when initialAnalysis is missing", () => {
    const job = {
      data: {
        analysisPhase: ANALYSIS_RETRY_PHASE.INITIAL,
        userInput: "",
      },
    };
    const project = {
      status: "AI_PROCESSING",
      directFinalAnalysis: false,
      initialAnalysis: null,
    };

    assert.equal(isStaleConversationJob(job, project), false);
  });

  it("detects stale FINAL_APPROVED when project still needs INITIAL", () => {
    const job = {
      data: {
        analysisPhase: ANALYSIS_RETRY_PHASE.FINAL_APPROVED,
        userInput: "",
      },
    };
    const project = {
      status: "ANALYSIS_PENDING",
      directFinalAnalysis: false,
      initialAnalysis: null,
    };

    assert.equal(isStaleConversationJob(job, project), true);
  });

  it("allows FINAL_APPROVED when project is REVIEWING", () => {
    const job = {
      data: {
        analysisPhase: ANALYSIS_RETRY_PHASE.FINAL_APPROVED,
        userInput: "",
      },
    };
    const project = {
      status: "REVIEWING",
      directFinalAnalysis: false,
      initialAnalysis: "ok",
    };

    assert.equal(isStaleConversationJob(job, project), false);
  });

  it("exports stable stale skip reason", () => {
    assert.equal(STALE_SKIP_REASON, "STALE_JOB_PHASE");
  });
});
