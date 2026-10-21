const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  isProfileFieldCompleted,
  buildProfileStatus,
} = require("../../src/utils/profileStatus");

describe("profileStatus helpers", () => {
  it("isProfileFieldCompleted detects filled basicInfo field", () => {
    const company = {
      basicInfo: { brandTitle: "  Acme  " },
    };
    assert.equal(
      isProfileFieldCompleted(company, "COMPANY_BASIC_INFO.brandTitle"),
      true,
    );
    assert.equal(
      isProfileFieldCompleted(company, "COMPANY_BASIC_INFO.nationalId"),
      false,
    );
  });

  it("isProfileFieldCompleted checks COMPANY_ADMIN_DATA nested keys", () => {
    const company = {
      companyAdminData: {
        data: { financeInformation: "filled" },
      },
    };
    assert.equal(
      isProfileFieldCompleted(company, "COMPANY_ADMIN_DATA.financeInformation"),
      true,
    );
  });

  it("buildProfileStatus aggregates missing models", () => {
    const company = { basicInfo: { brandTitle: "" } };
    const status = buildProfileStatus(company, [
      { profileFieldKey: "COMPANY_BASIC_INFO.brandTitle" },
      { profileFieldKey: "COMPANY_BASIC_INFO.nationalId" },
    ]);

    assert.equal(status.disabled, true);
    assert.equal(status.missingModels.length, 1);
    assert.equal(status.missingModels[0].key, "COMPANY_BASIC_INFO");
  });
});
