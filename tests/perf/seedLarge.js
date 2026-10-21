/**
 * Large local perf seed — ONLY __qa_test__large_* data.
 * Usage: node tests/perf/seedLarge.js seed|cleanup|verify
 */
require("dotenv").config();

const { randomUUID } = require("crypto");
const prisma = require("../../src/prismaClient");
const { QA_PREFIX } = require("../helpers/testFixtures");
const { createTier4UnlockedWithActiveBscPlan } = require("../helpers/tier4Scenario");

/** All bulk rows from this script use this prefix (includes QA_PREFIX). */
const LARGE_PREFIX = `${QA_PREFIX}large_`;

const BATCH_SIZE = Math.min(
  Math.max(Number(process.env.PERF_SEED_BATCH_SIZE) || 500, 50),
  1000,
);

function getSeedCounts() {
  return {
    projects: Math.max(Number(process.env.PERF_SEED_PROJECTS) || 3000, 0),
    notifications: Math.max(Number(process.env.PERF_SEED_NOTIFICATIONS) || 3000, 0),
    chatMessages: Math.max(Number(process.env.PERF_SEED_CHAT_MESSAGES) || 2000, 0),
  };
}

async function createManyInBatches(model, total, buildRow) {
  let created = 0;
  for (let offset = 0; offset < total; offset += BATCH_SIZE) {
    const chunk = Math.min(BATCH_SIZE, total - offset);
    const data = Array.from({ length: chunk }, (_, i) =>
      buildRow(offset + i),
    );
    await prisma[model].createMany({ data, skipDuplicates: true });
    created += chunk;
  }
  return created;
}

async function seedLarge() {
  const counts = getSeedCounts();
  const runId = randomUUID().slice(0, 8);

  const scenario = await createTier4UnlockedWithActiveBscPlan(`large_${runId}`);

  const projectRows = counts.projects;
  if (projectRows > 0) {
    await createManyInBatches("project", projectRows, (i) => ({
      title: `${LARGE_PREFIX}project_${String(i).padStart(6, "0")}`,
      creatorId: scenario.companyUser.user.id,
      companyId: scenario.company.id,
      status: "FINAL_ANALYSIS",
      mode: "SINGLE",
      formId: scenario.analysisForm.id,
    }));
  }

  if (counts.notifications > 0) {
    await createManyInBatches("notification", counts.notifications, (i) => ({
      userId: scenario.member.user.id,
      type: "PROJECT_ACCESS_GRANTED",
      title: `${LARGE_PREFIX}notif_${String(i).padStart(6, "0")}`,
      message: `${LARGE_PREFIX}notification body ${i}`,
      isRead: i % 4 === 0,
    }));
  }

  if (counts.chatMessages > 0) {
    await createManyInBatches("chatMessage", counts.chatMessages, (i) => ({
      projectId: scenario.project.id,
      userId: scenario.member.user.id,
      role: i % 2 === 0 ? "user" : "assistant",
      content: `${LARGE_PREFIX}msg_${String(i).padStart(6, "0")}`,
    }));
  }

  return {
    runId,
    counts,
    scenario,
    tokens: {
      company: scenario.companyUser.accessToken,
      member: scenario.member.accessToken,
    },
    companyId: scenario.company.id,
    anchorProjectId: scenario.project.id,
  };
}

async function cleanupLargeSeed() {
  const largeProjects = await prisma.project.findMany({
    where: { title: { startsWith: `${LARGE_PREFIX}project_` } },
    select: { id: true },
  });
  const largeProjectIds = largeProjects.map((p) => p.id);

  await prisma.chatMessage.deleteMany({
    where: { content: { startsWith: `${LARGE_PREFIX}msg_` } },
  });

  await prisma.notification.deleteMany({
    where: { title: { startsWith: `${LARGE_PREFIX}notif_` } },
  });

  if (largeProjectIds.length) {
    await prisma.projectAccess.deleteMany({
      where: { projectId: { in: largeProjectIds } },
    });
    await prisma.strategyPlan.deleteMany({
      where: { projectId: { in: largeProjectIds } },
    });
    await prisma.project.deleteMany({
      where: { id: { in: largeProjectIds } },
    });
  }

  const qaUsers = await prisma.user.findMany({
    where: { username: { startsWith: `${QA_PREFIX}large_` } },
    select: { id: true, companyId: true },
  });
  const userIds = qaUsers.map((u) => u.id);
  const companyIds = [
    ...new Set(qaUsers.map((u) => u.companyId).filter(Boolean)),
  ];

  if (userIds.length) {
    await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.projectAccess.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.chatMessage.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.project.deleteMany({ where: { creatorId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }

  if (companyIds.length) {
    await prisma.company.deleteMany({ where: { id: { in: companyIds } } });
  }

  const orphanLargeCompanies = await prisma.company.findMany({
    where: { name: { contains: `${QA_PREFIX}large_` } },
    select: { id: true },
  });
  if (orphanLargeCompanies.length) {
    await prisma.company.deleteMany({
      where: { id: { in: orphanLargeCompanies.map((c) => c.id) } },
    });
  }
}

async function verifyLargeSeedClean() {
  const [
    projects,
    notifications,
    chatMessages,
    users,
  ] = await Promise.all([
    prisma.project.count({
      where: { title: { startsWith: `${LARGE_PREFIX}project_` } },
    }),
    prisma.notification.count({
      where: { title: { startsWith: `${LARGE_PREFIX}notif_` } },
    }),
    prisma.chatMessage.count({
      where: { content: { startsWith: `${LARGE_PREFIX}msg_` } },
    }),
    prisma.user.count({
      where: { username: { startsWith: `${QA_PREFIX}large_` } },
    }),
  ]);

  return {
    ok: projects === 0 && notifications === 0 && chatMessages === 0 && users === 0,
    remaining: { projects, notifications, chatMessages, users },
  };
}

async function main() {
  const cmd = process.argv[2] || "seed";
  try {
    if (cmd === "seed") {
      const meta = await seedLarge();
      console.log(JSON.stringify({ action: "seed", ...meta.counts, runId: meta.runId }, null, 2));
    } else if (cmd === "cleanup") {
      await cleanupLargeSeed();
      const check = await verifyLargeSeedClean();
      console.log(JSON.stringify({ action: "cleanup", ...check }, null, 2));
      if (!check.ok) process.exitCode = 1;
    } else if (cmd === "verify") {
      const check = await verifyLargeSeedClean();
      console.log(JSON.stringify({ action: "verify", ...check }, null, 2));
      if (!check.ok) process.exitCode = 1;
    } else {
      console.error("Usage: node tests/perf/seedLarge.js seed|cleanup|verify");
      process.exitCode = 1;
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  LARGE_PREFIX,
  getSeedCounts,
  seedLarge,
  cleanupLargeSeed,
  verifyLargeSeedClean,
};
