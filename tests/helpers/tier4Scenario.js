const prisma = require("../../src/prismaClient");
const {
  QA_PREFIX,
  createTestCompany,
  createTestUser,
} = require("./testFixtures");
const { ensureCompanyTierConfigs } = require("../../src/services/companyAnalysisTierService");

async function createTier4UnlockedScenario(label = "tier4", qa = null) {
  const company = await createTestCompany(label, qa);
  const companyUser = await createTestUser({
    role: "COMPANY",
    companyId: company.id,
    usernameLabel: `${label}_company`,
    qa,
  });
  const member = await createTestUser({
    role: "MEMBER",
    companyId: company.id,
    usernameLabel: `${label}_member`,
    qa,
  });

  const analysisForm = await prisma.analysisForm.create({
    data: {
      title: `${QA_PREFIX}${label}_analysis_form`,
    },
  });

  await ensureCompanyTierConfigs(company.id);

  const tier4Config = await prisma.companyAnalysisTierConfig.findUnique({
    where: {
      companyId_tier: { companyId: company.id, tier: "TIER_4" },
    },
    select: { id: true },
  });

  await prisma.companyAnalysisTierItem.upsert({
    where: {
      companyId_analysisFormId: {
        companyId: company.id,
        analysisFormId: analysisForm.id,
      },
    },
    create: {
      companyId: company.id,
      configId: tier4Config.id,
      analysisFormId: analysisForm.id,
      sortOrder: 0,
    },
    update: {
      configId: tier4Config.id,
    },
  });

  await prisma.companyAnalysisTierConfig.update({
    where: { id: tier4Config.id },
    data: { isEnabled: true },
  });

  const project = await prisma.project.create({
    data: {
      title: `${QA_PREFIX}${label}_final_project`,
      creatorId: companyUser.user.id,
      companyId: company.id,
      formId: analysisForm.id,
      status: "FINAL_ANALYSIS",
    },
  });

  if (qa) {
    qa.trackTier4Bundle({ company, companyUser, member, project });
  }

  return {
    company,
    companyUser,
    member,
    project,
    analysisForm,
  };
}

async function seedReadyBscStrategyPlan({
  company,
  project,
  companyUser,
  label = "bsc",
}) {
  const plan = await prisma.strategyPlan.create({
    data: {
      projectId: project.id,
      companyId: company.id,
      framework: "BSC",
      activeSlotKey: `BSC:${company.id}`,
      status: "ACTIVE",
      state: "READY_FOR_MONITORING",
      strategyText: `${QA_PREFIX}${label}_final_analysis`,
      strategyStatement: `${QA_PREFIX}${label}_statement`,
    },
  });

  await prisma.strategyApproval.create({
    data: {
      strategyPlanId: plan.id,
      type: "MEASURES",
      version: 1,
    },
  });

  const measure = await prisma.strategyMeasure.create({
    data: {
      strategyPlanId: plan.id,
      name: `${QA_PREFIX}${label}_measure`,
      unit: "percent",
      frequency: "MONTHLY",
      periodSplitBy: "MONTH",
      monitoringDurationMonths: 2,
      status: "APPROVED",
      desirability: "INCREASING",
    },
  });

  return { plan, measure };
}

async function seedBscMapValidationPlan({
  company,
  project,
  label = "mapval",
}) {
  const editedMap = {
    perspectives: [
      {
        name: "Financial",
        objectives: [{ title: `${QA_PREFIX}${label}_obj` }],
      },
    ],
  };

  const plan = await prisma.strategyPlan.create({
    data: {
      projectId: project.id,
      companyId: company.id,
      framework: "BSC",
      activeSlotKey: `BSC:${company.id}`,
      status: "IN_PROGRESS",
      state: "MAP_VALIDATION",
      strategyText: `${QA_PREFIX}${label}_analysis`,
      strategyStatement: `${QA_PREFIX}${label}_stmt`,
      companyProfile: {},
      maps: {
        create: {
          initialData: editedMap,
          editedData: editedMap,
          status: "DRAFT",
        },
      },
    },
    include: { maps: true },
  });

  return { plan, strategyMap: plan.maps[0], editedMap };
}

async function createTier4UnlockedWithActiveBscPlan(label = "tier4active", qa = null) {
  const base = await createTier4UnlockedScenario(label, qa);
  const { plan, measure } = await seedReadyBscStrategyPlan({
    ...base,
    label,
  });
  return { ...base, plan, measure };
}

async function createTier4LockedScenario(label = "tier4locked", qa = null) {
  const company = await createTestCompany(label, qa);
  const companyUser = await createTestUser({
    role: "COMPANY",
    companyId: company.id,
    usernameLabel: `${label}_company`,
    qa,
  });
  const member = await createTestUser({
    role: "MEMBER",
    companyId: company.id,
    usernameLabel: `${label}_member`,
    qa,
  });

  await ensureCompanyTierConfigs(company.id);
  const tier4Config = await prisma.companyAnalysisTierConfig.findUnique({
    where: {
      companyId_tier: { companyId: company.id, tier: "TIER_4" },
    },
  });

  if (tier4Config) {
    await prisma.companyAnalysisTierConfig.update({
      where: { id: tier4Config.id },
      data: { isEnabled: false },
    });
  }

  return { company, companyUser, member };
}

module.exports = {
  createTier4UnlockedScenario,
  createTier4UnlockedWithActiveBscPlan,
  createTier4LockedScenario,
  seedReadyBscStrategyPlan,
  seedBscMapValidationPlan,
};
