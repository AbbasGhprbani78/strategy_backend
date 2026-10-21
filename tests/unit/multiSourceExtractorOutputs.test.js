const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  buildSelectedSourceProjectExtractorOutputs,
  buildInitialMultiAnalysisPrompt,
  MULTI_SOURCE_EXTRACTOR_OUTPUTS_KEY,
} = require("../../src/utils/index");

describe("multi source extractor outputs", () => {
  it("buildSelectedSourceProjectExtractorOutputs uses extractorAiOutput only", () => {
    const items = buildSelectedSourceProjectExtractorOutputs([
      {
        form: { title: "Source A" },
        sourceProject: {
          summaryAnalysis: "ignored",
          extractorAiOutput: '{"mock":true}',
        },
      },
      {
        form: { title: "No extractor" },
        sourceProject: { summaryAnalysis: "only summary" },
      },
    ]);

    assert.equal(items.length, 1);
    assert.equal(items[0].title, "Source A");
    assert.equal(items[0].extractorAiOutput, '{"mock":true}');
    assert.equal(items[0].summary, undefined);
  });

  it("MULTI prompt uses Source extractor outputs key instead of Summaries", () => {
    const prompt = JSON.parse(
      buildInitialMultiAnalysisPrompt({
        promptSegments: [{ content: "step1" }],
        title: "Multi title",
        selectedGoals: [],
        companyProfileData: { companyProfile: {}, companyAdminData: null },
        sourceProjectExtractorOutputs: [
          { title: "S1", extractorAiOutput: "{}" },
        ],
        domain: "",
        temperature: 0.7,
      }),
    );

    assert.equal(MULTI_SOURCE_EXTRACTOR_OUTPUTS_KEY, "Source extractor outputs");
    assert.ok(Array.isArray(prompt["Source extractor outputs"]));
    assert.equal(prompt["Source extractor outputs"].length, 1);
    assert.equal(prompt.Summaries, undefined);
  });
});
