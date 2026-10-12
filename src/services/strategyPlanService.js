const axios = require("axios");
const prisma = require("../prismaClient");
const { createBadRequestError } = require("../utils");
const { Prisma } = require("@prisma/client");
const {
  buildMockStrategyAiResponse,
  isStrategyAiMockEnabled,
} = require("../mocks/strategyAiMock");
const {
  syncBscMeasuresFromKpiTable,
  syncOkrMeasuresFromTable,
  ensureMeasuresSyncedForPlan,
  normalizeBscKpiTable,
  normalizeOkrTable,
  countBscKpisInTable,
  countOkrKeyResultsInTable,
} = require("./strategyMeasureSyncService");
const {
  formatMeasureListItem,
  fetchMonitoringForPlan,
} = require("./strategyMonitoringService");
const {
  buildActivePlanWhere,
  resolvePlanContinueAction,
  resolveStageInfo,
  buildResumeMessage,
  assertPlanState,
  createStrategyFlowError,
  isReadyForMonitoring,
  INACTIVE_STRATEGY_STATUSES,
} = require("../utils/strategyPlanResume");
const {
  deleteStrategyPlansForSlot,
  loadActiveStrategyPlan,
  loadStrategyPlanByProject,
  findActiveStrategyPlanForCompany,
  findStrategyPlanByProject,
  loadProjectForUser,
  ACTIVE_STRATEGY_PLAN_INCLUDE,
  formatStrategyPlanProjectRefs,
} = require("../utils/strategyPlanResolve");
const { assertProjectReadOnLoaded } = require("./projectAccessService");
const {
  parseListQuery,
  buildPaginationMeta,
  buildProjectTitleSearchFilter,
} = require("../utils/listQueryUtils");
const {
  assertPlanAccess,
  assertCompanyStrategyRole,
  formatAccessForResponse,
  PLAN_PERMISSION,
} = require("./strategyPlanAccessService");
const {
  fireAndForgetStrategyPlanActivity,
  STRATEGY_PLAN_COLLABORATOR_ACTION,
} = require("./planCollaboratorNotificationService");

const COMPANY_PROFILE_INCLUDE = {
  basicInfo: true,
  managers: true,
  revenueCenters: true,
  shareholders: true,
  organizationUnits: true,
  licenseCertificates: true,
  memberships: true,
  productServices: true,
  markets: true,
  keyCustomers: true,
  balanceSheets: true,
  incomeStatements: true,
  keySuppliers: true,
  rawMaterials: true,
  resourceCapabilities: true,
};

const toPlainJson = (value) => {
  if (value === null || value === undefined) return value;

  if (value instanceof Prisma.Decimal) {
    return value.toNumber();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => toPlainJson(item));
  }

  if (typeof value === "object") {
    if (
      typeof value.toNumber === "function" &&
      value.constructor?.name === "Decimal"
    ) {
      return value.toNumber();
    }

    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, toPlainJson(nested)]),
    );
  }

  return value;
};

const GOAL_SETTING_COMPANY_SELECT = {
  name: true,
  industry: true,
  basicInfo: {
    select: { region: true },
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
};

const formatGoalSettingRegion = (region) => {
  if (region === "INTERNATIONAL") return "International";
  return "Iran";
};

const buildGoalSettingCompanyProfile = (company) => ({
  basicInfo: {
    companyName: company?.name || "",
    industry: company?.industry?.trim() || "",
    region: formatGoalSettingRegion(company?.basicInfo?.region),
  },
  productServices: (company?.productServices || []).map((item) => item.name),
  markets: (company?.markets || []).map((item) => item.marketName),
  resourceCapabilities: (company?.resourceCapabilities || []).map(
    (item) => item.capability,
  ),
});

const loadGoalSettingCompany = async (companyId) => {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: GOAL_SETTING_COMPANY_SELECT,
  });

  if (!company) {
    createBadRequestError("شرکت مربوط به پروژه یافت نشد", 404);
  }

  return company;
};

const buildCompanyProfile = async (companyId) => {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: COMPANY_PROFILE_INCLUDE,
  });

  if (!company) {
    createBadRequestError("شرکت مربوط به پروژه یافت نشد", 404);
  }

  return toPlainJson({
    basicInfo: company.basicInfo || {},
    managers: company.managers || [],
    revenueCenters: company.revenueCenters || [],
    shareholders: company.shareholders || [],
    organizationUnits: company.organizationUnits || [],
    licenseCertificates: company.licenseCertificates || [],
    memberships: company.memberships || [],
    productServices: company.productServices || [],
    markets: company.markets || [],
    keyCustomers: company.keyCustomers || [],
    balanceSheets: company.balanceSheets || [],
    incomeStatements: company.incomeStatements || [],
    keySuppliers: company.keySuppliers || [],
    rawMaterials: company.rawMaterials || [],
    resourceCapabilities: company.resourceCapabilities || [],
  });
};

const fetchProjectGoals = async (projectId) => {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      mode: true,
      goals: {
        select: {
          goal: {
            select: { id: true, title: true },
          },
        },
      },
      multiGoals: {
        select: {
          goal: {
            select: { id: true, title: true },
          },
        },
      },
    },
  });

  if (!project) {
    return [];
  }

  const projectGoals =
    project.mode === "SINGLE" ? project.goals : project.multiGoals;

  return projectGoals
    .map((item) => item.goal)
    .filter((goal) => goal?.title)
    .map((goal) => ({
      id: goal.id,
      title: goal.title,
    }));
};

const assertProjectAccess = (project, user) => {
  assertProjectReadOnLoaded(project, user);
};

const getInitialState = (framework) => {
  if (framework === "BSC") return "MAP_GENERATION";
  if (framework === "OKR") return "TABLE_GENERATION";
  createBadRequestError("framework نامعتبر است", 400);
};

const getNextStateAfterGeneration = (framework) => {
  if (framework === "BSC") return "MAP_VALIDATION";
  if (framework === "OKR") return "TABLE_VALIDATION";
  createBadRequestError("framework نامعتبر است", 400);
};

const buildAiPayload = ({
  framework,
  state,
  strategyText,
  companyProfile,
  goals = [],
}) => ({
  framework,
  state,
  strategy: strategyText,
  company_profile: companyProfile,
  goals,
});

const getNextStateAfterMapValidation = () => "MAP_VALIDATION";

const getNextStateAfterKpiGeneration = () => "KPI_VALIDATION";

const buildKpiGenerationPayload = ({
  // strategyAnalysis,
  // companyProfile,
  approvedMap,
}) => ({
  // strategy_analysis: strategyAnalysis,
  // company_profile: companyProfile,
  approved_map: approvedMap,
});

const buildKpiValidationPayload = ({ approvedMap, kpis }) => ({
  approved_map: normalizeApprovedMapForApi(approvedMap),
  kpis,
});

const normalizeApprovedMapForApi = (map) => {
  if (!map || typeof map !== "object") {
    return map;
  }

  if (Array.isArray(map.perspectives)) {
    return map;
  }

  if (map.approved_map && typeof map.approved_map === "object") {
    return map.approved_map;
  }

  if (
    map.map &&
    typeof map.map === "object" &&
    Array.isArray(map.map.perspectives)
  ) {
    return map.map;
  }

  return map;
};

const buildKpisForValidateApi = (kpiTable) =>
  normalizeBscKpiTable(kpiTable).map((row) => ({
    strategicObjective: row.strategicObjective || row.objective || "",
    kpis: (row.kpis || []).map((kpi) => ({
      metric: kpi.metric || kpi.name || "",
      formula: kpi.formula || "",
      measurementPeriod: kpi.measurementPeriod || "",
    })),
  }));

const buildOkrsForValidateApi = (table) =>
  normalizeOkrTable(table).map((row) => ({
    objective: row.strategicObjective || row.objective || "",
    keyResults: (row.kpis || []).map((kpi) => ({
      keyResult: kpi.metric || kpi.name || kpi.keyResult || "",
      formula: kpi.formula || "",
      measurementPeriod: kpi.measurementPeriod || kpi.measurement_period || "",
    })),
  }));

const buildOkrValidatePayload = ({
  strategyAnalysis,
  companyProfile,
  okrs,
}) => ({
  strategy_analysis: strategyAnalysis,
  company_profile: companyProfile,
  okrs,
});

const buildStrategyTranslationPayload = ({
  strategyAnalysis,
  companyProfile,
}) => ({
  strategy_analysis: strategyAnalysis,
  company_profile: companyProfile,
});

const buildGoalSettingRunPayload = ({
  method,
  organizationId,
  strategyAnalysis,
  companyProfile,
}) => ({
  method,
  organization_id: organizationId,
  strategy_analysis: strategyAnalysis,
  company_profile: companyProfile,
});

const buildBscComposePayload = (args) =>
  buildGoalSettingRunPayload({ ...args, method: "BSC" });

const buildOkrComposePayload = (args) =>
  buildGoalSettingRunPayload({ ...args, method: "OKR" });

const buildBscValidatePayload = ({
  strategyAnalysis,
  // companyProfile,
  map,
}) => ({
  strategy_analysis: strategyAnalysis,
  // company_profile: companyProfile,
  map,
});

const getNextStateAfterKpiValidation = () => "KPI_VALIDATION";

const getNextStateAfterTableValidation = () => "TABLE_VALIDATION";

const getNextStateAfterMeasuresApproval = () => "READY_FOR_MONITORING";

const buildStrategyPlanAccessWhere = (user) => {
  if (!user.companyId) {
    createBadRequestError("کاربر به شرکت متصل نیست", 403);
  }

  if (user.role === "COMPANY") {
    return { companyId: user.companyId };
  }

  if (user.role === "MEMBER") {
    return {
      companyId: user.companyId,
      project: {
        OR: [
          { creatorId: user.id },
          { accesses: { some: { userId: user.id } } },
        ],
      },
    };
  }

  createBadRequestError("دسترسی غیرمجاز", 403);
};

const fetchMeasuresForPlan = async (strategyPlanId) => {
  await ensureMeasuresSyncedForPlan(strategyPlanId);

  const measures = await prisma.strategyMeasure.findMany({
    where: { strategyPlanId },
    orderBy: { createdAt: "asc" },
  });

  return measures.map((measure, index) =>
    formatMeasureListItem(measure, index),
  );
};

const loadStrategyPlanForUser = async (
  strategyPlanId,
  user,
  {
    includeAiRuns = false,
    requiredPermission = PLAN_PERMISSION.VIEW,
  } = {},
) => {
  const plan = await prisma.strategyPlan.findUnique({
    where: { id: strategyPlanId },
    include: {
      project: {
        select: {
          id: true,
          creatorId: true,
          companyId: true,
          accesses: {
            select: { userId: true },
          },
        },
      },
      maps: {
        orderBy: [{ version: "desc" }, { createdAt: "desc" }],
        take: 1,
      },
      ...(includeAiRuns
        ? {
            aiRuns: {
              where: { success: true },
              orderBy: { createdAt: "desc" },
              take: 20,
            },
          }
        : {}),
    },
  });

  if (!plan) {
    createBadRequestError("برنامه استراتژی یافت نشد", 404);
  }

  await assertPlanAccess(user, strategyPlanId, requiredPermission);
  return plan;
};

const recordFailedAiRun = async ({
  aiRunId,
  strategyPlanId,
  error,
  nextPlanState,
}) => {
  await prisma.$transaction([
    prisma.strategyAiRun.update({
      where: { id: aiRunId },
      data: {
        success: false,
        errorMessage: error.message,
        finishedAt: new Date(),
      },
    }),
    prisma.strategyPlan.update({
      where: { id: strategyPlanId },
      data: {
        state: nextPlanState,
        status: "IN_PROGRESS",
      },
    }),
  ]);
};

const STRATEGY_TRANSLATION_AI_URL =
  "https://strategy.ratorai.com/ai/goal-setting/translate";

const STRATEGY_BSC_COMPOSE_AI_URL =
  "https://strategy.ratorai.com/ai/goal-setting/run";

const STRATEGY_BSC_VALIDATE_AI_URL =
  "https://strategy.ratorai.com/ai/goal-setting/bsc/validate";

const STRATEGY_BSC_KPI_AI_URL =
  "https://strategy.ratorai.com/ai/goal-setting/bsc/kpi";

const STRATEGY_BSC_KPI_VALIDATE_AI_URL =
  "https://strategy.ratorai.com/ai/goal-setting/bsc/kpi/validate";

const STRATEGY_OKR_VALIDATE_AI_URL =
  "https://strategy.ratorai.com/ai/goal-setting/okr/validate";

const summarizeForLog = (value, { maxLength = 1500, maxDepth = 4 } = {}) => {
  const walk = (input, depth) => {
    if (input === null || input === undefined) {
      return input;
    }

    if (typeof input === "string") {
      return input.length > maxLength
        ? `${input.slice(0, maxLength)}… [truncated ${input.length - maxLength} chars]`
        : input;
    }

    if (typeof input !== "object") {
      return input;
    }

    if (depth >= maxDepth) {
      return Array.isArray(input) ? `[Array(${input.length})]` : "[Object]";
    }

    if (Array.isArray(input)) {
      return input.slice(0, 20).map((item) => walk(item, depth + 1));
    }

    return Object.fromEntries(
      Object.entries(input).map(([key, nested]) => [
        key,
        walk(nested, depth + 1),
      ]),
    );
  };

  return walk(value, 0);
};

const logOutgoingStrategyAiPayload = (label, url, payload) => {
  console.log(`[${label}] URL:`, url);
  console.log(`[${label}] Outgoing payload:`, JSON.stringify(payload, null, 2));
};

const logStrategyAiResponse = (label, status, data) => {
  console.log(`[${label}] Status:`, status);
  console.log(
    `[${label}] Response:`,
    JSON.stringify(summarizeForLog(data), null, 2),
  );
};

const callStrategyTranslationAi = async (payload, { projectId } = {}) => {
  const url = STRATEGY_TRANSLATION_AI_URL;
  logOutgoingStrategyAiPayload("Strategy Translation AI", url, payload);

  try {
    const response = await axios.post(url, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 180000,
    });

    logStrategyAiResponse(
      "Strategy Translation AI",
      response.status,
      response.data,
    );
    return response.data;
  } catch (error) {
    console.error(
      "[Strategy Translation AI] request failed",
      JSON.stringify(
        {
          projectId,
          url,
          status: error.response?.status,
          message: error.message,
          response: summarizeForLog(error.response?.data),
        },
        null,
        2,
      ),
    );

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage || error.message || "خطا در ارتباط با سرویس ترجمه استراتژی",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;
    throw failure;
  }
};

const callBscComposeAi = async (
  payload,
  { projectId, strategyPlanId } = {},
) => {
  const url = STRATEGY_BSC_COMPOSE_AI_URL;
  logOutgoingStrategyAiPayload("BSC Compose AI", url, payload);

  try {
    const response = await axios.post(url, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 180000,
    });

    logStrategyAiResponse("BSC Compose AI", response.status, response.data);
    return response.data;
  } catch (error) {
    console.error(
      "[BSC Compose AI] request failed",
      JSON.stringify(
        {
          projectId,
          strategyPlanId,
          url,
          status: error.response?.status,
          message: error.message,
          response: summarizeForLog(error.response?.data),
        },
        null,
        2,
      ),
    );

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage || error.message || "خطا در ارتباط با سرویس BSC Compose",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;
    throw failure;
  }
};

const callOkrValidateAi = async (
  payload,
  { projectId, strategyPlanId } = {},
) => {
  const url = STRATEGY_OKR_VALIDATE_AI_URL;
  logOutgoingStrategyAiPayload("OKR Validate AI", url, payload);

  try {
    const response = await axios.post(url, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 180000,
    });

    logStrategyAiResponse("OKR Validate AI", response.status, response.data);
    return response.data;
  } catch (error) {
    console.error(
      "[OKR Validate AI] request failed",
      JSON.stringify(
        {
          projectId,
          strategyPlanId,
          url,
          status: error.response?.status,
          message: error.message,
          response: summarizeForLog(error.response?.data),
        },
        null,
        2,
      ),
    );

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage || error.message || "خطا در ارتباط با سرویس OKR Validate",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;
    throw failure;
  }
};

const callBscValidateAi = async (
  payload,
  { projectId, strategyPlanId } = {},
) => {
  const url = STRATEGY_BSC_VALIDATE_AI_URL;
  logOutgoingStrategyAiPayload("BSC Validate AI", url, payload);

  try {
    const response = await axios.post(url, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 180000,
    });

    logStrategyAiResponse("BSC Validate AI", response.status, response.data);
    return response.data;
  } catch (error) {
    console.error(
      "[BSC Validate AI] request failed",
      JSON.stringify(
        {
          projectId,
          strategyPlanId,
          url,
          status: error.response?.status,
          message: error.message,
          response: summarizeForLog(error.response?.data),
        },
        null,
        2,
      ),
    );

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage || error.message || "خطا در ارتباط با سرویس BSC Validate",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;
    throw failure;
  }
};

const callBscKpiAi = async (payload, { projectId, strategyPlanId } = {}) => {
  const url = STRATEGY_BSC_KPI_AI_URL;
  logOutgoingStrategyAiPayload("BSC KPI AI", url, payload);

  try {
    const response = await axios.post(url, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 180000,
    });

    logStrategyAiResponse("BSC KPI AI", response.status, response.data);
    return response.data;
  } catch (error) {
    console.error(
      "[BSC KPI AI] request failed",
      JSON.stringify(
        {
          projectId,
          strategyPlanId,
          url,
          status: error.response?.status,
          message: error.message,
          response: summarizeForLog(error.response?.data),
        },
        null,
        2,
      ),
    );

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage || error.message || "خطا در ارتباط با سرویس BSC KPI",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;
    throw failure;
  }
};

const callBscKpiValidateAi = async (
  payload,
  { projectId, strategyPlanId } = {},
) => {
  const url = STRATEGY_BSC_KPI_VALIDATE_AI_URL;
  logOutgoingStrategyAiPayload("BSC KPI Validate AI", url, payload);

  try {
    const response = await axios.post(url, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 180000,
    });

    logStrategyAiResponse(
      "BSC KPI Validate AI",
      response.status,
      response.data,
    );
    return response.data;
  } catch (error) {
    console.error(
      "[BSC KPI Validate AI] request failed",
      JSON.stringify(
        {
          projectId,
          strategyPlanId,
          url,
          status: error.response?.status,
          message: error.message,
          response: summarizeForLog(error.response?.data),
        },
        null,
        2,
      ),
    );

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage || error.message || "خطا در ارتباط با سرویس BSC KPI Validate",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;
    throw failure;
  }
};

const callStrategyAi = async (payload) => {
  if (isStrategyAiMockEnabled()) {
    return buildMockStrategyAiResponse(payload);
  }

  const url = process.env.STRATEGY_AI_URL;

  if (!url) {
    createBadRequestError(
      "آدرس سرویس هوش مصنوعی استراتژی تنظیم نشده است (STRATEGY_AI_URL). برای تست، STRATEGY_AI_MOCK=true را فعال کنید.",
      500,
    );
  }

  logOutgoingStrategyAiPayload("Strategy AI", url, payload);

  try {
    const response = await axios.post(url, payload, {
      headers: { "Content-Type": "application/json" },
      timeout: 180000,
    });

    logStrategyAiResponse("Strategy AI", response.status, response.data);
    return response.data;
  } catch (error) {
    console.error("Strategy AI API request failed", {
      url,
      status: error.response?.status,
      data: error.response?.data,
      message: error.message,
    });

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage ||
        error.message ||
        "خطا در ارتباط با سرویس هوش مصنوعی استراتژی",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;
    throw failure;
  }
};

const extractOkrTableFromOkrsResponse = (okrs) => {
  if (!Array.isArray(okrs)) {
    return null;
  }

  return okrs.map((item) => ({
    strategicObjective: item.objective || "",
    kpis: (item.keyResults || []).map((kr) => ({
      metric: kr.keyResult || kr.metric || "",
      measurementPeriod: kr.measurementPeriod || kr.measurement_period || "",
      formula: kr.formula || "",
    })),
  }));
};

const extractBscMapArtifact = (aiResponse) => {
  if (!aiResponse || typeof aiResponse !== "object") {
    return aiResponse;
  }

  if (Array.isArray(aiResponse.perspectives)) {
    return aiResponse;
  }

  if (aiResponse.map && typeof aiResponse.map === "object") {
    if (Array.isArray(aiResponse.map.perspectives)) {
      return aiResponse.map;
    }
    return aiResponse.map;
  }

  if (aiResponse.data && Array.isArray(aiResponse.data.perspectives)) {
    return aiResponse.data;
  }

  return aiResponse.map ?? aiResponse.data?.map ?? aiResponse;
};

const assertValidBscComposeMap = (map) => {
  if (
    !map ||
    !Array.isArray(map.perspectives) ||
    map.perspectives.length === 0
  ) {
    createBadRequestError(
      "پاسخ BSC Compose ساختار map (perspectives) ندارد یا خالی است",
      502,
    );
  }
};

const extractGeneratedArtifact = (framework, aiResponse, { phase } = {}) => {
  if (!aiResponse || typeof aiResponse !== "object") {
    return aiResponse;
  }

  if (framework === "BSC") {
    if (phase === "MAP_VALIDATION") {
      return (
        extractBscMapArtifact(aiResponse) ??
        aiResponse.validated_map ??
        aiResponse.final_map ??
        aiResponse.data?.validated_map ??
        aiResponse
      );
    }

    if (phase === "KPI_GENERATION" || phase === "KPI_VALIDATION") {
      return (
        aiResponse.kpis ??
        aiResponse.kpi_table ??
        aiResponse.kpiTable ??
        aiResponse.measures ??
        aiResponse.table ??
        aiResponse.validated_kpis ??
        aiResponse.data?.kpis ??
        aiResponse.data?.kpi_table ??
        aiResponse.data?.table ??
        aiResponse
      );
    }

    return extractBscMapArtifact(aiResponse);
  }

  if (framework === "OKR") {
    if (phase === "TABLE_GENERATION" || phase === "TABLE_VALIDATION") {
      return (
        extractOkrTableFromOkrsResponse(aiResponse.okrs) ??
        extractOkrTableFromOkrsResponse(aiResponse.validated_okrs) ??
        extractOkrTableFromOkrsResponse(aiResponse.data?.okrs) ??
        extractOkrTableFromOkrsResponse(aiResponse.data?.validated_okrs) ??
        aiResponse.kpis ??
        aiResponse.kpi_table ??
        aiResponse.kpiTable ??
        aiResponse.measures ??
        aiResponse.table ??
        aiResponse.validated_kpis ??
        aiResponse.validated_table ??
        aiResponse.data?.kpis ??
        aiResponse.data?.kpi_table ??
        aiResponse.data?.table ??
        aiResponse.data?.validated_table ??
        aiResponse
      );
    }

    return (
      aiResponse.kpi_table ??
      aiResponse.kpiTable ??
      aiResponse.table ??
      aiResponse.data?.kpi_table ??
      aiResponse.data?.table ??
      aiResponse
    );
  }

  if (phase === "TABLE_VALIDATION") {
    return (
      aiResponse.table ??
      aiResponse.validated_table ??
      aiResponse.data?.table ??
      aiResponse.data?.validated_table ??
      aiResponse
    );
  }

  return aiResponse.table ?? aiResponse.data?.table ?? aiResponse;
};

const buildBscMapResponse = (plan, map) => {
  if (!map) {
    return {
      map: null,
    };
  }

  const currentMap = map.finalData ?? map.editedData ?? map.initialData ?? null;

  return {
    map: currentMap,
    initialMap: map.initialData ?? null,
    editedMap: map.editedData ?? null,
    finalMap: map.finalData ?? null,
    mapMeta: {
      id: map.id,
      version: map.version,
      status: map.status,
      approvedAt: map.approvedAt,
    },
  };
};

const resolveKpiTableFromAiRuns = (aiRuns, { preferApproved = false } = {}) => {
  if (preferApproved) {
    const approvedRun = aiRuns?.find(
      (run) =>
        run.state === "KPI_VALIDATION" &&
        run.requestPayload?.approved === true &&
        run.responsePayload,
    );
    if (approvedRun?.responsePayload) {
      return extractGeneratedArtifact("BSC", approvedRun.responsePayload, {
        phase: "KPI_VALIDATION",
      });
    }
  }

  const validationRun = aiRuns?.find((run) => run.state === "KPI_VALIDATION");
  if (validationRun?.responsePayload) {
    return extractGeneratedArtifact("BSC", validationRun.responsePayload, {
      phase: "KPI_VALIDATION",
    });
  }

  const generationRun = aiRuns?.find((run) => run.state === "KPI_GENERATION");
  if (generationRun?.responsePayload) {
    return extractGeneratedArtifact("BSC", generationRun.responsePayload, {
      phase: "KPI_GENERATION",
    });
  }

  return null;
};

const resolveOkrTableFromAiRuns = (aiRuns, { preferApproved = false } = {}) => {
  if (preferApproved) {
    const approvedRun = aiRuns?.find(
      (run) =>
        run.state === "TABLE_VALIDATION" &&
        run.requestPayload?.approved === true &&
        run.responsePayload,
    );
    if (approvedRun?.responsePayload) {
      return extractGeneratedArtifact("OKR", approvedRun.responsePayload, {
        phase: "TABLE_VALIDATION",
      });
    }
  }

  const validationRun = aiRuns?.find((run) => run.state === "TABLE_VALIDATION");
  if (validationRun?.responsePayload) {
    return extractGeneratedArtifact("OKR", validationRun.responsePayload, {
      phase: "TABLE_VALIDATION",
    });
  }

  const generationRun = aiRuns?.find((run) => run.state === "TABLE_GENERATION");
  if (generationRun?.responsePayload) {
    return extractGeneratedArtifact("OKR", generationRun.responsePayload, {
      phase: "TABLE_GENERATION",
    });
  }

  return null;
};

const resolveInitialKpiTableFromAiRuns = (aiRuns) => {
  const generationRun = aiRuns?.find((run) => run.state === "KPI_GENERATION");
  if (!generationRun?.responsePayload) {
    return null;
  }

  return extractGeneratedArtifact("BSC", generationRun.responsePayload, {
    phase: "KPI_GENERATION",
  });
};

const resolveInitialOkrTableFromAiRuns = (aiRuns) => {
  const generationRun = aiRuns?.find((run) => run.state === "TABLE_GENERATION");
  if (!generationRun?.responsePayload) {
    return null;
  }

  return extractGeneratedArtifact("OKR", generationRun.responsePayload, {
    phase: "TABLE_GENERATION",
  });
};

const buildBscKpiResponse = (aiRuns) => {
  const initialKpiTable = resolveInitialKpiTableFromAiRuns(aiRuns);
  const currentKpiTable = resolveKpiTableFromAiRuns(aiRuns);

  if (!currentKpiTable && !initialKpiTable) {
    return {};
  }

  const validationRun = aiRuns?.find((run) => run.state === "KPI_VALIDATION");
  const editedKpiTable =
    validationRun?.requestPayload?.kpis ??
    validationRun?.requestPayload?.edited_map ??
    validationRun?.requestPayload?.editedMap ??
    null;

  return {
    kpiTable: currentKpiTable,
    initialKpiTable,
    editedKpiTable,
  };
};

const buildOkrTableResponse = (aiRuns) => {
  const initialKpiTable = resolveInitialOkrTableFromAiRuns(aiRuns);
  const currentKpiTable = resolveOkrTableFromAiRuns(aiRuns);

  if (!currentKpiTable && !initialKpiTable) {
    return {};
  }

  const validationRun = aiRuns?.find((run) => run.state === "TABLE_VALIDATION");
  const editedKpiTable =
    validationRun?.requestPayload?.kpis ??
    validationRun?.requestPayload?.edited_table ??
    validationRun?.requestPayload?.editedTable ??
    validationRun?.requestPayload?.edited_kpi_table ??
    validationRun?.requestPayload?.editedKpiTable ??
    null;

  return {
    kpiTable: currentKpiTable,
    initialKpiTable,
    editedKpiTable,
    table: currentKpiTable,
    initialTable: initialKpiTable,
    editedTable: editedKpiTable,
  };
};

const buildActiveSlotKey = ({
  framework,
  companyId,
  projectId,
  status = "IN_PROGRESS",
}) => {
  if (status === "ARCHIVED") {
    return null;
  }
  if (framework === "BSC") {
    return `BSC:${companyId}`;
  }
  if (framework === "OKR") {
    return `OKR:${companyId}:${projectId}`;
  }
  return null;
};

const formatStrategyPlan = (plan) => ({
  id: plan.id,
  projectId: plan.projectId,
  framework: plan.framework,
  state: plan.state,
  status: plan.status,
  strategyStatement: plan.strategyStatement ?? null,
  createdAt: plan.createdAt,
  updatedAt: plan.updatedAt,
});

const prepareProjectForNewStrategyPlan = async ({
  companyId,
  framework,
  projectId,
}) => {
  await deleteStrategyPlansForSlot({ companyId, framework, projectId });
};

const buildFullStrategyPlanPayload = async (plan) => {
  const hasMeasuresApproval = plan.approvals?.some(
    (approval) => approval.type === "MEASURES",
  );
  const readyForMonitoring = isReadyForMonitoring(plan, hasMeasuresApproval);
  const continueAction = resolvePlanContinueAction(plan, hasMeasuresApproval);
  const { stage, stageLabel } = resolveStageInfo(
    plan.state,
    hasMeasuresApproval,
  );

  const payload = {
    strategyPlan: formatStrategyPlan(plan),
    continueAction,
    stage,
    stageLabel,
    canCreateNew: false,
    hasMeasuresApproval,
    isReadyForMonitoring: readyForMonitoring,
    projectTitle: plan.project?.title ?? null,
  };

  if (plan.framework === "BSC") {
    const latestMap = plan.maps?.[0] || null;
    Object.assign(payload, buildBscMapResponse(plan, latestMap));
    Object.assign(payload, buildBscKpiResponse(plan.aiRuns || []));
  } else if (plan.framework === "OKR") {
    Object.assign(payload, buildOkrTableResponse(plan.aiRuns || []));
  }

  if (readyForMonitoring) {
    payload.measures = await fetchMeasuresForPlan(plan.id);
  }

  if (readyForMonitoring && plan.state === "MONITORING") {
    payload.monitoring = await fetchMonitoringForPlan(plan.id);
  }

  return payload;
};

const createStrategyPlanService = async (
  user,
  { projectId, framework, restart = false },
) => {
  assertCompanyStrategyRole(user);

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      companyId: true,
      creatorId: true,
      finalAnalysis: true,
      accesses: {
        select: { userId: true },
      },
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  assertProjectAccess(project, user);

  await prepareProjectForNewStrategyPlan({
    companyId: project.companyId,
    framework,
    projectId: project.id,
  });

  const finalAnalysis = project.finalAnalysis?.trim();
  if (!finalAnalysis) {
    createBadRequestError(
      "تحلیل نهایی پروژه موجود نیست. ابتدا تحلیل نهایی را تکمیل کنید",
      400,
    );
  }

  const [companyProfile, goalSettingCompany] = await Promise.all([
    buildCompanyProfile(project.companyId),
    loadGoalSettingCompany(project.companyId),
  ]);
  const goalSettingCompanyProfile =
    buildGoalSettingCompanyProfile(goalSettingCompany);
  const goals = await fetchProjectGoals(project.id);
  const initialState = getInitialState(framework);

  const strategyStatement = await fetchStrategyStatementFromAi({
    strategyAnalysis: finalAnalysis,
    companyProfile: goalSettingCompanyProfile,
    projectId: project.id,
  });

  const strategyPlan = await prisma.strategyPlan.create({
    data: {
      projectId: project.id,
      companyId: project.companyId,
      framework,
      activeSlotKey: buildActiveSlotKey({
        framework,
        companyId: project.companyId,
        projectId: project.id,
        status: "IN_PROGRESS",
      }),
      status: "IN_PROGRESS",
      state: initialState,
      strategyText: finalAnalysis,
      strategyStatement,
      companyProfile,
    },
  });

  const goalSettingRunPayload = {
    organizationId: project.companyId,
    strategyAnalysis: strategyStatement,
    companyProfile: goalSettingCompanyProfile,
  };

  const requestPayload =
    framework === "BSC"
      ? buildBscComposePayload(goalSettingRunPayload)
      : framework === "OKR"
        ? buildOkrComposePayload(goalSettingRunPayload)
        : buildAiPayload({
            framework,
            state: initialState,
            strategyText: strategyStatement,
            companyProfile,
            goals,
          });

  const aiRun = await prisma.strategyAiRun.create({
    data: {
      strategyPlanId: strategyPlan.id,
      framework,
      state: initialState,
      requestPayload,
      success: false,
    },
  });

  let aiResponse;
  try {
    if (framework === "BSC" || framework === "OKR") {
      aiResponse = await callBscComposeAi(requestPayload, {
        projectId: project.id,
        strategyPlanId: strategyPlan.id,
      });
    } else {
      aiResponse = await callStrategyAi(requestPayload);
    }
  } catch (error) {
    await recordFailedAiRun({
      aiRunId: aiRun.id,
      strategyPlanId: strategyPlan.id,
      error,
      nextPlanState: "FAILED",
    });

    throw error;
  }

  const nextState = getNextStateAfterGeneration(framework);
  const generatedArtifact =
    framework === "BSC"
      ? extractBscMapArtifact(aiResponse)
      : extractGeneratedArtifact(framework, aiResponse);

  if (framework === "BSC") {
    assertValidBscComposeMap(generatedArtifact);
  }

  const finishedAt = new Date();

  const [, updatedPlan, strategyMap] = await prisma.$transaction(async (tx) => {
    const updatedAiRun = await tx.strategyAiRun.update({
      where: { id: aiRun.id },
      data: {
        responsePayload: aiResponse ?? Prisma.JsonNull,
        success: true,
        finishedAt,
        errorMessage: null,
      },
    });

    const plan = await tx.strategyPlan.update({
      where: { id: strategyPlan.id },
      data: {
        state: nextState,
        status: "IN_PROGRESS",
      },
    });

    let map = null;
    if (framework === "BSC") {
      map = await tx.strategyMap.create({
        data: {
          strategyPlanId: strategyPlan.id,
          version: 1,
          status: "DRAFT",
          initialData: generatedArtifact ?? Prisma.JsonNull,
        },
      });
    }

    return [updatedAiRun, plan, map];
  });

  if (framework === "BSC") {
    return {
      existing: false,
      restarted: Boolean(restart),
      strategyPlan: formatStrategyPlan(updatedPlan),
      ...buildBscMapResponse(updatedPlan, strategyMap),
      map: strategyMap?.initialData ?? generatedArtifact,
      continueAction: resolvePlanContinueAction(updatedPlan),
    };
  }

  return {
    existing: false,
    restarted: Boolean(restart),
    strategyPlan: formatStrategyPlan(updatedPlan),
    kpiTable: generatedArtifact,
    initialKpiTable: generatedArtifact,
    table: generatedArtifact,
    initialTable: generatedArtifact,
    continueAction: resolvePlanContinueAction(updatedPlan),
  };
};

const STRATEGY_QUICK_ACCESS_INCLUDE = {
  project: {
    select: {
      id: true,
      title: true,
      companyId: true,
      creatorId: true,
      accesses: {
        select: { userId: true },
      },
    },
  },
  approvals: {
    orderBy: { approvedAt: "desc" },
  },
};

const getActiveStrategyPlanService = async (user, framework) => {
  assertCompanyStrategyRole(user);

  if (framework === "OKR") {
    createStrategyFlowError(
      "AMBIGUOUS_OKR_PLAN",
      "برای OKR از GET /strategy-plans/workspace یا GET /strategy-plans/:planId استفاده کنید.",
      400,
    );
  }

  const plan = await findActiveStrategyPlanForCompany(user, framework, {
    include: ACTIVE_STRATEGY_PLAN_INCLUDE,
  });

  if (!plan) {
    return {
      exists: false,
      canCreateNew: true,
      canRestart: true,
    };
  }

  await assertPlanAccess(user, plan.id, PLAN_PERMISSION.VIEW);

  const payload = await buildFullStrategyPlanPayload(plan);

  const { sourceProject, inputProjects } = formatStrategyPlanProjectRefs(
    plan.project,
  );

  return {
    exists: true,
    canRestart: true,
    ...payload,
    sourceProject,
    inputProjects,
    message: buildResumeMessage(plan.framework, payload.continueAction),
  };
};

const getStrategyQuickAccessService = async (user, framework) => {
  let plan;

  if (framework === "OKR") {
    const accessWhere = buildStrategyPlanAccessWhere(user);
    plan = await prisma.strategyPlan.findFirst({
      where: {
        ...accessWhere,
        framework: "OKR",
        status: { notIn: INACTIVE_STRATEGY_STATUSES },
      },
      include: STRATEGY_QUICK_ACCESS_INCLUDE,
      orderBy: { updatedAt: "desc" },
    });
  } else {
    plan = await findActiveStrategyPlanForCompany(user, framework, {
      include: STRATEGY_QUICK_ACCESS_INCLUDE,
    });
  }

  if (!plan) {
    return {
      exists: false,
      canCreateNew: true,
      canRestart: true,
    };
  }

  if (user.role === "MEMBER") {
    await assertPlanAccess(user, plan.id, PLAN_PERMISSION.VIEW);
  }

  const hasMeasuresApproval = plan.approvals?.some(
    (approval) => approval.type === "MEASURES",
  );
  const readyForMonitoring = isReadyForMonitoring(plan, hasMeasuresApproval);
  const continueAction = resolvePlanContinueAction(plan, hasMeasuresApproval);
  const { stage, stageLabel } = resolveStageInfo(
    plan.state,
    hasMeasuresApproval,
  );

  return {
    exists: true,
    canRestart: true,
    canCreateNew: false,
    strategyPlan: formatStrategyPlan(plan),
    continueAction,
    stage,
    stageLabel,
    hasMeasuresApproval,
    isReadyForMonitoring: readyForMonitoring,
    projectTitle: plan.project?.title || null,
    message: buildResumeMessage(plan.framework, continueAction),
  };
};

const getStrategyPlanByProjectService = async (user, projectId, framework) => {
  await loadProjectForUser(user, projectId);

  const plan = await findStrategyPlanByProject(user, projectId, framework, {
    include: ACTIVE_STRATEGY_PLAN_INCLUDE,
  });

  if (!plan) {
    return {
      exists: false,
      canCreateNew: user.role === "COMPANY",
      canRestart: user.role === "COMPANY",
    };
  }

  await assertPlanAccess(user, plan.id, PLAN_PERMISSION.VIEW);

  const payload = await buildFullStrategyPlanPayload(plan);
  const { sourceProject, inputProjects } = formatStrategyPlanProjectRefs(
    plan.project,
  );
  const access = await formatAccessForResponse(user, plan.id);

  return {
    exists: true,
    canRestart: user.role === "COMPANY",
    ...payload,
    sourceProject,
    inputProjects,
    access,
    message: buildResumeMessage(plan.framework, payload.continueAction),
  };
};

const validateBscMapService = async (user, strategyPlanId, editedMap) => {
  const plan = await loadStrategyPlanForUser(strategyPlanId, user, {
    requiredPermission: PLAN_PERMISSION.EDIT,
  });

  if (plan.framework !== "BSC") {
    createBadRequestError(
      "اعتبارسنجی نقشه فقط برای framework نوع BSC مجاز است",
      400,
    );
  }

  assertPlanState(plan, ["MAP_VALIDATION"], "اعتبارسنجی نقشه");

  const strategyMap = plan.maps[0];
  if (!strategyMap) {
    createBadRequestError("نقشه استراتژی یافت نشد", 404);
  }

  if (!strategyMap.initialData) {
    createBadRequestError("نقشه اولیه AI موجود نیست", 400);
  }

  const companyProfile = plan.companyProfile || {};
  const strategyAnalysis = resolveStrategyAnalysisForAi(plan);
  if (!strategyAnalysis) {
    createBadRequestError("متن استراتژی پروژه موجود نیست", 400);
  }

  const requestPayload = buildBscValidatePayload({
    strategyAnalysis,
    // companyProfile,
    map: editedMap,
  });

  await prisma.strategyMap.update({
    where: { id: strategyMap.id },
    data: {
      editedData: editedMap,
      status: "VALIDATING",
    },
  });

  const aiRun = await prisma.strategyAiRun.create({
    data: {
      strategyPlanId: plan.id,
      framework: "BSC",
      state: "MAP_VALIDATION",
      requestPayload,
      success: false,
    },
  });

  let aiResponse;
  try {
    aiResponse = await callBscValidateAi(requestPayload, {
      projectId: plan.projectId,
      strategyPlanId: plan.id,
    });
  } catch (error) {
    await recordFailedAiRun({
      aiRunId: aiRun.id,
      strategyPlanId: plan.id,
      error,
      nextPlanState: "MAP_VALIDATION",
    });

    await prisma.strategyMap.update({
      where: { id: strategyMap.id },
      data: {
        status: "DRAFT",
      },
    });

    throw error;
  }

  const validatedMap = extractBscMapArtifact(aiResponse);
  assertValidBscComposeMap(validatedMap);
  const nextState = getNextStateAfterMapValidation();
  const finishedAt = new Date();

  const [, updatedPlan, updatedMap] = await prisma.$transaction(async (tx) => {
    const updatedAiRun = await tx.strategyAiRun.update({
      where: { id: aiRun.id },
      data: {
        responsePayload: aiResponse ?? Prisma.JsonNull,
        success: true,
        finishedAt,
        errorMessage: null,
      },
    });

    const updatedStrategyMap = await tx.strategyMap.update({
      where: { id: strategyMap.id },
      data: {
        finalData: validatedMap ?? Prisma.JsonNull,
        status: "DRAFT",
      },
    });

    const updatedStrategyPlan = await tx.strategyPlan.update({
      where: { id: plan.id },
      data: {
        state: nextState,
        status: "IN_PROGRESS",
      },
    });

    return [updatedAiRun, updatedStrategyPlan, updatedStrategyMap];
  });

  fireAndForgetStrategyPlanActivity(
    user.id,
    strategyPlanId,
    STRATEGY_PLAN_COLLABORATOR_ACTION.MAP_VALIDATED,
  );

  return {
    strategyPlan: formatStrategyPlan(updatedPlan),
    ...buildBscMapResponse(updatedPlan, updatedMap),
    map: validatedMap,
  };
};

const approveBscMapAndGenerateKpisService = async (
  user,
  strategyPlanId,
  approvedMap,
) => {
  const plan = await loadStrategyPlanForUser(strategyPlanId, user, {
    requiredPermission: PLAN_PERMISSION.EDIT,
  });

  if (plan.framework !== "BSC") {
    createBadRequestError(
      "تایید نقشه و تولید KPI فقط برای framework نوع BSC مجاز است",
      400,
    );
  }

  assertPlanState(plan, ["MAP_VALIDATION"], "تایید نقشه");

  const strategyMap = plan.maps[0];
  if (!strategyMap) {
    createBadRequestError("نقشه استراتژی یافت نشد", 404);
  }

  const companyProfile = plan.companyProfile || {};
  const strategyAnalysis = resolveStrategyAnalysisForAi(plan);
  if (!strategyAnalysis) {
    createBadRequestError("متن استراتژی پروژه موجود نیست", 400);
  }

  const requestPayload = buildKpiGenerationPayload({
    // strategyAnalysis,
    // companyProfile,
    approvedMap,
  });

  const approvedAt = new Date();

  await prisma.strategyMap.update({
    where: { id: strategyMap.id },
    data: {
      finalData: approvedMap,
      status: "APPROVED",
      approvedAt,
      approvedById: user.id,
    },
  });

  const aiRun = await prisma.strategyAiRun.create({
    data: {
      strategyPlanId: plan.id,
      framework: "BSC",
      state: "KPI_GENERATION",
      requestPayload,
      success: false,
    },
  });

  let aiResponse;
  try {
    aiResponse = await callBscKpiAi(requestPayload, {
      projectId: plan.projectId,
      strategyPlanId: plan.id,
    });
  } catch (error) {
    await recordFailedAiRun({
      aiRunId: aiRun.id,
      strategyPlanId: plan.id,
      error,
      nextPlanState: "MAP_VALIDATION",
    });

    await prisma.strategyMap.update({
      where: { id: strategyMap.id },
      data: {
        status: "DRAFT",
        approvedAt: null,
        approvedById: null,
      },
    });

    throw error;
  }

  const kpiTable = extractGeneratedArtifact("BSC", aiResponse, {
    phase: "KPI_GENERATION",
  });
  const nextState = getNextStateAfterKpiGeneration();
  const finishedAt = new Date();

  const [, updatedPlan, updatedMap] = await prisma.$transaction(async (tx) => {
    const updatedAiRun = await tx.strategyAiRun.update({
      where: { id: aiRun.id },
      data: {
        responsePayload: aiResponse ?? Prisma.JsonNull,
        success: true,
        finishedAt,
        errorMessage: null,
      },
    });

    const updatedStrategyMap = await tx.strategyMap.findUnique({
      where: { id: strategyMap.id },
    });

    const updatedStrategyPlan = await tx.strategyPlan.update({
      where: { id: plan.id },
      data: {
        state: nextState,
        status: "IN_PROGRESS",
      },
    });

    await tx.strategyApproval.create({
      data: {
        strategyPlanId: plan.id,
        type: "MAP",
        version: strategyMap.version,
        approvedAt,
      },
    });

    return [updatedAiRun, updatedStrategyPlan, updatedStrategyMap];
  });

  fireAndForgetStrategyPlanActivity(
    user.id,
    strategyPlanId,
    STRATEGY_PLAN_COLLABORATOR_ACTION.MAP_APPROVED,
  );

  return {
    strategyPlan: formatStrategyPlan(updatedPlan),
    ...buildBscMapResponse(updatedPlan, updatedMap),
    kpiTable,
    continueAction: resolvePlanContinueAction(updatedPlan, false),
  };
};

const validateBscKpisService = async (user, strategyPlanId, editedKpiTable) => {
  const plan = await loadStrategyPlanForUser(strategyPlanId, user, {
    includeAiRuns: true,
    requiredPermission: PLAN_PERMISSION.EDIT,
  });

  if (plan.framework !== "BSC") {
    createBadRequestError(
      "اعتبارسنجی KPI فقط برای framework نوع BSC مجاز است",
      400,
    );
  }

  assertPlanState(plan, ["KPI_VALIDATION"], "اعتبارسنجی KPI");

  const initialKpiTable = resolveInitialKpiTableFromAiRuns(plan.aiRuns);
  if (!initialKpiTable) {
    createBadRequestError("جدول KPI اولیه AI موجود نیست", 400);
  }

  const strategyMap = plan.maps[0];
  if (!strategyMap?.finalData) {
    createBadRequestError("نقشه تاییدشده BSC یافت نشد", 400);
  }

  const kpis = buildKpisForValidateApi(editedKpiTable);
  if (!kpis.length) {
    createBadRequestError("جدول KPI ویرایش‌شده خالی است", 400);
  }

  const requestPayload = buildKpiValidationPayload({
    approvedMap: strategyMap.finalData,
    kpis,
  });

  const aiRun = await prisma.strategyAiRun.create({
    data: {
      strategyPlanId: plan.id,
      framework: "BSC",
      state: "KPI_VALIDATION",
      requestPayload,
      success: false,
    },
  });

  let aiResponse;
  try {
    aiResponse = await callBscKpiValidateAi(requestPayload, {
      projectId: plan.projectId,
      strategyPlanId: plan.id,
    });
  } catch (error) {
    await recordFailedAiRun({
      aiRunId: aiRun.id,
      strategyPlanId: plan.id,
      error,
      nextPlanState: "KPI_VALIDATION",
    });

    throw error;
  }

  const validatedKpiTable = extractGeneratedArtifact("BSC", aiResponse, {
    phase: "KPI_VALIDATION",
  });
  const nextState = getNextStateAfterKpiValidation();
  const finishedAt = new Date();

  const [, updatedPlan] = await prisma.$transaction(async (tx) => {
    const updatedAiRun = await tx.strategyAiRun.update({
      where: { id: aiRun.id },
      data: {
        responsePayload: aiResponse ?? Prisma.JsonNull,
        success: true,
        finishedAt,
        errorMessage: null,
      },
    });

    const updatedStrategyPlan = await tx.strategyPlan.update({
      where: { id: plan.id },
      data: {
        state: nextState,
        status: "IN_PROGRESS",
      },
    });

    return [updatedAiRun, updatedStrategyPlan];
  });

  const latestMap = plan.maps[0] || null;

  fireAndForgetStrategyPlanActivity(
    user.id,
    strategyPlanId,
    STRATEGY_PLAN_COLLABORATOR_ACTION.KPI_VALIDATED,
  );

  return {
    strategyPlan: formatStrategyPlan(updatedPlan),
    ...buildBscMapResponse(updatedPlan, latestMap),
    kpiTable: validatedKpiTable,
    initialKpiTable: initialKpiTable,
    editedKpiTable: editedKpiTable,
  };
};

const validateOkrTableService = async (user, strategyPlanId, editedTable) => {
  const plan = await loadStrategyPlanForUser(strategyPlanId, user, {
    includeAiRuns: true,
    requiredPermission: PLAN_PERMISSION.EDIT,
  });

  if (plan.framework !== "OKR") {
    createBadRequestError(
      "اعتبارسنجی جدول فقط برای framework نوع OKR مجاز است",
      400,
    );
  }

  assertPlanState(plan, ["TABLE_VALIDATION"], "اعتبارسنجی جدول");

  const initialTable = resolveInitialOkrTableFromAiRuns(plan.aiRuns);
  if (!initialTable) {
    createBadRequestError("جدول اولیه AI موجود نیست", 400);
  }

  const strategyAnalysis = resolveStrategyAnalysisForAi(plan);
  if (!strategyAnalysis) {
    createBadRequestError("متن استراتژی پروژه موجود نیست", 400);
  }

  const goalSettingCompany = await loadGoalSettingCompany(plan.companyId);
  const goalSettingCompanyProfile =
    buildGoalSettingCompanyProfile(goalSettingCompany);

  const okrs = buildOkrsForValidateApi(editedTable);
  const apiPayload = buildOkrValidatePayload({
    strategyAnalysis,
    companyProfile: goalSettingCompanyProfile,
    okrs,
  });

  const requestPayload = {
    ...apiPayload,
    edited_table: editedTable,
    initial_table: initialTable,
  };

  const aiRun = await prisma.strategyAiRun.create({
    data: {
      strategyPlanId: plan.id,
      framework: "OKR",
      state: "TABLE_VALIDATION",
      requestPayload,
      success: false,
    },
  });

  let aiResponse;
  try {
    aiResponse = await callOkrValidateAi(apiPayload, {
      projectId: plan.projectId,
      strategyPlanId: plan.id,
    });
  } catch (error) {
    await recordFailedAiRun({
      aiRunId: aiRun.id,
      strategyPlanId: plan.id,
      error,
      nextPlanState: "TABLE_VALIDATION",
    });

    throw error;
  }

  const validatedTable = extractGeneratedArtifact("OKR", aiResponse, {
    phase: "TABLE_VALIDATION",
  });
  const nextState = getNextStateAfterTableValidation();
  const finishedAt = new Date();

  const [, updatedPlan] = await prisma.$transaction(async (tx) => {
    const updatedAiRun = await tx.strategyAiRun.update({
      where: { id: aiRun.id },
      data: {
        responsePayload: aiResponse ?? Prisma.JsonNull,
        success: true,
        finishedAt,
        errorMessage: null,
      },
    });

    const updatedStrategyPlan = await tx.strategyPlan.update({
      where: { id: plan.id },
      data: {
        state: nextState,
        status: "IN_PROGRESS",
      },
    });

    return [updatedAiRun, updatedStrategyPlan];
  });

  fireAndForgetStrategyPlanActivity(
    user.id,
    strategyPlanId,
    STRATEGY_PLAN_COLLABORATOR_ACTION.TABLE_VALIDATED,
  );

  return {
    strategyPlan: formatStrategyPlan(updatedPlan),
    kpiTable: validatedTable,
    initialKpiTable: initialTable,
    editedKpiTable: editedTable,
    table: validatedTable,
    initialTable,
    editedTable,
  };
};

const approveBscKpisService = async (
  user,
  strategyPlanId,
  approvedKpiTable,
) => {
  const plan = await loadStrategyPlanForUser(strategyPlanId, user, {
    requiredPermission: PLAN_PERMISSION.EDIT,
  });

  if (plan.framework !== "BSC") {
    createBadRequestError("تایید KPI فقط برای framework نوع BSC مجاز است", 400);
  }

  assertPlanState(plan, ["KPI_VALIDATION"], "تایید KPI");

  const mapApproval = await prisma.strategyApproval.findFirst({
    where: {
      strategyPlanId: plan.id,
      type: "MAP",
    },
  });

  if (!mapApproval) {
    createBadRequestError("نقشه استراتژی هنوز تایید نشده است", 400);
  }

  const approvedAt = new Date();
  const nextState = getNextStateAfterMeasuresApproval();
  const normalizedKpiTable = normalizeBscKpiTable(approvedKpiTable);
  const expectedKpiCount = countBscKpisInTable(normalizedKpiTable);

  if (expectedKpiCount === 0) {
    createStrategyFlowError(
      "INVALID_KPI_TABLE",
      "جدول KPI خالی است یا ساختار approvedKpiTable نامعتبر است.",
      400,
    );
  }

  const updatedPlan = await prisma.$transaction(async (tx) => {
    await tx.strategyAiRun.create({
      data: {
        strategyPlanId: plan.id,
        framework: "BSC",
        state: "KPI_VALIDATION",
        requestPayload: {
          approved: true,
          approved_kpi_table: normalizedKpiTable,
        },
        responsePayload: normalizedKpiTable,
        success: true,
        finishedAt: approvedAt,
      },
    });

    await tx.strategyApproval.create({
      data: {
        strategyPlanId: plan.id,
        type: "MEASURES",
        version: 1,
        approvedAt,
      },
    });

    const syncedMeasures = await syncBscMeasuresFromKpiTable(
      tx,
      plan.id,
      normalizedKpiTable,
    );

    if (syncedMeasures.length === 0) {
      createStrategyFlowError(
        "MEASURES_SYNC_FAILED",
        "KPI وجود دارد ولی Measure ساخته نشد.",
        500,
      );
    }

    return tx.strategyPlan.update({
      where: { id: plan.id },
      data: {
        state: nextState,
        status: "APPROVED",
      },
    });
  });

  const latestMap = plan.maps[0] || null;
  const measures = await fetchMeasuresForPlan(plan.id);

  fireAndForgetStrategyPlanActivity(
    user.id,
    strategyPlanId,
    STRATEGY_PLAN_COLLABORATOR_ACTION.KPI_APPROVED,
  );

  return {
    strategyPlan: formatStrategyPlan(updatedPlan),
    ...buildBscMapResponse(updatedPlan, latestMap),
    kpiTable: normalizedKpiTable,
    measures,
    continueAction: resolvePlanContinueAction(updatedPlan, true),
  };
};

const approveOkrTableService = async (user, strategyPlanId, approvedTable) => {
  const plan = await loadStrategyPlanForUser(strategyPlanId, user, {
    requiredPermission: PLAN_PERMISSION.EDIT,
  });

  if (plan.framework !== "OKR") {
    createBadRequestError(
      "تایید جدول فقط برای framework نوع OKR مجاز است",
      400,
    );
  }

  assertPlanState(plan, ["TABLE_VALIDATION"], "تایید جدول");

  const approvedAt = new Date();
  const nextState = getNextStateAfterMeasuresApproval();
  const normalizedTable = normalizeOkrTable(approvedTable);
  const expectedKpiCount = countOkrKeyResultsInTable(normalizedTable);

  if (expectedKpiCount === 0) {
    createStrategyFlowError(
      "INVALID_KPI_TABLE",
      "جدول OKR خالی است یا ساختار approvedTable (kpiTable) نامعتبر است.",
      400,
    );
  }

  const updatedPlan = await prisma.$transaction(async (tx) => {
    await tx.strategyAiRun.create({
      data: {
        strategyPlanId: plan.id,
        framework: "OKR",
        state: "TABLE_VALIDATION",
        requestPayload: {
          approved: true,
          approved_table: normalizedTable,
        },
        responsePayload: normalizedTable,
        success: true,
        finishedAt: approvedAt,
      },
    });

    await tx.strategyApproval.create({
      data: {
        strategyPlanId: plan.id,
        type: "MEASURES",
        version: 1,
        approvedAt,
      },
    });

    const syncedMeasures = await syncOkrMeasuresFromTable(
      tx,
      plan.id,
      normalizedTable,
    );

    if (syncedMeasures.length === 0) {
      createStrategyFlowError(
        "MEASURES_SYNC_FAILED",
        "KPI وجود دارد ولی Measure ساخته نشد.",
        500,
      );
    }

    return tx.strategyPlan.update({
      where: { id: plan.id },
      data: {
        state: nextState,
        status: "APPROVED",
      },
    });
  });

  const measures = await fetchMeasuresForPlan(plan.id);

  fireAndForgetStrategyPlanActivity(
    user.id,
    strategyPlanId,
    STRATEGY_PLAN_COLLABORATOR_ACTION.TABLE_APPROVED,
  );

  return {
    strategyPlan: formatStrategyPlan(updatedPlan),
    kpiTable: normalizedTable,
    table: normalizedTable,
    measures,
    continueAction: resolvePlanContinueAction(updatedPlan, true),
  };
};

const syncStrategyPlanMeasuresService = async (user, strategyPlanId) => {
  const plan = await loadStrategyPlanForUser(strategyPlanId, user, {
    includeAiRuns: true,
    requiredPermission: PLAN_PERMISSION.EDIT,
  });

  const hasMeasuresApproval = await prisma.strategyApproval.findFirst({
    where: {
      strategyPlanId: plan.id,
      type: "MEASURES",
    },
  });

  if (!hasMeasuresApproval) {
    createBadRequestError("برنامه استراتژی هنوز تایید نهایی نشده است", 400);
  }

  await prisma.$transaction(async (tx) => {
    if (plan.framework === "BSC") {
      const kpiTable =
        normalizeBscKpiTable(
          resolveKpiTableFromAiRuns(plan.aiRuns, { preferApproved: true }),
        ) || [];

      if (countBscKpisInTable(kpiTable) === 0) {
        createBadRequestError("جدول KPI تاییدشده برای sync یافت نشد", 400);
      }

      await syncBscMeasuresFromKpiTable(tx, plan.id, kpiTable);
      return;
    }

    const table =
      normalizeOkrTable(
        resolveOkrTableFromAiRuns(plan.aiRuns, { preferApproved: true }),
      ) || [];

    if (countOkrKeyResultsInTable(table) === 0) {
      createBadRequestError("جدول OKR تاییدشده برای sync یافت نشد", 400);
    }

    await syncOkrMeasuresFromTable(tx, plan.id, table);
  });

  fireAndForgetStrategyPlanActivity(
    user.id,
    strategyPlanId,
    STRATEGY_PLAN_COLLABORATOR_ACTION.MEASURES_SYNCED,
  );

  return fetchMeasuresForPlan(plan.id);
};

const getStrategyPlanService = async (strategyPlanId, user) => {
  const plan = await prisma.strategyPlan.findUnique({
    where: { id: strategyPlanId },
    include: ACTIVE_STRATEGY_PLAN_INCLUDE,
  });

  if (!plan) {
    createBadRequestError("برنامه استراتژی یافت نشد", 404);
  }

  await assertPlanAccess(user, strategyPlanId, PLAN_PERMISSION.VIEW);

  const payload = await buildFullStrategyPlanPayload(plan);
  const { sourceProject, inputProjects } = formatStrategyPlanProjectRefs(
    plan.project,
  );
  const access = await formatAccessForResponse(user, strategyPlanId);

  return {
    canRestart: user.role === "COMPANY",
    ...payload,
    sourceProject,
    inputProjects,
    access,
  };
};

const extractStrategyStatement = (aiResponse) => {
  const raw =
    aiResponse?.strategy_statement ??
    aiResponse?.data?.strategy_statement ??
    aiResponse?.strategyStatement ??
    aiResponse?.data?.strategyStatement ??
    null;

  if (typeof raw !== "string") {
    return null;
  }

  const statement = raw.trim();
  return statement || null;
};

const resolveStrategyAnalysisForAi = (plan) => {
  const statement = plan.strategyStatement?.trim();
  if (statement) {
    return statement;
  }

  return plan.strategyText?.trim() || null;
};

const fetchStrategyStatementFromAi = async ({
  strategyAnalysis,
  companyProfile,
  projectId,
}) => {
  const requestPayload = buildStrategyTranslationPayload({
    strategyAnalysis,
    companyProfile,
  });

  const aiResponse = await callStrategyTranslationAi(requestPayload, {
    projectId,
  });
  const strategyStatement = extractStrategyStatement(aiResponse);

  if (!strategyStatement) {
    createBadRequestError(
      "پاسخ AI فیلد strategy_statement ندارد یا خالی است",
      502,
    );
  }

  return strategyStatement;
};

const translateStrategyAnalysisService = async (user, { projectId }) => {
  assertCompanyStrategyRole(user);

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      companyId: true,
      creatorId: true,
      finalAnalysis: true,
      accesses: {
        select: { userId: true },
      },
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  assertProjectAccess(project, user);

  const strategyAnalysis = project.finalAnalysis?.trim();
  if (!strategyAnalysis) {
    createBadRequestError(
      "تحلیل نهایی پروژه موجود نیست. ابتدا تحلیل نهایی را تکمیل کنید",
      400,
    );
  }

  const goalSettingCompany = await loadGoalSettingCompany(project.companyId);
  const strategyStatement = await fetchStrategyStatementFromAi({
    strategyAnalysis,
    companyProfile: buildGoalSettingCompanyProfile(goalSettingCompany),
    projectId: project.id,
  });

  const existingPlan = await prisma.strategyPlan.findFirst({
    where: {
      projectId: project.id,
      companyId: user.companyId,
    },
    orderBy: { updatedAt: "desc" },
  });

  if (existingPlan) {
    await prisma.strategyPlan.update({
      where: { id: existingPlan.id },
      data: { strategyStatement },
    });
  }

  return { strategy_statement: strategyStatement };
};

const validateBscMapByActiveService = async (user, framework, editedMap) => {
  const plan = await loadActiveStrategyPlan(user, framework);
  return validateBscMapService(user, plan.id, editedMap);
};

const approveBscMapByActiveService = async (user, framework, approvedMap) => {
  const plan = await loadActiveStrategyPlan(user, framework);
  return approveBscMapAndGenerateKpisService(user, plan.id, approvedMap);
};

const validateBscKpisByActiveService = async (
  user,
  framework,
  editedKpiTable,
) => {
  const plan = await loadActiveStrategyPlan(user, framework);
  return validateBscKpisService(user, plan.id, editedKpiTable);
};

const approveBscKpisByActiveService = async (
  user,
  framework,
  approvedKpiTable,
) => {
  const plan = await loadActiveStrategyPlan(user, framework);
  return approveBscKpisService(user, plan.id, approvedKpiTable);
};

const validateOkrTableByActiveService = async (
  user,
  framework,
  editedTable,
) => {
  const plan = await loadActiveStrategyPlan(user, framework);
  return validateOkrTableService(user, plan.id, editedTable);
};

const approveOkrTableByActiveService = async (
  user,
  framework,
  approvedTable,
) => {
  const plan = await loadActiveStrategyPlan(user, framework);
  return approveOkrTableService(user, plan.id, approvedTable);
};

const syncStrategyPlanMeasuresByActiveService = async (user, framework) => {
  const plan = await loadActiveStrategyPlan(user, framework);
  return syncStrategyPlanMeasuresService(user, plan.id);
};

const validateBscMapByProjectService = async (
  user,
  projectId,
  framework,
  editedMap,
) => {
  const plan = await loadStrategyPlanByProject(user, projectId, framework);
  return validateBscMapService(user, plan.id, editedMap);
};

const approveBscMapByProjectService = async (
  user,
  projectId,
  framework,
  approvedMap,
) => {
  const plan = await loadStrategyPlanByProject(user, projectId, framework);
  return approveBscMapAndGenerateKpisService(user, plan.id, approvedMap);
};

const validateBscKpisByProjectService = async (
  user,
  projectId,
  framework,
  editedKpiTable,
) => {
  const plan = await loadStrategyPlanByProject(user, projectId, framework);
  return validateBscKpisService(user, plan.id, editedKpiTable);
};

const approveBscKpisByProjectService = async (
  user,
  projectId,
  framework,
  approvedKpiTable,
) => {
  const plan = await loadStrategyPlanByProject(user, projectId, framework);
  return approveBscKpisService(user, plan.id, approvedKpiTable);
};

const validateOkrTableByProjectService = async (
  user,
  projectId,
  framework,
  editedTable,
) => {
  const plan = await loadStrategyPlanByProject(user, projectId, framework);
  return validateOkrTableService(user, plan.id, editedTable);
};

const approveOkrTableByProjectService = async (
  user,
  projectId,
  framework,
  approvedTable,
) => {
  const plan = await loadStrategyPlanByProject(user, projectId, framework);
  return approveOkrTableService(user, plan.id, approvedTable);
};

const syncStrategyPlanMeasuresByProjectService = async (
  user,
  projectId,
  framework,
) => {
  const plan = await loadStrategyPlanByProject(user, projectId, framework);
  return syncStrategyPlanMeasuresService(user, plan.id);
};

const WORKSPACE_PLAN_INCLUDE = {
  project: {
    select: {
      id: true,
      title: true,
    },
  },
  approvals: {
    select: { type: true },
  },
  aiRuns: {
    where: { success: true },
    orderBy: { createdAt: "desc" },
    take: 5,
  },
  _count: {
    select: { measures: true },
  },
};

const buildWorkspacePlanPreview = async (plan) => {
  const hasMeasuresApproval = (plan.approvals || []).some(
    (approval) => approval.type === "MEASURES",
  );
  const monitoringReady = isReadyForMonitoring(plan, hasMeasuresApproval);
  const { stage, stageLabel } = resolveStageInfo(
    plan.state,
    hasMeasuresApproval,
  );

  let kpiCount = plan._count?.measures ?? 0;
  if (kpiCount === 0 && plan.aiRuns?.length) {
    if (plan.framework === "BSC") {
      const table = resolveKpiTableFromAiRuns(plan.aiRuns, {
        preferApproved: true,
      });
      kpiCount = countBscKpisInTable(table);
    } else {
      const table = resolveOkrTableFromAiRuns(plan.aiRuns, {
        preferApproved: true,
      });
      kpiCount = countOkrKeyResultsInTable(table);
    }
  }

  return {
    planId: plan.id,
    projectId: plan.projectId,
    projectTitle: plan.project?.title ?? null,
    framework: plan.framework,
    stage,
    stageLabel,
    updatedAt: plan.updatedAt,
    preview: {
      kpiCount,
      monitoringReady,
    },
  };
};

const getStrategyPlansWorkspaceService = async (user, query = {}) => {
  assertCompanyStrategyRole(user);

  const section = query.section === "monitoring" ? "monitoring" : "kpi";
  const accessWhere = buildStrategyPlanAccessWhere(user);
  const { page, limit, skip, search } = parseListQuery(query, {
    defaultLimit: 10,
    maxLimit: 50,
  });

  const activeStatusWhere = {
    status: { notIn: INACTIVE_STRATEGY_STATUSES },
  };

  const monitoringWhere =
    section === "monitoring"
      ? {
          state: { in: ["READY_FOR_MONITORING", "MONITORING"] },
          approvals: { some: { type: "MEASURES" } },
        }
      : {};

  const bscPlan = await prisma.strategyPlan.findFirst({
    where: {
      ...accessWhere,
      ...activeStatusWhere,
      ...monitoringWhere,
      framework: "BSC",
    },
    include: WORKSPACE_PLAN_INCLUDE,
    orderBy: { updatedAt: "desc" },
  });

  const okrWhere = {
    ...accessWhere,
    ...activeStatusWhere,
    ...monitoringWhere,
    framework: "OKR",
    ...buildProjectTitleSearchFilter(search),
  };

  const [okrPlans, okrTotal] = await Promise.all([
    prisma.strategyPlan.findMany({
      where: okrWhere,
      include: WORKSPACE_PLAN_INCLUDE,
      orderBy: { updatedAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.strategyPlan.count({ where: okrWhere }),
  ]);

  return {
    section,
    bsc: bscPlan
      ? {
          exists: true,
          ...(await buildWorkspacePlanPreview(bscPlan)),
        }
      : { exists: false },
    okr: {
      items: await Promise.all(
        okrPlans.map((plan) => buildWorkspacePlanPreview(plan)),
      ),
      pagination: buildPaginationMeta({
        totalItems: okrTotal,
        page,
        limit,
      }),
    },
  };
};

module.exports = {
  createStrategyPlanService,
  translateStrategyAnalysisService,
  getActiveStrategyPlanService,
  getStrategyQuickAccessService,
  getStrategyPlanByProjectService,
  getStrategyPlansWorkspaceService,
  getStrategyPlanService,
  validateBscMapService,
  approveBscMapAndGenerateKpisService,
  validateBscKpisService,
  validateOkrTableService,
  approveBscKpisService,
  approveOkrTableService,
  syncStrategyPlanMeasuresService,
  validateBscMapByActiveService,
  approveBscMapByActiveService,
  validateBscKpisByActiveService,
  approveBscKpisByActiveService,
  validateOkrTableByActiveService,
  approveOkrTableByActiveService,
  syncStrategyPlanMeasuresByActiveService,
  validateBscMapByProjectService,
  approveBscMapByProjectService,
  validateBscKpisByProjectService,
  approveBscKpisByProjectService,
  validateOkrTableByProjectService,
  approveOkrTableByProjectService,
  syncStrategyPlanMeasuresByProjectService,
  fetchMeasuresForPlan,
  resolveKpiTableFromAiRuns,
  resolveOkrTableFromAiRuns,
};
