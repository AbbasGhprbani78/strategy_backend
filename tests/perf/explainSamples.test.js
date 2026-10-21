const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const prisma = require("../../src/prismaClient");
const {
  createPerfScenario,
  seedProjects,
  seedProjectAccessInbox,
  seedNotifications,
  cleanupQueryPerfData,
} = require("../helpers/queryPerfFixtures");
const { QaOwnedResources } = require("../helpers/testFixtures");

/** @type {Array<{table:string,label:string,type:string,rows:string,key:string,suggestedIndex:string}>} */
const explainRows = [];

function summarizeExplain(plan, table, label, suggestedIndex) {
  const row = Array.isArray(plan) ? plan[0] : plan;
  explainRows.push({
    table,
    label,
    type: row?.type ?? row?.select_type ?? "?",
    rows: String(row?.rows ?? row?.estRows ?? "?"),
    key: row?.key ?? "NULL",
    suggestedIndex: suggestedIndex ?? "—",
  });
}

describe("EXPLAIN samples for heavy list queries (read-only)", { concurrency: false }, () => {
  let qa;

  let scenario;

  before(async () => {
    qa = new QaOwnedResources();
        scenario = await createPerfScenario();

        qa = scenario.qa;
    await seedProjects(50, {
      companyUser: scenario.companyUser,
      company: scenario.company,
    });
    await seedProjectAccessInbox(50, {
      companyUser: scenario.companyUser,
      member: scenario.member,
      company: scenario.company,
    });
    await seedNotifications(50, { member: scenario.member });
  });

  after(async () => {
    await cleanupQueryPerfData();
    await qa.cleanup();
  });

  it("EXPLAIN project list filter by companyId", async () => {
    const companyId = scenario.company.id;
    const plan = await prisma.$queryRawUnsafe(
      `EXPLAIN SELECT id, title, createdAt FROM Project WHERE companyId = ? ORDER BY createdAt DESC LIMIT 20`,
      companyId,
    );
    summarizeExplain(
      plan,
      "Project",
      "GET /api/project (company scope)",
      "@@index([companyId]) present; consider composite (companyId, createdAt) for sort",
    );
    assert.ok(plan.length > 0);
  });

  it("EXPLAIN inbox project access (received)", async () => {
    const userId = scenario.member.user.id;
    const companyId = scenario.company.id;
    const plan = await prisma.$queryRawUnsafe(
      `EXPLAIN SELECT pa.id FROM ProjectAccess pa INNER JOIN Project p ON p.id = pa.projectId WHERE pa.userId = ? AND p.companyId = ? ORDER BY pa.createdAt DESC LIMIT 20`,
      userId,
      companyId,
    );
    summarizeExplain(
      plan,
      "ProjectAccess + Project",
      "GET /api/inbox/project-access received",
      "@@index([userId]) on ProjectAccess; @@index([companyId]) on Project; composite (userId, createdAt) may help ORDER BY",
    );
  });

  it("EXPLAIN notifications by user", async () => {
    const userId = scenario.member.user.id;
    const plan = await prisma.$queryRawUnsafe(
      `EXPLAIN SELECT id, type, isRead, createdAt FROM Notification WHERE userId = ? ORDER BY isRead ASC, createdAt DESC`,
      userId,
    );
    summarizeExplain(
      plan,
      "Notification",
      "GET /api/notification (full list)",
      "@@index([userId, isRead]) present; add covering index if SELECT widens",
    );
  });

  it("exports EXPLAIN summary for DB_PERF_FINDINGS.md generation", () => {
    console.log("[explain-summary]", JSON.stringify(explainRows, null, 2));
    assert.ok(explainRows.length >= 3);
  });
});

module.exports = { explainRows };
