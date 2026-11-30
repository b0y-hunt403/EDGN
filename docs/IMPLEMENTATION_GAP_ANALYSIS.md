# NGELP — Implementation Gap Analysis

**Date:** 2026-11-30  
**Authoritative Requirements Baseline:** `docs/NGELP_Final_SRS_v6_1.docx` (NGELP-SRS-004, v6.1)  
**Repository Inspected:** `/home/b0y/Documents/Projects/EDGN`

---

## 1. Repository Architecture Discovered

The repository contains three distinct layers:

1. **Active Frontend (`src/`)**:
   - **Framework**: Next.js 16.3.1 (App Router), React 19.2.4, TypeScript 5.9.3 (strict), Tailwind CSS 4.1.17.
   - **Runtime Config (`.env.local`, `src/config/runtime.ts`)**: Configured to connect to `http://localhost:3001` (`NEXT_PUBLIC_NGELP_API_BASE_URL`) with `NEXT_PUBLIC_NGELP_USE_DEV_TOKENS=true` for credential login against the local NestJS API.
   - **Portals**: Applicant (`/applicant/*`), Issuer Bank (`/bank/*`), Platform Operator & Regulator (`/admin/*`), Beneficiary (`/beneficiary/*`), Public Verification (`/verify/*`), and Auth (`/login`, `/signup`, `/forgot-password`).

2. **Active Backend API (`api/`)**:
   - **Framework**: NestJS 11 (`@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express`, `@nestjs/jwt`), TypeScript, `pg` connection pool, Argon2id (`argon2`) + BCrypt fallback (`bcryptjs`), `class-validator`, `helmet`.
   - **Database**: Neon PostgreSQL (`api/.env`), managed by SQL migrations in `api/sql/migrations/001..006` and `api/scripts/migrate.ts` + `api/scripts/seed.ts`.
   - **Modules present**: `auth`, `institutions`, `workspace`, `documents`, `integrations`, `common` (`JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`, `AuditService`, `NotificationService`, `RateLimitMiddleware`, `ApiExceptionFilter`).

3. **Preserved Baseline Backend (`backend/`)**:
   - Java 21 / Spring Boot 3.5 modular monolith with Flyway migrations and JUnit/Testcontainers tests (unused by the active `.env.local` runtime; preserved intact).

---

## 2. Gap Assessment Against SRS v6.1 & Master Implementation Requirements

### 2.1 Already Implemented & Working (in `api/` + partial `src/`)
- **Authentication & Sessions (`api/src/auth/`)**: Argon2id password hashing, JWT access tokens + HTTP-only cookies, refresh token rotation & family revocation, account lockout on failed attempts, TOTP MFA setup/enable/verify, password reset tokens, `/api/v1/auth/me`.
- **Tamper-Evident Audit Trail (`api/src/common/audit.service.ts`, `001_baseline_schema.sql`)**: Append-only `audit_event` table with PostgreSQL `BEFORE UPDATE OR DELETE` trigger (`prevent_audit_mutation`) and SHA-256 hash chaining + integrity verification endpoint (`GET /api/v1/audit/integrity`).
- **Document Storage (`api/src/documents/`)**: Private filesystem storage (`UPLOAD_DIR`), MIME allowlist + magic-byte signature verification, SHA-256 checksum verification on download, version tracking, institution-scoped access, audit logging.
- **Core Schema (`api/sql/migrations/001..006`)**: Tables for `tenant`, `institution`, `platform_user`, `role`, `permission`, `role_permission`, `institutional_membership`, `institution_onboarding`, `institution_branch`, `approval_matrix`, `sla_rule`, `service_api_client`, `guarantee_product`, `product_rule_version`, `institution_product_activation`, `guarantee_application`, `application_review`, `issuer_decision`, `collateral_record`, `guarantee`, `guarantee_version`, `lifecycle_request`, `guarantee_amendment`, `guarantee_extension`, `claim`, `claim_decision`, `payment_settlement`, `discharge_record`, `beneficiary_verification_log`, `dispute`, `dispute_evidence`, `dispute_message`, `dispute_decision`, `document`, `notification`, `integration_config`, `integration_event`, `reconciliation_record`, `platform_fee_record`, `idempotency_record`.
- **Public Verification (`GET /api/v1/public/verification/:reference`, `/verify/[reference]`)**: Privacy-safe public verification query logging into `beneficiary_verification_log`.

### 2.2 Implemented Incorrectly, Insecurely, or Partially

| Area | Finding | Risk / Gap |
|---|---|---|
| **Application Workflow & State Machine** (`api/src/workspace/workspace.service.ts`) | Uses a compact 9-state map where `PENDING_CHECKER` can transition directly to `APPROVED`, skipping `PENDING_APPROVER`; lacks `PENDING_ROUTING`, `ROUTED_TO_ISSUER`, `ISSUER_ACKNOWLEDGED`, `PENDING_MAKER`, `MAKER_IN_REVIEW`, `RETURNED_TO_APPLICANT`, `RETURNED_TO_MAKER`, `CHECKER_IN_REVIEW`, `APPROVER_IN_REVIEW`, `ISSUER_APPROVED`, `ISSUER_REJECTED`, `PENDING_ISSUANCE_CONFIRMATION`, `ISSUER_CONFIRMED`, `PENDING_REGISTRY_VALIDATION`, `REGISTRY_EXCEPTION`, `REGISTERED`, `DELIVERED_TO_BENEFICIARY`, `CANCELLED`, `EXPIRED_UNISSUED`, `CLOSED`. Uses client-supplied `targetStatus` on `/transition` without separate action endpoints or optimistic concurrency `version`. | Allows Checker to bypass Approver; mixes internal approval with legal issuance; lacks optimistic concurrency protection. |
| **Issuance Confirmation vs Registry Boundary** (`api/src/workspace/workspace.service.ts`) | `issueGuarantee()` directly creates a `guarantee` row from `APPROVED` via `POST /api/v1/guarantees/issue` without a distinct `issuance_confirmation` record, authenticated issuer confirmation validation, quarantine for mismatched/conflicting confirmations, or separate `registry_status` (`SUBMITTED`, `ISSUER_CONFIRMED`, `REGISTERED`, `DISPUTED`, `SUPERSEDED`) vs `lifecycle_status` vs `delivery_status`. | Violates SRS 4.6 / 7.2 rule prohibiting treating internal approval or receipt as legal issuance/registration. |
| **Beneficiary Delivery & Receipt vs Acceptance** | No separate `acknowledge-receipt` vs `accept-terms` tracking or endpoints; guarantees are not gated strictly on `REGISTERED` state. | Violates SRS 4.7 distinction between delivery, receipt acknowledgement, authenticity verification, and terms acceptance. |
| **Institution Onboarding & Product Activation** (`api/src/institutions/`) | Institution status uses only `PENDING_VERIFICATION`/`ACTIVE`/`SUSPENDED`/`REJECTED`; missing `DRAFT -> PENDING_REVIEW -> UNDER_REVIEW -> APPROVED -> ACTIVE` onboarding workflow, missing Platform Admin institution creation (`POST /api/v1/institutions/admin` or operator onboarding), and `POST/GET /institutions/:id/products` endpoints for product eligibility activation. | Platform Admin cannot run full multi-step onboarding or manage per-institution product eligibility. |
| **Invitations, Branch Memberships, Delegations** (`api/src/institutions/`) | `createInstitutionUser` requires setting the user's raw password directly instead of secure expiring single-use hashed invitation tokens (`INVITED -> INVITATION_ACCEPTED -> ACTIVE`). `institution_branch` lacks branch-membership management (`branch_membership` table) and update/deactivate endpoints. No `user_delegation` table or API with validity dates & authority bounds. | Missing SRS 4.1 / 4.2 institutional provisioning, branch-scoped membership, and time-bounded delegations. |
| **Reference Generation** (`api/src/workspace/workspace.service.ts`) | Uses `randomBytes(3)` (`APP-YYYY-HEX`, `EDGN-YYYY-HEX`), which is not guaranteed collision-free or sequential at scale. | Should use PostgreSQL sequences (`NGELP-APP-YYYY-NNNNNN`, `NGELP-GUAR-YYYY-NNNNNN`, etc.). |
| **Approval Matrix & Delegation Enforcement** | `approval_matrix` rows exist in DB, but `transitionApplication` never checks approval matrix amount bands, required stages, or active delegations, and has no versioning. | Hardcoded/unchecked approval limits violate configurable business-rule governance. |
| **Automated Tests** (`api/`) | `api/tests/` directory does not exist; `npm test` in `api/` has 0 tests. | No automated regression, RBAC, SoD, cross-tenant, or issuance-boundary test suite for the active NestJS API. |

### 2.3 Implemented Only in Frontend or With Mock / Hardcoded Data (`src/`)

| Location | Mock / Hardcoded Behavior |
|---|---|
| `src/store/demo-store.tsx` | Loads all 16 `src/mocks/*` files via `demoService.load()`; merges mock `baseApps`, `baseGuarantees`, `baseClaims`, `baseAudit` into authenticated state; persists workflow to `localStorage`; `createBankUser`, `updateBankUser`, `deleteBankUser`, `createBranch`, `updateBranch`, `createApprovalMatrix`, `updateApprovalMatrix`, `createSlaRule`, `updateSlaRule`, `transitionSignature`, `signGuaranteeAsApplicant` mutate local React state with `setTimeout` only and make **zero** API calls! |
| `src/features/applicant/applicant-dashboard.tsx` | Imports `portfolioTrendSeries`, `weeklyActivity` from `src/mocks/dashboard.ts`; hardcodes tasks (`APP-2026-00942`, `CLM-2026-00184`, `"Court information request"`). |
| `src/features/applicant/new-guarantee-wizard.tsx` & `wizard-steps.tsx` | Uses mock `banks` list, hardcoded beneficiary dropdown (`Example Regional Procurement Authority`, etc.), hardcoded `TIN 0012847395`, hardcoded `AACRA-eGP-2026-W017`, fake document filename array (`["Signed Works Contract.pdf", ...]`) instead of real `/api/v1/documents/upload`, and `saveDraft()` uses `mockMutation` instead of `POST /api/v1/applications` (`DRAFT`). Also Step 4 (`BankStep`) was omitted in `StepComponent` selector! |
| `src/features/bank/bank-dashboard.tsx` | Hardcodes `"ETB 2.86B"`, `38%/25%/37%` segments, `92%` SLA compliance, `issuanceTrendSeries`, `monthlyIssuance` from `src/mocks/dashboard.ts`. |
| `src/features/bank/application-review.tsx` & `signatory-flow.tsx` | Hardcodes `"Dev Institution Admin"`, `"Dev Issuer Checker"`, `"Dev Issuer Approver"` names; lacks separate Approver review page/actions; `SignatoryFlow` simulates signing with `wait()` and calls `issueGuarantee` directly instead of Issuer Confirmation -> Registry Validation; hardcodes document hash preview `"a83f…19e2"`. |
| `src/features/admin/admin-dashboard.tsx` | Hardcodes `"4,862"` issuance volume, `issuanceTrendSeries`, `monthlyIssuance`, and mock `integrations` list. |
| `src/features/admin/management-page.tsx` | Only `organizations` uses `liveInstitutions`; `users`, `banks`, `branches`, `guarantee-types`, `approvals`, `sla`, `api-clients`, etc. fall back to static `adminDatasets` from `src/mocks/management.ts`. |
| `src/features/beneficiary/beneficiary-dashboard.tsx` | Uses mock `portfolioTrendSeries`, `weeklyActivity`, `"184 QR checks"`, `"CLM-2026-00184"`, `"EDGN-2026-004867"`. |
| `src/features/guarantees/guarantee-detail.tsx` | Hardcodes `formatMoney(guarantee.amount + 2_000_000)` and `"1 additional"`, plus fake PDF download toast. |
| `src/features/common/notifications-page.tsx`, `disputes-page.tsx`, `document-center.tsx`, `lifecycle-requests.tsx` | Mix mock data or fake `addToast` calls without full backend persistence/download wiring. |
| `src/components/layout/role-switcher.tsx` | Exposes demo role switching UI; must be removed/disabled for authenticated production sessions so role context comes strictly from the verified backend session/memberships. |
| **Missing UI Components** | No reusable `<StatusProgress />` component across Applicant/Issuer/Beneficiary views; no `/accept-invitation` activation page; no Issuer Issuance Confirmation / Registry Validation console; no Institution Admin dedicated dashboard/delegation/product views. |

---

## 3. Target Remediation Plan

1. **Migration `007_workflow_issuance_registry_governance.sql`**: Add PostgreSQL sequences, `user_invitation` (hashed single-use expiring tokens), `branch_membership`, `user_delegation`, `institution_onboarding_event`, `application_event` (with `internal_only` flag), `issuance_confirmation`, `registry_event`, `guarantee_supersession`, optimistic concurrency `version` columns, and distinct status columns (`workflow_status`, `issuer_decision_status`, `issuance_confirmation_status`, `registry_status`, `lifecycle_status`, `delivery_status`).
2. **Backend Modules (`api/src/`)**:
   - Dedicated `WorkflowStateMachine` with strict role + ownership + SoD + delegation + approval-matrix enforcement, action-specific endpoints (`maker/*`, `checker/*`, `approver/*`), and optimistic locking.
   - Dedicated `IssuanceController` & `RegistryService` enforcing authenticated issuer confirmation (`INTEGRATION_API` / `SANDBOX_ADAPTER` / `AUTHORIZED_MANUAL_EXCEPTION`), validation, idempotency, conflict quarantine, non-reusable national Guarantee IDs, QR verification URLs, and beneficiary receipt acknowledgement vs terms acceptance.
   - Complete Institution Onboarding, Branch Management & Memberships, User Invitations (`accept-invitation`), Delegations, and Role/Permission endpoints.
   - Real role-scoped Dashboard Aggregation & Reporting endpoints (`GET /api/v1/reports/dashboard`, `GET /api/v1/reports/portfolio`, etc.).
3. **Frontend (`src/`)**:
   - Remove mock data mixing from `demo-store.tsx` and all portal dashboards/pages; wire all CRUD, workflow, document upload/download, issuance confirmation, beneficiary acknowledgement/verification, and admin screens to real API endpoints.
   - Build reusable `<StatusProgress />`, `/accept-invitation`, Bid Guarantee wizard with real file upload & real issuer/beneficiary/product lookups, Issuer Maker/Checker/Approver/Confirmation screens, Institution Admin console, and Beneficiary verification/receipt/lifecycle screens.
4. **Automated Tests & Documentation**:
   - Create `api/tests/*.test.js` covering Auth/RBAC/Cross-Tenant Isolation, Applicant Bid Guarantee Lifecycle, Institution Onboarding & Invitations & Branches & Delegations, Maker-Checker-Approver SoD, Issuance Confirmation & Registry Quarantine/Idempotency, Beneficiary Scoping & Receipt vs Acceptance, and Public Verification privacy.
   - Synchronize all 13 `docs/*.md` specifications with actual implemented code.
