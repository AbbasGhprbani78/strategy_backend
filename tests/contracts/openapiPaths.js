const fs = require("node:fs");
const path = require("node:path");

const OPENAPI_PATH = path.join(__dirname, "..", "..", "docs", "openapi.yaml");

function loadOpenApiOperations(filePath = OPENAPI_PATH) {
  const text = fs.readFileSync(filePath, "utf8");
  const operations = new Set();

  const lines = text.split(/\r?\n/);
  let currentPath = null;

  for (const line of lines) {
    const pathMatch = line.match(/^  (\/[^\s:]+):\s*$/);
    if (pathMatch) {
      currentPath = pathMatch[1];
      continue;
    }

    if (!currentPath) continue;

    const methodMatch = line.match(/^\s{4}(get|post|put|patch|delete):\s*$/i);
    if (methodMatch) {
      operations.add(`${methodMatch[1].toUpperCase()} ${currentPath}`);
    }
  }

  return operations;
}

module.exports = { OPENAPI_PATH, loadOpenApiOperations };
