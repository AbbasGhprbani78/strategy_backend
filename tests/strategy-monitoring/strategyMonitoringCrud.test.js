const { describe, it, before, after, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const prisma = require("../../src/prismaClient");
const { agent, withAuthCookie } = require("../helpers/testApp");
const { QaOwnedResources } = require("../helpers/testFixtures");
const {
  createTier4UnlockedWithActiveBscPlan,
  createTier4LockedScenario,
} = require("../helpers/tier4Scenario");

const fw = (path, token, method = "get") =>
  withAuthCookie(agent()[method](path), token);

describe("strategy monitoring CRUD and plan workflows (Tier-4, active BSC)", {
  concurrency: false,
}, () => {
  let qa;
  let primary;
  let peer;
  let locked;

  before(async () => {
    qa = new QaOwnedResources();
        primary = await createTier4UnlockedWithActiveBscPlan("mon-crud-a", qa);
    peer = await createTier4UnlockedWithActiveBscPlan("mon-crud-b", qa);
    locked = await createTier4LockedScenario("mon-crud-locked", qa);
  });

  after(async () => {
    await qa.cleanup();
  });

  afterEach(() => {
    mock.restoreAll();
  });

  const activeBase = (suffix, planId = primary.plan.id) =>
    `/api/strategy/plans/${planId}/measures/0/monitoring${suffix}`;

  const activeCompanyBase = (suffix) =>
    `/api/strategy/measures/0/monitoring${suffix}?framework=BSC`;

  it("401 without auth on monitoring routes", async () => {
    const res = await agent().get(activeCompanyBase(""));
    assert.equal(res.status, 401);
  });

  it("403 when Tier-4 monitoring locked", async () => {
    const res = await fw(
      activeCompanyBase(""),
      locked.companyUser.accessToken,
    );
    assert.equal(res.status, 403);
  });

  it("403 STRATEGY_COMPANY_ONLY for MEMBER on active monitoring", async () => {
    const res = await fw(activeCompanyBase(""), primary.member.accessToken);
    assert.equal(res.status, 403);
    assert.equal(res.body.code, "STRATEGY_COMPANY_ONLY");
  });

  it("400 when framework query missing", async () => {
    const res = await fw(
      "/api/strategy/measures/0/monitoring",
      primary.companyUser.accessToken,
    );
    assert.equal(res.status, 400);
    assert.ok(Array.isArray(res.body.errors));
  });

  it("400 for invalid framework enum on active routes", async () => {
    const res = await fw(
      "/api/strategy/measures/0/monitoring?framework=INVALID",
      primary.companyUser.accessToken,
    );
    assert.equal(res.status, 400);
  });

  it("404 for out-of-range measureIndex", async () => {
    const res = await fw(
      "/api/strategy/measures/99/monitoring?framework=BSC",
      primary.companyUser.accessToken,
    );
    assert.equal(res.status, 404);
  });

  it("403 IDOR: cannot access peer company plan by strategyPlanId", async () => {
    const idor = await withAuthCookie(
      agent().get(activeBase("", peer.plan.id)),
      primary.companyUser.accessToken,
    );
    assert.equal(idor.status, 403);
  });

  it("404 for non-existent strategyPlanId", async () => {
    const res = await withAuthCookie(
      agent().get(
        "/api/strategy/plans/00000000-0000-4000-8000-000000000099/measures/0/monitoring",
      ),
      primary.companyUser.accessToken,
    );
    assert.equal(res.status, 404);
  });

  it("400 validation on planning patch (missing finalTarget, wrong types)", async () => {
    const token = primary.companyUser.accessToken;

    await withAuthCookie(agent().post(activeCompanyBase("")), token);

    const missing = await withAuthCookie(
      agent()
        .patch(activeCompanyBase("/planning"))
        .send({ ownerName: "x", periods: [{ periodIndex: 0, targetValue: 1 }] }),
      token,
    );
    assert.equal(missing.status, 400);

    const badType = await withAuthCookie(
      agent()
        .patch(activeCompanyBase("/planning"))
        .send({
          ownerName: "x",
          finalTarget: "not-a-number",
          periods: [{ periodIndex: 0, targetValue: 1 }],
        }),
      token,
    );
    assert.equal(badType.status, 400);

    const badMeasurement = await withAuthCookie(
      agent()
        .patch(`${activeCompanyBase("/periods/0/measurement")}`)
        .send({ actualValue: "bad" }),
      token,
    );
    assert.equal(badMeasurement.status, 400);
  });

  it("full monitoring workflow on active plan (start → plan → confirm → measure)", async () => {
    const token = primary.companyUser.accessToken;

    const start = await withAuthCookie(
      agent().post(activeCompanyBase("")),
      token,
    );
    assert.equal(start.status, 201);
    assert.ok(start.body.data?.periods?.length >= 1);

    const periodCount = start.body.data.periods.length;

    const planningBody = {
      ownerName: "__qa_test__ owner",
      finalTarget: 100,
      periods: start.body.data.periods.map((p, idx) => ({
        periodIndex: idx,
        targetValue: 10 * (idx + 1),
      })),
    };

    const planPatch = await withAuthCookie(
      agent()
        .patch(activeCompanyBase("/planning"))
        .send(planningBody),
      token,
    );
    assert.equal(planPatch.status, 200);

    const confirm = await withAuthCookie(
      agent().post(activeCompanyBase("/confirm")),
      token,
    );
    assert.equal(confirm.status, 200);
    assert.equal(confirm.body.data?.status, "LOCKED");

    const measure = await withAuthCookie(
      agent()
        .patch(`${activeCompanyBase("/periods/0/measurement")}`)
        .send({ actualValue: 5 }),
      token,
    );
    assert.equal(measure.status, 200);
    assert.equal(measure.body.data?.periods?.[0]?.actualValue, 5);

    const getRes = await fw(activeCompanyBase(""), token);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data?.status, "LOCKED");
    assert.equal(getRes.body.data?.periods?.length, periodCount);
  });

  it("GET /api/strategy-plans/active/measures lists measures for COMPANY", async () => {
    const res = await fw(
      "/api/strategy-plans/active/measures?framework=BSC",
      primary.companyUser.accessToken,
    );
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data?.items ?? res.body.data));
  });

  it("400 on KPI validate when editedKpiTable missing", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/strategy-plans/active/kpis/validate?framework=BSC")
        .send({}),
      primary.companyUser.accessToken,
    );
    assert.equal(res.status, 400);
    assert.ok(Array.isArray(res.body.errors));
  });

  it("502 when BSC map validate upstream returns 5xx (mock axios)", async () => {
    const editedMap = {
      perspectives: [
        {
          name: "Financial",
          objectives: [{ title: "__qa_test__ map_obj" }],
        },
      ],
    };

    await prisma.strategyMeasure.deleteMany({
      where: { strategyPlanId: peer.plan.id },
    });
    await prisma.strategyApproval.deleteMany({
      where: { strategyPlanId: peer.plan.id },
    });
    await prisma.strategyMap.deleteMany({
      where: { strategyPlanId: peer.plan.id },
    });
    await prisma.strategyPlan.update({
      where: { id: peer.plan.id },
      data: {
        state: "MAP_VALIDATION",
        status: "IN_PROGRESS",
        strategyText: "__qa_test__ map analysis",
      },
    });
    await prisma.strategyMap.create({
      data: {
        strategyPlanId: peer.plan.id,
        initialData: editedMap,
        editedData: editedMap,
        status: "DRAFT",
      },
    });

    mock.method(axios, "post", async () => {
      const err = new Error("upstream down");
      err.response = { status: 503, data: { message: "AI unavailable" } };
      throw err;
    });

    const res = await withAuthCookie(
      agent()
        .post("/api/strategy-plans/active/map/validate?framework=BSC")
        .send({ editedMap }),
      peer.companyUser.accessToken,
    );

    assert.ok([502, 503].includes(res.status));
  });
});
