const assert = require("node:assert/strict");

const SENSITIVE_KEY_PATTERN =
  /^(password|passwordhash|hash|token|refreshtoken|access_token|refresh_token|tokenhash)$/i;

function assertNoSensitiveFields(value, path = "body") {
  if (value === null || value === undefined) {
    return;
  }

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      assertNoSensitiveFields(value[i], `${path}[${i}]`);
    }
    return;
  }

  if (typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      assert.ok(
        !SENSITIVE_KEY_PATTERN.test(key),
        `sensitive field leaked at ${path}.${key}`,
      );
      assertNoSensitiveFields(nested, `${path}.${key}`);
    }
  }
}

module.exports = { assertNoSensitiveFields, SENSITIVE_KEY_PATTERN };
