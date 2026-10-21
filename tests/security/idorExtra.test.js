const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const chatQueue = require("../../src/queues/chat.queue");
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

describe("IDOR — strategy monitoring, chat, follow-up, plan actions, plan access", {
  concurrency: false,
}, () => {
  let qa;
  let twoCo;
  let tierA;
  let tierB;
  let followUpA;
  let planA;
  let actionA;
  let originalGetJob;

  before(async () => {
    qa = new QaOwnedResources();
        twoCo = await createTwoCompanyScenario(qa);
    tierA = await createTier4UnlockedWithActiveBscPlan("idor-a", qa);
    tierB = await createTier4UnlockedWithActiveBscPlan("idor-b", qa);

    const followForm = await prisma.followUpForm.create({
      data: { title: `${QA_PREFIX}form`, isActive: true },
    });

    followUpA = await prisma.followUpRequest.create({
      data: {
        title: `${QA_PREFIX}follow_a`,
        projectId: tierA.project.id,
        userId: tierA.member.user.id,
        formId: followForm.id,
        responses: {},
        status: "PENDING",
      },
    });
    followUpA.formId = followForm.id;

    planA = await prisma.projectPlan.create({
      data: {
        projectId: tierA.project.id,
        status: "DRAFT",
        actions: {
          create: {
            title: `${QA_PREFIX}action_a`,
            order: 1,
          },
        },
      },
      include: { actions: true },
    });
    actionA = planA.actions[0];
  });

  after(async () => {
    await qa.cleanup();
  });

  beforeEach(() => {
    originalGetJob = chatQueue.getJob;
  });

  afterEach(() => {
    chatQueue.getJob = originalGetJob;
  });

  it("strategy monitoring: company B cannot read company A plan by id", async () => {
    const res = await withAuthCookie(
      agent().get(
        `/api/strategy/plans/${tierA.plan.id}/measures/0/monitoring`,
      ),
      tierB.companyUser.accessToken,
    );
    assert.ok([403, 404].includes(res.status));
  });

  it("chat: job status hidden for other company conversation", async () => {
    chatQueue.getJob = async () => ({
      id: "cross-co",
      data: { conversationId: tierA.company.id },
      getState: async () => "completed",
      returnvalue: {},
    });

    const res = await withAuthCookie(
      agent().get("/api/chat/jobs/cross-co"),
      tierB.member.accessToken,
    );
    assert.ok([403, 404].includes(res.status));
  });

  it("follow-up: member B cannot read company A follow-up detail", async () => {
    const res = await withAuthCookie(
      agent().get(`/api/follow-up/follow-ups/${followUpA.id}`),
      twoCo.memberB.accessToken,
    );
    assertNoServerCrash(res);
    assert.ok([403, 404].includes(res.status));
  });

  it("follow-up: member B cannot create follow-up on company A project", async () => {
    const res = await withAuthCookie(
      agent()
        .post(`/api/follow-up/${tierA.project.id}/follow-ups`)
        .send({
          formId: followUpA.formId,
          title: "evil",
          responses: {},
        }),
      twoCo.memberB.accessToken,
    );
    assertNoServerCrash(res);
    assert.ok([403, 404].includes(res.status));
  });

  it("project plan action: company B member cannot patch company A action", async () => {
    const res = await withAuthCookie(
      agent()
        .patch(`/api/project-plan-actions/${actionA.id}`)
        .send({ title: `${QA_PREFIX}hijack` }),
      tierB.member.accessToken,
    );
    assertNoServerCrash(res);
    assert.ok([403, 404].includes(res.status));

    const unchanged = await prisma.projectPlanAction.findUnique({
      where: { id: actionA.id },
    });
    assert.equal(unchanged.title, `${QA_PREFIX}action_a`);
  });

  it("project plan access: company B cannot grant collaborator on company A plan", async () => {
    const res = await withAuthCookie(
      agent()
        .post(`/api/project-plans/${planA.id}/collaborators`)
        .send({
          userId: twoCo.memberB.user.id,
          permission: "EDIT",
        }),
      tierB.companyUser.accessToken,
    );
    assertNoServerCrash(res);
    assert.ok([403, 404].includes(res.status));
  });

  it("project access: member A2 cannot grant access on project they do not own", async () => {
    const project = await prisma.project.create({
      data: {
        title: `${QA_PREFIX}idor_access`,
        creatorId: twoCo.companyUserA.user.id,
        companyId: twoCo.companyA.id,
        mode: "SINGLE",
        status: "WAITING_FOR_FORM",
      },
    });

    const res = await withAuthCookie(
      agent()
        .put(`/api/project/${project.id}/access`)
        .send({ colleagueIds: [twoCo.memberA2.user.id] }),
      twoCo.memberA.accessToken,
    );
    assertNoServerCrash(res);
    assert.ok([403, 404].includes(res.status));
  });
});
