const { isIP } = require("node:net");
const { rateLimit, ipKeyGenerator } = require("express-rate-limit");

const normalizeLoginUsername = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();

const resolveLoginRateLimitIpKey = (ip) => {
  if (!ip || !isIP(ip)) {
    return "unknown";
  }
  return ipKeyGenerator(ip);
};

const loginRateLimitKeyFromRequest = (req) => {
  const ip = req.ip ?? req.socket?.remoteAddress;
  const username = normalizeLoginUsername(req.body?.username);
  return `login:${resolveLoginRateLimitIpKey(ip)}:${username || "__missing__"}`;
};

const buildLoginRateLimiter = () => {
  const windowMs = Number(
    process.env.LOGIN_RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000,
  );
  const max = Number(process.env.LOGIN_RATE_LIMIT_MAX || 8);

  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: (req) => loginRateLimitKeyFromRequest(req),
    handler: (req, res, _next, options) => {
      const retryAfterSec = Math.ceil(options.windowMs / 1000);
      res.set("Retry-After", String(retryAfterSec));
      res.status(429).json({
        status: 429,
        success: false,
        message:
          "تعداد تلاش‌های ورود بیش از حد مجاز است. لطفاً بعداً تلاش کنید.",
      });
    },
  });
};

let loginRateLimiterInstance = null;

const rebuildLoginRateLimiter = () => {
  loginRateLimiterInstance = buildLoginRateLimiter();
  return loginRateLimiterInstance;
};

rebuildLoginRateLimiter();

const loginRateLimiter = (req, res, next) =>
  loginRateLimiterInstance(req, res, next);

const resetLoginRateLimitStore = async () => {
  if (loginRateLimiterInstance?.resetAll) {
    await loginRateLimiterInstance.resetAll();
  }
  rebuildLoginRateLimiter();
};

module.exports = {
  loginRateLimiter,
  resetLoginRateLimitStore,
  normalizeLoginUsername,
  loginRateLimitKeyFromRequest,
  resolveLoginRateLimitIpKey,
};
