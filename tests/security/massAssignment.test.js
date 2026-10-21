const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const chatQueue = require("../../src/queues/chat.queue");
const { agent, withAuthCookie } = require("../helpers/testApp");
const { QaOwnedResources, QA_PREFIX } = require("../helpers/testFixtures");
const {
  createTier4UnlockedWithActiveBscPlan,
} = require("../helpers/tier4Scenario");
const {
  MASS_ASSIGNMENT_EXTRAS,
  assertNoServerCrash,
} = require("./helpers/securityTestHelpers");

describe("mass assignment on create/update", { concurrency: false }, () => {
  let qa;

  let scenario;
  let formGoalId;
  let originalQueueAdd;
  let originalQueueGetJobs;

  before(async () => {
    qa = new QaOwnedResources();
        scenario = await createTier4UnlockedWithActiveBscPlan("mass-assign", qa);
    const goal = await prisma.formGoal.create({
      data: {
        formId: scenario.analysisForm.id,
        title: `${QA_PREFIX}mass_goal`,
      },
    });
    formGoalId = goal.id;
  });

  after(async () => {
    await prisma.formGoal.deleteMany({
      where: { title: { startsWith: QA_PREFIX } },
    }).catch(() => {});
    await qa.cleanup();
  });

  beforeEach(() => {
    originalQueueAdd = chatQueue.add;
    originalQueueGetJobs = chatQueue.getJobs;
  });

  afterEach(() => {
    chatQueue.add = originalQueueAdd;
    chatQueue.getJobs = originalQueueGetJobs;
  });

  it("POST /api/project ignores privileged fields on create", async () => {
    const beforeCompanyId = scenario.company.id;

    const res = await withAuthCookie(
      agent()
        .post("/api/project")
        .send({
          formId: scenario.analysisForm.id,
          goalIds: [formGoalId],
          projectTitle: `${QA_PREFIX}mass_project`,
          ...MASS_ASSIGNMENT_EXTRAS,
          creatorId: MASS_ASSIGNMENT_EXTRAS.userId,
        }),
      scenario.member.accessToken,
    );

    assertNoServerCrash(res);
    if (res.status === 201) {
      const projectId =
        res.body.data?.project?.projectId ??
        res.body.data?.project?.id ??
        res.body.data?.projectId;
      assert.ok(projectId);
      const row = await prisma.project.findUnique({ where: { id: projectId } });
      assert.equal(row.companyId, beforeCompanyId);
      assert.equal(row.creatorId, scenario.member.user.id);
      assert.notEqual(row.creatorId, MASS_ASSIGNMENT_EXTRAS.userId);
      assert.notEqual(row.status, "FINAL_ANALYSIS");
      await prisma.project.delete({ where: { id: projectId } });
    } else {
      assert.ok([400, 403].includes(res.status));
    }
  });

  it("POST /api/profile/user-info ignores role and companyId", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/profile/user-info")
        .send({
          firstName: "QA",
          lastName: "Mass",
          nationalCode: "1234567890",
          jobTitle: "Engineer",
          organizationalLevel: "L1",
          lastJobTitle: "Dev",
          ...MASS_ASSIGNMENT_EXTRAS,
        }),
      scenario.member.accessToken,
    );

    assertNoServerCrash(res);
    assert.ok([201, 400].includes(res.status));
    const user = await prisma.user.findUnique({
      where: { id: scenario.member.user.id },
    });
    assert.equal(user.role, "MEMBER");
    assert.equal(user.companyId, scenario.company.id);
  });

  it("POST /api/companyuser ignores role escalation on member create", async () => {
    const username = `${QA_PREFIX}mass_child_${Date.now()}`;
    const res = await withAuthCookie(
      agent()
        .post("/api/companyuser")
        .send({
          username,
          password: "QaTestPass123!",
          ...MASS_ASSIGNMENT_EXTRAS,
        }),
      scenario.companyUser.accessToken,
    );

    assertNoServerCrash(res);
    if (res.status === 201) {
      const created = await prisma.user.findUnique({ where: { username } });
      assert.equal(created.role, "MEMBER");
      assert.equal(created.companyId, scenario.company.id);
      await prisma.user.delete({ where: { id: created.id } });
    } else {
      assert.equal(res.status, 400);
    }
  });

  it("PATCH strategy monitoring planning ignores mass-assignment fields", async () => {
    const token = scenario.companyUser.accessToken;
    await withAuthCookie(
      agent().post("/api/strategy/measures/0/monitoring?framework=BSC"),
      token,
    );

    const res = await withAuthCookie(
      agent()
        .patch("/api/strategy/measures/0/monitoring/planning?framework=BSC")
        .send({
          ownerName: "__qa_test__ owner",
          finalTarget: 50,
          periods: [{ periodIndex: 0, targetValue: 10 }],
          ...MASS_ASSIGNMENT_EXTRAS,
          strategyPlanId: "00000000-0000-4000-8000-000000000088",
        }),
      token,
    );

    assertNoServerCrash(res);
    assert.ok([200, 400].includes(res.status));
    const plan = await prisma.strategyPlan.findUnique({
      where: { id: scenario.plan.id },
    });
    assert.equal(plan.companyId, scenario.company.id);
    assert.notEqual(plan.state, "FAILED");
  });

  it("POST /api/chat enqueue uses auth context not body companyId (mock queue)", async () => {
    const jobs = [];
    chatQueue.getJobs = async () => jobs;
    chatQueue.add = async (name, data, opts) => {
      jobs.push({ name, data, opts });
      return { id: "mass-chat-job", name, data, opts };
    };

    const res = await withAuthCookie(
      agent()
        .post("/api/chat")
        .send({
          userGoal: "hello",
          companyId: MASS_ASSIGNMENT_EXTRAS.companyId,
          userId: MASS_ASSIGNMENT_EXTRAS.userId,
          role: "SUPER_ADMIN",
        }),
      scenario.member.accessToken,
    );

    assert.equal(res.status, 202);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].data.companyId, scenario.company.id);
    assert.equal(jobs[0].data.conversationId, scenario.company.id);
  });
});
