const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const normalizeFormData = require("../../src/utils/normalizeFormData");

describe("normalizeFormData", () => {
  it("coerces basicInfo boolean and number fields", () => {
    const result = normalizeFormData("basicInfo", {
      isListed: "true",
      totalPersonnelCount: "42",
      untouched: "keep",
    });

    assert.equal(result.isListed, true);
    assert.equal(result.totalPersonnelCount, 42);
    assert.equal(result.untouched, "keep");
  });

  it("parses manager date fields", () => {
    const result = normalizeFormData("managers", {
      companyWorkExperience: "5",
      isBoardMember: "false",
    });

    assert.equal(result.companyWorkExperience, 5);
    assert.equal(result.isBoardMember, false);
  });

  it("leaves unknown section fields unchanged", () => {
    const input = { custom: "value" };
    assert.deepEqual(normalizeFormData("unknownSection", input), input);
  });
});
