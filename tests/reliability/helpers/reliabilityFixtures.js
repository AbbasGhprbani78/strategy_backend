const prisma = require("../../../src/prismaClient");
const { QA_PREFIX } = require("../../helpers/testFixtures");
const { ensureCompanyTierConfigs } = require("../../../src/services/companyAnalysisTierService");

async function seedProjectCreateFixture({ company, memberUser, label = "rel" }) {
  const form = await prisma.analysisForm.create({
    data: { title: `${QA_PREFIX}${label}_form_${Date.now()}` },
  });

  const category = await prisma.formQuestionCategory.create({
    data: {
      title: `${QA_PREFIX}cat`,
      analysisFormId: form.id,
      order: 0,
    },
  });

  const question = await prisma.formQuestion.create({
    data: {
      categoryId: category.id,
      label: "Reliability Q1",
      type: "TEXT",
      required: true,
      order: 0,
    },
  });

  const goal = await prisma.formGoal.create({
    data: { formId: form.id, title: `${QA_PREFIX}goal` },
  });

  await ensureCompanyTierConfigs(company.id);
  const tier1 = await prisma.companyAnalysisTierConfig.findUnique({
    where: { companyId_tier: { companyId: company.id, tier: "TIER_1" } },
  });

  if (tier1) {
    await prisma.companyAnalysisTierItem.upsert({
      where: {
        companyId_analysisFormId: {
          companyId: company.id,
          analysisFormId: form.id,
        },
      },
      create: {
        companyId: company.id,
        configId: tier1.id,
        analysisFormId: form.id,
        sortOrder: 0,
      },
      update: { configId: tier1.id },
    });
    await prisma.companyAnalysisTierConfig.update({
      where: { id: tier1.id },
      data: { isEnabled: true },
    });
  }

  return {
    formId: form.id,
    goalIds: [goal.id],
    questionId: question.id,
    memberUser,
    company,
  };
}

async function seedDelegationSubmitFixture(scenario, label = "deleg") {
  const base = await seedProjectCreateFixture({
    company: scenario.companyA,
    memberUser: scenario.memberA,
    label,
  });

  const project = await prisma.project.create({
    data: {
      title: `${QA_PREFIX}${label}_proj`,
      creatorId: scenario.memberA.user.id,
      companyId: scenario.companyA.id,
      mode: "SINGLE",
      status: "WAITING_FOR_FORM",
      formId: base.formId,
    },
  });

  const collaboration = await prisma.formCollaboration.create({
    data: {
      projectId: project.id,
      createdById: scenario.memberA.user.id,
      status: "OPEN",
    },
  });

  await prisma.formCollaborationDelegation.create({
    data: {
      collaborationId: collaboration.id,
      assigneeId: scenario.memberA2.user.id,
      senderId: scenario.memberA.user.id,
      mode: "FILL",
      message: `${QA_PREFIX}fill`,
    },
  });

  return {
    ...base,
    projectId: project.id,
    collaborationId: collaboration.id,
    assigneeId: scenario.memberA2.user.id,
  };
}

module.exports = {
  seedProjectCreateFixture,
  seedDelegationSubmitFixture,
};
