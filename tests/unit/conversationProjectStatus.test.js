const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveStatusAfterStaleJobSkip,
} = require("../../src/utils/conversationProjectStatus");

describe("conversationProjectStatus", () => {
  it("reconciles AI_PROCESSING to REVIEWING when initialAnalysis exists", () => {
    assert.equal(
      resolveStatusAfterStaleJobSkip({
        status: "AI_PROCESSING",
        initialAnalysis: "done",
        finalAnalysis: null,
      }),
      "REVIEWING",
    );
  });

  it("does not change FAILED projects", () => {
    assert.equal(
      resolveStatusAfterStaleJobSkip({
        status: "FAILED",
        initialAnalysis: null,
        finalAnalysis: null,
      }),
      null,
    );
  });
});
