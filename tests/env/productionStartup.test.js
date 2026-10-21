const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const NODE = process.execPath;

function runNode(args, envOverrides = {}, opts = {}) {
  const env = {
    ...process.env,
    ...envOverrides,
  };
  delete env.ADMIN_COOKIE_SECRET;

  return spawnSync(NODE, args, {
    cwd: ROOT,
    env,
    encoding: "utf8",
    timeout: opts.timeout ?? 25_000,
    ...opts,
  });
}

describe("production startup env behavior (child process)", { concurrency: false }, () => {
  it("admin resolveAdminCookieSecret exits with clear message when NODE_ENV=production and secret missing", () => {
    const script = `
      import { resolveAdminCookieSecret } from './src/admin-env.mjs';
      resolveAdminCookieSecret({ NODE_ENV: 'production' });
      process.exit(0);
    `;
    const result = runNode(
      ["--input-type=module", "-e", script],
      { NODE_ENV: "production" },
    );

    assert.notEqual(result.status, 0, "expected non-zero exit");
    const combined = `${result.stderr || ""}${result.stdout || ""}`;
    assert.match(
      combined,
      /ADMIN_COOKIE_SECRET must be set when NODE_ENV=production/i,
      `expected fatal admin message, got: ${combined.slice(0, 500)}`,
    );
  });

  it("server.js exits when DATABASE_URL is unreachable (production)", () => {
    const result = runNode(["server.js"], {
      NODE_ENV: "production",
      DATABASE_URL: "mysql://ci_user:ci_pass@127.0.0.1:59999/nonexistent_db",
      ACCESS_TOKEN_SECRET_KEY: "ci-access-secret-min-32-chars-long!!",
      REFRESH_TOKEN_SECRET_KEY: "ci-refresh-secret-min-32-chars-long!",
      REDIS_HOST: "127.0.0.1",
      REDIS_PORT: "6379",
      RECAPTCHA_SKIP: "true",
    });

    assert.notEqual(result.status, 0, "server should fail DB connect");
    const combined = `${result.stderr || ""}${result.stdout || ""}`;
    assert.match(
      combined,
      /Failed to connect to database|ECONNREFUSED|connect/i,
      `expected DB failure message, got: ${combined.slice(0, 800)}`,
    );
  });

  it("JWT sign fails at runtime when ACCESS_TOKEN_SECRET_KEY is empty (no upfront validation)", () => {
    const script = `
      process.env.ACCESS_TOKEN_SECRET_KEY = '';
      const { signAccessToken } = require('./src/utils/auth');
      try {
        signAccessToken({ userId: 'u1', role: 'MEMBER' });
        process.exit(42);
      } catch (err) {
        console.error(err.message || err);
        process.exit(1);
      }
    `;
    const result = runNode(["-e", script], {
      NODE_ENV: "production",
    });

    assert.notEqual(result.status, 42, "sign must not succeed with empty secret");
    const combined = `${result.stderr || ""}${result.stdout || ""}`;
    assert.match(
      combined,
      /secret|must be|defined|key/i,
      `expected jwt error hint, got: ${combined.slice(0, 500)}`,
    );
  });

  it("documents: main API boot does not validate JWT secrets before listen", () => {
    const script = `
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = process.env.DATABASE_URL || 'mysql://user:pass@127.0.0.1:3306/db';
      delete process.env.ACCESS_TOKEN_SECRET_KEY;
      delete process.env.REFRESH_TOKEN_SECRET_KEY;
      try {
        require('./src/app');
        console.log('APP_LOADED_WITHOUT_JWT_SECRETS');
        process.exit(0);
      } catch (err) {
        console.error('APP_LOAD_CRASH', err.message);
        process.exit(2);
      }
    `;
    const result = runNode(["-e", script], {
      RECAPTCHA_SKIP: "true",
    });

    const combined = `${result.stderr || ""}${result.stdout || ""}`;
    if (combined.includes("APP_LOADED_WITHOUT_JWT_SECRETS")) {
      assert.equal(result.status, 0);
      return;
    }
    assert.fail(
      `expected app to load without JWT env (document gap), got status=${result.status}: ${combined.slice(0, 600)}`,
    );
  });
});
