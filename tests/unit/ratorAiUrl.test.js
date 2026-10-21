const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");

describe("ratorAiUrl", () => {
  const prevRator = process.env.RATORAI_AI_URL;
  const prevAnalysis = process.env.ANALYSIS_AI_URL;

  afterEach(() => {
    if (prevRator === undefined) delete process.env.RATORAI_AI_URL;
    else process.env.RATORAI_AI_URL = prevRator;
    if (prevAnalysis === undefined) delete process.env.ANALYSIS_AI_URL;
    else process.env.ANALYSIS_AI_URL = prevAnalysis;
    delete require.cache[require.resolve("../../src/config/ratorAiUrl")];
  });

  it("buildRatorAiUrl joins paths under RATORAI_AI_URL", () => {
    process.env.RATORAI_AI_URL = "https://example.com/ai/";
    delete require.cache[require.resolve("../../src/config/ratorAiUrl")];
    const { buildRatorAiUrl, getRatorAiBaseUrl } = require("../../src/config/ratorAiUrl");

    assert.equal(getRatorAiBaseUrl(), "https://example.com/ai");
    assert.equal(
      buildRatorAiUrl("/extractor"),
      "https://example.com/ai/extractor",
    );
    assert.equal(
      buildRatorAiUrl("chatbot/chatbot"),
      "https://example.com/ai/chatbot/chatbot",
    );
  });

  it("falls back to ANALYSIS_AI_URL then staging default", () => {
    delete process.env.RATORAI_AI_URL;
    process.env.ANALYSIS_AI_URL = "https://legacy.example/ai";
    delete require.cache[require.resolve("../../src/config/ratorAiUrl")];
    const { getRatorAiBaseUrl } = require("../../src/config/ratorAiUrl");
    assert.equal(getRatorAiBaseUrl(), "https://legacy.example/ai");

    delete process.env.ANALYSIS_AI_URL;
    delete require.cache[require.resolve("../../src/config/ratorAiUrl")];
    const { getRatorAiBaseUrl: getDefault } = require("../../src/config/ratorAiUrl");
    assert.equal(getDefault(), "https://staging.ratorai.com/ai");
  });
});
