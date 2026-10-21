const fs = require("node:fs");
const path = require("node:path");
const {
  collectExpressRoutes,
  toOpenApiPath,
} = require("./expressRouteCatalog");

const PUBLIC_PATH_PREFIXES = [
  "/api/auth/login",
  "/api/auth/refresh",
  "/api/auth/logout",
];

function isPublicRoute(expressPath) {
  return PUBLIC_PATH_PREFIXES.some(
    (p) => expressPath === p || expressPath.startsWith(`${p}/`),
  );
}

function tagFromPath(openApiPath) {
  const parts = openApiPath.split("/").filter(Boolean);
  if (parts[0] !== "api") return "misc";
  return parts[1] || "api";
}

function buildOpenApiYaml(routes) {
  const sorted = [...routes].sort((a, b) => {
    const pa = toOpenApiPath(a.path);
    const pb = toOpenApiPath(b.path);
    return pa.localeCompare(pb) || a.method.localeCompare(b.method);
  });

  const paths = new Map();
  for (const route of sorted) {
    const oPath = toOpenApiPath(route.path);
    if (!paths.has(oPath)) paths.set(oPath, []);
    paths.get(oPath).push(route);
  }

  let yaml = `openapi: 3.0.3
info:
  title: RatorAI Strategy Backend API
  version: 1.0.0
  description: |
    Generated from Express route modules under src/routes and mounts in src/app.js.
    Response component schemas align with tests/contracts/schemas.js.
servers:
  - url: http://localhost:3000
    description: Local development
components:
  securitySchemes:
    cookieAuth:
      type: apiKey
      in: cookie
      name: access_token
  schemas:
    SuccessEnvelope:
      type: object
      required: [status, success, data]
      properties:
        status:
          type: integer
        success:
          type: boolean
          enum: [true]
        data: {}
    AuthMiddlewareError:
      type: object
      required: [status, success, error]
      properties:
        status:
          type: integer
        success:
          type: boolean
          enum: [false]
        error:
          type: string
        data: {}
    ErrorHandlerError:
      type: object
      required: [status, success, message]
      properties:
        status:
          type: integer
        success:
          type: boolean
          enum: [false]
        message:
          type: string
        code:
          type: string
        data: {}
    LoginResponse:
      allOf:
        - $ref: '#/components/schemas/SuccessEnvelope'
        - type: object
          properties:
            data:
              type: object
              required: [user]
              properties:
                user:
                  type: object
                  required: [id, username, role]
                  properties:
                    id:
                      type: string
                    username:
                      type: string
                    role:
                      type: string
                    companyId:
                      type: string
                      nullable: true
    MeResponse:
      allOf:
        - $ref: '#/components/schemas/SuccessEnvelope'
        - type: object
          properties:
            data:
              type: object
              required: [id, username, role, progress, nextRoute]
    NotificationListResponse:
      type: object
      required: [success, data]
      properties:
        success:
          type: boolean
          enum: [true]
        data:
          type: array
          items:
            type: object
    ChatEnqueueResponse:
      type: object
      required: [success, jobId]
      properties:
        success:
          type: boolean
          enum: [true]
        jobId:
          type: string
        message:
          type: string
        status:
          type: string
        deduplicated:
          type: boolean
paths:
`;

  for (const [oPath, routeList] of paths) {
    yaml += `  ${oPath}:\n`;
    for (const route of routeList) {
      const method = route.method.toLowerCase();
      const tag = tagFromPath(oPath);
      const expressPath = route.path;
      yaml += `    ${method}:\n`;
      yaml += `      tags: [${tag}]\n`;
      yaml += `      operationId: ${method}_${oPath.replace(/[^\w]+/g, "_")}\n`;
      if (!isPublicRoute(expressPath) && oPath !== "/test") {
        yaml += `      security:\n        - cookieAuth: []\n`;
      }
      yaml += `      responses:\n`;
      yaml += `        '200':\n          description: OK\n`;
      yaml += `        '202':\n          description: Accepted\n`;
      yaml += `        '400':\n          description: Validation or bad request\n          content:\n            application/json:\n              schema:\n                oneOf:\n                  - $ref: '#/components/schemas/ErrorHandlerError'\n                  - type: object\n                    properties:\n                      errors:\n                        type: array\n        '401':\n          description: Unauthorized\n          content:\n            application/json:\n              schema:\n                $ref: '#/components/schemas/AuthMiddlewareError'\n`;
    }
  }

  return yaml;
}

function writeOpenApiYaml(targetPath) {
  const routes = collectExpressRoutes();
  const yaml = buildOpenApiYaml(routes);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, yaml, "utf8");
  return routes.length;
}

if (require.main === module) {
  const out = path.join(__dirname, "..", "..", "docs", "openapi.yaml");
  const count = writeOpenApiYaml(out);
  console.log(`Wrote ${out} (${count} Express routes)`);
}

module.exports = { buildOpenApiYaml, writeOpenApiYaml };
