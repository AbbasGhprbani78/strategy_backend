const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTwoCompanyScenario,
  QaOwnedResources,
  QA_PREFIX,
} = require("../helpers/testFixtures");

describe("project comments API", { concurrency: false }, () => {
  let qa;

  let scenario;
  let projectA;

  before(async () => {
    qa = new QaOwnedResources();
    scenario = await createTwoCompanyScenario(qa);
    projectA = await prisma.project.create({
      data: {
        title: `${QA_PREFIX}comments_project`,
        creatorId: scenario.memberA.user.id,
        companyId: scenario.companyA.id,
      },
    });
  });

  after(async () => {
    await prisma.projectComment.deleteMany({
      where: { projectId: projectA.id },
    });
    await prisma.project.delete({ where: { id: projectA.id } });
    await qa.cleanup();
  });

  it("POST /api/comment/:projectId requires auth", async () => {
    const res = await agent()
      .post(`/api/comment/${projectA.id}`)
      .send({ content: "hello" });
    assert.equal(res.status, 401);
  });

  it("creates comment for project member", async () => {
    const res = await withAuthCookie(
      agent()
        .post(`/api/comment/${projectA.id}`)
        .send({ content: `${QA_PREFIX} comment text` }),
      scenario.memberA.accessToken,
    );
    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.id);
  });

  it("rejects empty content", async () => {
    const res = await withAuthCookie(
      agent().post(`/api/comment/${projectA.id}`).send({ content: "" }),
      scenario.memberA.accessToken,
    );
    assert.equal(res.status, 400);
  });

  it("cross-company member cannot comment on foreign project", async () => {
    const res = await withAuthCookie(
      agent()
        .post(`/api/comment/${projectA.id}`)
        .send({ content: "idor attempt" }),
      scenario.memberB.accessToken,
    );
    assert.equal(res.status, 403);
  });

  it("only project creator can delete comment", async () => {
    const comment = await prisma.projectComment.create({
      data: {
        projectId: projectA.id,
        userId: scenario.memberA.user.id,
        content: `${QA_PREFIX} to delete`,
      },
    });

    const forbidden = await withAuthCookie(
      agent().delete(`/api/comment/${comment.id}`),
      scenario.memberA2.accessToken,
    );
    assert.equal(forbidden.status, 403);

    const allowed = await withAuthCookie(
      agent().delete(`/api/comment/${comment.id}`),
      scenario.memberA.accessToken,
    );
    assert.equal(allowed.status, 200);
  });
});
