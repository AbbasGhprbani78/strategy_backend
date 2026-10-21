const { describe, it, mock, afterEach, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

describe("handleFinalOutputExtractorService persistence", () => {
  const prevMock = process.env.ANALYSIS_AI_MOCK;

  beforeEach(() => {
    process.env.ANALYSIS_AI_MOCK = "true";
  });

  afterEach(() => {
    mock.restoreAll();
    if (prevMock === undefined) {
      delete process.env.ANALYSIS_AI_MOCK;
    } else {
      process.env.ANALYSIS_AI_MOCK = prevMock;
    }
  });

  it("updates only extractorAiOutput; finalAnalysis and related fields unchanged in DB update", async () => {
    const prismaPath = require.resolve("../../src/prismaClient");
    const servicePath = require.resolve("../../src/services/analysisFormService");
    delete require.cache[servicePath];
    delete require.cache[prismaPath];

    const originalFinal = "original-final-analysis-text";
    const originalSummary = "original-summary";
    const originalRisk = 42;

    let updateData = null;

    const prisma = require("../../src/prismaClient");
    const originalFindFirst = prisma.project.findFirst;
    const originalUpdate = prisma.project.update;

    prisma.project.findFirst = async () => ({
      id: "p1",
      companyId: "c1",
      mode: "SINGLE",
      directFinalAnalysis: false,
      finalAnalysis: originalFinal,
      summaryAnalysis: originalSummary,
      riskPercentage: originalRisk,
      formId: "f1",
      multiAnalysisFormId: null,
      form: { title: "Form A" },
      multiAnalysisForm: null,
    });

    prisma.project.update = async ({ data }) => {
      updateData = data;
      return { id: "p1" };
    };

    mock.method(
      require("../../src/services/companyAnalysisTierService"),
      "assertFormInEnabledTier",
      async () => {},
    );
    mock.method(
      require("../../src/utils/projectWorkflowAuthorization"),
      "assertProjectWorkflowAccess",
      async () => {},
    );
    mock.method(
      require("../../src/utils/analysisFailure"),
      "clearProjectAnalysisRetryContext",
      async () => {},
    );

    const { handleFinalOutputExtractorService } = require("../../src/services/analysisFormService");

    await handleFinalOutputExtractorService("p1", {
      id: "u1",
      role: "MEMBER",
      companyId: "c1",
    });

    prisma.project.findFirst = originalFindFirst;
    prisma.project.update = originalUpdate;

    assert.ok(updateData);
    assert.deepEqual(Object.keys(updateData), ["extractorAiOutput"]);
    assert.ok(updateData.extractorAiOutput.includes("final_output"));
    assert.notEqual(updateData.finalAnalysis, originalFinal);
    assert.equal(updateData.finalAnalysis, undefined);
    assert.equal(updateData.summaryAnalysis, undefined);
    assert.equal(updateData.riskPercentage, undefined);
  });
});
