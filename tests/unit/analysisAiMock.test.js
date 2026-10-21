const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");

describe("analysis AI mock pipeline", () => {
  const prevMock = process.env.ANALYSIS_AI_MOCK;
  const prevUrl = process.env.ANALYSIS_AI_URL;

  before(() => {
    process.env.ANALYSIS_AI_MOCK = "true";
    delete process.env.ANALYSIS_AI_URL;
  });

  after(() => {
    if (prevMock === undefined) {
      delete process.env.ANALYSIS_AI_MOCK;
    } else {
      process.env.ANALYSIS_AI_MOCK = prevMock;
    }
    if (prevUrl === undefined) {
      delete process.env.ANALYSIS_AI_URL;
    } else {
      process.env.ANALYSIS_AI_URL = prevUrl;
    }
  });

  it("sendPromptToAnalyze returns mock payload without HTTP", async () => {
    const { sendPromptToAnalyze } = require("../../src/services/analysisFormService");
    const data = await sendPromptToAnalyze({ any: "payload" }, "SINGLE");

    assert.equal(data.output_confidence_rate, 85);
    assert.ok(data.final_output);
    assert.ok(data.insight_summary);
  });

  it("sendPromptToExtractor returns mock payload without HTTP", async () => {
    const { sendPromptToExtractor } = require("../../src/services/analysisFormService");
    const data = await sendPromptToExtractor({ "Analysis Method Name": "X" });

    assert.equal(data.status, "ok");
    assert.equal(data.mock, true);
  });

  it("isAnalysisAiMockEnabled reflects env", () => {
    const { isAnalysisAiMockEnabled } = require("../../src/config/analysisAiConfig");
    assert.equal(isAnalysisAiMockEnabled(), true);
  });
});
