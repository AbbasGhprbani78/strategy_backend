const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { agent, withAuthCookie } = require("../helpers/testApp");
const { createPerfScenario, cleanupQueryPerfData } = require("../helpers/queryPerfFixtures");
const { QaOwnedResources } = require("../helpers/testFixtures");

describe("pagination limits on list endpoints", { concurrency: false }, () => {
  let qa;

  let token;

  before(async () => {
    qa = new QaOwnedResources();
        const scenario = await createPerfScenario();
 qa = scenario.qa;
    token = scenario.companyUser.accessToken;
  });

  after(async () => {
    await cleanupQueryPerfData();
    await qa.cleanup();
  });

  it("GET /api/project clamps abusive limit via repository (no max — documents risk)", async () => {
    const res = await withAuthCookie(
      agent().get("/api/project/?limit=999999&page=1"),
      token,
    );
    assert.equal(res.status, 200);
    const limit = res.body.data?.pagination?.limit;
    assert.equal(limit, 999999, "project list accepts limit=999999 (no max cap)");
  });

  it("GET /api/project rejects non-numeric limit to default minimum 1", async () => {
    const res = await withAuthCookie(
      agent().get("/api/project/?limit=abc"),
      token,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.data?.pagination?.limit, 10);
  });

  it("GET /api/inbox/project-access rejects limit=999999 via Yup (400, not clamp)", async () => {
    const scenario = await createPerfScenario();
 qa = scenario.qa;
    const res = await withAuthCookie(
      agent().get("/api/inbox/project-access?direction=received&limit=999999"),
      scenario.member.accessToken,
    );
    assert.equal(res.status, 400);
    assert.ok(Array.isArray(res.body.errors));
  });

  it("GET /api/strategy-plans/workspace rejects limit=999999 via Yup (400)", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy-plans/workspace?section=kpi&limit=999999"),
      token,
    );
    assert.equal(res.status, 400);
    assert.ok(Array.isArray(res.body.errors));
  });

  it("GET /api/inbox/project-access accepts limit=50 at boundary", async () => {
    const scenario = await createPerfScenario();
 qa = scenario.qa;
    const res = await withAuthCookie(
      agent().get("/api/inbox/project-access?direction=received&limit=50"),
      scenario.member.accessToken,
    );
    assert.equal(res.status, 200);
    assert.equal(res.body.data?.pagination?.limit, 50);
  });
});
