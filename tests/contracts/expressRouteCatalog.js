const formCollaborationRoutes = require("../../src/routes/formCollaborationRoutes");

/** Mirrors src/app.js API mounts (keep in sync when mounts change). */
const API_MOUNTS = [
  { prefix: "/api/auth", router: require("../../src/routes/auth") },
  { prefix: "/api/analysis", router: require("../../src/routes/analysisForm") },
  {
    prefix: "/api/companyuser",
    router: require("../../src/routes/company/companyUserRoutes"),
  },
  { prefix: "/api/profile", router: require("../../src/routes/profileRoutes") },
  { prefix: "/api/project", router: require("../../src/routes/projectRoutes") },
  { prefix: "/api/config", router: require("../../src/routes/configRoutes") },
  { prefix: "/api/follow-up", router: require("../../src/routes/followup") },
  {
    prefix: "/api/notification",
    router: require("../../src/routes/notificationRoutes"),
  },
  { prefix: "/api/comment", router: require("../../src/routes/comment") },
  { prefix: "/api/insight", router: require("../../src/routes/insightRoutes") },
  {
    prefix: "/api/industryinsight",
    router: require("../../src/routes/IndustryInsightRoutes"),
  },
  {
    prefix: "/api/featuredanalysis",
    router: require("../../src/routes/featuredanalysisRoutes"),
  },
  {
    prefix: "/api/analysis-categories",
    router: require("../../src/routes/analysisCategoriesRoutes"),
  },
  { prefix: "/api/bookmark", router: require("../../src/routes/bookmarkRoutes") },
  {
    prefix: "/api/illustrated",
    router: require("../../src/routes/illustratedRoutes"),
  },
  { prefix: "/api/chat", router: require("../../src/routes/chat") },
  {
    prefix: "/api/strategy-plans",
    router: require("../../src/routes/strategyPlanRoutes"),
  },
  {
    prefix: "/api/strategy",
    router: require("../../src/routes/strategyMonitoringRoutes"),
  },
  {
    prefix: "/api/project-plans",
    router: require("../../src/routes/projectPlanRoutes"),
  },
  {
    prefix: "/api/project-plan-actions",
    router: require("../../src/routes/projectPlanActionRoutes"),
  },
  { prefix: "/api/dashboard", router: require("../../src/routes/dashboardRoutes") },
  { prefix: "/api/inbox", router: require("../../src/routes/inboxRoutes") },
];

/** Express 5 omits mount path on nested routers — map handle → suffix. */
const NESTED_ROUTER_SUFFIX = new Map([
  [formCollaborationRoutes, "/:id/form-collaboration"],
]);

const APP_LEVEL_ROUTES = [{ method: "GET", path: "/test" }];

function joinPaths(base, segment) {
  if (!segment || segment === "/") {
    return base || "/";
  }
  const combined = `${base}${segment.startsWith("/") ? segment : `/${segment}`}`;
  return combined.replace(/\/{2,}/g, "/") || "/";
}

function walkRouter(router, prefix) {
  const routes = [];
  const stack = router?.stack ?? [];

  for (const layer of stack) {
    if (layer.route) {
      const fullPath = joinPaths(prefix, layer.route.path);
      for (const method of Object.keys(layer.route.methods)) {
        if (method === "_all" || !layer.route.methods[method]) continue;
        routes.push({
          method: method.toUpperCase(),
          path: fullPath,
        });
      }
      continue;
    }

    if (layer.name === "router" && layer.handle?.stack) {
      const suffix = NESTED_ROUTER_SUFFIX.get(layer.handle);
      if (suffix) {
        routes.push(...walkRouter(layer.handle, joinPaths(prefix, suffix)));
      }
    }
  }

  return routes;
}

function collectExpressRoutes() {
  const routes = [...APP_LEVEL_ROUTES];

  for (const { prefix, router } of API_MOUNTS) {
    routes.push(...walkRouter(router, prefix));
  }

  const seen = new Set();
  return routes.filter((r) => {
    const key = `${r.method} ${r.path}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Express `:id` → OpenAPI `{id}`. */
function toOpenApiPath(expressPath) {
  return expressPath.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

function routeKey(route) {
  return `${route.method} ${toOpenApiPath(route.path)}`;
}

module.exports = {
  API_MOUNTS,
  collectExpressRoutes,
  toOpenApiPath,
  routeKey,
};
