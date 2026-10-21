const { describe, it, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { agent } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const { resetLoginRateLimitStore } = require("../../src/middleware/loginRateLimit");

describe("POST /api/auth/login rate limiter", { concurrency: false }, () => {
  let qa;

  let userA;
  let userB;
  const originalMax = process.env.LOGIN_RATE_LIMIT_MAX;
  const originalWindow = process.env.LOGIN_RATE_LIMIT_WINDOW_MS;

  before(async () => {
    qa = new QaOwnedResources();
    const company = await createTestCompany("login-rate", qa);
    userA = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "rate_user_a",
    
      qa,
    });
    userB = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "rate_user_b",
    
      qa,
    });
  });

  beforeEach(async () => {
    process.env.LOGIN_RATE_LIMIT_MAX = "2";
    process.env.LOGIN_RATE_LIMIT_WINDOW_MS = "1000";
    await resetLoginRateLimitStore();
  });

  after(async () => {
    process.env.LOGIN_RATE_LIMIT_MAX = originalMax;
    process.env.LOGIN_RATE_LIMIT_WINDOW_MS = originalWindow;
    await resetLoginRateLimitStore();
    await qa.cleanup();
  });

  const failedLogin = (username) =>
    agent()
      .post("/api/auth/login")
      .send({ username, password: "wrong-password-for-rate-test" });

  it("does not emit express-rate-limit IPv6 keyGenerator warnings on login", async () => {
    const logged = [];
    const originalError = console.error;
    console.error = (...args) => {
      logged.push(args.join(" "));
      originalError(...args);
    };
    try {
      await failedLogin(userA.user.username);
      assert.ok(
        !logged.some((line) => line.includes("ERR_ERL_KEY_GEN_IPV6")),
      );
      assert.ok(
        !logged.some((line) =>
          line.includes("ERR_ERL_CREATED_IN_REQUEST_HANDLER"),
        ),
      );
    } finally {
      console.error = originalError;
    }
  });

  it("returns 429 after max failed attempts with Retry-After", async () => {
    assert.ok([403, 404].includes((await failedLogin(userA.user.username)).status));
    assert.ok([403, 404].includes((await failedLogin(userA.user.username)).status));

    const blocked = await failedLogin(userA.user.username);
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.success, false);
    assert.ok(blocked.headers["retry-after"]);
  });

  it("does not count successful login toward failed-attempt limit", async () => {
    await failedLogin(userA.user.username);

    const success = await agent()
      .post("/api/auth/login")
      .send({ username: userA.user.username, password: userA.password });
    assert.equal(success.status, 200);

    const afterSuccessFail = await failedLogin(userA.user.username);
    assert.notEqual(afterSuccessFail.status, 429);
  });

  it("isolates limits per username", async () => {
    await failedLogin(userA.user.username);
    await failedLogin(userA.user.username);
    const blockedA = await failedLogin(userA.user.username);
    assert.equal(blockedA.status, 429);

    const userBAttempt = await failedLogin(userB.user.username);
    assert.notEqual(userBAttempt.status, 429);
  });

  it("allows login again after window expires", async () => {
    await failedLogin(userA.user.username);
    await failedLogin(userA.user.username);
    assert.equal((await failedLogin(userA.user.username)).status, 429);

    await new Promise((resolve) => setTimeout(resolve, 1100));
    await resetLoginRateLimitStore();

    const afterWindow = await failedLogin(userA.user.username);
    assert.notEqual(afterWindow.status, 429);
  });
});
