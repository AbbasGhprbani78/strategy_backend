const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  resolveAiHttpStatus,
  isNonRetryableAiGatewayError,
} = require("../../src/utils/analysisAiErrors");

describe("analysisAiErrors", () => {
  it("detects 504 as non-retryable gateway error", () => {
    const err = new Error("Request failed with status code 504");
    err.statusCode = 504;
    assert.equal(isNonRetryableAiGatewayError(err), true);
    assert.equal(resolveAiHttpStatus(err), 504);
  });

  it("allows retry for generic network errors", () => {
    const err = new Error("socket hang up");
    assert.equal(isNonRetryableAiGatewayError(err), false);
  });
});
