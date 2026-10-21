const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { agent } = require("../helpers/testApp");

describe("health and routing", () => {
  it("GET /test returns OK", async () => {
    const res = await agent().get("/test");
    assert.equal(res.status, 200);
    assert.equal(res.text, "OK");
  });

  it("unknown API path returns 404 JSON without stack trace", async () => {
    const res = await agent().get("/api/does-not-exist-route");
    assert.equal(res.status, 404);
    assert.equal(res.body.success, undefined);
    assert.ok(res.body.message);
    assert.equal(res.body.stack, undefined);
  });
});
