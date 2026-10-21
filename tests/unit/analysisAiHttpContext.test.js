const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildAnalysisRequestId,
  buildAnalysisHttpHeaders,
  ANALYSIS_REQUEST_ID_HEADER,
} = require("../../src/utils/analysisAiHttpContext");

describe("analysisAiHttpContext", () => {
  it("builds stable request id including attempt and endpoint", () => {
    const id = buildAnalysisRequestId({
      projectId: "p-1",
      jobId: "281",
      attemptsMade: 2,
      endpoint: "analyze",
    });
    assert.equal(id, "p-1:281:2:analyze");
  });

  it("adds X-Analysis-Request-Id when context is provided", () => {
    const headers = buildAnalysisHttpHeaders({
      projectId: "p-1",
      jobId: "282",
      attemptsMade: 0,
      endpoint: "full_analyze",
    });
    assert.equal(headers["Content-Type"], "application/json");
    assert.equal(
      headers[ANALYSIS_REQUEST_ID_HEADER],
      "p-1:282:0:full_analyze",
    );
  });

  it("omits request id header without projectId", () => {
    const headers = buildAnalysisHttpHeaders(null);
    assert.equal(headers[ANALYSIS_REQUEST_ID_HEADER], undefined);
  });
});
