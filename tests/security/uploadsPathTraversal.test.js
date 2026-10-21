const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { agent } = require("../helpers/testApp");

describe("/uploads static path traversal", () => {
  const payloads = [
    "/uploads/../package.json",
    "/uploads/file/../../package.json",
    "/uploads/%2e%2e/package.json",
    "/uploads/file/..%2f..%2fpackage.json",
    "/uploads/file\\..\\..\\package.json",
  ];

  for (const path of payloads) {
    it(`blocks or misses traversal path ${path}`, async () => {
      const res = await agent().get(path);
      assert.ok([403, 404].includes(res.status));
      const body = String(res.text || "");
      assert.equal(body.includes('"dependencies"'), false);
      assert.equal(body.includes('"@prisma/client"'), false);
    });
  }
});
