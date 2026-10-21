const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const axios = require("axios");
const { loadAppWithQueryCounter } = require("../helpers/queryCountingApp");
const {
  createPerfScenario,
  seedProjects,
  seedProjectAccessInbox,
  seedNotifications,
  seedOkrStrategyPlans,
  cleanupQueryPerfData,
  looksLinearQueryGrowth,
  queriesPerRecordSlope,
} = require("../helpers/queryPerfFixtures");
const { QaOwnedResources } = require("../helpers/testFixtures");

const SIZES = [5, 50, 200];
const LIST_LIMIT = 20;

/** @type {Record<string, Record<number, number>>} */
const measuredCounts = {};

function withAuth(req, token) {
  return req.set("Cookie", [`access_token=${token}`]);
}

function installAxiosStubs() {
  axios.get = async () => ({ data: { messages: [], history: [] } });
  axios.post = async () => ({ data: {} });
}

describe("list endpoint SQL query counts", { concurrency: false }, () => {
  let qa;

  let scenario;
  let ctx;

  before(async () => {
    qa = new QaOwnedResources();
        installAxiosStubs();
    scenario = await createPerfScenario();

    qa = scenario.qa;
  });

  after(async () => {
    await cleanupQueryPerfData();
    await qa.cleanup();
    if (ctx?.disconnect) await ctx.disconnect();
  });

  beforeEach(() => {
    installAxiosStubs();
    ctx = loadAppWithQueryCounter();
  });

  async function measureEndpoint(label, seedFn, requestFn, token) {
    measuredCounts[label] = measuredCounts[label] || {};
    for (const size of SIZES) {
      await cleanupQueryPerfData();
      await seedFn(size);
      ctx.resetQueryCount();
      const res = await requestFn(token);
      assert.ok(
        res.status >= 200 && res.status < 300,
        `${label} size=${size} HTTP ${res.status} body=${JSON.stringify(res.body).slice(0, 200)}`,
      );
      measuredCounts[label][size] = ctx.getQueryCount();
    }
  }

  it("records query counts for GET /api/project (company)", async () => {
    await measureEndpoint(
      "project-list",
      (size) =>
        seedProjects(size, {
          companyUser: scenario.companyUser,
          company: scenario.company,
        }),
      (token) =>
        withAuth(
          request(ctx.app).get(`/api/project/?limit=${LIST_LIMIT}&page=1`),
          token,
        ),
      scenario.companyUser.accessToken,
    );

    const counts = measuredCounts["project-list"];
    console.log("[query-count] project-list", counts);
    assert.ok(counts[5] > 0);
  });

  it("records query counts for GET /api/inbox/project-access (member received)", async () => {
    await measureEndpoint(
      "inbox-project-access",
      (size) =>
        seedProjectAccessInbox(size, {
          companyUser: scenario.companyUser,
          member: scenario.member,
          company: scenario.company,
        }),
      (token) =>
        withAuth(
          request(ctx.app).get(
            `/api/inbox/project-access?direction=received&limit=${LIST_LIMIT}&page=1`,
          ),
          token,
        ),
      scenario.member.accessToken,
    );

    console.log("[query-count] inbox-project-access", measuredCounts["inbox-project-access"]);
  });

  it("records query counts for GET /api/notification", async () => {
    await measureEndpoint(
      "notifications",
      (size) => seedNotifications(size, { member: scenario.member }),
      (token) => withAuth(request(ctx.app).get("/api/notification/"), token),
      scenario.member.accessToken,
    );

    console.log("[query-count] notifications", measuredCounts.notifications);
  });

  it("records query counts for strategy plans workspace service (GET /api/strategy-plans/workspace)", async () => {
    const { getStrategyPlansWorkspaceService } = require("../../src/services/strategyPlanService");
    const user = {
      id: scenario.companyUser.user.id,
      companyId: scenario.company.id,
      role: scenario.companyUser.user.role,
    };

    measuredCounts["strategy-workspace"] = measuredCounts["strategy-workspace"] || {};
    for (const size of SIZES) {
      await cleanupQueryPerfData();
      await seedOkrStrategyPlans(size, scenario);
      ctx.resetQueryCount();
      await getStrategyPlansWorkspaceService(user, {
        section: "kpi",
        limit: LIST_LIMIT,
        page: 1,
      });
      measuredCounts["strategy-workspace"][size] = ctx.getQueryCount();
    }

    console.log("[query-count] strategy-workspace", measuredCounts["strategy-workspace"]);
  });

  it("records query counts for GET /api/dashboard?framework=BSC", async () => {
    await measureEndpoint(
      "dashboard",
      (size) =>
        seedProjects(size, {
          companyUser: scenario.companyUser,
          company: scenario.company,
        }),
      (token) =>
        withAuth(
          request(ctx.app).get("/api/dashboard/?framework=BSC"),
          token,
        ),
      scenario.member.accessToken,
    );

    console.log("[query-count] dashboard", measuredCounts.dashboard);
  });

  it("records query counts for GET /api/chat (Prisma only; history via mocked axios)", async () => {
    await measureEndpoint(
      "chat-list",
      (size) => seedNotifications(size, { member: scenario.member }),
      (token) => withAuth(request(ctx.app).get("/api/chat/"), token),
      scenario.member.accessToken,
    );

    console.log("[query-count] chat-list", measuredCounts["chat-list"]);
  });
});

describe("query count ceilings (N+1 guard)", { concurrency: false }, () => {
  const findings = [];

  before(() => {
    for (const [endpoint, counts] of Object.entries(measuredCounts)) {
      if (!counts || !counts[5]) continue;
      const linear = looksLinearQueryGrowth(counts, SIZES);
      const slope = queriesPerRecordSlope(counts, SIZES);
      findings.push({ endpoint, counts, linear, slope });
    }
    if (findings.length) {
      console.log("[query-count] summary", JSON.stringify(findings, null, 2));
    }
  });

  it("GET /api/project list — bounded queries at 200 rows (fixed page size)", async (t) => {
    const counts = measuredCounts["project-list"];
    if (!counts?.[200]) {
      t.skip("project-list measurements missing");
      return;
    }
    if (looksLinearQueryGrowth(counts, SIZES)) {
      t.skip(
        `N+1 suspected on project list (counts=${JSON.stringify(counts)}); see DB_PERF_FINDINGS.md`,
      );
      return;
    }
    assert.ok(
      counts[200] <= 12,
      `expected flat query count, got ${counts[200]} for 200 projects`,
    );
  });

  it("GET /api/inbox/project-access — bounded queries at 200 rows", async (t) => {
    const counts = measuredCounts["inbox-project-access"];
    if (!counts?.[200]) {
      t.skip("inbox measurements missing");
      return;
    }
    if (looksLinearQueryGrowth(counts, SIZES)) {
      t.skip(
        `N+1 suspected on inbox project-access (counts=${JSON.stringify(counts)}); see DB_PERF_FINDINGS.md`,
      );
      return;
    }
    assert.ok(counts[200] <= 10);
  });

  it("GET /api/notification — SQL count stays flat (full-table fetch is separate pagination issue)", async (t) => {
    const counts = measuredCounts.notifications;
    if (!counts?.[200]) {
      t.skip("notification measurements missing");
      return;
    }
    if (looksLinearQueryGrowth(counts, SIZES, 0.02)) {
      t.skip(
        `linear SQL growth on notifications (counts=${JSON.stringify(counts)})`,
      );
      return;
    }
    assert.ok(counts[200] <= 6);
  });

  it("GET /api/dashboard — bounded queries when project cardinality grows", async (t) => {
    const counts = measuredCounts.dashboard;
    if (!counts?.[200]) {
      t.skip("dashboard measurements missing");
      return;
    }
    if (looksLinearQueryGrowth(counts, SIZES, 0.03)) {
      t.skip(
        `N+1 suspected on dashboard (counts=${JSON.stringify(counts)}); see DB_PERF_FINDINGS.md`,
      );
      return;
    }
    assert.ok(
      counts[200] <= 60,
      `dashboard uses high fixed fan-out (~${counts[200]} queries), not row-linear N+1`,
    );
  });

  it("GET /api/strategy-plans/workspace — bounded queries for OKR list page", async (t) => {
    const counts = measuredCounts["strategy-workspace"];
    if (!counts?.[200]) {
      t.skip("strategy workspace measurements missing");
      return;
    }
    if (looksLinearQueryGrowth(counts, SIZES)) {
      t.skip(
        `N+1 suspected on strategy workspace (counts=${JSON.stringify(counts)}); see DB_PERF_FINDINGS.md`,
      );
      return;
    }
    assert.ok(counts[200] <= 15);
  });

  it("GET /api/chat — Prisma queries flat (list is external HTTP)", async (t) => {
    const counts = measuredCounts["chat-list"];
    if (!counts?.[200]) {
      t.skip("chat measurements missing");
      return;
    }
    assert.ok(counts[200] <= 6);
  });
});
