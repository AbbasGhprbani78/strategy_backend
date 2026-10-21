const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { agent, withAuthCookie } = require("../helpers/testApp");
const { QaOwnedResources } = require("../helpers/testFixtures");
const { createTier4UnlockedWithActiveBscPlan } = require("../helpers/tier4Scenario");

describe("strategy plans active route (Tier-4 COMPANY, route → response)", {
  concurrency: false,
}, () => {
  let qa;
  let scenario;

  before(async () => {
    qa = new QaOwnedResources();
        scenario = await createTier4UnlockedWithActiveBscPlan("plan-route", qa);
  });

  after(async () => {
    await qa.cleanup();
  });

  it("GET /api/strategy-plans/active rejects invalid framework query (400)", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy-plans/active?framework=NOT_A_FRAMEWORK"),
      scenario.companyUser.accessToken,
    );
    assert.equal(res.status, 400);
    assert.ok(Array.isArray(res.body.errors));
    assert.ok(
      res.body.errors.some((e) => String(e.field).includes("framework")),
    );
  });

  it("GET /api/strategy-plans/active returns active BSC plan payload for COMPANY", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy-plans/active?framework=BSC"),
      scenario.companyUser.accessToken,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data?.exists, true);
    assert.equal(res.body.data?.strategyPlan?.framework, "BSC");
    assert.ok(res.body.data?.strategyPlan?.id);
    assert.ok(
      res.body.data?.isReadyForMonitoring === true ||
        res.body.data?.hasMeasuresApproval === true,
    );
  });

  it("401 without authentication on strategy-plans active", async () => {
    const res = await agent().get("/api/strategy-plans/active?framework=BSC");
    assert.equal(res.status, 401);
  });
});
