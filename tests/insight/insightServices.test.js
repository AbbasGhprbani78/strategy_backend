const { describe, it, mock, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const prisma = require("../../src/prismaClient");
const {
  getCompanyInsightService,
  syncCompanyInsightService,
} = require("../../src/services/insightService");
const { syncIndustryInsightService } = require("../../src/services/IndustryInsightService");
const {
  createTestCompany,
  createTestUser,
  QaOwnedResources,
  QA_PREFIX,
} = require("../helpers/testFixtures");

describe("insight services with mocked axios", { concurrency: false }, () => {
  let qa;

  beforeEach(() => {
    qa = new QaOwnedResources();
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it("getCompanyInsightService returns cached insight without calling axios", async () => {
    const company = await createTestCompany("insight-cache", qa);
    const user = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "insight_user",
    
      qa,
    });

    await prisma.companyInsight.create({
      data: {
        companyId: company.id,
        insightText: `${QA_PREFIX} cached insight`,
        suggestedAnalyses: [],
      },
    });

    const result = await getCompanyInsightService(company.id, user.user.id);
    assert.equal(result.insightText, `${QA_PREFIX} cached insight`);

    await prisma.companyInsight.deleteMany({ where: { companyId: company.id } });
    await qa.cleanup();
  });

  it("getCompanyInsightService maps upstream 5xx when sync required", async () => {
    const company = await createTestCompany("insight-5xx", qa);
    const user = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "insight_5xx_user",
    
      qa,
    });

    mock.method(axios, "post", async () => {
      const err = new Error("upstream");
      err.response = { status: 503, data: { message: "down" } };
      throw err;
    });

    await assert.rejects(
      () => getCompanyInsightService(company.id, user.user.id),
      (err) => err.statusCode === 503,
    );

    await qa.cleanup();
  });

  it("syncCompanyInsightService omits Company.name from AI payload", async () => {
    const company = await createTestCompany("insight-payload", qa);
    await prisma.company.update({
      where: { id: company.id },
      data: { name: `${QA_PREFIX} internal-name` },
    });
    await prisma.companyBasicInfo.create({
      data: {
        companyId: company.id,
        brandTitle: `${QA_PREFIX} brand-title`,
        region: "IRAN",
      },
    });
    const user = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "insight_payload_user",
      qa,
    });

    let capturedPayload;
    mock.method(axios, "post", async (_url, payload) => {
      capturedPayload = payload;
      return {
        data: {
          executiveInsight: "ok",
          recommendedAnalyses: [],
        },
      };
    });

    await syncCompanyInsightService(company.id, user.user.id);

    assert.ok(capturedPayload?.company);
    assert.equal(capturedPayload.company.name, undefined);
    assert.equal(
      capturedPayload.company.basicInfo?.brandTitle,
      `${QA_PREFIX} brand-title`,
    );

    await prisma.companyInsight.deleteMany({ where: { companyId: company.id } });
    await prisma.companyBasicInfo.deleteMany({ where: { companyId: company.id } });
    await qa.cleanup();
  });

  it("syncIndustryInsightService uses brandTitle for companyName in AI payload", async () => {
    const company = await createTestCompany("industry-payload", qa);
    await prisma.company.update({
      where: { id: company.id },
      data: {
        name: `${QA_PREFIX} internal-name`,
        industry: `${QA_PREFIX}Industry`,
      },
    });
    await prisma.companyBasicInfo.create({
      data: {
        companyId: company.id,
        brandTitle: `${QA_PREFIX} brand-title`,
        region: "IRAN",
      },
    });

    let capturedPayload;
    mock.method(axios, "post", async (_url, payload) => {
      capturedPayload = payload;
      return { data: { insight: "ok" } };
    });

    await syncIndustryInsightService(company.id);

    assert.equal(
      capturedPayload?.company_profile?.basicInfo?.companyName,
      `${QA_PREFIX} brand-title`,
    );
    assert.notEqual(
      capturedPayload?.company_profile?.basicInfo?.companyName,
      `${QA_PREFIX} internal-name`,
    );

    await prisma.industryInsight.deleteMany({
      where: { industryName: `${QA_PREFIX}Industry` },
    });
    await prisma.companyBasicInfo.deleteMany({ where: { companyId: company.id } });
    await qa.cleanup();
  });

  it("syncIndustryInsightService returns null on timeout without throwing", async () => {
    const company = await createTestCompany("industry", qa);
    await prisma.company.update({
      where: { id: company.id },
      data: { industry: `${QA_PREFIX}Industry` },
    });
    await prisma.companyBasicInfo.create({
      data: {
        companyId: company.id,
        brandTitle: "Brand",
        region: "IRAN",
      },
    });

    mock.method(axios, "post", async () => {
      const err = new Error("timeout");
      err.code = "ECONNABORTED";
      throw err;
    });

    const result = await syncIndustryInsightService(company.id);
    assert.equal(result, null);

    await prisma.companyBasicInfo.deleteMany({ where: { companyId: company.id } });
    await qa.cleanup();
  });
});
