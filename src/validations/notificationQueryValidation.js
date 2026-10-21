const yup = require("yup");

const numberFromQuery = () =>
  yup.number().transform((value, originalValue) => {
    if (
      originalValue === undefined ||
      originalValue === null ||
      originalValue === ""
    ) {
      return undefined;
    }
    const parsed = Number(originalValue);
    return Number.isNaN(parsed) ? value : parsed;
  });

const notificationListQuerySchema = yup.object().shape({
  limit: numberFromQuery().integer().min(1).max(50).optional(),
  offset: numberFromQuery().integer().min(0).optional(),
});

const validateQuery = (schema) => async (req, res, next) => {
  try {
    await schema.validate(req.query, { abortEarly: false });
    next();
  } catch (err) {
    return res.status(400).json({
      errors: err.inner.map((e) => ({
        field: e.path,
        message: e.message,
      })),
    });
  }
};

exports.notificationListQuerySchema = validateQuery(notificationListQuerySchema);
