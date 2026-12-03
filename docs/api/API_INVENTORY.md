# NGELP API Inventory (NestJS Active Runtime — `api/`)

**Base URL (local dev):** `http://localhost:3001`  
**Prefix:** `/api/v1`  
**Auth:** JWT Bearer token (`Authorization: Bearer <token>`) or HTTP-only cookie (`ngelp_token`), enforced by `JwtAuthGuard` + `RolesGuard` + service-level tenant checks.

---

## 1. Auth & Institution Profile

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/auth/login` | Authenticate user (returns `UserView` including `institutionName`, `institutionShortName`, `institutionCode`, `institutionLogoUrl`, `branchId`, `branchName`) |
| `GET` | `/api/v1/auth/me` | Current user & institution identity |
| `GET` | `/api/v1/institutions/my` | Authenticated user's institution details |
| `GET` | `/api/v1/institutions/:id` | Tenant-scoped institution detail |
| `PATCH` | `/api/v1/institutions/:id` | Update own institution profile (or platform operator update) |
| `GET` / `POST` | `/api/v1/institutions/my/branches` | List / create institution branches |

## 2. Guarantees, Monitoring & Claims (`api/src/workspace/`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/guarantees` | Backend-filtered guarantee monitoring (`productCode`, `status`, `search`, `page`, `size`) |
| `GET` | `/api/v1/guarantees/:id/detail` | Guarantee detail + versions + history + timeline |
| `POST` | `/api/v1/guarantees/:id/release-confirmations` | Confirm release (blocked by active legal hold) |
| `POST` | `/api/v1/guarantees/:id/discharge-confirmations` | Confirm discharge (blocked by active legal hold) |
| `GET` | `/api/v1/claims` | Consolidated All Claims query (`status`, `productCode`, `from`, `to`, `search`, `sortBy`, `sortDir`, `page`, `size`) |
| `GET` | `/api/v1/claims/:id` | Claim detail & audit history |
| `POST` | `/api/v1/claims` | Beneficiary submits claim |
| `PATCH` | `/api/v1/claims/:id/status` | Issuer claim decision / status transition |
| `POST` | `/api/v1/claims/:id/settlement` | Record claim settlement (blocked by active legal hold) |

## 3. Disputes (`api/src/workspace/`)

| Method | Path | Purpose |
|---|---|---|
| `GET` / `POST` | `/api/v1/disputes` | List / create dispute |
| `GET` | `/api/v1/disputes/:id` | Dispute detail, parties, status history, messages, internal notes (role-filtered) |
| `POST` | `/api/v1/disputes/:id/transitions` | Transition dispute status |
| `POST` | `/api/v1/disputes/:id/assignment` | Assign reviewing officer |
| `POST` | `/api/v1/disputes/:id/response` | Submit party response |
| `POST` | `/api/v1/disputes/:id/messages` | Post dispute message |
| `POST` | `/api/v1/disputes/:id/evidence` | Attach evidence to dispute |
| `POST` | `/api/v1/disputes/:id/internal-notes` | Restricted internal officer note |
| `POST` | `/api/v1/disputes/:id/escalation` | Escalate dispute |
| `POST` | `/api/v1/disputes/:id/decision` | Issue decision / appeal |
| `POST` | `/api/v1/disputes/:id/referral` | Refer dispute to internal judicial case reference |
| `POST` | `/api/v1/disputes/:id/closure` | Close dispute |

## 4. Legal Holds, Evidence & Judicial References (`api/src/legal/`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/legal-holds` | List legal holds |
| `GET` | `/api/v1/legal-holds/active?guaranteeId=` | Active blocking hold check |
| `POST` | `/api/v1/legal-holds` | Create legal hold |
| `GET` | `/api/v1/legal-holds/:id` | Legal hold detail & history |
| `POST` | `/api/v1/legal-holds/:id/submit` | Submit hold for approval |
| `POST` | `/api/v1/legal-holds/:id/decision` | Approve or reject hold (SoD enforced) |
| `POST` | `/api/v1/legal-holds/:id/review` | Record periodic hold review |
| `POST` | `/api/v1/legal-holds/:id/release-request` | Request hold release |
| `POST` | `/api/v1/legal-holds/:id/release-decision` | Approve or reject release (SoD enforced) |
| `POST` | `/api/v1/evidence/upload` | Upload evidence file + SHA-256 hash |
| `GET` | `/api/v1/evidence` | List evidence records |
| `GET` | `/api/v1/evidence/:id` | Evidence detail & metadata |
| `GET` | `/api/v1/evidence/:id/access` | Evidence access history |
| `GET` | `/api/v1/evidence/:id/verify` | Verify SHA-256 integrity |
| `GET` | `/api/v1/evidence/:id/download` | Authenticated private binary download |
| `PATCH` | `/api/v1/evidence/:id` | Update legal hold / judicial case links |
| `DELETE` | `/api/v1/evidence/:id` | Void evidence (blocked under active legal hold) |
| `GET` / `POST` | `/api/v1/judicial-cases` | Internal court case referral records & workflow (`/dashboard`, `/:id/*`, `/courts`) |

## 5. Cash Margin & Bank Verification (`api/src/banks/`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/banks/adapters` | Active bank adapter mode (`SANDBOX` / `UNAVAILABLE`) |
| `GET` | `/api/v1/cash-margin/accounts` | List masked bank accounts |
| `POST` | `/api/v1/cash-margin/accounts/verify` | Verify bank account |
| `POST` | `/api/v1/cash-margin/accounts/balance` | Inquiry account balance |
| `GET` / `POST` | `/api/v1/cash-margin/ledger` | List / initiate cash-margin ledger |
| `POST` | `/api/v1/cash-margin/ledger/:id/release` | Request collateral release/refund (blocked by hold/claim/dispute) |
| `GET` | `/api/v1/cash-margin/transactions` | List cash-margin transactions |
| `POST` | `/api/v1/cash-margin/transactions/:id/decision` | Authorize or reject transaction (SoD + hold revalidation) |
| `POST` | `/api/v1/cash-margin/transactions/:id/reconcile` | Reconcile transaction status |

## 6. Branch PKI & Digital Signatures (`api/src/signatures/`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/signatures/provider-status` | PKI / INSA provider readiness status (explicitly reports non-production status when unconfigured) |
| `GET` / `POST` | `/api/v1/signatures/certificates` | List / register branch signing certificate metadata (no private keys stored) |
| `GET` | `/api/v1/signatures/certificates/:id` | Certificate detail, renewal chain, audit history |
| `POST` | `/api/v1/signatures/certificates/:id/validate` | Validate expiry & status |
| `PATCH` | `/api/v1/signatures/certificates/:id/status` | Update certificate status |
| `PATCH` | `/api/v1/signatures/certificates/:id/revoke` | Revoke certificate with reason |
| `GET` / `POST` | `/api/v1/signatures/requests` | List / create signing requests |
| `POST` | `/api/v1/signatures/requests/:id/sign` | Execute provider signing (`SANDBOX` or fails closed in `PRODUCTION`/`MANUAL`) |
| `POST` | `/api/v1/signatures/requests/:id/submit` | Submit external manual signature evidence |
| `POST` | `/api/v1/signatures/requests/:id/verify` | Verify signature record |
| `POST` | `/api/v1/signatures/requests/:id/cancel` | Cancel pending signing request |

## 7. Support Desk (`api/src/support/`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/support/dashboard` | Support KPIs & ticket summary |
| `GET` | `/api/v1/support/officers` | List support officers for assignment |
| `GET` | `/api/v1/support/onboarding` | Institution onboarding assistance view |
| `GET` | `/api/v1/support/accounts` | Account activation / lock status diagnostics |
| `POST` | `/api/v1/support/accounts/:userId/unlock` | Audited account unlock |
| `GET` | `/api/v1/support/integrations` | Integration health summary for support |
| `GET` / `POST` | `/api/v1/support/tickets` | List / create support tickets |
| `GET` | `/api/v1/support/tickets/:id` | Ticket detail, events & comments |
| `POST` | `/api/v1/support/tickets/:id/assign` | Assign ticket |
| `POST` | `/api/v1/support/tickets/:id/transition` | Transition ticket status (`OPEN` → `ASSIGNED` → `IN_PROGRESS` → `WAITING_FOR_USER` → `ESCALATED` → `RESOLVED` → `CLOSED`) |
| `POST` | `/api/v1/support/tickets/:id/comments` | Add public or internal ticket comment |
| `GET` / `POST` | `/api/v1/support/tickets/:id/access-grants` | List / request purpose-bound temporary access grants |
| `POST` | `/api/v1/support/access-grants/:grantId/revoke` | Revoke temporary support access grant |

## 8. Platform Finance, Tariffs, Refunds & Settlements (`api/src/billing/`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/billing/dashboard` | Real DB-aggregated platform revenue, fee categories, refunds, settlements, discrepancies |
| `GET` / `POST` | `/api/v1/billing/tariffs` | List / create versioned tariff schedule (`DRAFT` / `PENDING_APPROVAL`) |
| `POST` | `/api/v1/billing/tariffs/:id/decision` | Approve or reject tariff change (`PENDING_APPROVAL` → `ACTIVE` / `REJECTED`) |
| `PATCH` | `/api/v1/billing/tariffs/:id/retire` | Retire tariff version |
| `GET` | `/api/v1/billing/fee-preview` | Compute deterministic fee preview from active tariff |
| `GET` / `POST` | `/api/v1/billing/transactions` | Categorized platform fee ledger (`INSTITUTION_REGISTRATION_FEE`, `APPLICANT_REGISTRATION_FEE`, `PLATFORM_SERVICE_FEE`, `GUARANTEE_PROCESSING_FEE`, etc.) |
| `GET` / `POST` | `/api/v1/billing/invoices` & `/invoices/generate` | List / generate / issue / void invoices |
| `GET` / `POST` | `/api/v1/billing/settlements` & `/invoices/:id/settlements` | List / record / verify / settle / reverse bank-to-platform settlements |
| `GET` / `POST` | `/api/v1/billing/refunds` | List / request immutable, idempotent refunds & reversals |
| `POST` | `/api/v1/billing/refunds/:id/decision` | Approve or reject refund/reversal |
| `GET` | `/api/v1/billing/reconciliation` | Settlement & fee reconciliation discrepancy summary |
| `GET` | `/api/v1/billing/reports` | Exportable JSON / CSV financial reports |

## 9. Fraud Risk (`api/src/fraud/`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/fraud/dashboard` | Fraud rule & alert overview |
| `GET` / `POST` | `/api/v1/fraud/rules` | Deterministic screening rules |
| `POST` | `/api/v1/fraud/screen` | Run deterministic rule screening |
| `GET` / `PATCH` / `POST` | `/api/v1/fraud/alerts` | List, inspect, assign, and transition fraud alerts |
