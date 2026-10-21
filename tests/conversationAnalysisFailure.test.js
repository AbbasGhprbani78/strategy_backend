const { describe, it, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");

const prisma = require("../src/prismaClient");
const {
  buildAnalysisStatusPayload,
  markProjectAnalysisFailed,
  DEFAULT_ANALYSIS_ERROR_MESSAGE,
} = require("../src/utils/analysisFailure");

describe("conversation analysis failure handling", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("buildAnalysisStatusPayload exposes default error for FAILED status", () => {
    const payload = buildAnalysisStatusPayload({
      status: "FAILED",
      analysisRetryContext: { phase: "INITIAL" },
    });

    assert.equal(payload.status, "FAILED");
    assert.equal(payload.errorMessage, DEFAULT_ANALYSIS_ERROR_MESSAGE);
    assert.equal(payload.error, DEFAULT_ANALYSIS_ERROR_MESSAGE);
    assert.equal(payload.retryPhase, "INITIAL");
  });

  it("markProjectAnalysisFailed persists FAILED status via prisma", async () => {
    const originalUpdate = prisma.project.update;
    prisma.project.update = mock.fn(async ({ data }) => ({
      id: "project-fail-unit",
      ...data,
    }));

    try {
      await markProjectAnalysisFailed("project-fail-unit", {
        name: "conversation-step",
        data: { analysisPhase: "INITIAL", userInput: "" },
      });
      assert.equal(prisma.project.update.mock.callCount(), 1);
      const arg = prisma.project.update.mock.calls[0].arguments[0];
      assert.equal(arg.where.id, "project-fail-unit");
      assert.equal(arg.data.status, "FAILED");
      assert.equal(arg.data.analysisRetryContext?.phase, "INITIAL");
    } finally {
      prisma.project.update = originalUpdate;
    }
  });
});
