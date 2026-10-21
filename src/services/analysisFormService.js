const {
  getAnalysisModesCategories,
} = require("../repositories/analysisFormRepository");
const {
  createBadRequestError,
  getCompanyProfileDataForForm,
  buildInitialAnalysisPrompt,
  buildFinalAnalysisPrompt,
  buildDirectFinalAnalysisPrompt,
  buildFinalAnalysisWithCorrectionPrompt,
  buildInitialMultiAnalysisPrompt,
  buildSelectedSourceProjectExtractorOutputs,
  getOrderedPromptSegments,
  pickPromptSegments,
  safeStringify,
} = require("../utils");
const prisma = require("../prismaClient");
const { startAnalysisProcessing } = require("./analysisProcessor.service");
const {
  assertProjectAnalysisMutate,
  resolveProjectAccess,
} = require("./projectAccessService");
const {
  onProjectFinalized,
  assertFormInEnabledTier,
} = require("./companyAnalysisTierService");
const axios = require("axios");
const {
  buildFormattedResponses,
  buildFormResponsesForAi,
  flattenQuestions,
} = require("../utils/buildFormattedResponses");

function createCategoryInclude(depth = 4) {
  return {
    questions: {
      orderBy: {
        order: "asc",
      },
      include: {
        options: {
          orderBy: {
            order: "asc",
          },
        },
      },
    },

    children:
      depth > 0
        ? {
            orderBy: {
              order: "asc",
            },
            include: createCategoryInclude(depth - 1),
          }
        : undefined,
  };
}

const getProjectStatusMessage = (status) => {
  const messages = {
    ANALYSIS_PENDING: "فرم ثبت شده و منتظر شروع تحلیل است",

    AI_PROCESSING: "تحلیل هوش مصنوعی در حال انجام است",

    REVIEWING: "تحلیل اولیه آماده شده و منتظر بررسی شماست",

    FINAL_ANALYSIS: "تحلیل نهایی قبلاً ایجاد شده",

    FAILED: "پردازش تحلیل با خطا مواجه شده است",
  };

  return messages[status] || "وضعیت پروژه نامشخص است";
};

const createFormInclude = () => ({
  categories: {
    where: {
      parentId: null,
      isActive: true,
    },

    orderBy: {
      order: "asc",
    },

    include: createCategoryInclude(),
  },
});

const getProjectForm = async (project) => {
  if (project.mode === "SINGLE") {
    if (!project.formId) {
      createBadRequestError("فرم پروژه یافت نشد");
    }

    return prisma.analysisForm.findUnique({
      where: {
        id: project.formId,
      },

      include: createFormInclude(),
    });
  }

  if (project.mode === "MULTI") {
    if (!project.multiAnalysisFormId) {
      createBadRequestError("فرم پروژه یافت نشد");
    }

    return prisma.multiAnalysisForm.findUnique({
      where: {
        id: project.multiAnalysisFormId,
      },

      include: createFormInclude(),
    });
  }

  createBadRequestError("نوع پروژه نامعتبر است");
};

const {
  isAnalysisAiMockEnabled,
  getAnalysisAiBaseUrl,
  ANALYSIS_AXIOS_TIMEOUT_MS,
} = require("../config/analysisAiConfig");
const {
  buildAnalysisHttpHeaders,
  buildAnalysisRequestId,
} = require("../utils/analysisAiHttpContext");
const { logAnalysisAiInbound } = require("../utils/analysisAiInboundLog");
const { logAnalysisAiOutbound } = require("../utils/analysisAiOutboundLog");
const { buildExtractorPersistData } = require("../utils/extractorAiPersist");
const { clearProjectAnalysisRetryContext } = require("../utils/analysisFailure");

const resolveAnalyzeEndpoint = (mode = "SINGLE") =>
  mode === "MULTI" ? "full_analyze" : "analyze";

const sendPromptToAnalyze = async (prompt, mode = "SINGLE", aiHttpContext = null) => {
  const payload = typeof prompt === "string" ? JSON.parse(prompt) : prompt;

  const endpoint = resolveAnalyzeEndpoint(mode);

  if (isAnalysisAiMockEnabled()) {
    const { mockAnalyzeResponse } = require("../mocks/analysisAiMock");
    const mockData = mockAnalyzeResponse(mode);
    logAnalysisAiInbound(mockData, {
      endpoint: resolveAnalyzeEndpoint(mode),
      mode,
      mock: true,
      projectId: aiHttpContext?.projectId ?? null,
      jobId: aiHttpContext?.jobId ?? null,
      attemptsMade: aiHttpContext?.attemptsMade ?? null,
      analysisPhase: aiHttpContext?.analysisPhase ?? null,
      ...(aiHttpContext?.outboundLog ?? {}),
    });
    return mockData;
  }

  const url = `${getAnalysisAiBaseUrl()}/${endpoint}`;
  const requestId = aiHttpContext?.projectId
    ? buildAnalysisRequestId({ ...aiHttpContext, endpoint })
    : null;
  const startedAt = Date.now();

  logAnalysisAiOutbound({
    url,
    endpoint,
    mode,
    projectId: aiHttpContext?.projectId ?? null,
    jobId: aiHttpContext?.jobId ?? null,
    attemptsMade: aiHttpContext?.attemptsMade ?? null,
    analysisPhase: aiHttpContext?.analysisPhase ?? null,
    ...(aiHttpContext?.outboundLog ?? {}),
  });

  try {
    const response = await axios.post(url, payload, {
      headers: buildAnalysisHttpHeaders(
        aiHttpContext ? { ...aiHttpContext, endpoint } : null,
      ),
      timeout: ANALYSIS_AXIOS_TIMEOUT_MS,
    });

    logAnalysisAiInbound(response.data, {
      endpoint,
      mode,
      mock: false,
      durationMs: Date.now() - startedAt,
      analysisRequestId: requestId,
      projectId: aiHttpContext?.projectId ?? null,
      jobId: aiHttpContext?.jobId ?? null,
      attemptsMade: aiHttpContext?.attemptsMade ?? null,
      analysisPhase: aiHttpContext?.analysisPhase ?? null,
      ...(aiHttpContext?.outboundLog ?? {}),
    });

    return response.data;
  } catch (error) {
    const { logSafeError } = require("../utils/safeLog");
    logSafeError("AI analyze request failed", error, {
      url,
      mode,
      endpoint,
      durationMs: Date.now() - startedAt,
      analysisRequestId: requestId,
      jobId: aiHttpContext?.jobId ?? null,
      attemptsMade: aiHttpContext?.attemptsMade ?? null,
      projectId: aiHttpContext?.projectId ?? null,
    });

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage || error.message || "AI analysis request failed",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;

    throw failure;
  }
};

const formatConfidenceRateForExtractor = (riskPercentage) => {
  if (riskPercentage == null || Number.isNaN(Number(riskPercentage))) {
    return "";
  }

  return String(riskPercentage);
};

const buildFinalOutputExtractorPayload = ({
  analysisMethodName,
  finalAnalysis,
  summaryAnalysis,
  riskPercentage,
}) => ({
  "Analysis Method Name": analysisMethodName,
  "Final Output": {
    "Final Analysis": finalAnalysis,
    Insight: summaryAnalysis,
    "Confidence Rate": formatConfidenceRateForExtractor(riskPercentage),
  },
});

const sendPromptToExtractor = async (payload, aiHttpContext = null) => {
  if (isAnalysisAiMockEnabled()) {
    const { mockExtractorResponse } = require("../mocks/analysisAiMock");
    const mockData = mockExtractorResponse();
    logAnalysisAiInbound(mockData, {
      endpoint: "extractor",
      mock: true,
      projectId: aiHttpContext?.projectId ?? null,
      jobId: aiHttpContext?.jobId ?? null,
      attemptsMade: aiHttpContext?.attemptsMade ?? null,
      analysisPhase: aiHttpContext?.analysisPhase ?? null,
      ...(aiHttpContext?.outboundLog ?? {}),
    });
    return mockData;
  }

  const url = `${getAnalysisAiBaseUrl()}/extractor`;
  const requestId = aiHttpContext?.projectId
    ? buildAnalysisRequestId({ ...aiHttpContext, endpoint: "extractor" })
    : null;
  const startedAt = Date.now();

  logAnalysisAiOutbound({
    url,
    endpoint: "extractor",
    projectId: aiHttpContext?.projectId ?? null,
    jobId: aiHttpContext?.jobId ?? null,
    attemptsMade: aiHttpContext?.attemptsMade ?? null,
    analysisPhase: aiHttpContext?.analysisPhase ?? null,
    ...(aiHttpContext?.outboundLog ?? {}),
  });

  try {
    const response = await axios.post(url, payload, {
      headers: buildAnalysisHttpHeaders(
        aiHttpContext ? { ...aiHttpContext, endpoint: "extractor" } : null,
      ),
      timeout: ANALYSIS_AXIOS_TIMEOUT_MS,
    });

    logAnalysisAiInbound(response.data, {
      endpoint: "extractor",
      mock: false,
      durationMs: Date.now() - startedAt,
      analysisRequestId: requestId,
      projectId: aiHttpContext?.projectId ?? null,
      jobId: aiHttpContext?.jobId ?? null,
      attemptsMade: aiHttpContext?.attemptsMade ?? null,
      analysisPhase: aiHttpContext?.analysisPhase ?? null,
      ...(aiHttpContext?.outboundLog ?? {}),
    });

    return response.data;
  } catch (error) {
    const { logSafeError } = require("../utils/safeLog");
    logSafeError("AI extractor request failed", error, {
      url,
      endpoint: "extractor",
      durationMs: Date.now() - startedAt,
      analysisRequestId: requestId,
      jobId: aiHttpContext?.jobId ?? null,
      attemptsMade: aiHttpContext?.attemptsMade ?? null,
      projectId: aiHttpContext?.projectId ?? null,
    });

    const apiMessage =
      error.response?.data?.message ||
      error.response?.data?.error ||
      (typeof error.response?.data === "string" ? error.response.data : null);

    const failure = new Error(
      apiMessage || error.message || "AI extractor request failed",
    );
    failure.statusCode = error.response?.status || 502;
    failure.cause = error;

    throw failure;
  }
};

const submitFormAnswersService = async (projectId, user, answers) => {
  await assertProjectAnalysisMutate(user, projectId);

  const project = await prisma.project.findUnique({
    where: {
      id: projectId,
    },

    select: {
      id: true,
      title: true,
      creatorId: true,
      companyId: true,
      mode: true,
      formId: true,
      multiAnalysisFormId: true,
      status: true,
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  if (project.status !== "WAITING_FOR_FORM") {
    return {
      project,
      status: project.status,
      jobId: null,
      message: getProjectStatusMessage(project.status),
    };
  }

  await assertFormInEnabledTier(project.companyId, {
    formId: project.formId,
    multiAnalysisFormId: project.multiAnalysisFormId,
  });

  const form = await getProjectForm(project);

  if (!form) {
    createBadRequestError("فرم مربوط به این پروژه یافت نشد");
  }

  const { questions, questionIdSet } = flattenQuestions(form.categories);

  const answerKeys = Object.keys(answers || {});

  const invalidAnswerKeys = answerKeys.filter((key) => !questionIdSet.has(key));

  if (invalidAnswerKeys.length > 0) {
    createBadRequestError("برخی پاسخ‌های ارسالی معتبر نیستند");
  }

  const formattedResponses = buildFormattedResponses(form, answers);

  const updatedProject = await prisma.project.update({
    where: {
      id: projectId,
    },

    data: {
      formResponses: formattedResponses,
      status: "ANALYSIS_PENDING",
    },

    include: {
      company: {
        select: {
          companyAdminData: {
            select: {
              data: true,
            },
          },
        },
      },
    },
  });

  let queueResult = null;

  try {
    queueResult = await startAnalysisProcessing({
      projectId,
      user,
      userInput: "",
      understood: false,
      source: "analysisFormService.submitFormAnswersService",
    });
  } catch (error) {
    console.error("Failed to queue analysis after form submission:", error);
    throw error;
  }

  return {
    project: updatedProject,
    jobId: queueResult?.jobId ?? null,
    status: queueResult?.status ?? "AI_PROCESSING",
  };
};

const extractPersistedAnalysisFields = (
  parsedOutput,
  { persistSummaryAnalysis = true } = {},
) => {
  let finalAnalysis = null;

  if (parsedOutput?.final_output != null) {
    finalAnalysis = safeStringify(parsedOutput.final_output);
  } else if (parsedOutput?.final != null) {
    finalAnalysis = safeStringify(parsedOutput.final);
  } else if (parsedOutput?.sections) {
    finalAnalysis = safeStringify(parsedOutput);
  }

  const summaryAnalysis = persistSummaryAnalysis
    ? (parsedOutput?.insight_summary ?? null)
    : null;

  const rawConfidence =
    parsedOutput?.output_confidence_rate ??
    parsedOutput?.metadata?.confidenceScore;

  const riskPercentage = rawConfidence != null ? Number(rawConfidence) : null;

  return { finalAnalysis, summaryAnalysis, riskPercentage };
};

const handleConversationStepService = async (
  projectId,
  user,
  userInput = "",
  options = {},
) => {
  const aiHttpContext = options?.aiHttpContext ?? null;
  const {
    PROJECT_WORKFLOW_ACTION,
    assertProjectWorkflowAccess,
  } = require("../utils/projectWorkflowAuthorization");

  const enrichAiHttpContext = (transitionReason, outboundExtra = {}) =>
    aiHttpContext
      ? {
          ...aiHttpContext,
          outboundLog: {
            transitionReason,
            ...outboundExtra,
          },
        }
      : Object.keys(outboundExtra).length || transitionReason
        ? {
            outboundLog: { transitionReason, ...outboundExtra },
          }
        : null;

  await assertProjectWorkflowAccess(
    user,
    projectId,
    PROJECT_WORKFLOW_ACTION.CONVERSATION_STEP,
  );

  const now = new Date();
  const userId = user.id;

  const project = await prisma.project.findFirst({
    where: { id: projectId },
    include: {
      company: { include: { companyAdminData: true } },
      form: {
        include: {
          profileFields: true,
          promptDefinition: {
            include: {
              versions: {
                where: { status: "PUBLISHED" },
                orderBy: { versionNumber: "desc" },
                take: 1,
                include: {
                  values: {
                    include: {
                      segmentDefinition: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      multiAnalysisForm: {
        include: {
          profileFields: true,
          requiredForms: {
            orderBy: { order: "asc" },
            include: {
              form: true,
              requiredMultiAnalysisForm: true,
            },
          },
          promptDefinition: {
            include: {
              versions: {
                where: { status: "PUBLISHED" },
                orderBy: { versionNumber: "desc" },
                take: 1,
                include: {
                  values: {
                    include: {
                      segmentDefinition: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
      goals: { include: { goal: true } },
      multiGoals: { include: { goal: true } },
      selectedSourceProjects: {
        include: {
          form: true,
          multiAnalysisForm: true,
          sourceProject: { select: { extractorAiOutput: true } },
        },
      },
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  await assertFormInEnabledTier(project.companyId, {
    formId: project.formId,
    multiAnalysisFormId: project.multiAnalysisFormId,
  });

  const trimmedInput = userInput?.trim() || "";

  const isSingle = project.mode === "SINGLE";
  const isMulti = project.mode === "MULTI";

  const analysisTitle = isSingle
    ? project.form?.title
    : project.multiAnalysisForm?.title;

  if (!analysisTitle) {
    createBadRequestError("عنوان فرم تحلیل یافت نشد", 400);
  }

  const selectedGoals = (isSingle ? project.goals : project.multiGoals)
    .map((item) => item.goal?.title)
    .filter(Boolean);

  const rawTemperature = isMulti
    ? project.multiAnalysisForm?.temperature
    : project.form?.temperature;

  const temperature =
    typeof rawTemperature === "number" &&
    rawTemperature >= 0.1 &&
    rawTemperature <= 1
      ? rawTemperature
      : 0.7;

  const activePromptVersion = isSingle
    ? project.form?.promptDefinition?.versions?.[0]
    : project.multiAnalysisForm?.promptDefinition?.versions?.[0];

  if (!activePromptVersion) {
    createBadRequestError(
      "نسخه منتشرشده پرامپت برای فرم این پروژه یافت نشد",
      400,
    );
  }

  const orderedPromptSegments = getOrderedPromptSegments(activePromptVersion);

  const firstPromptSegment = pickPromptSegments(orderedPromptSegments, [0]);

  const secondAndThirdPromptSegments = pickPromptSegments(
    orderedPromptSegments,
    [1, 2],
  );

  if (!project.directFinalAnalysis && !firstPromptSegment.length) {
    createBadRequestError("سگمنت مرحله اول پرامپت یافت نشد", 400);
  }

  let companyProfileData = null;
  const readableFormResponses = buildFormResponsesForAi(
    project.formResponses || {},
  );
  let sourceProjectExtractorOutputs = null;

  if (isSingle) {
    companyProfileData = await getCompanyProfileDataForForm(
      project.companyId,
      project.form?.profileFields || [],
    );
  }

  if (isMulti) {
    sourceProjectExtractorOutputs = buildSelectedSourceProjectExtractorOutputs(
      project?.selectedSourceProjects,
    );

    companyProfileData = await getCompanyProfileDataForForm(
      project?.companyId,
      project?.multiAnalysisForm?.profileFields || [],
    );
  }

  const generateAndPersistFinalAnalysis = async (
    prompt,
    transitionReason,
    mode,
    { persistSummaryAnalysis = true, requireInitialAnalysis = true } = {},
    outboundExtra = {},
  ) => {
    const aiResponse = await sendPromptToAnalyze(
      prompt,
      mode,
      enrichAiHttpContext(transitionReason, {
        dbStatus: project.status,
        activeStatus,
        projectMode: project.mode,
        callKind: "analyze_final",
        ...outboundExtra,
      }),
    );

    const parsedOutput =
      aiResponse && typeof aiResponse === "object" ? aiResponse : {};

    const { finalAnalysis, summaryAnalysis, riskPercentage } =
      extractPersistedAnalysisFields(parsedOutput, { persistSummaryAnalysis });

    const finalWhere = {
      id: projectId,
      status: { in: ["REVIEWING", "AI_PROCESSING", "ANALYSIS_PENDING"] },
    };

    if (requireInitialAnalysis) {
      finalWhere.initialAnalysis = { not: null };
      finalWhere.NOT = [{ initialAnalysis: "" }];
    }

    const finalWrite = await prisma.project.updateMany({
      where: finalWhere,
      data: {
        status: "FINAL_ANALYSIS",
        finalAnalysis,
        summaryAnalysis,
        riskPercentage,
        riskAnalysis: null,
        keyStrategicInsights: null,
        chatModeEndedAt: new Date(),
      },
    });

    if (finalWrite.count === 0) {
      const existing = await prisma.project.findUnique({
        where: { id: projectId },
        select: {
          status: true,
          finalAnalysis: true,
          summaryAnalysis: true,
          riskPercentage: true,
          isShowText: true,
        },
      });

      return {
        success: true,
        aiResponse,
        transitionReason: "FINAL_ANALYSIS_ALREADY_PRESENT",
        isShowText: project.isShowText,
        analysis: {
          finalAnalysis: existing?.finalAnalysis ?? null,
          summaryAnalysis: existing?.summaryAnalysis ?? null,
          riskPercentage: existing?.riskPercentage ?? null,
        },
      };
    }

    const updatedProject = await prisma.project.findUnique({
      where: { id: projectId },
      select: {
        finalAnalysis: true,
        summaryAnalysis: true,
        riskPercentage: true,
        isShowText: true,
      },
    });

    await onProjectFinalized(project.companyId, {
      formId: project.formId,
      multiAnalysisFormId: project.multiAnalysisFormId,
    });

    return {
      success: true,
      aiResponse,
      transitionReason,
      isShowText: project.isShowText,

      analysis: {
        finalAnalysis: updatedProject.finalAnalysis,
        summaryAnalysis: updatedProject.summaryAnalysis,
        riskPercentage: updatedProject.riskPercentage,
      },
    };
  };

  const activeStatus =
    project.status === "AI_PROCESSING"
      ? project.directFinalAnalysis || !project.initialAnalysis
        ? "ANALYSIS_PENDING"
        : "REVIEWING"
      : project.status;

  switch (activeStatus) {
    case "ANALYSIS_PENDING": {
      if (project.directFinalAnalysis) {
        const lastSegmentIndex = orderedPromptSegments.length - 1;
        const lastPromptSegment = pickPromptSegments(orderedPromptSegments, [
          lastSegmentIndex,
        ]);

        if (!lastPromptSegment.length) {
          createBadRequestError("سگمنت مرحله نهایی پرامپت یافت نشد", 400);
        }

        const prompt = buildDirectFinalAnalysisPrompt({
          lastPromptSegment: lastPromptSegment[0],
          title: analysisTitle,
          mode: project.mode,
          temperature,
          companyProfileData,
          selectedGoals,
          domain: project.domain,
          readableFormResponses,
          sourceProjectExtractorOutputs,
        });

        const result = await generateAndPersistFinalAnalysis(
          prompt,
          "DIRECT_FINAL_ANALYSIS",
          project.mode,
          { persistSummaryAnalysis: false, requireInitialAnalysis: false },
          { recipeStartStep: 3, includesInitialAnalysis: false },
        );

        return {
          ...result,
          newStatus: "FINAL_ANALYSIS",
          isShowText: project.isShowText,
        };
      }

      const prompt = isSingle
        ? buildInitialAnalysisPrompt({
            promptSegments: firstPromptSegment,
            title: analysisTitle,
            companyProfileData,
            readableFormResponses,
            selectedGoals,
            domain: project.domain,
            temperature,
          })
        : buildInitialMultiAnalysisPrompt({
            promptSegments: firstPromptSegment,
            title: analysisTitle,
            companyProfileData,
            readableFormResponses,
            selectedGoals,
            sourceProjectExtractorOutputs,
            domain: project.domain,
            temperature,
          });

      const aiResponse = await sendPromptToAnalyze(
        prompt,
        project.mode,
        enrichAiHttpContext("INITIAL_ANALYSIS_GENERATED", {
          dbStatus: project.status,
          activeStatus,
          projectMode: project.mode,
          callKind: "analyze_initial",
          recipeStartStep: 1,
          includesInitialAnalysis: false,
        }),
      );

      const initialAnalysis = safeStringify(
        aiResponse?.final_output ?? aiResponse,
      );

      const initialWrite = await prisma.project.updateMany({
        where: {
          id: projectId,
          status: { in: ["ANALYSIS_PENDING", "AI_PROCESSING"] },
          OR: [{ initialAnalysis: null }, { initialAnalysis: "" }],
        },
        data: {
          status: "REVIEWING",
          initialAnalysis,
        },
      });

      if (initialWrite.count === 0) {
        return {
          success: true,
          aiResponse: project.initialAnalysis,
          newStatus: project.status === "AI_PROCESSING" ? "REVIEWING" : project.status,
          transitionReason: "INITIAL_ANALYSIS_ALREADY_PRESENT",
          isShowText: project.isShowText,
        };
      }

      return {
        success: true,
        aiResponse: initialAnalysis,
        newStatus: "REVIEWING",
        transitionReason: "INITIAL_ANALYSIS_GENERATED",
        isShowText: project.isShowText,
      };
    }

    case "REVIEWING": {
      // کاربر اصلاحیه ارسال کرده
      if (trimmedInput) {
        await prisma.chatMessage.create({
          data: {
            projectId,
            userId,
            role: "user",
            content: trimmedInput,
            createdAt: now,
          },
        });

        // شروع پردازش AI
        await prisma.project.update({
          where: { id: projectId },
          data: {
            status: "AI_PROCESSING",
            chatModeStartedAt: now,
            chatModeEndedAt: null,
          },
        });

        const prompt = buildFinalAnalysisWithCorrectionPrompt({
          promptSegments: orderedPromptSegments,
          title: analysisTitle,
          mode: project.mode,
          userCorrection: trimmedInput,
          temperature,
          companyProfileData,
          selectedGoals,
          domain: project.domain,
          readableFormResponses,
          sourceProjectExtractorOutputs,
        });

        const result = await generateAndPersistFinalAnalysis(
          prompt,
          "FINAL_ANALYSIS_AFTER_USER_CORRECTION",
          project.mode,
          { persistSummaryAnalysis: true, requireInitialAnalysis: true },
          {
            recipeStartStep: 1,
            includesInitialAnalysis: true,
            userCorrectionChars: trimmedInput.length,
          },
        );

        return {
          ...result,
          newStatus: "FINAL_ANALYSIS",
          isShowText: project.isShowText,
        };
      }

      // کاربر تایید کرده و اصلاحیه ندارد
      if (secondAndThirdPromptSegments.length < 2) {
        createBadRequestError("سگمنت‌های مرحله نهایی پرامپت یافت نشد", 400);
      }

      await prisma.project.update({
        where: { id: projectId },
        data: {
          status: "AI_PROCESSING",
        },
      });

      const prompt = buildFinalAnalysisPrompt({
        promptSegments: secondAndThirdPromptSegments,
        initialAnalysis: project.initialAnalysis,
        title: analysisTitle,
        temperature,
        companyProfileData,
        readableFormResponses,
        mode: project.mode,
        sourceProjectExtractorOutputs,
      });

      const result = await generateAndPersistFinalAnalysis(
        prompt,
        "FINAL_ANALYSIS_APPROVED",
        project.mode,
        { persistSummaryAnalysis: true, requireInitialAnalysis: true },
        {
          recipeStartStep: 2,
          includesInitialAnalysis: true,
          afterInitialReviewApproved: true,
        },
      );

      return {
        ...result,
        newStatus: "FINAL_ANALYSIS",
        isShowText: project.isShowText,
      };
    }

    case "FINAL_ANALYSIS": {
      return {
        success: true,
        aiResponse: project.finalAnalysis,
        analysis: {
          finalAnalysis: project.finalAnalysis,
          summaryAnalysis: project.summaryAnalysis,
          riskPercentage: project.riskPercentage,
        },
        newStatus: "FINAL_ANALYSIS",
        transitionReason: "FINAL_ANALYSIS_ALREADY_GENERATED",
        isShowText: project.isShowText,
      };
    }

    default: {
      return {
        success: false,
        newStatus: project.status,
        transitionReason: "UNSUPPORTED_STATUS",
      };
    }
  }
};

const handleFinalOutputExtractorService = async (
  projectId,
  user,
  options = {},
) => {
  const aiHttpContext = options?.aiHttpContext ?? null;
  const {
    PROJECT_WORKFLOW_ACTION,
    assertProjectWorkflowAccess,
  } = require("../utils/projectWorkflowAuthorization");

  await assertProjectWorkflowAccess(
    user,
    projectId,
    PROJECT_WORKFLOW_ACTION.FINAL_OUTPUT_EXTRACTOR,
  );

  const project = await prisma.project.findFirst({
    where: { id: projectId },
    include: {
      form: { select: { title: true } },
      multiAnalysisForm: { select: { title: true } },
    },
  });

  if (!project) {
    createBadRequestError("پروژه یافت نشد", 404);
  }

  if (project.directFinalAnalysis) {
    createBadRequestError(
      "استخراج خروجی نهایی برای این نوع تحلیل فعال نیست",
      400,
    );
  }

  if (!project.finalAnalysis?.trim() || !project.summaryAnalysis?.trim()) {
    createBadRequestError(
      "تحلیل نهایی و خلاصه بینش باید قبل از استخراج موجود باشند",
      400,
    );
  }

  await assertFormInEnabledTier(project.companyId, {
    formId: project.formId,
    multiAnalysisFormId: project.multiAnalysisFormId,
  });

  const analysisMethodName =
    project.mode === "SINGLE"
      ? project.form?.title
      : project.multiAnalysisForm?.title;

  if (!analysisMethodName) {
    createBadRequestError("عنوان روش تحلیل یافت نشد", 400);
  }

  const payload = buildFinalOutputExtractorPayload({
    analysisMethodName,
    finalAnalysis: project.finalAnalysis,
    summaryAnalysis: project.summaryAnalysis,
    riskPercentage: project.riskPercentage,
  });

  const aiResponse = await sendPromptToExtractor(
    payload,
    aiHttpContext
      ? {
          ...aiHttpContext,
          outboundLog: {
            transitionReason: "FINAL_OUTPUT_EXTRACTOR",
            callKind: "extractor",
          },
        }
      : {
          outboundLog: {
            transitionReason: "FINAL_OUTPUT_EXTRACTOR",
            callKind: "extractor",
          },
        },
  );

  const { data: persistData } = buildExtractorPersistData(aiResponse);

  await prisma.project.update({
    where: { id: projectId },
    data: persistData,
  });

  await clearProjectAnalysisRetryContext(projectId);

  return {
    success: true,
    projectId,
  };
};

const getAnalysisModesService = async (userId, companyId) => {
  const categories = await getAnalysisModesCategories({ userId, companyId });

  return {
    categories,
  };
};

const getCompanyAnalysisStatisticsService = async (userId) => {
  const user = await prisma.user.findUnique({
    where: {
      id: userId,
    },
    select: {
      companyId: true,
    },
  });

  if (!user?.companyId) {
    createBadRequestError("کاربر عضو سازمان نیست", 404);
  }

  const companyId = user.companyId;

  const [
    singleAnalysisCount,
    multiAnalysisCount,
    singleAnalysis,
    multiAnalysis,
  ] = await Promise.all([
    prisma.analysisForm.count(),

    prisma.multiAnalysisForm.count(),

    prisma.analysisForm.findMany({
      select: {
        id: true,
        title: true,

        _count: {
          select: {
            projects: {
              where: {
                companyId,
              },
            },
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },
    }),

    prisma.multiAnalysisForm.findMany({
      select: {
        id: true,
        title: true,

        _count: {
          select: {
            projects: {
              where: {
                companyId,
              },
            },
          },
        },
      },

      orderBy: {
        createdAt: "desc",
      },
    }),
  ]);

  return {
    summary: {
      singleAnalysisCount,

      multiAnalysisCount,
    },

    usage: {
      singleAnalysis: singleAnalysis.map((item) => ({
        id: item.id,

        title: item.title,

        usageCount: item._count.projects,
      })),

      multiAnalysis: multiAnalysis.map((item) => ({
        id: item.id,

        title: item.title,

        usageCount: item._count.projects,
      })),
    },
  };
};

module.exports = {
  getAnalysisModesService,
  submitFormAnswersService,
  handleConversationStepService,
  handleFinalOutputExtractorService,
  getCompanyAnalysisStatisticsService,
  buildFinalOutputExtractorPayload,
  sendPromptToAnalyze,
  sendPromptToExtractor,
  extractPersistedAnalysisFields,
};
