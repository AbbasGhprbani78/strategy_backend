const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.join(__dirname, "..", "..");
const SRC_DIR = path.join(ROOT, "src");

/** Env vars read under src/ (static scan; excludes runtime assignments to TMP/TEMP). */
const REQUIRED_IN_ENV_EXAMPLE = [
  "ACCESS_TOKEN_SECRET_KEY",
  "ADMIN_COOKIE_SECRET",
  "ADMIN_JS_TMP_DIR",
  "ADMIN_PORT",
  "ADMIN_ROOT_PATH",
  "LOGIN_RATE_LIMIT_MAX",
  "LOGIN_RATE_LIMIT_WINDOW_MS",
  "PROJECT_PLAN_AI_URL",
  "RECAPTCHA_SECRET_KEY",
  "RECAPTCHA_SKIP",
  "REDIS_HOST",
  "REDIS_PORT",
  "REFRESH_TOKEN_SECRET_KEY",
  "STRATEGY_AI_MOCK",
  "STRATEGY_AI_URL",
];

function collectProcessEnvKeysFromDir(dir) {
  const keys = new Set();
  const stack = [dir];

  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
        continue;
      }
      if (!/\.(js|mjs|jsx|ts|tsx)$/.test(entry.name)) continue;
      const text = fs.readFileSync(full, "utf8");
      const re = /process\.env\.([A-Z0-9_]+)/g;
      let match;
      while ((match = re.exec(text)) !== null) {
        keys.add(match[1]);
      }
    }
  }

  for (const runtimeAssigned of ["TMP", "TEMP", "TMPDIR"]) {
    keys.delete(runtimeAssigned);
  }

  /** Set only in tests to inject failures inside real $transaction callbacks. */
  for (const testOnly of ["FORM_COLLAB_TEST_FAIL", "ALLOW_FORM_COLLAB_TEST_INJECTION"]) {
    keys.delete(testOnly);
  }

  return keys;
}

function parseEnvExampleKeys(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const keys = new Set();
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    keys.add(trimmed.slice(0, eq).trim());
  }
  return keys;
}

describe("env example coverage (src process.env)", () => {
  it(".env.example documents every process.env key used under src/", () => {
    const usedInSrc = collectProcessEnvKeysFromDir(SRC_DIR);
    const documented = parseEnvExampleKeys(path.join(ROOT, ".env.example"));

    const missing = [...usedInSrc].filter((k) => !documented.has(k)).sort();
    assert.equal(
      missing.length,
      0,
      `Add to .env.example: ${missing.join(", ")}`,
    );
  });

  it("documents app-level env vars referenced outside src/ but required for deploy", () => {
    const documented = parseEnvExampleKeys(path.join(ROOT, ".env.example"));
    for (const key of ["DATABASE_URL", "NODE_ENV", "PORT"]) {
      assert.ok(documented.has(key), `${key} must be in .env.example`);
    }
  });

  it("includes critical secrets placeholders", () => {
    const documented = parseEnvExampleKeys(path.join(ROOT, ".env.example"));
    for (const key of REQUIRED_IN_ENV_EXAMPLE) {
      assert.ok(documented.has(key), `${key} must be in .env.example`);
    }
  });
});
