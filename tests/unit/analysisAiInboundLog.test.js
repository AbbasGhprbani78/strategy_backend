const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  summarizeAnalysisAiInbound,
  resolveConversationStepLabel,
  shouldLogAnalysisAiInboundRaw,
  serializeAnalysisAiRawBody,
  logAnalysisAiInboundRaw,
} = require("../../src/utils/analysisAiInboundLog");

describe("analysisAiInboundLog", () => {
  it("labels initial vs final conversation steps", () => {
    assert.equal(
      resolveConversationStepLabel("INITIAL_ANALYSIS_GENERATED"),
      "initial_issue_assumptions",
    );
    assert.equal(
      resolveConversationStepLabel("FINAL_ANALYSIS_APPROVED"),
      "final_insight_and_analysis",
    );
  });

  it("summarizes final_output and insight_summary from AI response", () => {
    const summary = summarizeAnalysisAiInbound(
      {
        final_output: { issues: ["a"], assumptions: ["b"] },
        insight_summary: "Insight text",
        output_confidence_rate: 77,
      },
      { transitionReason: "FINAL_ANALYSIS_APPROVED", projectId: "p1" },
    );

    assert.equal(summary.conversationStep, "final_insight_and_analysis");
    assert.ok(summary.final_output.chars > 0);
    assert.match(summary.final_output.preview, /assumptions/);
    assert.equal(summary.insight_summary.chars, "Insight text".length);
    assert.equal(summary.output_confidence_rate, 77);
  });

  it("scopes raw inbound logging to final analyze and extractor", () => {
    assert.equal(
      shouldLogAnalysisAiInboundRaw({
        transitionReason: "FINAL_ANALYSIS_APPROVED",
      }),
      true,
    );
    assert.equal(
      shouldLogAnalysisAiInboundRaw({
        transitionReason: "INITIAL_ANALYSIS_GENERATED",
      }),
      false,
    );
    assert.equal(
      shouldLogAnalysisAiInboundRaw({ endpoint: "extractor" }),
      true,
    );
  });

  it("serializes raw inbound body without truncation", () => {
    const body = { final: "x".repeat(2000), insight_summary: "ok" };
    const raw = serializeAnalysisAiRawBody(body);
    assert.equal(raw.length, JSON.stringify(body).length);
    assert.ok(raw.includes("x".repeat(100)));
  });

  it("logAnalysisAiInboundRaw emits full body when ANALYSIS_AI_LOG_RAW=true", () => {
    const prev = process.env.ANALYSIS_AI_LOG_RAW;
    process.env.ANALYSIS_AI_LOG_RAW = "true";
    const lines = [];
    const orig = console.info;
    console.info = (...args) => lines.push(args);

    try {
      logAnalysisAiInboundRaw(
        { final_output: { a: 1 } },
        { transitionReason: "FINAL_ANALYSIS_APPROVED", projectId: "p1" },
      );
      assert.equal(lines.length, 1);
      assert.equal(lines[0][0], "[analysis AI] inbound response raw");
      assert.equal(lines[0][1].rawBody, JSON.stringify({ final_output: { a: 1 } }));
      assert.equal(lines[0][1].conversationStep, "final_insight_and_analysis");
    } finally {
      console.info = orig;
      if (prev === undefined) delete process.env.ANALYSIS_AI_LOG_RAW;
      else process.env.ANALYSIS_AI_LOG_RAW = prev;
    }
  });

  it("summarizes top-level final when final_output is absent", () => {
    const summary = summarizeAnalysisAiInbound(
      {
        final: "1. Executive Summary\n\nBody text",
        insight_summary: "Insight",
      },
      { transitionReason: "FINAL_ANALYSIS_APPROVED" },
    );

    assert.equal(summary.final_output, undefined);
    assert.ok(summary.final.chars > 0);
    assert.match(summary.final.preview, /Executive Summary/);
  });
});
