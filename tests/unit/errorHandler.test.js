const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const errorHandler = require("../../src/middleware/errorHandler");

describe("errorHandler middleware", () => {
  it("returns generic message for 500 errors", () => {
    const res = {
      headersSent: false,
      statusCode: undefined,
      body: undefined,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    errorHandler({ statusCode: 500, message: "db exploded" }, {}, res, () => {});

    assert.equal(res.statusCode, 500);
    assert.equal(res.body.success, false);
    assert.equal(res.body.message, "خطای داخلی سرور رخ داده است");
    assert.equal(res.body.message.includes("db exploded"), false);
  });

  it("includes err.code and err.data for client errors", () => {
    const res = {
      headersSent: false,
      statusCode: undefined,
      body: undefined,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };

    errorHandler(
      {
        statusCode: 403,
        message: "Forbidden",
        code: "FORBIDDEN",
        data: { reason: "ROLE" },
      },
      {},
      res,
      () => {},
    );

    assert.equal(res.statusCode, 403);
    assert.equal(res.body.code, "FORBIDDEN");
    assert.deepEqual(res.body.data, { reason: "ROLE" });
  });
});
