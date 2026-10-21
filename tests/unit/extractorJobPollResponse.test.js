const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { buildAnalysisStatusPayload } = require("../../src/utils/analysisFailure");

describe("extractor flow API contracts", () => {
  it("analysis-status still returns pre-extractor finalAnalysis unchanged", () => {
    const project = {
      status: "FINAL_ANALYSIS",
      directFinalAnalysis: false,
      isShowText: false,
      initialAnalysis: "initial",
      finalAnalysis: "same-final-after-extractor",
      summaryAnalysis: "same-summary",
      riskPercentage: 55,
      riskAnalysis: "risk",
      keyStrategicInsights: "insights",
    };

    const payload = buildAnalysisStatusPayload(project);
    assert.equal(payload.finalAnalysis, "same-final-after-extractor");
    assert.equal(payload.summaryAnalysis, "same-summary");
    assert.equal(payload.riskPercentage, 55);
    assert.equal(payload.analysis, undefined);
    assert.equal(payload.extractorAiOutput, undefined);
  });
});
