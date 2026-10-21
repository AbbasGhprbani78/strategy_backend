const safeAxiosErrorMeta = (error) => ({
  message: error?.message,
  code: error?.code,
  status: error?.response?.status,
  isAxiosError: Boolean(error?.isAxiosError),
});

const logSafeError = (prefix, error, extra = {}) => {
  console.error(prefix, { ...extra, ...safeAxiosErrorMeta(error) });
};

const logAppError = (err) => {
  console.error("Error:", {
    message: err?.message,
    statusCode: err?.statusCode,
    code: err?.code,
  });
};

module.exports = {
  safeAxiosErrorMeta,
  logSafeError,
  logAppError,
};
