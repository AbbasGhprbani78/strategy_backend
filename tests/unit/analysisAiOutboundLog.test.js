const { describe, it, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const {
  summarizeAnalysisAiOutbound,
  logAnalysisAiOutbound,
} = require("../../src/utils/analysisAiOutboundLog");

describe("analysisAiOutboundLog", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it("logAnalysisAiOutbound logs full request URL", () => {
    const logs = [];
    mock.method(console, "log", (...args) => {
      logs.push(args);
    });

    logAnalysisAiOutbound({
      url: "https://example.com/ai/analyze",
      endpoint: "analyze",
      projectId: "proj-1",
      callKind: "analyze_initial",
    });

    assert.equal(logs.length, 1);
    assert.equal(logs[0][0], "[AnalysisAI] outbound request");
    assert.equal(logs[0][1].url, "https://example.com/ai/analyze");
    assert.equal(logs[0][1].endpoint, "analyze");
    assert.equal(logs[0][1].projectId, "proj-1");
  });

  it("summarizes final prompt after review with recipes and initialAnalysis preview", () => {
    const payload = {
      "Analysis title": "Test form",
      temperature: 0.7,
      Recipes: [{ step2: "مسئله و سناریو", step3: "فرضیات تحلیل" }],
      initialAnalysis: '{"issues":["a"],"assumptions":["b"]}',
      "Form responses": { q1: "answer" },
    };

    const summary = summarizeAnalysisAiOutbound(payload, {
      transitionReason: "FINAL_ANALYSIS_APPROVED",
      afterInitialReviewApproved: true,
    });

    assert.equal(summary.transitionReason, "FINAL_ANALYSIS_APPROVED");
    assert.equal(summary.recipes.stepCount, 2);
    assert.equal(summary.recipes.steps[0].stepKey, "step2");
    assert.match(summary.recipes.steps[0].preview, /مسئله/);
    assert.equal(summary.initialAnalysis.chars, payload.initialAnalysis.length);
    assert.equal(summary.formResponsesFieldCount, 1);
  });

  it("handles string JSON payloads", () => {
    const summary = summarizeAnalysisAiOutbound(
      JSON.stringify({ "Analysis title": "X", Recipes: [{ step1: "only" }] }),
      { callKind: "analyze_initial" },
    );

    assert.equal(summary.analysisTitle, "X");
    assert.equal(summary.recipes.stepCount, 1);
  });
});
