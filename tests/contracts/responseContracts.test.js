const { describe, it, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const chatQueue = require("../../src/queues/chat.queue");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const { createTier4UnlockedWithActiveBscPlan } = require("../helpers/tier4Scenario");
const { assertNoSensitiveFields } = require("./sensitiveFields");
const {
  validateSchema,
  loginResponseSchema,
  meResponseSchema,
  authMiddlewareErrorSchema,
  errorHandlerErrorSchema,
  validationErrorsSchema,
  projectListResponseSchema,
  projectDetailResponseSchema,
  inboxListResponseSchema,
  notificationListResponseSchema,
  notificationItemSchema,
  dashboardResponseSchema,
  strategyPlanActiveResponseSchema,
  chatEnqueueResponseSchema,
} = require("./schemas");

describe("API response contracts (Yup)", { concurrency: false }, () => {
  let qa;

  let member;
  let scenario;

  before(async () => {
    qa = new QaOwnedResources();
        scenario = await createTier4UnlockedWithActiveBscPlan("contract", qa);
    member = scenario.member;
  });

  after(async () => {
    await qa.cleanup();
  });

  it("POST /api/auth/login matches login envelope and omits secrets", async () => {
    const res = await agent()
      .post("/api/auth/login")
      .send({ username: member.user.username, password: member.password });

    assert.equal(res.status, 200);
    await validateSchema(loginResponseSchema, res.body, "login");
    assertNoSensitiveFields(res.body);
  });

  it("GET /api/auth/me matches me envelope and omits secrets", async () => {
    const res = await withAuthCookie(agent().get("/api/auth/me"), member.accessToken);
    assert.equal(res.status, 200);
    await validateSchema(meResponseSchema, res.body, "me");
    assertNoSensitiveFields(res.body);
  });

  it("GET /api/auth/me without cookie matches auth middleware error shape", async () => {
    const res = await agent().get("/api/auth/me");
    assert.equal(res.status, 401);
    await validateSchema(authMiddlewareErrorSchema, res.body, "auth-401");
    assertNoSensitiveFields(res.body);
  });

  it("GET /api/dashboard?framework=INVALID matches validation error shape", async () => {
    const res = await withAuthCookie(
      agent().get("/api/dashboard/?framework=INVALID"),
      member.accessToken,
    );
    assert.equal(res.status, 400);
    await validateSchema(validationErrorsSchema, res.body, "dashboard-400");
    assertNoSensitiveFields(res.body);
  });

  it("GET /api/project list matches success envelope", async () => {
    const res = await withAuthCookie(
      agent().get("/api/project/"),
      scenario.companyUser.accessToken,
    );
    assert.equal(res.status, 200);
    await validateSchema(projectListResponseSchema, res.body, "project-list");
    assertNoSensitiveFields(res.body);
  });

  it("GET /api/project/:id matches success envelope", async () => {
    const res = await withAuthCookie(
      agent().get(`/api/project/${scenario.project.id}`),
      scenario.companyUser.accessToken,
    );
    assert.equal(res.status, 200);
    await validateSchema(projectDetailResponseSchema, res.body, "project-detail");
    assertNoSensitiveFields(res.body);
  });

  it("GET /api/inbox/project-access matches success envelope", async () => {
    const res = await withAuthCookie(
      agent().get("/api/inbox/project-access?direction=received"),
      member.accessToken,
    );
    assert.equal(res.status, 200);
    await validateSchema(inboxListResponseSchema, res.body, "inbox-project-access");
    assertNoSensitiveFields(res.body);
  });

  it("GET /api/notification matches notification list contract", async () => {
    const res = await withAuthCookie(agent().get("/api/notification/"), member.accessToken);
    assert.equal(res.status, 200);
    await validateSchema(notificationListResponseSchema, res.body, "notifications");
    assertNoSensitiveFields(res.body);
    if (res.body.data.length > 0) {
      await validateSchema(notificationItemSchema, res.body.data[0], "notification-item");
    }
  });

  it("GET /api/dashboard?framework=BSC matches success envelope", async () => {
    const res = await withAuthCookie(
      agent().get("/api/dashboard/?framework=BSC"),
      member.accessToken,
    );
    assert.notEqual(res.status, 500);
    assert.equal(res.status, 200);
    await validateSchema(dashboardResponseSchema, res.body, "dashboard");
    assertNoSensitiveFields(res.body);
  });

  it("GET /api/strategy-plans/active matches active plan envelope", async () => {
    const res = await withAuthCookie(
      agent().get("/api/strategy-plans/active?framework=BSC"),
      scenario.companyUser.accessToken,
    );
    assert.equal(res.status, 200);
    await validateSchema(strategyPlanActiveResponseSchema, res.body, "strategy-active");
    assertNoSensitiveFields(res.body);
  });
});

describe("chat API response contracts", { concurrency: false }, () => {
  let qa;
  let memberToken;
  let originalAdd;
  let originalGetJobs;

  before(async () => {
    qa = new QaOwnedResources();
        const company = await createTestCompany("contract-chat", qa);
    const member = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "contract_chat",
    
      qa,
    });
    memberToken = member.accessToken;
  });

  after(async () => {
    await qa.cleanup();
  });

  beforeEach(() => {
    originalAdd = chatQueue.add;
    originalGetJobs = chatQueue.getJobs;
  });

  afterEach(() => {
    chatQueue.add = originalAdd;
    chatQueue.getJobs = originalGetJobs;
  });

  it("POST /api/chat matches enqueue contract", async () => {
    chatQueue.getJobs = async () => [];
    chatQueue.add = async (_name, _data, _opts) => ({ id: "contract-job-1" });

    const res = await withAuthCookie(
      agent().post("/api/chat").send({ userGoal: "contract test" }),
      memberToken,
    );

    assert.equal(res.status, 202);
    await validateSchema(chatEnqueueResponseSchema, res.body, "chat-enqueue");
    assertNoSensitiveFields(res.body);
  });
});
