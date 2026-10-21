/**
 * Deterministic AI responses for local / CI pipeline verification (no staging HTTP).
 */

const mockAnalyzeResponse = (mode = "SINGLE") => ({
  final_output: {
    mock: true,
    mode,
    message: "Mock analysis output for pipeline verification",
  },
  insight_summary: "Mock insight summary for pipeline verification",
  output_confidence_rate: 85,
});

const mockExtractorResponse = () => ({
  mock: true,
  status: "ok",
  final_output: {
    message: "Mock structured final output from extractor",
  },
  insight_summary: "Mock extractor insight summary",
  output_confidence_rate: 88,
  risk_analysis: "Mock risk analysis from extractor",
  key_strategic_insights: "Mock key strategic insights from extractor",
});

module.exports = {
  mockAnalyzeResponse,
  mockExtractorResponse,
};
