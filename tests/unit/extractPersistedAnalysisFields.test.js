const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  extractPersistedAnalysisFields,
} = require("../../src/services/analysisFormService");

describe("extractPersistedAnalysisFields", () => {
  it("prefers final_output then final for finalAnalysis", () => {
    const fromFinal = extractPersistedAnalysisFields({
      final: "Final report text",
      insight_summary: "Insight",
      output_confidence_rate: 80,
    });
    assert.equal(fromFinal.finalAnalysis, "Final report text");
    assert.equal(fromFinal.summaryAnalysis, "Insight");
    assert.equal(fromFinal.riskPercentage, 80);

    const fromFinalOutput = extractPersistedAnalysisFields({
      final_output: "from final_output",
      final: "ignored when final_output present",
    });
    assert.equal(fromFinalOutput.finalAnalysis, "from final_output");
  });
});
