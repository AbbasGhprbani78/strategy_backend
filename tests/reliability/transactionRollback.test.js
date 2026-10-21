const { describe, it, before, after, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const {
  createTwoCompanyScenario,
  QA_PREFIX,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const { createAnalysisProjectService } = require("../../src/services/projectService");
const { submitMyCollaborationResponseService } = require("../../src/services/formCollaborationService");
const { deleteProjectService } = require("../../src/services/projectService");
const {
  seedDelegationSubmitFixture,
  seedProjectCreateFixture,
} = require("./helpers/reliabilityFixtures");

describe("transaction rollback and partial-write detection", { concurrency: false }, () => {
  let scenario;
  let qa;

  before(async () => {
    qa = new QaOwnedResources();
    scenario = await createTwoCompanyScenario(qa);
  });

  after(async () => {
    await qa.cleanup();
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it("project create: failure during prisma.project.create leaves no project row", async () => {
    const fixture = await seedProjectCreateFixture({
      company: scenario.companyA,
      memberUser: scenario.memberA,
      label: "tx-create",
    });

    const originalCreate = prisma.project.create;
    prisma.project.create = async () => {
      throw new Error("simulated mid-create DB failure");
    };

    const user = {
      id: scenario.memberA.user.id,
      role: "MEMBER",
      companyId: scenario.companyA.id,
    };

    await assert.rejects(
      () =>
        createAnalysisProjectService(user, {
          formId: fixture.formId,
          goalIds: fixture.goalIds,
          projectTitle: `${QA_PREFIX}tx_fail`,
        }),
      /simulated mid-create/,
    );

    prisma.project.create = originalCreate;

    const orphan = await prisma.project.findFirst({
      where: { title: `${QA_PREFIX}tx_fail` },
    });
    assert.equal(orphan, null);
  });

  it("delegation submit: failure after response upsert rolls back response row (real $transaction)", async () => {
    const deleg = await seedDelegationSubmitFixture(scenario, "tx-deleg");
    const answers = { [deleg.questionId]: `${QA_PREFIX}partial` };

    const delegationBefore = await prisma.formCollaborationDelegation.findFirst({
      where: {
        collaborationId: deleg.collaborationId,
        assigneeId: deleg.assigneeId,
      },
    });
    assert.equal(delegationBefore.status, "PENDING");
    assert.equal(delegationBefore.linkedResponseId, null);

    process.env.NODE_ENV = "test";
    process.env.ALLOW_FORM_COLLAB_TEST_INJECTION = "1";
    process.env.FORM_COLLAB_TEST_FAIL = "delegation_update";
    try {
      await assert.rejects(
        () =>
          submitMyCollaborationResponseService(
            deleg.projectId,
            deleg.assigneeId,
            answers,
            { submit: true },
          ),
        /FORM_COLLAB_TEST_FAIL:delegation_update/,
      );
    } finally {
      delete process.env.FORM_COLLAB_TEST_FAIL;
      delete process.env.ALLOW_FORM_COLLAB_TEST_INJECTION;
    }

    const responses = await prisma.formCollaborationResponse.findMany({
      where: { collaborationId: deleg.collaborationId },
    });
    const delegationAfter = await prisma.formCollaborationDelegation.findFirst({
      where: {
        collaborationId: deleg.collaborationId,
        assigneeId: deleg.assigneeId,
      },
    });

    assert.equal(responses.length, 0);
    assert.equal(delegationAfter.status, "PENDING");
    assert.equal(delegationAfter.linkedResponseId, null);
  });

  it("project delete: single delete call removes project (cascade via DB, no partial delete API)", async () => {
    const fixture = await seedProjectCreateFixture({
      company: scenario.companyA,
      memberUser: scenario.memberA,
      label: "tx-del",
    });

    const project = await prisma.project.create({
      data: {
        title: `${QA_PREFIX}tx_delete`,
        creatorId: scenario.memberA.user.id,
        companyId: scenario.companyA.id,
        mode: "SINGLE",
        status: "WAITING_FOR_FORM",
        formId: fixture.formId,
        goals: {
          create: [{ goal: { connect: { id: fixture.goalIds[0] } } }],
        },
      },
    });

    const user = {
      id: scenario.memberA.user.id,
      role: "MEMBER",
      companyId: scenario.companyA.id,
    };

    await deleteProjectService(project.id, user);

    const gone = await prisma.project.findUnique({ where: { id: project.id } });
    assert.equal(gone, null);

    const goalsLeft = await prisma.projectGoal.findMany({
      where: { projectId: project.id },
    });
    assert.equal(goalsLeft.length, 0);
  });
});
