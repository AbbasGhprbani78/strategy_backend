const prisma = require("../prismaClient");
const path = require("path");
const fs = require("fs/promises");
const { parseProfileFieldKey } = require("../profileFieldKey.mjs");
const {
  normalizePromptSegmentTemperature,
} = require("./promptSegmentTemperature");

const MODEL_TO_COMPANY_KEY = {
  COMPANY_BASIC_INFO: "basicInfo",
  COMPANY_MANAGER: "managers",
  REVENUE_CENTER: "revenueCenters",
  COMPANY_SHAREHOLDER: "shareholders",
  ORGANIZATION_UNIT: "organizationUnits",
  COMPANY_LICENSE_CERTIFICATE: "licenseCertificates",
  COMPANY_MEMBERSHIP: "memberships",
  COMPANY_PRODUCT_SERVICE: "productServices",
  COMPANY_MARKET: "markets",
  KEY_CUSTOMER: "keyCustomers",
  COMPANY_BALANCE_SHEET: "balanceSheets",
  COMPANY_INCOME_STATEMENT: "incomeStatements",
  COMPANY_RESOURCE_CAPABILITY: "resourceCapabilities",
  COMPANY_SUPPLIER: "keySuppliers",
  COMPANY_RAW_MATERIAL: "rawMaterials",
};

const COMPANY_ADMIN_DATA_MODEL = "COMPANY_ADMIN_DATA";

const COMPANY_ADMIN_DATA_FIELDS = [
  "financeInformation",
  "externalInformation",
  "internalInformation",
  "companyProfile",
];

const COMPANY_ADMIN_DATA_FIELD_TO_PROMPT_KEY = {
  financeInformation: "Company Additional Financial Information",
  externalInformation: "Company Additional External Information",
  internalInformation: "Company Additional Internal Information",
  companyProfile: "company Profile",
};

const createBadRequestError = (message, statusCode) => {
  const err = new Error(message);
  err.statusCode = statusCode || 400;
  throw err;
};

const buildProjectAccessWhere = async ({
  userId,
  userRole,
  companyId,
  targetUserId,
}) => {
  let whereClause = {};

  if (userRole === "SUPER_ADMIN") {
    if (targetUserId) {
      whereClause.creatorId = targetUserId;
    }
  } else if (userRole === "COMPANY") {
    if (targetUserId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { companyId: true },
      });

      if (!targetUser || targetUser.companyId !== companyId) {
        throw createBadRequestError(
          "دسترسی غیرمجاز: شما فقط می‌توانید پروژه‌های اعضای شرکت خود را مشاهده کنید.",
          401,
        );
      }

      whereClause.creatorId = targetUserId;
    } else {
      whereClause.companyId = companyId;
    }
  } else if (userRole === "MEMBER") {
    const memberProjectAccessOr = {
      OR: [
        { creatorId: userId },
        {
          accesses: {
            some: {
              userId,
              canView: true,
            },
          },
        },
      ],
    };

    if (targetUserId) {
      const targetUser = await prisma.user.findUnique({
        where: { id: targetUserId },
        select: { companyId: true },
      });

      if (!targetUser || targetUser.companyId !== companyId) {
        throw createBadRequestError("دسترسی غیرمجاز.", 401);
      }

      whereClause = {
        AND: [{ creatorId: targetUserId }, memberProjectAccessOr],
      };
    } else {
      whereClause = memberProjectAccessOr;
    }
  }

  return whereClause;
};

const deletePhysicalFiles = async (files = []) => {
  if (!Array.isArray(files) || files.length === 0) return;

  await Promise.allSettled(
    files.map(async (file) => {
      const filePath =
        typeof file === "string" ? file : file?.path || file?.filePath;

      if (!filePath) return;

      const absolutePath = path.resolve(process.cwd(), filePath);

      try {
        await fs.unlink(absolutePath);
      } catch (error) {
        if (error.code !== "ENOENT") {
          console.error("Failed to delete file:", absolutePath, error);
        }
      }
    }),
  );
};

const isUuid = (value) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );

const isEmpty = (value) =>
  value === undefined || value === null || value === "";

const normalizeProfileFields = (profileFields = []) => {
  return profileFields
    .map((item) => {
      if (item?.profileFieldKey) {
        const parsed = parseProfileFieldKey(item.profileFieldKey);
        if (!parsed) return null;

        return {
          ...item,
          model: parsed.model,
          fieldName: parsed.fieldName,
        };
      }

      if (item?.model && item?.fieldName) {
        return item;
      }

      return null;
    })
    .filter(Boolean);
};

const buildSelectedCompanyProfile = (company, profileFields = []) => {
  const result = {};

  if (company?.industry !== undefined) {
    result.industry = company.industry;
  }

  // اگر profileFields خالی باشد فقط industry برگردانده شود
  if (!company || !profileFields.length) {
    return result; // حداقل industry را برمی‌گرداند
  }

  const normalizedProfileFields = normalizeProfileFields(profileFields);

  const grouped = normalizedProfileFields.reduce((acc, item) => {
    if (!item?.model || !item?.fieldName) return acc;

    if (!acc[item.model]) acc[item.model] = [];

    if (!acc[item.model].includes(item.fieldName)) {
      acc[item.model].push(item.fieldName);
    }

    return acc;
  }, {});

  for (const [model, fields] of Object.entries(grouped)) {
    const companyKey = MODEL_TO_COMPANY_KEY[model];
    if (!companyKey) continue;

    const source = company[companyKey];
    if (!source) continue;

    if (Array.isArray(source)) {
      result[model] = source.map((row) => {
        const picked = {};
        for (const field of fields) {
          picked[field] = row?.[field] ?? null;
        }
        return picked;
      });
    } else {
      const picked = {};
      for (const field of fields) {
        picked[field] = source?.[field] ?? null;
      }
      result[model] = picked;
    }
  }

  return result;
};

const getModelsFromProfileFields = (profileFields = []) => {
  const normalizedProfileFields = normalizeProfileFields(profileFields);

  return [
    ...new Set(
      normalizedProfileFields
        .map((item) => item.model)
        .filter((model) => model && model !== COMPANY_ADMIN_DATA_MODEL),
    ),
  ];
};

const getSelectedAdminDataFields = (profileFields = []) => {
  return normalizeProfileFields(profileFields)
    .filter((item) => item.model === COMPANY_ADMIN_DATA_MODEL)
    .map((item) => item.fieldName)
    .filter((fieldName) => COMPANY_ADMIN_DATA_FIELDS.includes(fieldName));
};

const emptyCompanyAdminData = () => ({
  financeInformation: "",
  externalInformation: "",
  internalInformation: "",
  companyProfile: "",
});

const readCompanyAdminDataField = (data, field) => {
  if (!data || typeof data !== "object") return "";

  const promptKey = COMPANY_ADMIN_DATA_FIELD_TO_PROMPT_KEY[field];
  const value = data[field] || data[promptKey] || data[`${field}Text`] || "";

  if (field === "internalInformation" && !value) {
    return typeof data.text === "string" ? data.text : "";
  }

  return typeof value === "string" ? value : String(value || "");
};

const normalizeCompanyAdminData = (data) => {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return emptyCompanyAdminData();
  }

  return {
    financeInformation: readCompanyAdminDataField(data, "financeInformation"),
    externalInformation: readCompanyAdminDataField(data, "externalInformation"),
    internalInformation: readCompanyAdminDataField(data, "internalInformation"),
    companyProfile: readCompanyAdminDataField(data, "companyProfile"),
  };
};

const pickCompanyAdminDataFromPayload = (payload = {}, existing = null) => {
  const next = normalizeCompanyAdminData(existing);

  if (!payload || typeof payload !== "object") {
    return next;
  }

  for (const field of COMPANY_ADMIN_DATA_FIELDS) {
    const promptKey = COMPANY_ADMIN_DATA_FIELD_TO_PROMPT_KEY[field];
    const value =
      payload[field] ?? payload[promptKey] ?? payload[`${field}Text`];

    if (value !== undefined && value !== null) {
      next[field] = String(value);
    }
  }

  return next;
};

const buildCompanyAdminDataForPrompt = (companyAdminData, selectedFields) => {
  if (!companyAdminData) return {};

  const fields =
    selectedFields?.length > 0 ? selectedFields : COMPANY_ADMIN_DATA_FIELDS;

  const normalized = normalizeCompanyAdminData(companyAdminData);
  const result = {};

  for (const field of fields) {
    const promptKey = COMPANY_ADMIN_DATA_FIELD_TO_PROMPT_KEY[field];
    if (!promptKey) continue;

    const value = normalized[field];
    if (!value || (typeof value === "string" && !value.trim())) continue;

    result[promptKey] = value;
  }

  return result;
};

const getCompanyProfileDataForForm = async (companyId, profileFields = []) => {
  if (!companyId) {
    return {
      companyProfile: {},
      companyAdminData: null,
    };
  }

  const models = getModelsFromProfileFields(profileFields);
  const selectedAdminDataFields = getSelectedAdminDataFields(profileFields);
  const resolvedAdminDataFields =
    selectedAdminDataFields.length > 0
      ? selectedAdminDataFields
      : COMPANY_ADMIN_DATA_FIELDS;

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: {
      companyAdminData: true,
      basicInfo: models.includes("COMPANY_BASIC_INFO"),
      managers: models.includes("COMPANY_MANAGER"),
      revenueCenters: models.includes("REVENUE_CENTER"),
      shareholders: models.includes("COMPANY_SHAREHOLDER"),
      organizationUnits: models.includes("ORGANIZATION_UNIT"),
      licenseCertificates: models.includes("COMPANY_LICENSE_CERTIFICATE"),
      memberships: models.includes("COMPANY_MEMBERSHIP"),
      productServices: models.includes("COMPANY_PRODUCT_SERVICE"),
      markets: models.includes("COMPANY_MARKET"),
      keyCustomers: models.includes("KEY_CUSTOMER"),
      balanceSheets: models.includes("COMPANY_BALANCE_SHEET"),
      incomeStatements: models.includes("COMPANY_INCOME_STATEMENT"),
      resourceCapabilities: models.includes("COMPANY_RESOURCE_CAPABILITY"),
      keySuppliers: models.includes("COMPANY_SUPPLIER"),
      rawMaterials: models.includes("COMPANY_RAW_MATERIAL"),
    },
  });
  if (!company) {
    return {
      companyProfile: {},
      companyAdminData: null,
    };
  }

  return {
    companyProfile: buildSelectedCompanyProfile(company, profileFields),
    companyAdminData: {
      data: company.companyAdminData?.data ?? null,
      selectedFields: resolvedAdminDataFields,
    },
  };
};

const buildRecipeSteps = (promptSegments, startStep = 1) => {
  if (!Array.isArray(promptSegments) || !promptSegments.length) return [];

  const steps = promptSegments.reduce((result, segment, index) => {
    const stepKey = `step${startStep + index}`;
    result[stepKey] = segment?.content || "";
    return result;
  }, {});

  return [steps];
};

const resolveAnalysisFormTemperature = (rawTemperature) => {
  return normalizePromptSegmentTemperature(rawTemperature);
};

const buildInitialAnalysisPrompt = ({
  promptSegments,
  title,
  companyProfileData,
  readableFormResponses,
  selectedGoals,
  domain,
  temperature,
}) => {
  const promptObject = {
    Recipes: buildRecipeSteps(promptSegments, 1),
    "Analysis title": title,
    temperature: resolveAnalysisFormTemperature(temperature),
    "company information": companyProfileData?.companyProfile || {},
    ...buildCompanyAdminDataForPrompt(
      companyProfileData?.companyAdminData?.data,
      companyProfileData?.companyAdminData?.selectedFields,
    ),
    "Selected goals": Array.isArray(selectedGoals) ? selectedGoals : [],
    "User Clarification": "",
    domain: domain || "",
    ...(readableFormResponses
      ? { "Form responses": readableFormResponses }
      : {}),
  };

  return JSON.stringify(promptObject, null, 2);
};

const MULTI_SOURCE_EXTRACTOR_OUTPUTS_KEY = "extractor_outputs";

const buildInitialMultiAnalysisPrompt = ({
  promptSegments,
  title,
  selectedGoals,
  companyProfileData,
  readableFormResponses,
  sourceProjectExtractorOutputs,
  domain,
  temperature,
}) => {
  const promptObject = {
    Recipes: buildRecipeSteps(promptSegments, 1),
    "Analysis title": title,
    temperature: resolveAnalysisFormTemperature(temperature),
    "company information": companyProfileData?.companyProfile || {},
    ...buildCompanyAdminDataForPrompt(
      companyProfileData?.companyAdminData?.data,
      companyProfileData?.companyAdminData?.selectedFields,
    ),
    "Selected goals": Array.isArray(selectedGoals) ? selectedGoals : [],
    "User Clarification": "",
    domain: domain || "",
    [MULTI_SOURCE_EXTRACTOR_OUTPUTS_KEY]: sourceProjectExtractorOutputs || [],
    ...(readableFormResponses
      ? { "Form responses": readableFormResponses }
      : {}),
  };

  return JSON.stringify(promptObject, null, 2);
};

const buildFinalAnalysisPrompt = ({
  promptSegments,
  initialAnalysis,
  title,
  temperature,
  companyProfileData,
  readableFormResponses,
  mode,
  sourceProjectExtractorOutputs,
}) => {
  const promptObject = {
    "Analysis title": title,
    Recipes: buildRecipeSteps(promptSegments, 2),
    initialAnalysis: initialAnalysis || "",
    temperature: resolveAnalysisFormTemperature(temperature),
    "company information": companyProfileData?.companyProfile || {},
    ...buildCompanyAdminDataForPrompt(
      companyProfileData?.companyAdminData?.data,
      companyProfileData?.companyAdminData?.selectedFields,
    ),
    ...(readableFormResponses
      ? { "Form responses": readableFormResponses }
      : {}),
  };

  if (mode === "MULTI") {
    promptObject[MULTI_SOURCE_EXTRACTOR_OUTPUTS_KEY] =
      sourceProjectExtractorOutputs || [];
  }

  return JSON.stringify(promptObject, null, 2);
};

const buildDirectFinalAnalysisPrompt = ({
  lastPromptSegment,
  title,
  mode,
  temperature,
  companyProfileData,
  selectedGoals,
  domain,
  readableFormResponses,
  sourceProjectExtractorOutputs,
}) => {
  const promptObject = {
    "Analysis title": title,
    Recipes: buildRecipeSteps(
      lastPromptSegment ? [lastPromptSegment] : [],
      3,
    ),
    temperature: resolveAnalysisFormTemperature(temperature),
    "company information": companyProfileData?.companyProfile || {},
    ...buildCompanyAdminDataForPrompt(
      companyProfileData?.companyAdminData?.data,
      companyProfileData?.companyAdminData?.selectedFields,
    ),
    "Selected goals": Array.isArray(selectedGoals) ? selectedGoals : [],
    "User Clarification": "",
    domain: domain || "",
    ...(readableFormResponses
      ? { "Form responses": readableFormResponses }
      : {}),
  };

  if (mode === "MULTI") {
    promptObject[MULTI_SOURCE_EXTRACTOR_OUTPUTS_KEY] =
      sourceProjectExtractorOutputs || [];
  }

  return JSON.stringify(promptObject, null, 2);
};

const buildFinalAnalysisWithCorrectionPrompt = ({
  promptSegments,
  title,
  mode,
  userCorrection,
  temperature,
  companyProfileData,
  selectedGoals,
  domain,
  readableFormResponses,
  sourceProjectExtractorOutputs,
}) => {
  const promptObject = {
    Recipes: buildRecipeSteps(promptSegments, 1),
    "Analysis title": title || "",
    "User Clarification": userCorrection || "",
    temperature: resolveAnalysisFormTemperature(temperature),
    "company information": companyProfileData?.companyProfile || {},
    ...buildCompanyAdminDataForPrompt(
      companyProfileData?.companyAdminData?.data,
      companyProfileData?.companyAdminData?.selectedFields,
    ),
    "Selected goals": Array.isArray(selectedGoals) ? selectedGoals : [],
    domain: domain || "",
  };

  if (mode === "MULTI") {
    promptObject[MULTI_SOURCE_EXTRACTOR_OUTPUTS_KEY] =
      sourceProjectExtractorOutputs || [];
  }

  if (readableFormResponses) {
    promptObject["Form responses"] = readableFormResponses;
  }

  return JSON.stringify(promptObject, null, 2);
};



const buildSelectedSourceProjectExtractorOutputs = (
  selectedSourceProjects = [],
) => {
  return selectedSourceProjects
    .map((item) => {
      const title =
        item?.form?.title?.trim() || item?.multiAnalysisForm?.title?.trim();
      const extractorAiOutput = item?.sourceProject?.extractorAiOutput?.trim();

      if (!title || !extractorAiOutput) return null;

      return {
        title,
        extractorAiOutput,
      };
    })
    .filter(Boolean);
};

const getOrderedPromptSegments = (promptVersion) => {
  if (!promptVersion?.values?.length) return [];

  return [...promptVersion.values]
    .sort((a, b) => {
      const aOrder = a.segmentDefinition?.sortOrder ?? Number.MAX_SAFE_INTEGER;
      const bOrder = b.segmentDefinition?.sortOrder ?? Number.MAX_SAFE_INTEGER;
      return aOrder - bOrder;
    })
    .map((item) => ({
      content: item.content,
      temperature: item.temperature,
    }));
};

const pickPromptSegments = (segments, indexes) => {
  return indexes.map((index) => segments[index]).filter(Boolean);
};

const safeStringify = (value) => {
  if (value == null) return null;

  if (typeof value === "string") {
    return value;
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
};

module.exports = {
  createBadRequestError,
  buildProjectAccessWhere,
  isUuid,
  isEmpty,
  deletePhysicalFiles,
  getCompanyProfileDataForForm,
  COMPANY_ADMIN_DATA_FIELDS,
  COMPANY_ADMIN_DATA_FIELD_TO_PROMPT_KEY,
  normalizeCompanyAdminData,
  pickCompanyAdminDataFromPayload,
  buildCompanyAdminDataForPrompt,
  buildInitialAnalysisPrompt,
  buildFinalAnalysisPrompt,
  buildDirectFinalAnalysisPrompt,
  buildFinalAnalysisWithCorrectionPrompt,
  buildInitialMultiAnalysisPrompt,
  buildSelectedSourceProjectExtractorOutputs,
  MULTI_SOURCE_EXTRACTOR_OUTPUTS_KEY,
  getOrderedPromptSegments,
  pickPromptSegments,
  safeStringify,
  resolveAnalysisFormTemperature,
};
