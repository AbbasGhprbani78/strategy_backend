const { describe, it, before, after } = require("node:test");
const assert = require("node:assert/strict");
require("dotenv").config();
const jwt = require("jsonwebtoken");
const prisma = require("../../src/prismaClient");
const { agent, withAuthCookie } = require("../helpers/testApp");
const {
  createTestUser,
  createTestCompany,
  QaOwnedResources,
} = require("../helpers/testFixtures");
const {
  signRefreshToken,
  hashToken,
} = require("../../src/utils/auth");
const { createRefreshToken } = require("../../src/repositories/userRepository");
const { withCookies } = require("./helpers/securityTestHelpers");

describe("JWT and refresh token security", { concurrency: false }, () => {
  let qa;

  let member;

  before(async () => {
    qa = new QaOwnedResources();
        const company = await createTestCompany("jwt-sec", qa);
    member = await createTestUser({
      role: "MEMBER",
      companyId: company.id,
      usernameLabel: "jwt_member",
    
      qa,
    });
  });

  after(async () => {
    await qa.cleanup();
  });

  it("rejects expired access token", async () => {
    const expired = jwt.sign(
      { userId: member.user.id, role: "MEMBER" },
      process.env.ACCESS_TOKEN_SECRET_KEY,
      { expiresIn: "-1s" },
    );
    const res = await withAuthCookie(agent().get("/api/auth/me"), expired);
    assert.equal(res.status, 401);
  });

  it("rejects access token signed with wrong secret", async () => {
    const bad = jwt.sign(
      { userId: member.user.id, role: "MEMBER" },
      "totally-wrong-secret",
    );
    const res = await withAuthCookie(agent().get("/api/auth/me"), bad);
    assert.equal(res.status, 401);
  });

  it("rejects alg=none forged token", async () => {
    const header = Buffer.from(
      JSON.stringify({ alg: "none", typ: "JWT" }),
    ).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({
        userId: member.user.id,
        role: "SUPER_ADMIN",
      }),
    ).toString("base64url");
    const token = `${header}.${payload}.`;

    const res = await withAuthCookie(agent().get("/api/auth/me"), token);
    assert.equal(res.status, 401);
  });

  it("ignores elevated role claim in token; uses DB role on /api/auth/me", async () => {
    const token = jwt.sign(
      { userId: member.user.id, role: "COMPANY" },
      process.env.ACCESS_TOKEN_SECRET_KEY,
    );
    const res = await withAuthCookie(agent().get("/api/auth/me"), token);
    assert.equal(res.status, 200);
    assert.equal(res.body.data?.role, "MEMBER");
  });

  it("rejects valid-shaped token when user was deleted", async () => {
    const ghost = await createTestUser({
      role: "MEMBER",
      companyId: member.user.companyId,
      usernameLabel: "jwt_ghost",
    
      qa,
    });
    const token = ghost.accessToken;
    await prisma.user.delete({ where: { id: ghost.user.id } });

    const res = await withAuthCookie(agent().get("/api/auth/me"), token);
    assert.equal(res.status, 401);
  });

  it("rejects reused refresh token after rotation", async () => {
    const refresh = signRefreshToken({
      userId: member.user.id,
      role: "MEMBER",
    });
    await createRefreshToken(member.user.id, refresh);

    const first = await withCookies(agent().post("/api/auth/refresh"), {
      refresh_token: refresh,
    });
    assert.equal(first.status, 200);

    const second = await withCookies(agent().post("/api/auth/refresh"), {
      refresh_token: refresh,
    });
    assert.equal(second.status, 401);
  });

  it("rejects refresh after logout revoked the token", async () => {
    const refresh = signRefreshToken({
      userId: member.user.id,
      role: "MEMBER",
    });
    await createRefreshToken(member.user.id, refresh);

    const logout = await withCookies(agent().post("/api/auth/logout"), {
      refresh_token: refresh,
    });
    assert.equal(logout.status, 200);

    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refresh) },
    });
    assert.equal(stored.revoked, true);

    const refreshAgain = await withCookies(agent().post("/api/auth/refresh"), {
      refresh_token: refresh,
    });
    assert.equal(refreshAgain.status, 401);
  });
});
