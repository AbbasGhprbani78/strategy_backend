/**
 * Gateway timeouts from staging/proxy should not trigger BullMQ retries —
 * each retry sends another full AI request while upstream may still be processing.
 */

const resolveAiHttpStatus = (error) => {
  if (error?.statusCode != null && Number.isFinite(Number(error.statusCode))) {
    return Number(error.statusCode);
  }

  const fromCause = error?.cause?.response?.status;
  if (fromCause != null) {
    return Number(fromCause);
  }

  return error?.response?.status ?? null;
};

const isNonRetryableAiGatewayError = (error) => {
  const status = resolveAiHttpStatus(error);
  return status === 502 || status === 503 || status === 504;
};

module.exports = {
  resolveAiHttpStatus,
  isNonRetryableAiGatewayError,
};
