const { createBadRequestError, buildProjectAccessWhere } = require("../utils");
const {
  buildStrategyProjectQuery,
  validateStrategyFlowListQuery,
} = require("../utils/buildStrategyProjectQuery");
const { buildAnalysisStatusPayload } = require("../utils/analysisFailure");
const {
  getRequiredItemKey,
  getSelectionKey,
  getRequiredItemTitle,
  buildCompletedProjectWhereForRequiredItem,
  isMultiRequiredItem,
  matchesSelectedProject,
} = require("../utils/multiAnalysisRequiredFormUtils");
const prisma = require("../prismaClient");
const crypto = require("crypto");

const {
  getAllProjects,
  giveRateAndProject,
  getProject,
  isProjectExists,
} = require("../repositories/projectRepository");
const {
  startAnalysisProcessing,
  startFinalOutputExtractorProcessing,
} = require("./analysisProcessor.service");
const { findActiveJobsForProject } = require("./conversation.queue.service");
const {
  ANALYSIS_RETRY_PHASE,
  resolveRetryContextForProject,
  resumeStatusForRetryPhase,
} = require("../utils/analysisRetryContext");
const { getFormById } = require("../repositories/analysisFormRepository");
const {
  assertFormInEnabledTier,
  getTier4AnalysisFormIds,
  buildTier4ProjectWhere,
} = require("./companyAnalysisTierService");
const {
  formatFormForClient,
  analysisFormHasQuestions,
} = require("./submitFormAnalysisService");
const {
  formatAccessForProjectResponse,
  resolveProjectAccess,
  assertProjectAccess,
  assertProjectOwner,
  PROJECT_CAPABILITY,
} = require("./projectAccessService");
const { getFormForUserService } = require("./submitFormAnalysisService");
const {
  PROJECT_WORKFLOW_ACTION,
  assertProjectWorkflowAccess,
} = require("../utils/projectWorkflowAuthorization");

const createAnalysisProjectService = async (currentUser, payload) => {
  const { formId, goalIds, domain, projectTitle } = payload;

  if (!formId) {
    createBadRequestError("شناسه فرم الزامی است");
  }

  if (!Array.isArray(goalIds) || goalIds.length === 0) {
    createBadRequestError("حداقل یک هدف باید انتخاب شود");
  }

  const form = await getFormById(formId);

  if (!form) {
    createBadRequestError("فرم تحلیل یافت نشد");
  }

  await assertFormInEnabledTier(currentUser.companyId, { formId });

  const uniqueGoalIds = [...new Set(goalIds)];

  const validGoals = await prisma.formGoal.findMany({
    where: {
      id: { in: uniqueGoalIds },
      formId,
    },
    select: {
      id: true,
    },
  });

  if (validGoals.length !== uniqueGoalIds.length) {
    createBadRequestError("برخی از هدف‌های انتخاب‌ شده معتبر نیستند");
  }

  const questionCount = await prisma.formQuestion.count({
    where: {
      category: {
        analysisFormId: formId,
      },
    },
  });

  const hasForm = questionCount > 0;
  const directFinalAnalysis = Boolean(form.directFinalAnalysis);
  const isShowText = Boolean(form.isShowText);
  const uniqueNumber = crypto.randomBytes(3).toString("hex");
  const projectTitleFinal = projectTitle
    ? projectTitle
    : `${form.title}-${uniqueNumber}`;

  const project = await prisma.project.create({
    data: {
      title: projectTitleFinal,
      creatorId: currentUser.id,
      companyId: currentUser.companyId,
      mode: "SINGLE",
      status: hasForm ? "WAITING_FOR_FORM" : "ANALYSIS_PENDING",
      formId,
      formResponses: {},
      directFinalAnalysis,
      isShowText,
      goals: {
        create: validGoals.map((goal) => ({
          goal: {
            connect: { id: goal.id },
          },
        })),
      },
      domain: domain ? domain : "",
    },
    include: {
      goals: {
        include: {
          goal: true,
        },
      },
    },
  });

  let queueResult = null;
  if (!hasForm) {
    queueResult = await startAnalysisProcessing({
      projectId: project.id,
      user: currentUser,
      userInput: "",
      understood: false,
      source: "projectService.createAnalysisProjectService",
    });
  }

  return {
    formId,
    projectId: project.id,
    jobId: queueResult?.jobId ?? null,
    status: queueResult ? queueResult.status : project.status,
    directFinalAnalysis,
    isShowText,
  };
};

const getAllProjectsService = async (userId, userRole, companyId, query) => {
  const allowedStatuses = [
    "WAITING_FOR_FORM",
    "ANALYSIS_PENDING",
    "AI_PROCESSING",
    "REVIEWING",
    "CHAT_MODE",
    "FINAL_ANALYSIS",
    "FAILED",
  ];

  const { status, ...restQuery } = query;
  const processedQuery = { ...restQuery };

  if (status && status !== "all" && allowedStatuses.includes(status)) {
    processedQuery.status = status;
  }

  const projects = await getAllProjects(
    userId,
    userRole,
    companyId,
    processedQuery,
  );
  return projects;
};

const getMultiProjectsService = async (userId, userRole, companyId, query) => {
  return getAllProjectsService(userId, userRole, companyId, {
    ...query,
    ...buildStrategyProjectQuery({ framework: "BSC" }),
  });
};

const getStrategyFlowProjectsService = async (
  userId,
  userRole,
  companyId,
  query,
) => {
  const listQuery = validateStrategyFlowListQuery(query);
  const { framework, ...rest } = listQuery;

  let tier4ProjectWhere;
  if (framework === "OKR" && companyId) {
    const tier4FormIds = await getTier4AnalysisFormIds(companyId);
    tier4ProjectWhere = buildTier4ProjectWhere(tier4FormIds);
  }

  return getAllProjectsService(userId, userRole, companyId, {
    ...rest,
    page: listQuery.page,
    limit: listQuery.limit,
    ...buildStrategyProjectQuery({ framework }),
    ...(tier4ProjectWhere ? { tier4ProjectWhere } : {}),
  });
};

const getMyProjects = async (userId, query = {}) => {
  const { page = 1, limit = 10, search } = query;

  const parsedPage = Math.max(parseInt(page, 10) || 1, 1);
  const parsedLimit = Math.max(parseInt(limit, 10) || 10, 1);

  const skip = (parsedPage - 1) * parsedLimit;

  const whereClause = {
    creatorId: userId,
    ...(search
      ? {
          OR: [
            {
              title: {
                contains: search,
              },
            },
          ],
        }
      : {}),
  };

  const [projects, totalItems] = await Promise.all([
    prisma.project.findMany({
      where: whereClause,
      skip,
      take: parsedLimit,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
      },
    }),

    prisma.project.count({
      where: whereClause,
    }),
  ]);

  return {
    projects,
    pagination: {
      totalItems,
      currentPage: parsedPage,
      totalPages: Math.ceil(totalItems / parsedLimit),
      limit: parsedLimit,
    },
  };
};

const getProjectTabsService = async (
  userId,
  userRole,
  companyId,
  targetUserId,
) => {
  const accessWhere = await buildProjectAccessWhere({
    userId,
    userRole,
    companyId,
    targetUserId,
  });

  const filters = [];

  if (Object.keys(accessWhere).length > 0) {
    filters.push(accessWhere);
  }

  filters.push({
    formId: {
      not: null,
    },
  });

  const whereClause = { AND: filters };

  const projects = await prisma.project.findMany({
    where: whereClause,
    distinct: ["formId"],
    select: { formId: true },
  });

  const formIds = projects.map((p) => p.formId).filter(Boolean);

  const singleForms = await prisma.analysisForm.findMany({
    where: { id: { in: formIds } },
    select: { id: true, title: true, titleFa: true },
  });

  const projectCounts = await prisma.project.groupBy({
    by: ["formId"],
    where: whereClause,
    _count: { id: true },
  });

  const countMap = new Map(
    projectCounts.map((item) => [item.formId, item._count.id]),
  );

  const singleTabs = singleForms.map((form) => ({
    formId: form.id,
    title: form.title,
    titleFa: form.titleFa,
    projectCount: countMap.get(form.id) || 0,
    type: "single",
  }));

  const multiForms = await prisma.multiAnalysisForm.findMany({
    select: { id: true, title: true, titleFa: true },
  });

  const multiCounts = await prisma.project.groupBy({
    by: ["multiAnalysisFormId"],
    where: {
      multiAnalysisFormId: { not: null },
      ...accessWhere,
    },
    _count: { id: true },
  });

  const multiCountMap = new Map(
    multiCounts.map((item) => [item.multiAnalysisFormId, item._count.id]),
  );

  const multiTabs = multiForms.map((form) => ({
    formId: form.id,
    title: form.title,
    titleFa: form.titleFa,
    projectCount: multiCountMap.get(form.id) || 0,
    type: "multi",
  }));

  const allTabs = [...multiTabs, ...singleTabs];
  return allTabs.sort((a, b) => b.projectCount - a.projectCount);
};

const buildSelectableProjectCard = (project) => ({
  id: project.id,
  title: project.title,
  status: project.status,
  mode: project.mode,
  formId: project.formId,
  multiAnalysisFormId: project.multiAnalysisFormId,
  createdAt: project.createdAt,
  updatedAt: project.updatedAt,
  creator: project.creator,
  hasInitialAnalysis: !!project.initialAnalysis,
  hasRiskAnalysis: !!project.riskAnalysis,
  hasFinalAnalysis: !!project.finalAnalysis,
  averageRating: project.averageRating,
  ratingCount: project.ratingCount,
  isBookmarked: (project.bookmarks?.length ?? 0) > 0,
  isIllustrated: (project._count?.illustratedMarks ?? 0) > 0,
  isIllustratedByMe: (project.illustratedMarks?.length ?? 0) > 0,
});

const resolveActiveRequiredForm = (
  requiredForms,
  { activeFormId, activeMultiAnalysisFormId },
) => {
  if (activeFormId && activeMultiAnalysisFormId) {
    createBadRequestError(
      "فقط یکی از formId یا multiAnalysisFormId باید برای tab فعال ارسال شود",
    );
  }

  if (activeFormId) {
    const matched = requiredForms.find(
      (item) => item.type === "SINGLE" && item.formId === activeFormId,
    );

    if (!matched) {
      createBadRequestError("tab پیش‌نیاز تکی یافت نشد");
    }

    return matched;
  }

  if (activeMultiAnalysisFormId) {
    const matched = requiredForms.find(
      (item) =>
        item.type === "MULTI" &&
        item.requiredMultiAnalysisFormId === activeMultiAnalysisFormId,
    );

    if (!matched) {
      createBadRequestError("tab پیش‌نیاز چندگانه یافت نشد");
    }

    return matched;
  }

  return requiredForms[0];
};

const getSelectableProjectsForMultiAnalysisService = async (
  currentUser,
  multiAnalysisFormId,
  options = {},
) => {
  const {
    page = 1,
    limit = 10,
    search,
    formId: activeFormId = null,
    multiAnalysisFormId: activeMultiAnalysisFormId = null,
  } = options;

  if (!multiAnalysisFormId) {
    createBadRequestError("شناسه تحلیل چندمرحله‌ای الزامی است");
  }

  const normalizedPage = Number(page) > 0 ? Number(page) : 1;
  const normalizedLimit = Number(limit) > 0 ? Number(limit) : 10;
  const skip = (normalizedPage - 1) * normalizedLimit;

  const normalizedSearch =
    typeof search === "string" && search.trim() !== "" ? search.trim() : null;

  const multiForm = await prisma.multiAnalysisForm.findFirst({
    where: {
      id: multiAnalysisFormId,
      isActive: true,
    },
    include: {
      requiredForms: {
        orderBy: {
          order: "asc",
        },
        include: {
          form: {
            select: {
              id: true,
              title: true,
              info: true,
            },
          },
          requiredMultiAnalysisForm: {
            select: {
              id: true,
              title: true,
              description: true,
            },
          },
        },
      },
    },
  });

  if (!multiForm) {
    createBadRequestError("تحلیل چندمرحله‌ای یافت نشد");
  }

  const requiredForms = multiForm.requiredForms || [];

  if (requiredForms.length === 0) {
    return {
      multiAnalysisFormId: multiForm.id,
      title: multiForm.title,
      isReady: false,
      missingForms: [],
      activeTab: null,
      pagination: {
        page: normalizedPage,
        limit: normalizedLimit,
        search: normalizedSearch,
      },
      tabs: [],
    };
  }

  const activeRequiredForm = resolveActiveRequiredForm(requiredForms, {
    activeFormId,
    activeMultiAnalysisFormId,
  });
  const activeTabKey = getRequiredItemKey(activeRequiredForm);

  const baseProjectWhere = {
    creatorId: currentUser.id,
    companyId: currentUser.companyId,
    status: "FINAL_ANALYSIS",
  };

  const searchWhere = normalizedSearch
    ? {
        title: {
          contains: normalizedSearch,
        },
      }
    : {};

  const tabs = await Promise.all(
    requiredForms.map(async (requiredForm) => {
      const whereWithoutSearch = buildCompletedProjectWhereForRequiredItem(
        requiredForm,
        baseProjectWhere,
      );

      const formTitle = getRequiredItemTitle(requiredForm);
      const tabKey = getRequiredItemKey(requiredForm);
      const isActive = tabKey === activeTabKey;

      const tabBase = {
        type: requiredForm.type,
        formId: requiredForm.formId,
        multiAnalysisFormId: requiredForm.requiredMultiAnalysisFormId,
        formTitle,
        formDescription: isMultiRequiredItem(requiredForm)
          ? requiredForm.requiredMultiAnalysisForm?.description
          : requiredForm.form?.info,
        order: requiredForm.order,
        isActive,
      };

      if (!isActive) {
        const availableCount = await prisma.project.count({
          where: whereWithoutSearch,
        });

        return {
          ...tabBase,
          availableCount,
          filteredCount: availableCount,
          count: 0,
          hasAnyProject: availableCount > 0,
          hasSearchResult: availableCount > 0,
          pagination: null,
          projects: [],
        };
      }

      const whereWithSearch = {
        ...whereWithoutSearch,
        ...searchWhere,
      };

      const [availableCount, filteredCount, relatedProjects] =
        await Promise.all([
          prisma.project.count({
            where: whereWithoutSearch,
          }),

          prisma.project.count({
            where: whereWithSearch,
          }),

          prisma.project.findMany({
            where: whereWithSearch,
            select: {
              id: true,
              title: true,
              formId: true,
              multiAnalysisFormId: true,
              mode: true,
              status: true,
              createdAt: true,
              updatedAt: true,
              initialAnalysis: true,
              riskAnalysis: true,
              finalAnalysis: true,
              averageRating: true,
              ratingCount: true,
              creator: {
                select: {
                  id: true,
                  username: true,
                },
              },
              bookmarks: {
                where: {
                  userId: currentUser.id,
                },
                select: {
                  id: true,
                },
              },
              illustratedMarks: {
                where: {
                  userId: currentUser.id,
                },
                select: {
                  id: true,
                },
              },
              _count: {
                select: {
                  illustratedMarks: true,
                },
              },
            },

            orderBy: {
              createdAt: "desc",
            },
            skip,
            take: normalizedLimit,
          }),
        ]);

      const totalPages =
        filteredCount > 0 ? Math.ceil(filteredCount / normalizedLimit) : 0;

      return {
        ...tabBase,
        availableCount,
        filteredCount,
        count: relatedProjects.length,
        hasAnyProject: availableCount > 0,
        hasSearchResult: filteredCount > 0,
        pagination: {
          page: normalizedPage,
          limit: normalizedLimit,
          total: filteredCount,
          totalPages,
          hasNextPage: normalizedPage < totalPages,
          hasPrevPage: normalizedPage > 1,
        },
        projects: relatedProjects.map(buildSelectableProjectCard),
      };
    }),
  );

  const missingForms = tabs
    .filter((tab) => !tab.hasAnyProject)
    .map((tab) => ({
      type: tab.type,
      formId: tab.formId,
      multiAnalysisFormId: tab.multiAnalysisFormId,
      formTitle: tab.formTitle,
      order: tab.order,
    }));

  return {
    multiAnalysisFormId: multiForm.id,
    title: multiForm.title,
    description: multiForm.description,

    isReady: tabs.some((tab) => tab.hasAnyProject),
    isFullyReady: missingForms.length === 0,
    missingForms,

    activeTab: {
      type: activeRequiredForm.type,
      formId: activeRequiredForm.formId,
      multiAnalysisFormId: activeRequiredForm.requiredMultiAnalysisFormId,
    },

    pagination: {
      page: normalizedPage,
      limit: normalizedLimit,
      search: normalizedSearch,
    },

    tabs,
  };
};

const getProjectService = async (projectId, userId, userRole, companyId) => {
  const isProjectExist = await isProjectExists(projectId);

  if (!isProjectExist) {
    createBadRequestError("پروژه وجود ندارد", 404);
  }

  let project = await getProject(projectId, userId, userRole, companyId);

  if (!project && userRole === "MEMBER") {
    const { canAccessProject } = require("./strategyPlanAccessService");
    const lineageAllowed = await canAccessProject(
      { id: userId, role: userRole, companyId },
      projectId,
    );
    if (lineageAllowed) {
      project = await getProject(projectId, userId, "COMPANY", companyId);
    }
  }

  if (!project) {
    createBadRequestError("شما به این پروژه دسترسی ندارید", 403);
  }

  const accessMeta = formatAccessForProjectResponse(
    { id: userId, role: userRole, companyId },
    {
      creatorId: project.creator?.id,
      accesses:
        userRole === "MEMBER" && project.creator?.id !== userId
          ? await prisma.projectAccess.findMany({
              where: { projectId, userId },
              select: {
                userId: true,
                canView: true,
                canAction: true,
                canVisualize: true,
              },
            })
          : [],
    },
  );

  project.isOwner = accessMeta.isOwner;
  project.permission = accessMeta.permission;
  project.access = accessMeta.access;

  const analysisFormId = project.formId || project.multiAnalysisFormId;
  let form = null;

  if (analysisFormId) {
    const analysisForm = await getFormById(analysisFormId);
    if (analysisForm && analysisFormHasQuestions(analysisForm)) {
      form = formatFormForClient(analysisForm);
    }
  }

  return {
    ...project,
    form,
    formResponses: project.formResponses ?? null,
  };
};

const giveRateToProjectService = async (userId, projectId, body) => {
  const project = await isProjectExists(projectId);
  if (!project) {
    createBadRequestError("پروژه ای با این ایدی وجود ندارد", 404);
  }

  await giveRateAndProject(userId, projectId, body);
};

const createStepAnalysisProjectService = async (
  currentUser,
  multiAnalysisFormId,
  goalIds,
  selectedProjects,
  projectTitle,
) => {
  const multiForm = await prisma.multiAnalysisForm.findFirst({
    where: {
      id: multiAnalysisFormId,
      isActive: true,
    },
    include: {
      requiredForms: {
        orderBy: {
          order: "asc",
        },
      },
    },
  });

  if (!multiForm) {
    createBadRequestError("تحلیل چندمرحله‌ای یافت نشد");
  }

  await assertFormInEnabledTier(currentUser.companyId, { multiAnalysisFormId });

  const questionCount = await prisma.formQuestion.count({
    where: {
      category: {
        multiAnalysisFormId,
      },
    },
  });

  const hasForm = questionCount > 0;
  const directFinalAnalysis = Boolean(multiForm.directFinalAnalysis);
  const isShowText = Boolean(multiForm.isShowText);

  const uniqueGoalIds = [...new Set(goalIds)];

  const validGoals = await prisma.multiAnalysisGoal.findMany({
    where: {
      id: { in: uniqueGoalIds },
      multiAnalysisFormId,
    },
    select: {
      id: true,
    },
  });

  if (validGoals.length !== uniqueGoalIds.length) {
    createBadRequestError("برخی از هدف‌های انتخاب‌شده معتبر نیستند");
  }

  const requiredForms = multiForm.requiredForms;
  const requiredKeys = requiredForms.map(getRequiredItemKey);

  const selectedKeys = selectedProjects.map(getSelectionKey);

  if (selectedKeys.some((key) => !key)) {
    createBadRequestError(
      "هر پروژه انتخاب‌شده باید formId یا multiAnalysisFormId داشته باشد",
    );
  }

  const uniqueSelectedKeys = [...new Set(selectedKeys)];

  if (uniqueSelectedKeys.length !== selectedProjects.length) {
    createBadRequestError("برای هر فرم فقط یک پروژه باید انتخاب شود");
  }

  if (selectedProjects.length === 0) {
    createBadRequestError(
      "حداقل برای یکی از تحلیل‌های الزامی پروژه انتخاب کنید",
    );
  }

  for (const selectedKey of selectedKeys) {
    if (!requiredKeys.includes(selectedKey)) {
      createBadRequestError(
        "پروژه انتخاب‌شده مربوط به یکی از تحلیل‌های الزامی این فرم نیست",
      );
    }
  }

  const selectedProjectIds = selectedProjects.map((p) => p.projectId);

  const sourceProjects = await prisma.project.findMany({
    where: {
      id: { in: selectedProjectIds },
      creatorId: currentUser.id,
      companyId: currentUser.companyId,
      status: {
        in: ["FINAL_ANALYSIS"],
      },
    },
    select: {
      id: true,
      formId: true,
      multiAnalysisFormId: true,
      mode: true,
      title: true,
      status: true,
    },
  });

  if (sourceProjects.length !== selectedProjects.length) {
    createBadRequestError("برخی پروژه‌های انتخاب‌شده معتبر نیستند");
  }

  for (const selected of selectedProjects) {
    const matchedProject = sourceProjects.find(
      (sp) => sp.id === selected.projectId,
    );

    if (!matchedProject) {
      createBadRequestError("یکی از پروژه‌های انتخاب‌شده یافت نشد");
    }

    if (!matchesSelectedProject(selected, matchedProject)) {
      createBadRequestError("پروژه انتخاب‌شده با فرم مورد انتظار مطابقت ندارد");
    }
  }

  const uniqueNumber = crypto.randomBytes(3).toString("hex");
  const projectTitleFinal = projectTitle
    ? projectTitle
    : `${multiForm.title}-${uniqueNumber}`;

  const project = await prisma.project.create({
    data: {
      title: projectTitleFinal,
      creatorId: currentUser.id,
      companyId: currentUser.companyId,
      mode: "MULTI",
      status: hasForm ? "WAITING_FOR_FORM" : "ANALYSIS_PENDING",
      formId: null,
      formResponses: {},
      multiAnalysisFormId,
      directFinalAnalysis,
      isShowText,

      selectedSourceProjects: {
        create: selectedProjects.map((item) => ({
          formId: item.formId ?? null,
          multiAnalysisFormId: item.multiAnalysisFormId ?? null,
          sourceProjectId: item.projectId,
        })),
      },

      multiGoals: {
        create: validGoals.map((goal) => ({
          goal: {
            connect: { id: goal.id },
          },
        })),
      },
    },
    include: {
      selectedSourceProjects: true,
      multiGoals: {
        include: {
          goal: true,
        },
      },
    },
  });

  let queueResult = null;

  if (!hasForm) {
    queueResult = await startAnalysisProcessing({
      projectId: project.id,
      user: currentUser,
      userInput: "",
      understood: false,
      source: "projectService.createStepAnalysisProjectService",
    });
  }
  return {
    projectId: project.id,
    multiAnalysisFormId,
    jobId: queueResult?.jobId ?? null,
    status: queueResult ? queueResult.status : project.status,
    directFinalAnalysis,
    isShowText,
  };
};


const {
  loadProjectDeletionContext,
  assertDeletionRoleAccess,
  assertDeletionLockManagementAccess,
  resolveDeletionAction,
} = require("../utils/projectDeletionPolicy");

const deleteProjectService = async (projectId, user, options = {}) => {
  const force = options.force === true;
  const context = await loadProjectDeletionContext(projectId);

  assertDeletionRoleAccess(user, context.project);

  const { action, monitoringProtected, forced } = resolveDeletionAction(
    user,
    context,
    { force },
  );

  if (action === "ARCHIVE") {
    if (context.project.status === "ARCHIVED") {
      return {
        archived: true,
        projectId,
        alreadyArchived: true,
      };
    }

    await prisma.project.update({
      where: { id: projectId },
      data: { status: "ARCHIVED" },
    });

    return {
      archived: true,
      projectId,
      reason: "MONITORING_ACTIVE",
    };
  }

  await prisma.project.delete({
    where: { id: projectId },
  });

  return {
    deleted: true,
    projectId,
    monitoringProtected: monitoringProtected === true,
    forced: forced === true,
  };
};

const lockProjectDeletionService = async (projectId, user, { reason } = {}) => {
  const context = await loadProjectDeletionContext(projectId);
  assertDeletionLockManagementAccess(user, context.project);

  const trimmedReason =
    typeof reason === "string" && reason.trim() ? reason.trim() : null;

  const updated = await prisma.project.update({
    where: { id: projectId },
    data: {
      deletionLockedAt: new Date(),
      deletionLockedById: user.id,
      deletionLockReason: trimmedReason,
    },
    select: {
      id: true,
      deletionLockedAt: true,
      deletionLockReason: true,
    },
  });

  return {
    projectId: updated.id,
    deletionLockedAt: updated.deletionLockedAt,
    deletionLockReason: updated.deletionLockReason,
  };
};

const unlockProjectDeletionService = async (projectId, user) => {
  const context = await loadProjectDeletionContext(projectId);
  assertDeletionLockManagementAccess(user, context.project);

  await prisma.project.update({
    where: { id: projectId },
    data: {
      deletionLockedAt: null,
      deletionLockedById: null,
      deletionLockReason: null,
    },
  });

  return { projectId, deletionLocked: false };
};

const retryProjectAnalysisService = async (projectId, user) => {
  await assertProjectOwner(user, projectId);

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      status: true,
      initialAnalysis: true,
      finalAnalysis: true,
      summaryAnalysis: true,
      directFinalAnalysis: true,
      analysisRetryContext: true,
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  if (project.status !== "FAILED") {
    createBadRequestError(
      "تلاش مجدد تحلیل فقط برای پروژه‌های با وضعیت خطا (FAILED) مجاز است.",
      400,
    );
  }

  const retryContext = resolveRetryContextForProject(project);
  const resumeStatus = resumeStatusForRetryPhase(retryContext.phase);

  await prisma.project.update({
    where: { id: projectId },
    data: { status: resumeStatus },
  });

  if (retryContext.phase !== ANALYSIS_RETRY_PHASE.EXTRACTOR) {
    let activeJobs;
    try {
      activeJobs = await findActiveJobsForProject(projectId);
    } catch (lookupError) {
      const err = new Error("Failed to inspect conversation queue jobs");
      err.statusCode = 503;
      err.code = "CONVERSATION_QUEUE_LOOKUP_FAILED";
      err.cause = lookupError;
      throw err;
    }

    if (activeJobs.length > 0) {
      const existingJob = activeJobs[0];

      await prisma.project.update({
        where: { id: projectId },
        data: { status: "AI_PROCESSING" },
      });

      return {
        projectId,
        previousStatus: "FAILED",
        resumeStatus,
        retryPhase: retryContext.phase,
        jobId: existingJob.id,
        status: "AI_PROCESSING",
        deduplicated: true,
      };
    }
  }

  let queueResult;

  if (retryContext.phase === ANALYSIS_RETRY_PHASE.EXTRACTOR) {
    queueResult = await startFinalOutputExtractorProcessing({
      projectId,
      user,
      source: "projectService.retryProjectAnalysisService:EXTRACTOR",
    });
  } else {
    queueResult = await startAnalysisProcessing({
      projectId,
      user,
      userInput: retryContext.userInput || "",
      understood: false,
      source: `projectService.retryProjectAnalysisService:${retryContext.phase}`,
    });
  }

  return {
    projectId,
    previousStatus: "FAILED",
    resumeStatus,
    retryPhase: retryContext.phase,
    jobId: queueResult?.jobId ?? null,
    status: queueResult?.status ?? "AI_PROCESSING",
    deduplicated: Boolean(queueResult?.deduplicated),
  };
};

const getProjectFormSchemaService = async (projectId, user) => {
  await assertProjectAccess(user, projectId, PROJECT_CAPABILITY.VIEW);

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      title: true,
      status: true,
      formId: true,
      multiAnalysisFormId: true,
      companyId: true,
      mode: true,
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  const analysisFormId = project.formId || project.multiAnalysisFormId;
  if (!analysisFormId) {
    createBadRequestError("فرم تحلیل برای این پروژه تعریف نشده است.", 404);
  }

  let form = null;
  if (project.companyId) {
    form = await getFormForUserService(project.companyId, analysisFormId);
  }

  return {
    projectId: project.id,
    projectTitle: project.title,
    projectStatus: project.status,
    mode: project.mode,
    formId: project.formId,
    multiAnalysisFormId: project.multiAnalysisFormId,
    analysisFormId,
    form,
  };
};

const getProjectAnalysisStatusService = async (projectId, user) => {
  const resolved = await assertProjectWorkflowAccess(
    user,
    projectId,
    PROJECT_WORKFLOW_ACTION.READ_ANALYSIS_STATUS,
  );

  const project = await prisma.project.findFirst({
    where: { id: projectId },
    select: {
      status: true,
      mode: true,
      formId: true,
      multiAnalysisFormId: true,
      directFinalAnalysis: true,
      isShowText: true,
      initialAnalysis: true,
      finalAnalysis: true,
      summaryAnalysis: true,
      riskPercentage: true,
      riskAnalysis: true,
      keyStrategicInsights: true,
      analysisRetryContext: true,
      goals: {
        include: {
          goal: { select: { id: true, title: true } },
        },
      },
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  const accessMeta = formatAccessForProjectResponse(
    { id: user.id, role: user.role, companyId: user.companyId },
    {
      creatorId: resolved.project.creatorId,
      status: project.status,
      accesses: resolved.project.accesses ?? [],
    },
  );

  const goals = (project.goals ?? []).map((projectGoal) => ({
    id: projectGoal.goal.id,
    title: projectGoal.goal.title,
  }));

  const analysisFormId = project.formId || project.multiAnalysisFormId;
  let form = null;

  if (analysisFormId) {
    const analysisForm = await getFormById(analysisFormId);
    if (analysisForm && analysisFormHasQuestions(analysisForm)) {
      form = formatFormForClient(analysisForm);
    }
  }

  const { goals: _goalsRelation, ...projectForAnalysisPayload } = project;

  return {
    ...buildAnalysisStatusPayload(projectForAnalysisPayload),
    mode: project.mode,
    formId: project.formId,
    multiAnalysisFormId: project.multiAnalysisFormId,
    directFinalAnalysis: project.directFinalAnalysis,
    goals,
    form,
    isOwner: accessMeta.isOwner,
    permission: accessMeta.permission,
    access: accessMeta.access,
  };
};

const FEATURED_PROJECT_SELECT = {
  id: true,
  title: true,
};

const attachProjectsToFeaturedAnalyses = async (
  user,
  featuredItems,
  limit = 5,
) => {
  if (!featuredItems.length) {
    return featuredItems;
  }

  const accessWhere = await buildProjectAccessWhere({
    userId: user.id,
    userRole: user.role,
    companyId: user.companyId,
  });

  const singleIds = featuredItems
    .filter((item) => item.mode === "SINGLE")
    .map((item) => item.id);
  const multiIds = featuredItems
    .filter((item) => item.mode === "MULTI")
    .map((item) => item.id);

  const singleCountPromise = singleIds.length
    ? prisma.project.groupBy({
        by: ["formId"],
        where: {
          ...accessWhere,
          formId: { in: singleIds },
        },
        _count: { id: true },
      })
    : Promise.resolve([]);

  const multiCountPromise = multiIds.length
    ? prisma.project.groupBy({
        by: ["multiAnalysisFormId"],
        where: {
          ...accessWhere,
          multiAnalysisFormId: { in: multiIds },
        },
        _count: { id: true },
      })
    : Promise.resolve([]);

  const singleProjectPromises = singleIds.map((formId) =>
    prisma.project.findMany({
      where: {
        ...accessWhere,
        formId,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: FEATURED_PROJECT_SELECT,
    }),
  );

  const multiProjectPromises = multiIds.map((formId) =>
    prisma.project.findMany({
      where: {
        ...accessWhere,
        multiAnalysisFormId: formId,
      },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: FEATURED_PROJECT_SELECT,
    }),
  );

  const [singleCounts, multiCounts, ...projectResults] = await Promise.all([
    singleCountPromise,
    multiCountPromise,
    ...singleProjectPromises,
    ...multiProjectPromises,
  ]);

  const countMap = new Map();
  for (const item of singleCounts) {
    if (item.formId) {
      countMap.set(item.formId, item._count.id);
    }
  }
  for (const item of multiCounts) {
    if (item.multiAnalysisFormId) {
      countMap.set(item.multiAnalysisFormId, item._count.id);
    }
  }

  const formIds = [...singleIds, ...multiIds];
  const projectsMap = new Map(
    formIds.map((formId, index) => [formId, projectResults[index] ?? []]),
  );

  return featuredItems.map((item) => ({
    ...item,
    projectCount: countMap.get(item.id) ?? 0,
    recentProjects: projectsMap.get(item.id) ?? [],
  }));
};

module.exports = {
  getAllProjectsService,
  getMultiProjectsService,
  getStrategyFlowProjectsService,
  getProjectService,
  giveRateToProjectService,
  createAnalysisProjectService,
  getProjectTabsService,
  createStepAnalysisProjectService,
  getSelectableProjectsForMultiAnalysisService,
  getMyProjects,
  deleteProjectService,
  lockProjectDeletionService,
  unlockProjectDeletionService,
  getProjectAnalysisStatusService,
  retryProjectAnalysisService,
  getProjectFormSchemaService,
  attachProjectsToFeaturedAnalyses,
};
