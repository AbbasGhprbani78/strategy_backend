const { describe, it, mock, afterEach } = require("node:test");
const assert = require("node:assert/strict");

describe("recaptchaVerify", () => {
  const modulePath = require.resolve("../../src/utils/recaptchaVerify");

  afterEach(() => {
    mock.restoreAll();
    delete require.cache[modulePath];
  });

  it("isRecaptchaEnabled is false when RECAPTCHA_SKIP=true", () => {
    const originalSkip = process.env.RECAPTCHA_SKIP;
    process.env.RECAPTCHA_SKIP = "true";
    const { isRecaptchaEnabled, isRecaptchaSkip } = require("../../src/utils/recaptchaVerify");
    assert.equal(isRecaptchaSkip(), true);
    assert.equal(isRecaptchaEnabled(), false);
    process.env.RECAPTCHA_SKIP = originalSkip;
    delete require.cache[modulePath];
  });

  it("verifyRecaptchaToken does not log Google response body", async () => {
    const axios = require("axios");
    const originalSkip = process.env.RECAPTCHA_SKIP;
    const originalSecret = process.env.RECAPTCHA_SECRET_KEY;
    process.env.RECAPTCHA_SKIP = "false";
    process.env.RECAPTCHA_SECRET_KEY = "test-secret";

    const logs = [];
    const originalLog = console.log;
    console.log = (...args) => {
      logs.push(args.map(String).join(" "));
    };

    mock.method(axios, "post", async () => ({
      data: { success: true, score: 0.9, challenge_ts: "2020" },
    }));

    delete require.cache[modulePath];
    const { verifyRecaptchaToken } = require("../../src/utils/recaptchaVerify");
    await verifyRecaptchaToken("recaptcha-token-value");

    console.log = originalLog;
    const leaked = logs.some(
      (line) =>
        line.includes("challenge_ts") ||
        line.includes("recaptcha-token-value") ||
        line.includes('"success":true'),
    );
    assert.equal(leaked, false);

    process.env.RECAPTCHA_SKIP = originalSkip;
    process.env.RECAPTCHA_SECRET_KEY = originalSecret;
    delete require.cache[modulePath];
  });

  it("verifyRecaptchaToken posts to Google siteverify", async () => {
    const axios = require("axios");
    const originalSkip = process.env.RECAPTCHA_SKIP;
    const originalSecret = process.env.RECAPTCHA_SECRET_KEY;
    process.env.RECAPTCHA_SKIP = "false";
    process.env.RECAPTCHA_SECRET_KEY = "test-secret";

    mock.method(axios, "post", async () => ({
      data: { success: true, score: 0.9 },
    }));

    delete require.cache[modulePath];
    const { verifyRecaptchaToken } = require("../../src/utils/recaptchaVerify");
    const result = await verifyRecaptchaToken("token-value");

    assert.equal(result.success, true);
    assert.equal(axios.post.mock.calls.length, 1);
    assert.match(String(axios.post.mock.calls[0].arguments[0]), /siteverify/);

    process.env.RECAPTCHA_SKIP = originalSkip;
    process.env.RECAPTCHA_SECRET_KEY = originalSecret;
    delete require.cache[modulePath];
  });
});
