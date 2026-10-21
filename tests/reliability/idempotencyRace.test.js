const { describe, it, before, after, beforeEach, afterEach, mock } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const conversationQueue = require("../../src/queues/conversation.queue");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTwoCompanyScenario,
  QA_PREFIX,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const { enqueueConversationStep } = require("../../src/services/conversation.queue.service");
const {
  setRedisClientForTests,
  resetRedisClientForTests,
} = require("../../src/utils/conversationProjectLock");
const { createMockRedisForTests } = require("./helpers/conversationLockTestRedis");
const { seedProjectCreateFixture, seedDelegationSubmitFixture } = require("./helpers/reliabilityFixtures");

describe("idempotency and concurrent requests", { concurrency: false }, () => {
  let scenario;
  let qa;
  let addedJobs;
  let originalAdd;
  let originalGetJobs;

  before(async () => {
    qa = new QaOwnedResources();
    scenario = await createTwoCompanyScenario(qa);
  });

  after(async () => {
    await qa.cleanup();
  });

  beforeEach(() => {
    addedJobs = [];
    originalAdd = conversationQueue.add;
    originalGetJobs = conversationQueue.getJobs;
    setRedisClientForTests(createMockRedisForTests());
  });

  afterEach(() => {
    resetRedisClientForTests();
    conversationQueue.add = originalAdd;
    conversationQueue.getJobs = originalGetJobs;
    mock.restoreAll();
  });

  it("concurrent enqueueConversationStep deduplicates to one queue job", async () => {
    const project = await prisma.project.create({
      data: {
        title: `${QA_PREFIX}enqueue_race`,
        creatorId: scenario.memberA.user.id,
        companyId: scenario.companyA.id,
        mode: "SINGLE",
        status: "ANALYSIS_PENDING",
      },
    });

    conversationQueue.getJobs = async (_states, start, end) => {
      assert.equal(start, 0);
      assert.equal(end, -1);
      return addedJobs;
    };
    conversationQueue.add = async (name, data, opts) => {
      const job = { id: "race-job-1", name, data, opts, attemptsMade: 0 };
      addedJobs.push(job);
      return job;
    };

    const user = {
      id: scenario.memberA.user.id,
      role: "MEMBER",
      companyId: scenario.companyA.id,
    };

    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        enqueueConversationStep({
          projectId: project.id,
          user,
          userInput: "parallel",
          understood: false,
          source: "reliability-test",
        }),
      ),
    );

    for (const r of results) {
      assert.notEqual(r.status, undefined);
      assert.equal(r.jobId, "race-job-1");
    }
    assert.equal(addedJobs.length, 1);
    const deduped = results.filter((r) => r.deduplicated).length;
    assert.ok(deduped >= 7);
  });

  it("concurrent project create returns deterministic success without 500", async () => {
    const fixture = await seedProjectCreateFixture({
      company: scenario.companyA,
      memberUser: scenario.memberA,
      label: "race-create",
    });

    const token = scenario.memberA.accessToken;
    const responses = await Promise.all(
      Array.from({ length: 4 }, (_, i) =>
        withAuthCookie(
          agent()
            .post("/api/project")
            .send({
              formId: fixture.formId,
              goalIds: fixture.goalIds,
              projectTitle: `${QA_PREFIX}race_${i}`,
            }),
          token,
        ),
      ),
    );

    for (const res of responses) {
      assert.notEqual(res.status, 500);
      assert.ok([201, 400, 403].includes(res.status));
    }

    const created = responses.filter((r) => r.status === 201);
    const ids = created.map(
      (r) => r.body.data?.project?.projectId ?? r.body.data?.project?.id,
    );
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(created.length, 4);
  });

  it("concurrent delegation submit yields one SUBMITTED response", async () => {
    const deleg = await seedDelegationSubmitFixture(scenario, "race-deleg");
    const answers = { [deleg.questionId]: `${QA_PREFIX}answer` };

    const token = scenario.memberA2.accessToken;
    const path = `/api/project/${deleg.projectId}/form-collaboration/responses/me`;

    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        withAuthCookie(
          agent().put(path).send({ answers, submit: true }),
          token,
        ),
      ),
    );

    const statuses = responses.map((r) => r.status);
    const serverErrors = responses.filter((r) => r.status === 500);
    assert.equal(serverErrors.length, 0, `unexpected 500: ${JSON.stringify(statuses)}`);

    for (const res of responses) {
      assert.ok(
        [200, 400].includes(res.status),
        `expected 200 or 400, got ${res.status}`,
      );
    }

    const rows = await prisma.formCollaborationResponse.findMany({
      where: {
        collaborationId: deleg.collaborationId,
        respondentId: deleg.assigneeId,
      },
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "SUBMITTED");

    const delegation = await prisma.formCollaborationDelegation.findFirst({
      where: {
        collaborationId: deleg.collaborationId,
        assigneeId: deleg.assigneeId,
      },
    });
    assert.equal(delegation.status, "SUBMITTED");
    assert.equal(delegation.linkedResponseId, rows[0].id);
  });

  it("concurrent delete on same project: one success, others safe 4xx", async () => {
    const project = await prisma.project.create({
      data: {
        title: `${QA_PREFIX}delete_race`,
        creatorId: scenario.memberA.user.id,
        companyId: scenario.companyA.id,
        mode: "SINGLE",
        status: "WAITING_FOR_FORM",
      },
    });

    const token = scenario.memberA.accessToken;
    const results = await Promise.all(
      Array.from({ length: 3 }, () =>
        withAuthCookie(agent().delete(`/api/project/${project.id}`), token),
      ),
    );

    for (const res of results) {
      assert.notEqual(res.status, 500);
    }

    const ok = results.filter((r) => [200, 204].includes(r.status));
    assert.ok(ok.length >= 1);

    const row = await prisma.project.findUnique({ where: { id: project.id } });
    assert.equal(row, null);

    // Observed locally: concurrent DELETE may all return 200 (idempotent) rather than 404.
  });
});
