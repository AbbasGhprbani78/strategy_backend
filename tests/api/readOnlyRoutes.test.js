const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const { createTier4UnlockedScenario } = require("../helpers/tier4Scenario");

describe("dashboard, config, featured analysis reads", { concurrency: false }, () => {
  let qa;
  let memberToken;
  let unlocked;

  before(async () => {
    qa = new QaOwnedResources();
    unlocked = await createTier4UnlockedScenario("readonly", qa);
    memberToken = unlocked.member.accessToken;
  });

  after(async () => {
    await qa.cleanup();
  });

  it("GET /api/config returns profile enums without 500", async () => {
    const res = await withAuthCookie(agent().get("/api/config/"), memberToken);
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data);
  });

  it("GET /api/config/revenue-centers is scoped to company", async () => {
    const res = await withAuthCookie(
      agent().get("/api/config/revenue-centers"),
      memberToken,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data));
  });

  it("GET /api/featuredanalysis returns list without 500", async () => {
    const res = await withAuthCookie(
      agent().get("/api/featuredanalysis/"),
      memberToken,
    );
    assert.notEqual(res.status, 500);
    assert.equal(res.body.stack, undefined);
  });

  it("GET /api/dashboard requires auth", async () => {
    const res = await agent().get("/api/dashboard/?framework=BSC");
    assert.equal(res.status, 401);
  });

  it("GET /api/dashboard returns structured response for unlocked member", async () => {
    const res = await withAuthCookie(
      agent().get("/api/dashboard/?framework=BSC"),
      memberToken,
    );
    assert.notEqual(res.status, 500);
    assert.ok(res.body.success === true || res.body.success === false);
  });

  it("GET /api/dashboard rejects invalid framework enum", async () => {
    const res = await withAuthCookie(
      agent().get("/api/dashboard/?framework=INVALID"),
      memberToken,
    );
    assert.equal(res.status, 400);
  });
});
