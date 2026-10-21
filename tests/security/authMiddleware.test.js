const { describe, it, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");
require("dotenv").config();
const jwt = require("jsonwebtoken");
const prisma = require("../../src/prismaClient");
const auth = require("../../src/middleware/auth");

describe("auth middleware", () => {
  afterEach(() => {
    mock.restoreAll();
  });

  const runAuth = async (req) => {
    let statusCode;
    let body;
    const res = {
      status(code) {
        statusCode = code;
        return this;
      },
      json(payload) {
        body = payload;
        return this;
      },
    };
    let nextCalled = false;
    await auth(req, res, () => {
      nextCalled = true;
    });
    return { statusCode, body, nextCalled, req };
  };

  it("rejects missing access_token cookie", async () => {
    const result = await runAuth({ cookies: {} });
    assert.equal(result.nextCalled, false);
    assert.equal(result.statusCode, 401);
  });

  it("rejects tampered token", async () => {
    const token = jwt.sign({ userId: "u1", role: "MEMBER" }, "wrong-secret");
    const result = await runAuth({ cookies: { access_token: token } });
    assert.equal(result.nextCalled, false);
    assert.equal(result.statusCode, 401);
  });

  it("attaches prisma user and calls next for valid token", async () => {
    const originalFindUnique = prisma.user.findUnique;
    prisma.user.findUnique = mock.fn(async () => ({
      id: "u-valid",
      role: "COMPANY",
      companyId: "co-1",
    }));

    try {
      const token = jwt.sign(
        { userId: "u-valid", role: "COMPANY" },
        process.env.ACCESS_TOKEN_SECRET_KEY,
      );
      const result = await runAuth({ cookies: { access_token: token } });
      assert.equal(result.nextCalled, true);
      assert.equal(result.req.user.id, "u-valid");
      assert.equal(result.req.user.role, "COMPANY");
    } finally {
      prisma.user.findUnique = originalFindUnique;
    }
  });
});
