/**
 * Company display name for AI / LLM payloads.
 * Must not use Company.name — only CompanyBasicInfo.brandTitle.
 */
const getCompanyBrandTitleForAi = (company) => {
  const raw = company?.basicInfo?.brandTitle;
  if (raw === undefined || raw === null) {
    return "";
  }
  const trimmed = String(raw).trim();
  return trimmed;
};

/**
 * Strip Company.name from a company record before sending to AI.
 */
const omitCompanyNameForAi = (companyRecord) => {
  if (
    !companyRecord ||
    typeof companyRecord !== "object" ||
    Array.isArray(companyRecord)
  ) {
    return companyRecord;
  }

  const { name: _companyName, ...rest } = companyRecord;
  return rest;
};

module.exports = {
  getCompanyBrandTitleForAi,
  omitCompanyNameForAi,
};
