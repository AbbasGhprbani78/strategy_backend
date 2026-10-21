import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveAdminCookieSecret } from "../../src/admin-env.mjs";

describe("resolveAdminCookieSecret", () => {
  it("returns configured secret when ADMIN_COOKIE_SECRET is set", () => {
    const secret = resolveAdminCookieSecret({
      ADMIN_COOKIE_SECRET: "  configured-secret  ",
      NODE_ENV: "development",
    });
    assert.equal(secret, "configured-secret");
  });

  it("generates ephemeral secret in non-production when unset", () => {
    const secret = resolveAdminCookieSecret({
      NODE_ENV: "development",
    });
    assert.match(secret, /^[a-f0-9]{64}$/);
  });
});
