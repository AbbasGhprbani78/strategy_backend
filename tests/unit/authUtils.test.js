const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
require("dotenv").config();
const {
  hashPassword,
  comparePassword,
  signAccessToken,
  signRefreshToken,
  verifyToken,
  hashToken,
} = require("../../src/utils/auth");

describe("auth utils", () => {
  it("hashes and verifies passwords", async () => {
    const hash = await hashPassword("SecretPass1!");
    assert.notEqual(hash, "SecretPass1!");
    assert.equal(await comparePassword("SecretPass1!", hash), true);
    assert.equal(await comparePassword("wrong", hash), false);
  });

  it("signs and verifies access token", () => {
    const token = signAccessToken({ userId: "u1", role: "MEMBER" });
    const decoded = verifyToken(token, process.env.ACCESS_TOKEN_SECRET_KEY);
    assert.equal(decoded.userId, "u1");
    assert.equal(decoded.role, "MEMBER");
  });

  it("refresh token includes jti and verifies", () => {
    const token = signRefreshToken({ userId: "u1" });
    const decoded = verifyToken(token, process.env.REFRESH_TOKEN_SECRET_KEY);
    assert.equal(decoded.userId, "u1");
    assert.ok(decoded.jti);
  });

  it("hashToken is deterministic sha256 hex", () => {
    const a = hashToken("sample-token");
    const b = hashToken("sample-token");
    assert.equal(a, b);
    assert.match(a, /^[a-f0-9]{64}$/);
  });
});
