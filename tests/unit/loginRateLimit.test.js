const { describe, it, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { ipKeyGenerator } = require("express-rate-limit");

const modulePath = require.resolve("../../src/middleware/loginRateLimit");

describe("loginRateLimit key generation", () => {
  afterEach(() => {
    delete require.cache[modulePath];
  });

  it("uses raw IPv4 in the rate-limit key", () => {
    const { loginRateLimitKeyFromRequest } = require("../../src/middleware/loginRateLimit");
    const key = loginRateLimitKeyFromRequest({
      ip: "203.0.113.10",
      body: { username: "User.A" },
    });
    assert.equal(key, "login:203.0.113.10:user.a");
  });

  it("uses ipKeyGenerator CIDR form for IPv6", () => {
    const { loginRateLimitKeyFromRequest } = require("../../src/middleware/loginRateLimit");
    const ip = "2001:db8:abcd:0012:0000:0000:0000:0001";
    const key = loginRateLimitKeyFromRequest({
      ip,
      body: { username: "alice" },
    });
    assert.equal(key, `login:${ipKeyGenerator(ip)}:alice`);
    assert.match(key, /login:2001:db8:abcd::\/56:alice/);
  });

  it("maps distinct IPv6 hosts in the same /56 subnet to one IP key", () => {
    const { resolveLoginRateLimitIpKey } = require("../../src/middleware/loginRateLimit");
    const a = "2001:db8:abcd:0012:0000:0000:0000:0001";
    const b = "2001:db8:abcd:0012:ffff:ffff:ffff:ffff";
    assert.equal(resolveLoginRateLimitIpKey(a), resolveLoginRateLimitIpKey(b));
  });

  it("uses different IP keys for IPv6 addresses outside the same /56 subnet", () => {
    const { resolveLoginRateLimitIpKey } = require("../../src/middleware/loginRateLimit");
    const subnetA = resolveLoginRateLimitIpKey("2001:db8:abcd:0012::1");
    const subnetB = resolveLoginRateLimitIpKey("2001:db8:abce:0012::1");
    assert.notEqual(subnetA, subnetB);
  });

  it("normalizes username: trim and lowercase", () => {
    const { normalizeLoginUsername, loginRateLimitKeyFromRequest } =
      require("../../src/middleware/loginRateLimit");
    assert.equal(normalizeLoginUsername("  Foo@Bar  "), "foo@bar");
    const key = loginRateLimitKeyFromRequest({
      ip: "127.0.0.1",
      body: { username: "  Foo@Bar  " },
    });
    assert.equal(key, "login:127.0.0.1:foo@bar");
  });

  it("uses __missing__ when username is absent", () => {
    const { loginRateLimitKeyFromRequest } = require("../../src/middleware/loginRateLimit");
    const key = loginRateLimitKeyFromRequest({
      ip: "127.0.0.1",
      body: {},
    });
    assert.equal(key, "login:127.0.0.1:__missing__");
  });

  it("does not log ERR_ERL_KEY_GEN_IPV6 when the limiter is built", () => {
    const logged = [];
    const originalError = console.error;
    console.error = (...args) => {
      logged.push(args.join(" "));
      originalError(...args);
    };
    try {
      delete require.cache[modulePath];
      require("../../src/middleware/loginRateLimit");
      assert.ok(
        !logged.some((line) => line.includes("ERR_ERL_KEY_GEN_IPV6")),
        `unexpected validation error: ${logged.join("\n")}`,
      );
    } finally {
      console.error = originalError;
      delete require.cache[modulePath];
    }
  });
});
