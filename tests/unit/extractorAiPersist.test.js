const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { buildExtractorPersistData } = require("../../src/utils/extractorAiPersist");

describe("extractorAiPersist", () => {
  it("persists only extractorAiOutput and does not map analysis fields", () => {
    const aiResponse = {
      final_output: { section: "must-not-touch-finalAnalysis" },
      insight_summary: "must-not-touch-summary",
      output_confidence_rate: 99,
      risk_analysis: "must-not-touch-risk",
    };

    const { data } = buildExtractorPersistData(aiResponse);

    assert.deepEqual(Object.keys(data), ["extractorAiOutput"]);
    assert.ok(data.extractorAiOutput.includes("final_output"));
    assert.equal(data.finalAnalysis, undefined);
    assert.equal(data.summaryAnalysis, undefined);
    assert.equal(data.riskPercentage, undefined);
    assert.equal(data.riskAnalysis, undefined);
    assert.equal(data.keyStrategicInsights, undefined);
  });
});
