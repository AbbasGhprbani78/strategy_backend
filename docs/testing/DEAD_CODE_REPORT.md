# Dead code report (read-only audit)

Generated: 2026-10-12  
Environment: local Windows, **no production/source deletions** (Phase 3 rules).

## Methodology

| Tool | Command | Notes |
|------|---------|--------|
| **Knip** | `npx knip --no-progress` | Static analysis from default entry discovery (`server.js`, `src/app.js`, tests, etc.) |
| **unimported** | `npx unimported` | **Failed** — no `main`/`module` entry in `package.json` (hint: `index.js` missing) |
| **Manual** | Route ↔ controller grep | Controllers exported but not referenced from any `src/routes/*` handler chain |

Knip exit code `1` when issues exist; findings below are **candidates** only (false positives possible for AdminJS dynamic imports, CLI scripts, OpenAPI generator).

---

## 1. Unused npm dependencies (Knip)

| Package | Declared in | Likely reason |
|---------|-------------|---------------|
| `csurf` | `package.json` | Never `require`’d under `src/` |
| `swagger-jsdoc` | `package.json` | OpenAPI maintained as `docs/openapi.yaml`; Swagger not wired in app |
| `swagger-ui-express` | `package.json` | Same as above |
| `winston` | `package.json` | No imports in application code |
| `mysql2` | `package.json` | Used by Prisma CLI/runtime indirectly; Knip may not trace Prisma engine |

**Suggestion:** treat as cleanup backlog; verify Prisma/mysql2 before removal.

---

## 2. Unused files (Knip)

### 2.1 Seeds / scripts (not part of runtime API)

- `seed.js`, `seed2.js`, `seedDeleteIncompleteProjects.js`, `seedFormOptionScores.js`
- `scripts/bootstrapAnalysisTiers.js`, `scripts/seedAnalysisTierItems.js`

### 2.2 AdminJS bundle artifacts

- `adminjs-bundles/bundle.js`, `adminjs-bundles/entry.js` (generated; entry is `src/admin.mjs`)

### 2.3 Admin UI components (possible dynamic load via AdminJS)

Knip marks these as unused; they may still be referenced from `src/admin.mjs` / `component-loader.mjs` by string name — **verify before delete**:

- `src/admin-components/AsyncRecordActionLoader.jsx`
- `src/admin-components/BulkStepTemperatureAction.jsx`
- `src/admin-components/DownloadFileAttachment.jsx`
- `src/admin-components/FollowUpFormQuestionsEditor.jsx`
- `src/admin-components/FormQuestionOptionsEditor.jsx`
- `src/admin-components/ProfileFieldKeyMultiSelect.jsx`
- `src/admin-components/PromptDefinitionEditor.jsx`

### 2.4 Validations not mounted on any route

| File | Notes |
|------|--------|
| `src/validations/createMultiAnalysisFormValidation.js` | Export `createMultiAnalysisFormValidationSchema` — no route `require` |
| `src/validations/profileValidation.js` | No route reference |

### 2.5 Test tooling (false positive)

- `tests/contracts/generateOpenapiYaml.js` — CLI generator; run manually, not imported by tests

---

## 3. Controller exports not wired to HTTP routes

These handler exports exist but **no matching `router.*(..., handler)`** (grep / Knip):

| Export | File |
|--------|------|
| `singleFormGoals` | `src/controllers/analysisFormController.js` |
| `refreshCompanyInsights` | `src/controllers/IndustryInsightContoller.js` |
| `bulkUpdatePlanActionDescriptions` | `src/controllers/projectPlanController.js` |

All other controllers under `src/controllers/` are referenced from at least one route module.

---

## 4. Middleware / route wiring (disabled but present)

| Item | Status |
|------|--------|
| `verifyLoginRecaptcha` | Imported in `src/routes/auth.js` but **commented out** on `POST /login` |
| `GET /api/comment/` | Known param mismatch (documented in audit); route **is** registered — not dead |

---

## 5. Unused exports (Knip summary)

**101** exported symbols reported unused (services, repositories, utils, validations, test helpers). Full Knip log (2026-10-12):

<details>
<summary>Click to expand export list</summary>

```
enrichAdminRecordCompanyIdReference      src/actions.mjs
ADMIN_JS_TMP_DIR, PROJECT_ROOT           src/admin-env.mjs
COMPANY_PROFILE_MODEL_LABELS             src/companyProfileFieldKeys.mjs
getCompanyProfileFieldKeyLabel           src/companyProfileFieldKeys.mjs
formQuestionChoiceTypes                  src/component-loader.mjs
parseOptionsTextBeforeSave               src/component-loader.mjs
formatFollowUpAnswer                     src/component-loader.mjs
normalizeString                          src/component-loader.mjs
buildPromptDefinitionLabel               src/component-loader.mjs
createRedisClient                        src/configs/redis.js
singleFormGoals                          src/controllers/analysisFormController.js
refreshCompanyInsights                   src/controllers/IndustryInsightContoller.js
bulkUpdatePlanActionDescriptions         src/controllers/projectPlanController.js
normalizeLoginUsername                   src/middleware/loginRateLimit.js
isValidProfileFieldKey                   src/profileFieldKey.mjs
defaultJobOptions                        src/queues/chat.queue.js
defaultJobOptions                        src/queues/conversation.queue.js
getSingleForms                           src/repositories/analysisFormRepository.js
getAvailableMultiAnalysisFormsService    src/repositories/analysisFormRepository.js
update                                   src/repositories/userRepository.js
findJobsForConversation                  src/services/chat.queue.service.js
findActiveJobsForConversation            src/services/chat.queue.service.js
create/update/remove                     src/services/companySectionService.js
countConversationJobsForProject          src/services/conversation.queue.service.js
findJobsForProject                       src/services/conversation.queue.service.js
findActiveJobsForProject                 src/services/conversation.queue.service.js
upsertUserInfo, create, update, remove   src/services/profileService.js
PROJECT_ACCESS_SELECT                    src/services/projectAccessService.js
resolveProjectAccessGrantContext         src/services/projectCollaboratorNotificationService.js
notifyProjectAccessCollaboratorActivity  src/services/projectCollaboratorNotificationService.js
assertProjectPlanAccessOnLoadedPlan      src/services/projectPlanAccessService.js
findActivePlanAccess                     src/services/projectPlanAccessService.js
mapProjectPlanSharedWithMeItem           src/services/projectPlanCollaboratorsService.js
buildProjectPlanReceivedAccessWhere      src/services/projectPlanCollaboratorsService.js
resolvePlanAccess                        src/services/strategyPlanAccessService.js
resolveRelatedProjectIds                 src/services/strategyPlanAccessService.js
resolveRelatedProjectIdsFromPlan         src/services/strategyPlanAccessService.js
assertProjectAccessForLineage            src/services/strategyPlanAccessService.js
findActivePlanAccess                     src/services/strategyPlanAccessService.js
mapStrategyPlanSharedWithMeItem          src/services/strategyPlanCollaboratorsService.js
buildStrategyPlanReceivedAccessWhere     src/services/strategyPlanCollaboratorsService.js
fetchMeasuresForPlan                     src/services/strategyPlanService.js
(question/score helpers)                 src/utils/aggregateFormSubmissions.js
(buildFormattedResponses helpers)        src/utils/buildFormattedResponses.js
STRATEGY_FLOW_FRAMEWORKS                 src/utils/buildStrategyProjectQuery.js
strategyPlanResourceTitle                src/utils/inboxItemMappers.js
(various)                                src/utils/index.js
MEASURE_DESIRABILITY, …                  src/utils/measureDesirabilityUtils.js
PERSIAN_MONTHS, …                        src/utils/measurePeriodUtils.js
(productservice helpers)                 src/utils/productservice.js
PROFILE_RELATIONS, MODEL_TITLES          src/utils/profileStatus.js
MEMBER_STRATEGY_DELETION_CUTOFF_STATES   src/utils/projectDeletionPolicy.js
(project plan schedule helpers)          src/utils/projectPlanScheduleUtils.js
(project workflow helpers)               src/utils/projectWorkflowAuthorization.js
safeAxiosErrorMeta                       src/utils/safeLog.js
(strategyPlanResolve exports)            src/utils/strategyPlanResolve.js
resolveContinueAction/Step               src/utils/strategyPlanResume.js
bulkUpdateActionDescriptionsSchema       src/validations/projectPlanValidation.js
strategyPlanListQuerySchema              src/validations/strategyPlanListQueryValidation.js
strategyPlanApprovedListQuerySchema      src/validations/strategyPlanListQueryValidation.js
(test-only re-exports)                   tests/contracts/*, tests/helpers/*
```

</details>

Many entries are **internal helpers** re-exported for tests or future use; prioritize route/controller/validation files for human review.

---

## 6. Express routes

All routers mounted in `src/app.js` are exercised by integration tests to varying degrees. **No entire route file** appears unmounted. Nested `/:id/form-collaboration` routes are registered via `projectRoutes` sub-router (see `tests/contracts/expressRouteCatalog.js`).

---

## 7. Recommended next steps (no action taken in this task)

1. Confirm AdminJS component paths before removing JSX files.
2. Either wire or remove dead controller exports (`singleFormGoals`, `refreshCompanyInsights`, `bulkUpdatePlanActionDescriptions`).
3. Decide on `csurf` / Swagger packages vs documented OpenAPI-only approach.
4. Add Knip config with explicit entry points (`server.js`, `src/admin.mjs`, workers) to reduce false positives on `generateOpenapiYaml.js`.

---

## Re-run

```bash
npx knip --no-progress
```
