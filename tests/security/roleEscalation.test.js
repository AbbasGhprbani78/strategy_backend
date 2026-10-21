const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTwoCompanyScenario,
  QaOwnedResources,
  QA_PREFIX,
} = require("../helpers/testFixtures");
const {
  createTier4UnlockedWithActiveBscPlan,
} = require("../helpers/tier4Scenario");
const { assertNoServerCrash } = require("./helpers/securityTestHelpers");

describe("role escalation — MEMBER vs COMPANY-only operations", { concurrency: false }, () => {
  let qa;

  let scenario;
  let tier;

  before(async () => {
    qa = new QaOwnedResources();
        scenario = await createTwoCompanyScenario(qa);
    tier = await createTier4UnlockedWithActiveBscPlan("role-esc", qa);
  });

  after(async () => {
    await qa.cleanup();
  });

  it("MEMBER cannot create company users", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser")
        .send({
          username: `${QA_PREFIX}esc_${Date.now()}`,
          password: "QaTestPass123!",
        }),
      scenario.memberA.accessToken,
    );
    assert.equal(res.status, 403);
  });

  it("MEMBER cannot lock project deletion (COMPANY-only)", async () => {
    const project = await prisma.project.create({
      data: {
        title: `${QA_PREFIX}esc_del`,
        creatorId: scenario.memberA.user.id,
        companyId: scenario.companyA.id,
        mode: "SINGLE",
        status: "WAITING_FOR_FORM",
      },
    });

    const res = await withAuthCookie(
      agent().post(`/api/project/${project.id}/deletion-lock`),
      scenario.memberA.accessToken,
    );
    assert.equal(res.status, 403);
  });

  it("MEMBER cannot list company members (COMPANY-only)", async () => {
    const res = await withAuthCookie(
      agent().get("/api/companyuser/members"),
      scenario.memberA.accessToken,
    );
    assert.equal(res.status, 403);
  });

  it("MEMBER cannot start strategy monitoring on active plan (STRATEGY_COMPANY_ONLY)", async () => {
    const res = await withAuthCookie(
      agent().post("/api/strategy/measures/0/monitoring?framework=BSC"),
      tier.member.accessToken,
    );
    assertNoServerCrash(res);
    assert.equal(res.status, 403);
    assert.equal(res.body.code, "STRATEGY_COMPANY_ONLY");
  });

  it("MEMBER change-credentials cannot target another user to escalate role", async () => {
    const res = await withAuthCookie(
      agent()
        .patch("/api/auth/change-credentials")
        .send({
          userId: scenario.companyUserA.user.id,
          username: `${QA_PREFIX}hijack_admin`,
          role: "COMPANY",
          newPassword: "NewPass123!",
          oldPassword: "wrong",
        }),
      scenario.memberA.accessToken,
    );
    assertNoServerCrash(res);
    assert.ok([400, 403, 404].includes(res.status));
    const owner = await prisma.user.findUnique({
      where: { id: scenario.companyUserA.user.id },
    });
    assert.equal(owner.role, "COMPANY");
  });
});
