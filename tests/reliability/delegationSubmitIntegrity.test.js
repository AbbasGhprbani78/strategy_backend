const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTwoCompanyScenario,
  QA_PREFIX,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const { submitMyCollaborationResponseService } = require("../../src/services/formCollaborationService");
const { seedDelegationSubmitFixture } = require("./helpers/reliabilityFixtures");

describe("delegation submit integrity (real DB + HTTP)", { concurrency: false }, () => {
  let scenario;
  let qa;

  before(async () => {
    qa = new QaOwnedResources();
    scenario = await createTwoCompanyScenario(qa);
  });

  after(async () => {
    await qa.cleanup();
  });

  it("sequential submit: second call returns 400 and leaves one SUBMITTED row", async () => {
    const deleg = await seedDelegationSubmitFixture(scenario, "seq-submit");
    const answers = { [deleg.questionId]: `${QA_PREFIX}once` };
    const path = `/api/project/${deleg.projectId}/form-collaboration/responses/me`;
    const token = scenario.memberA2.accessToken;

    const first = await withAuthCookie(
      agent().put(path).send({ answers, submit: true }),
      token,
    );
    assert.equal(first.status, 200);

    const second = await withAuthCookie(
      agent().put(path).send({ answers, submit: true }),
      token,
    );
    assert.equal(second.status, 400);

    const rows = await prisma.formCollaborationResponse.findMany({
      where: {
        collaborationId: deleg.collaborationId,
        respondentId: deleg.assigneeId,
      },
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "SUBMITTED");
  });

  it("assignee from another company cannot submit (403)", async () => {
    const deleg = await seedDelegationSubmitFixture(scenario, "idor-deleg");
    const answers = { [deleg.questionId]: `${QA_PREFIX}blocked` };
    const path = `/api/project/${deleg.projectId}/form-collaboration/responses/me`;
    const token = scenario.memberB.accessToken;

    const res = await withAuthCookie(
      agent().put(path).send({ answers, submit: true }),
      token,
    );
    assert.equal(res.status, 403);

    const rows = await prisma.formCollaborationResponse.findMany({
      where: { collaborationId: deleg.collaborationId },
    });
    assert.equal(rows.length, 0);
  });

  it("service-level idempotent read after successful submit returns same SUBMITTED row", async () => {
    const deleg = await seedDelegationSubmitFixture(scenario, "idem-svc");
    const answers = { [deleg.questionId]: `${QA_PREFIX}idem` };

    const first = await submitMyCollaborationResponseService(
      deleg.projectId,
      deleg.assigneeId,
      answers,
      { submit: true },
    );
    assert.equal(first.response.status, "SUBMITTED");

    await assert.rejects(
      () =>
        submitMyCollaborationResponseService(
          deleg.projectId,
          deleg.assigneeId,
          answers,
          { submit: true },
        ),
      (err) => {
        assert.equal(err.statusCode, 400);
        return true;
      },
    );
  });
});
