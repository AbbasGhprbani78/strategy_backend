const yup = require("yup");

const numberLike = yup
  .number()
  .transform((value, originalValue) => {
    if (typeof originalValue === "string" && originalValue.trim() !== "") {
      return Number(originalValue);
    }
    return value;
  });

const successEnvelope = (dataSchema) =>
  yup.object({
    status: yup.number().integer().required(),
    success: yup.boolean().oneOf([true]).required(),
    data: dataSchema.required(),
  });

const authMiddlewareErrorSchema = yup.object({
  status: yup.number().integer().required(),
  success: yup.boolean().oneOf([false]).required(),
  error: yup.string().required(),
  data: yup.mixed().nullable().optional(),
});

const errorHandlerErrorSchema = yup.object({
  status: yup.number().integer().required(),
  success: yup.boolean().oneOf([false]).required(),
  message: yup.string().required(),
  code: yup.string().optional(),
  data: yup.mixed().optional(),
});

const validationErrorsSchema = yup.object({
  errors: yup
    .array()
    .of(
      yup.object({
        field: yup.string().required(),
        message: yup.string().required(),
      }),
    )
    .required(),
});

const loginUserSchema = yup
  .object({
    id: yup.string().required(),
    username: yup.string().required(),
    role: yup.string().required(),
    companyId: yup.string().nullable().optional(),
  })
  .noUnknown(false);

const loginResponseSchema = successEnvelope(
  yup.object({
    user: loginUserSchema.required(),
  }),
);

const meUserSchema = yup
  .object({
    id: yup.string().required(),
    username: yup.string().required(),
    role: yup.string().required(),
    companyId: yup.string().nullable().optional(),
    companyName: yup.string().nullable().optional(),
    progress: yup
      .object({
        user: yup.mixed().optional(),
        company: yup.mixed().nullable().optional(),
      })
      .required(),
    nextRoute: yup.mixed().required(),
  })
  .noUnknown(false);

const meResponseSchema = successEnvelope(meUserSchema);

const projectSummarySchema = yup
  .object({
    id: yup.string().required(),
    title: yup.string().required(),
  })
  .noUnknown(false);

const projectListResponseSchema = successEnvelope(
  yup.object({
    projects: yup.array().of(projectSummarySchema).required(),
    pagination: yup
      .object({
        totalItems: numberLike.required(),
        currentPage: numberLike.required(),
        totalPages: numberLike.required(),
        limit: numberLike.required(),
      })
      .required(),
  }),
);

const projectDetailResponseSchema = successEnvelope(
  yup
    .object({
      id: yup.string().required(),
      title: yup.string().required(),
    })
    .noUnknown(false),
);

const inboxListResponseSchema = successEnvelope(yup.mixed());

const notificationListResponseSchema = yup.object({
  success: yup.boolean().oneOf([true]).required(),
  data: yup.array().required(),
});

const notificationItemSchema = yup
  .object({
    id: yup.string().required(),
    type: yup.string().required(),
    message: yup.string().required(),
    isRead: yup.boolean().required(),
  })
  .noUnknown(false);

const dashboardResponseSchema = successEnvelope(yup.mixed());

const strategyPlanActiveDataSchema = yup.object({
  exists: yup.boolean().required(),
  strategyPlan: yup
    .object({
      id: yup.string().required(),
      framework: yup.string().required(),
    })
    .nullable()
    .optional(),
});

const strategyPlanActiveResponseSchema = successEnvelope(
  strategyPlanActiveDataSchema,
);

const chatEnqueueResponseSchema = yup.object({
  success: yup.boolean().oneOf([true]).required(),
  jobId: yup.string().required(),
  message: yup.string().optional(),
  status: yup.string().optional(),
  deduplicated: yup.boolean().optional(),
});

const chatGetResponseSchema = yup.object().nullable();

async function validateSchema(schema, payload, label) {
  try {
    await schema.validate(payload, { abortEarly: false, strict: false });
  } catch (err) {
    const details =
      err.errors?.join("; ") || err.message || String(err);
    throw new Error(`${label}: ${details}`);
  }
}

module.exports = {
  validateSchema,
  successEnvelope,
  authMiddlewareErrorSchema,
  errorHandlerErrorSchema,
  validationErrorsSchema,
  loginResponseSchema,
  meResponseSchema,
  projectListResponseSchema,
  projectDetailResponseSchema,
  inboxListResponseSchema,
  notificationListResponseSchema,
  notificationItemSchema,
  dashboardResponseSchema,
  strategyPlanActiveResponseSchema,
  chatEnqueueResponseSchema,
  chatGetResponseSchema,
};
