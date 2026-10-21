const { describe, it, mock, afterEach, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const axios = require("axios");
const { agent } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const errorHandler = require("../../src/middleware/errorHandler");
const { syncIndustryInsightService } = require("../../src/services/IndustryInsightService");
const { resetLoginRateLimitStore } = require("../../src/middleware/loginRateLimit");

const SENSITIVE_MARKERS = [
  "eyJhbGciOi",
  "refresh_token=",
  "access_token=",
  "WrongPasswordForLogTest!",
  "SuperSecretPassword123!",
  "recaptcha-token-should-not-log",
  "executiveInsight full text",
  "Authorization: Bearer",
];

const captureConsole = () => {
  const logs = [];
  const sinks = ["log", "info", "debug", "error", "warn"];
  const originals = {};
  for (const level of sinks) {
    originals[level] = console[level];
    console[level] = (...args) => {
      logs.push(args.map(String).join(" "));
    };
  }
  return {
    logs,
    restore: () => {
      for (const level of sinks) {
        console[level] = originals[level];
      }
    },
  };
};

const assertNoSensitiveLogs = (logs) => {
  for (const marker of SENSITIVE_MARKERS) {
    assert.equal(
      logs.some((line) => line.includes(marker)),
      false,
      `unexpected sensitive log marker: ${marker}`,
    );
  }
};

describe("log leakage guards", { concurrency: false }, () => {
  let qa;

  afterEach(() => {
    mock.restoreAll();
  });

  beforeEach(async () => {
    qa = new QaOwnedResources();
    await resetLoginRateLimitStore();
  });

  it("failed login does not log submitted password", async () => {
    const company = await createTestCompany("log-leak-fail", qa);
    const user = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "log_leak_user",
    
      qa,
    });

    const { logs, restore } = captureConsole();
    await agent().post("/api/auth/login").send({
      username: user.user.username,
      password: "WrongPasswordForLogTest!",
    });
    restore();
    assertNoSensitiveLogs(logs);

    await qa.cleanup();
  });

  it("successful login does not log JWT or refresh token", async () => {
    const company = await createTestCompany("log-leak-ok", qa);
    const user = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "log_leak_ok",
    
      qa,
    });

    const { logs, restore } = captureConsole();
    const res = await agent()
      .post("/api/auth/login")
      .send({ username: user.user.username, password: user.password });
    restore();

    assert.equal(res.status, 200);
    assertNoSensitiveLogs(logs);

    await qa.cleanup();
  });

  it("refresh does not log refresh token cookie value", async () => {
    const company = await createTestCompany("log-leak-refresh", qa);
    const user = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "log_leak_refresh",
    
      qa,
    });

    const loginRes = await agent()
      .post("/api/auth/login")
      .send({ username: user.user.username, password: user.password });
    const cookie = loginRes.headers["set-cookie"];

    const { logs, restore } = captureConsole();
    await agent().post("/api/auth/refresh").set("Cookie", cookie);
    restore();
    assertNoSensitiveLogs(logs);

    await qa.cleanup();
  });

  it("recaptcha verify does not log token or response payload", async () => {
    const modulePath = require.resolve("../../src/utils/recaptchaVerify");
    delete require.cache[modulePath];

    const { logs, restore } = captureConsole();
    mock.method(axios, "post", async () => ({
      data: { success: true, hostname: "example.com" },
    }));
    process.env.RECAPTCHA_SECRET_KEY = "secret";
    process.env.RECAPTCHA_SKIP = "false";
    const { verifyRecaptchaToken } = require("../../src/utils/recaptchaVerify");
    await verifyRecaptchaToken("recaptcha-token-should-not-log");
    restore();
    delete require.cache[modulePath];

    assertNoSensitiveLogs(logs);
  });

  it("IndustryInsightService success does not log AI response body", async () => {
    const company = await createTestCompany("log-industry", qa);
    const prisma = require("../../src/prismaClient");
    await prisma.company.update({
      where: { id: company.id },
      data: { industry: "__qa_test__Industry" },
    });
    await prisma.companyBasicInfo.create({
      data: { companyId: company.id, brandTitle: "Brand", region: "IRAN" },
    });

    mock.method(axios, "post", async () => ({
      status: 200,
      data: { executiveInsight: "executiveInsight full text secret" },
    }));

    const { logs, restore } = captureConsole();
    await syncIndustryInsightService(company.id);
    restore();
    assertNoSensitiveLogs(logs);

    await prisma.industryInsight.deleteMany({});
    await prisma.companyBasicInfo.deleteMany({ where: { companyId: company.id } });
    await qa.cleanup();
  });

  it("IndustryInsightService 5xx does not log response data or request payload", async () => {
    const company = await createTestCompany("log-industry-5xx", qa);
    const prisma = require("../../src/prismaClient");
    await prisma.company.update({
      where: { id: company.id },
      data: { industry: "__qa_test__Industry5xx" },
    });
    await prisma.companyBasicInfo.create({
      data: { companyId: company.id, brandTitle: "Brand", region: "IRAN" },
    });

    mock.method(axios, "post", async () => {
      const err = new Error("upstream failure");
      err.response = {
        status: 503,
        data: { executiveInsight: "executiveInsight full text" },
        headers: { authorization: "Bearer secret-token" },
      };
      err.config = {
        headers: { Authorization: "Bearer secret-token" },
        data: '{"company":"leak"}',
      };
      err.isAxiosError = true;
      throw err;
    });

    const { logs, restore } = captureConsole();
    await syncIndustryInsightService(company.id);
    restore();
    assertNoSensitiveLogs(logs);
    assert.equal(logs.some((l) => l.includes("executiveInsight full text")), false);
    assert.equal(logs.some((l) => l.includes("Authorization")), false);

    await prisma.companyBasicInfo.deleteMany({ where: { companyId: company.id } });
    await qa.cleanup();
  });

  it("errorHandler does not log axios config headers", () => {
    const { logs, restore } = captureConsole();
    const res = {
      headersSent: false,
      statusCode: undefined,
      body: undefined,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    errorHandler(
      {
        message: "upstream",
        statusCode: 502,
        config: { headers: { Authorization: "Bearer secret-token" } },
        response: { data: { executiveInsight: "executiveInsight full text" } },
      },
      {},
      res,
      () => {},
    );
    restore();

    assertNoSensitiveLogs(logs);
    assert.equal(logs.some((l) => l.includes("Authorization")), false);
  });
});
