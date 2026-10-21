const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  isAnalysisDevDiagnosticsAllowed,
} = require("../../src/services/analysisPipelineDiagnosticsService");

describe("analysis pipeline diagnostics access", () => {
  it("allows diagnostics outside production", () => {
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      assert.equal(isAnalysisDevDiagnosticsAllowed(), true);
    } finally {
      process.env.NODE_ENV = prev;
    }
  });
});
