const axios = require("axios");
const prisma = require("../prismaClient");
const { logSafeError } = require("../utils/safeLog");
const { buildRatorAiUrl } = require("../config/ratorAiUrl");
const { getCompanyBrandTitleForAi } = require("../utils/companyAiPayload");

const formatRegion = (region) => {
  if (region === "INTERNATIONAL") return "International";
  return "Iran";
};

const buildIndustryInsightPayload = (company) => {
  const industry = company.industry.trim();
  const region = formatRegion(company.basicInfo?.region);

  return {
    organization_id: company.id,
    industry,
    region,
    company_profile: {
      basicInfo: {
        companyName: getCompanyBrandTitleForAi(company),
        industry,
        region,
      },
      productServices: company.productServices.map((item) => item.name),
      markets: company.markets.map((item) => item.marketName),
      resourceCapabilities: company.resourceCapabilities.map(
        (item) => item.capability,
      ),
    },
  };
};

const syncIndustryInsightService = async (companyId) => {
  if (!companyId) {
    return null;
  }

  try {
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        industry: true,
        basicInfo: {
          select: {
            brandTitle: true,
            region: true,
          },
        },
        productServices: {
          select: { name: true },
          orderBy: { sortOrder: "asc" },
        },
        markets: {
          select: { marketName: true },
          orderBy: { sortOrder: "asc" },
        },
        resourceCapabilities: {
          select: { capability: true },
          orderBy: { sortOrder: "asc" },
        },
      },
    });

    if (!company) {
      console.warn("[IndustryInsight] company not found", { companyId });
      return null;
    }

    if (!company.industry) {
      console.warn("[IndustryInsight] company industry missing", { companyId });
      return null;
    }

    const payload = buildIndustryInsightPayload(company);
    const industry = payload.industry;

    const industryInsightUrl = buildRatorAiUrl("industry");
    const response = await axios.post(industryInsightUrl, payload, {
      timeout: 300000,
      headers: {
        "Content-Type": "application/json",
      },
    });

    await prisma.industryInsight.create({
      data: {
        industryName: industry,
        source: industryInsightUrl,
        insightData: response.data,
      },
    });

    return response.data;
  } catch (error) {
    logSafeError("[IndustryInsight] sync failed", error, { companyId });
    return null;
  }
};

const getLatestIndustryInsightsService = async (companyId, limit = 10) => {
  try {
    const company = await prisma.company.findUnique({
      where: {
        id: companyId,
      },
      select: {
        industry: true,
      },
    });

    if (!company?.industry) return [];

    const industry = company.industry.trim();

    let insights = await prisma.industryInsight.findMany({
      where: {
        industryName: industry,
      },
      orderBy: {
        fetchedAt: "desc",
      },
      take: limit,
    });

    if (insights.length === 0) {
      await syncIndustryInsightService(companyId);

      insights = await prisma.industryInsight.findMany({
        where: {
          industryName: industry,
        },
        orderBy: {
          fetchedAt: "desc",
        },
        take: limit,
      });
    }

    return insights;
  } catch (error) {
    logSafeError("[IndustryInsight] list failed", error, { companyId });
    return [];
  }
};

module.exports = {
  syncIndustryInsightService,
  getLatestIndustryInsightsService,
};
