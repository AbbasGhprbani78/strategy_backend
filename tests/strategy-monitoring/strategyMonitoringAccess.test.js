const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { agent, withAuthCookie } = require("../helpers/testApp");
const { QaOwnedResources } = require("../helpers/testFixtures");
const {
  createTier4UnlockedScenario,
  createTier4LockedScenario,
} = require("../helpers/tier4Scenario");

describe("strategy monitoring and strategy route access", { concurrency: false }, () => {
  let qa;

  let unlocked;
  let locked;

  before(async () => {
    qa = new QaOwnedResources();
    unlocked = await createTier4UnlockedScenario("mon-unlocked", qa);
    locked = await createTier4LockedScenario("mon-locked", qa);
  });

  after(async () => {
    await qa.cleanup();
  });

  it("returns 403 for monitoring routes when Tier-4 monitoring locked", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy/measures/0/monitoring?framework=BSC"),
      locked.member.accessToken,
    );
    assert.equal(res.status, 403);
    assert.ok(res.body.message);
  });

  it("rejects invalid framework on active strategy plan route when unlocked", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy-plans/active?framework=INVALID"),
      unlocked.member.accessToken,
    );
    assert.equal(res.status, 400);
    assert.ok(Array.isArray(res.body.errors));
  });

  it("MEMBER receives STRATEGY_COMPANY_ONLY on monitoring GET (role gate)", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy/measures/0/monitoring?framework=BSC"),
      unlocked.member.accessToken,
    );
    assert.equal(res.status, 403);
    assert.equal(res.body.code, "STRATEGY_COMPANY_ONLY");
  });

  it("COMPANY user passes role gate on monitoring GET when unlocked", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy/measures/0/monitoring?framework=BSC"),
      unlocked.companyUser.accessToken,
    );
    assert.notEqual(res.status, 403);
    assert.notEqual(res.status, 500);
    assert.ok(res.body.message || res.body.data !== undefined || res.body.success !== undefined);
  });

  it("rejects invalid framework on monitoring active route when unlocked", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy/measures/0/monitoring?framework=INVALID"),
      unlocked.member.accessToken,
    );
    assert.equal(res.status, 400);
  });

  it("requires auth for strategy monitoring routes", async () => {
    const res = await agent().get(
      "/api/strategy/measures/0/monitoring?framework=BSC",
    );
    assert.equal(res.status, 401);
  });
});
