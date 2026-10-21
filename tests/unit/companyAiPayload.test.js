const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  getCompanyBrandTitleForAi,
  omitCompanyNameForAi,
} = require("../../src/utils/companyAiPayload");

describe("companyAiPayload", () => {
  it("getCompanyBrandTitleForAi reads CompanyBasicInfo.brandTitle", () => {
    assert.equal(
      getCompanyBrandTitleForAi({
        name: "Internal DB Name",
        basicInfo: { brandTitle: "  Public Brand  " },
      }),
      "Public Brand",
    );
  });

  it("getCompanyBrandTitleForAi returns empty string when brandTitle missing", () => {
    assert.equal(getCompanyBrandTitleForAi({ name: "Internal" }), "");
    assert.equal(getCompanyBrandTitleForAi({ basicInfo: {} }), "");
    assert.equal(getCompanyBrandTitleForAi(null), "");
  });

  it("omitCompanyNameForAi removes top-level name only", () => {
    const input = {
      id: "c1",
      name: "Internal DB Name",
      industry: "Tech",
      basicInfo: { brandTitle: "Brand" },
    };
    const out = omitCompanyNameForAi(input);
    assert.equal(out.name, undefined);
    assert.equal(out.id, "c1");
    assert.equal(out.basicInfo.brandTitle, "Brand");
  });
});
