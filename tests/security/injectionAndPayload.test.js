const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const chatQueue = require("../../src/queues/chat.queue");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
  QA_PREFIX,
} = require("../helpers/testFixtures");
const {
  assertHelmetAndJson,
  assertNoServerCrash,
} = require("./helpers/securityTestHelpers");

const SQL_PROBE = "x' OR '1'='1 --";
const XSS_PROBE = '<script>alert(1)</script><img src=x onerror=alert(1)>';
const NOSQL_USER = { $ne: null };

describe("injection, XSS, and payload limits", { concurrency: false }, () => {
  let qa;
  let memberToken;
  let companyId;
  let originalQueueAdd;
  let originalQueueGetJobs;

  before(async () => {
    qa = new QaOwnedResources();
        const company = await createTestCompany("inj-payload", qa);
    companyId = company.id;
    const member = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "inj_member",
    
      qa,
    });
    memberToken = member.accessToken;
  });

  after(async () => {
    await qa.cleanup();
  });

  beforeEach(() => {
    originalQueueAdd = chatQueue.add;
    originalQueueGetJobs = chatQueue.getJobs;
  });

  afterEach(() => {
    chatQueue.add = originalQueueAdd;
    chatQueue.getJobs = originalQueueGetJobs;
  });

  it("login rejects NoSQL-style username object with 4xx (not 500)", async () => {
    const res = await agent()
      .post("/api/auth/login")
      .send({ username: NOSQL_USER, password: "any" });
    assertNoServerCrash(res);
    assert.ok(res.status >= 400 && res.status < 500);
    assertHelmetAndJson(res);
  });

  it("login accepts SQL-like string username without server error", async () => {
    const res = await agent()
      .post("/api/auth/login")
      .send({ username: SQL_PROBE, password: "any" });
    assertNoServerCrash(res);
    assert.ok([403, 404].includes(res.status));
    assertHelmetAndJson(res);
  });

  it("profile user-info stores XSS-like strings literally (no 500)", async () => {
    const res = await withAuthCookie(
      agent()
        .post("/api/profile/user-info")
        .send({
          firstName: XSS_PROBE,
          lastName: SQL_PROBE,
          nationalCode: "9876543210",
          jobTitle: "QA",
          organizationalLevel: "L1",
          lastJobTitle: "Dev",
        }),
      memberToken,
    );
    assertNoServerCrash(res);
    assertHelmetAndJson(res);
    if (res.status === 201) {
      assert.ok(String(res.body.firstName || res.body.data?.firstName).includes("<script>"));
    }
  });

  it("chat enqueue preserves XSS/SQL in userGoal as data (mock queue)", async () => {
    const jobs = [];
    chatQueue.getJobs = async () => jobs;
    chatQueue.add = async (name, data, opts) => {
      jobs.push(data);
      return { id: "inj-chat", name, data, opts };
    };

    const goal = `${XSS_PROBE} ${SQL_PROBE}`;
    const res = await withAuthCookie(
      agent().post("/api/chat").send({ userGoal: goal }),
      memberToken,
    );
    assert.equal(res.status, 202);
    assert.equal(jobs[0].userGoal, goal);
  });

  it("rejects oversized JSON body above 30mb limit with 413", async () => {
    const huge = "a".repeat(30 * 1024 * 1024 + 4096);
    const res = await withAuthCookie(
      agent()
        .post("/api/chat")
        .set("Content-Type", "application/json")
        .send(JSON.stringify({ userGoal: huge })),
      memberToken,
    );
    assert.ok([413, 400].includes(res.status));
    assert.notEqual(res.status, 500);
  });

  it("rejects extremely long colleagueIds array on project access with 4xx", async () => {
    const fakeIds = Array.from({ length: 5000 }, (_, i) =>
      `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
    const res = await withAuthCookie(
      agent()
        .put(`/api/project/00000000-0000-4000-8000-000000000001/access`)
        .send({ colleagueIds: fakeIds }),
      memberToken,
    );
    assertNoServerCrash(res);
    assert.ok(res.status >= 400 && res.status < 500);
    assertHelmetAndJson(res);
  });

  it("handles deeply nested JSON without crashing", async () => {
    let nested = { userGoal: `${QA_PREFIX}deep` };
    let cursor = nested;
    for (let i = 0; i < 120; i += 1) {
      cursor.child = { userGoal: "x" };
      cursor = cursor.child;
    }

    const res = await withAuthCookie(
      agent().post("/api/chat").send(nested),
      memberToken,
    );
    assertNoServerCrash(res);
    assert.ok([202, 400, 413].includes(res.status));
  });
});
