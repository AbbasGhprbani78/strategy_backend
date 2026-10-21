const { randomUUID } = require("crypto");
const prisma = require("../../src/prismaClient");
const { QA_PREFIX, createTestCompany, createTestUser, QaOwnedResources } = require("./testFixtures");
const { createTier4UnlockedWithActiveBscPlan } = require("./tier4Scenario");

const PERF_TAG = `${QA_PREFIX}qperf`;

async function seedProjects(count, { companyUser, company }) {
  const data = Array.from({ length: count }, (_, i) => ({
    title: `${PERF_TAG}_project_${count}_${i}_${randomUUID().slice(0, 6)}`,
    creatorId: companyUser.user.id,
    companyId: company.id,
    status: "FINAL_ANALYSIS",
    mode: "SINGLE",
  }));
  await prisma.project.createMany({ data });
}

async function seedProjectAccessInbox(count, { companyUser, member, company }) {
  await prisma.project.createMany({
    data: Array.from({ length: count }, (_, i) => ({
      title: `${PERF_TAG}_inbox_${count}_${i}`,
      creatorId: companyUser.user.id,
      companyId: company.id,
      status: "FINAL_ANALYSIS",
    })),
  });

  const projects = await prisma.project.findMany({
    where: { title: { startsWith: `${PERF_TAG}_inbox_${count}_` } },
    select: { id: true },
  });

  if (projects.length) {
    await prisma.projectAccess.createMany({
      data: projects.map((p) => ({
        projectId: p.id,
        userId: member.user.id,
        canView: true,
        grantedByUserId: companyUser.user.id,
      })),
    });
  }
}

async function seedNotifications(count, { member }) {
  await prisma.notification.createMany({
    data: Array.from({ length: count }, (_, i) => ({
      userId: member.user.id,
      type: "PROJECT_ACCESS_GRANTED",
      title: `${PERF_TAG}_n_${count}_${i}`,
      message: `${PERF_TAG} notification ${i}`,
      isRead: i % 3 === 0,
    })),
  });
}

async function seedOkrStrategyPlans(count, scenario) {
  const { company, companyUser } = scenario;
  for (let i = 0; i < count; i += 1) {
    const project = await prisma.project.create({
      data: {
        title: `${PERF_TAG}_okr_proj_${count}_${i}`,
        creatorId: companyUser.user.id,
        companyId: company.id,
        status: "FINAL_ANALYSIS",
      },
    });
    await prisma.strategyPlan.create({
      data: {
        projectId: project.id,
        companyId: company.id,
        framework: "OKR",
        status: "IN_PROGRESS",
        state: "KPI_VALIDATION",
        strategyText: `${PERF_TAG}_text`,
        strategyStatement: `${PERF_TAG}_stmt`,
      },
    });
  }
}

async function createPerfScenario() {
  const qa = new QaOwnedResources();
  const scenario = await createTier4UnlockedWithActiveBscPlan("qperf", qa);
  return { ...scenario, qa };
}

async function cleanupQueryPerfData() {
  const qaProjects = await prisma.project.findMany({
    where: { title: { startsWith: PERF_TAG } },
    select: { id: true },
  });
  const projectIds = qaProjects.map((p) => p.id);

  if (projectIds.length) {
    await prisma.strategyPlan.deleteMany({
      where: { projectId: { in: projectIds } },
    });
    await prisma.projectAccess.deleteMany({
      where: { projectId: { in: projectIds } },
    });
    await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  }

  await prisma.notification.deleteMany({
    where: { title: { startsWith: PERF_TAG } },
  });

  const extraProjects = await prisma.project.findMany({
    where: { title: { startsWith: `${PERF_TAG}_project_` } },
    select: { id: true },
  });
  if (extraProjects.length) {
    await prisma.project.deleteMany({
      where: { id: { in: extraProjects.map((p) => p.id) } },
    });
  }
}

function queriesPerRecordSlope(countsBySize, sizes) {
  if (sizes.length < 2) return 0;
  const first = sizes[0];
  const last = sizes[sizes.length - 1];
  const dq = countsBySize[last] - countsBySize[first];
  const dn = last - first;
  return dn > 0 ? dq / dn : 0;
}

function looksLinearQueryGrowth(countsBySize, sizes, thresholdPerRecord = 0.05) {
  const slope = queriesPerRecordSlope(countsBySize, sizes);
  if (slope <= thresholdPerRecord) return false;
  for (let i = 1; i < sizes.length; i += 1) {
    if (countsBySize[sizes[i]] <= countsBySize[sizes[i - 1]]) {
      return false;
    }
  }
  return true;
}

module.exports = {
  PERF_TAG,
  createPerfScenario,
  seedProjects,
  seedProjectAccessInbox,
  seedNotifications,
  seedOkrStrategyPlans,
  cleanupQueryPerfData,
  queriesPerRecordSlope,
  looksLinearQueryGrowth,
};
