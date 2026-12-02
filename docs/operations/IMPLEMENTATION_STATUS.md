# NGELP / EDGN — Implementation Status & Requirements Traceability

**Status date:** 2026-12-02
**Active runtime inspected:** `src/` (Next.js 16.3.1, React 19.2.4, TypeScript 5.9.3) + `api/` (NestJS 11, PostgreSQL/Neon)
**Preserved baseline:** `backend/` (Java 21 / Spring Boot 3.5) — not used by the active runtime.
**Authoritative functional baseline:** `docs/NGELP_Final_SRS_v6_1.docx`
**Additional source specifications (added 2026-12-02):** `Certification.docx`, `Hold and release.docx`, `Letter.pdf`, `Qr.pdf`, `Ndgp.pdf`, `NDGP_12_Guarantee_Products_Forms_Workflows.docx`, `NDGP_Claim_Management_Modules_and_Workflow.docx`, `NDGP_Commission_Workflow.docx`, `NDGP_Digital_Signature_Workflow.docx`, `NDGP_Final_AI_Operating_Model.docx`.

> This matrix records what was **verified in code**, not what filenames suggest. A feature is only `COMPLETE` when UI, API, authorization, business logic, persistence and tests exist. External institutional integrations are `BLOCKED` unless a sandbox adapter and explicit environment label exist.

## 1. Architecture discovered

| Layer | Implementation |
|---|---|
| Frontend | Next.js App Router; portals `/applicant`, `/bank`, `/admin`, `/beneficiary`, public `/verify`; credential login against the NestJS API in demo mode (`NEXT_PUBLIC_NGELP_USE_DEV_TOKENS=true`). |
| Backend | NestJS modular monolith: `auth`, `institutions`, `workspace` (applications/workflow/issuance/registry/claims/disputes), `documents`, `integrations`, `banks` (sandbox account verification + cash margin), `common` (guards, audit, notifications, rate limit). |
| Database | Neon PostgreSQL, migrations `001`–`010` tracked in `schema_migrations`; UUID keys, append-only `audit_event` with hash chaining and mutation-prevention trigger. |
| AuthN/AuthZ | JWT access token + HTTP-only cookie, refresh rotation, Argon2id, TOTP MFA, account lockout, `JwtAuthGuard` live-status checks, `RolesGuard`, `PermissionsGuard`, service-level tenant scoping. |
| Storage | Private filesystem upload dir, MIME allowlist + magic-byte checks, SHA-256 integrity on download, institution scoping. |
| Signing | Demo hash/seal evidence only (`HMAC-SHA256-DEMO`); no PKI provider adapter, CA/HSM, or certificate registry. |
| Integrations | `integration_config` CRUD + health check; no executable bank/core-banking adapters until the new cash-margin module (sandbox). |

## 2. Traceability matrix (current)

Legend: **COMPLETE** = UI + API + authz + logic + DB + tests verified · **PARTIAL** = works but missing a required dimension · **BACKEND ONLY** · **MOCKED** · **MISSING** · **BLOCKED** = external authority/credentials required.

| # | Requirement area | UI | API | Logic | DB | Security | Tests | Status |
|---|---|---|---|---|---|---|---|---|
| 1 | Registration, login, refresh, logout, sessions, lockout | Yes | Yes | Yes | Yes | Yes | Partial | **COMPLETE** (auth loop E2E verified) |
| 2 | MFA (TOTP setup/enable/verify/disable) | Partial | Yes | Yes | Yes | Yes | No | **PARTIAL** |
| 3 | Password reset / change / email verification / invitations | Yes | Yes | Yes | Yes | Yes | No | **PARTIAL** |
| 4 | Profile, avatar upload/display/remove | Yes | Yes | Yes | Yes | Scoped | No | **COMPLETE** (API roundtrip verified) |
| 5 | Roles, permissions, memberships, delegations | Yes | Yes | Yes | Yes | Partial | No | **PARTIAL** (no DB RLS; some checks service-level) |
| 6 | Institution onboarding + branch management | Yes | Yes | Yes | Yes | Yes | No | **COMPLETE** |
| 7 | Product catalogue (12 products) + issuer activation | Yes | Yes | Yes | Yes | Yes | No | **COMPLETE** (catalogue) / **PARTIAL** (dynamic form schema engine) |
| 8 | Application create/draft/submit/withdraw/respond | Yes | Yes | Yes | Yes | Yes | Partial | **PARTIAL** (wizard still contains some hardcoded lookups) |
| 9 | Configurable workflow engine + versions/stages | Partial | Yes | Yes | Yes | Partial | Partial | **PARTIAL** (hardcoded maker/checker/approver endpoints still primary path) |
| 10 | Maker–Checker–Approver with SoD + optimistic locking | Yes | Yes | Yes | Yes | Yes | Yes | **COMPLETE** (state-machine tests) |
| 11 | Issuance confirmation + national registry + QR verification | Yes | Yes | Yes | Yes | Yes | Partial | **COMPLETE** (core) |
| 12 | Documents upload/download/version/hash | Yes | Yes | Yes | Yes | Yes | Yes | **COMPLETE** |
| 13 | Digital signature / PKI / HSM / certificate lifecycle | Partial | Partial | Demo only | Partial | No | No | **PARTIAL** — see `Certification.docx` |
| 14 | Amendments / extensions / additional guarantees | Yes | Yes | Yes | Yes | Yes | No | **PARTIAL** (versioning exists; re-signing absent) |
| 15 | Claims (create, decide, partial, settle, exposure) | Yes | Yes | Yes | Yes | Yes | Partial | **COMPLETE** (core) / **PARTIAL** (fraud screening) |
| 16 | Release / discharge / collateral release | Yes | Yes | Partial | Yes | Yes | No | **PARTIAL** |
| 17 | Disputes, evidence, messages, decisions, appeals | Yes | Yes | Yes | Yes | Yes | Partial | **PARTIAL** (legal hold missing) |
| 18 | Judicial / court integration | No | No | No | No | No | No | **MISSING** |
| 19 | Commission, tariffs, invoices, settlement, reconciliation | Partial | Partial | Partial | Partial | Partial | No | **PARTIAL** (fee row at issuance only; no tariff/invoice/settlement lifecycle) |
| 20 | Cash margin transfer/hold/release/refund + account verification | Yes | Yes | Yes | Yes | Yes | Yes | **COMPLETE (sandbox)** — live bank execution **BLOCKED** |
| 21 | Bank / KYC / payment / notification provider adapters | Partial | Partial | Partial | Partial | Partial | Partial | **PARTIAL** (sandbox bank adapter implemented; live providers blocked) |
| 22 | Fraud rules, alerts, investigations | No | No | No | No | No | No | **MISSING** |
| 23 | Notifications (in-app/email/SMS), SLA timers, expiry jobs | Yes | Yes | Partial | Yes | Yes | No | **PARTIAL** (no scheduler/outbox worker) |
| 24 | Dashboards and reports (role-scoped) | Yes | Yes | Yes | Yes | Yes | No | **PARTIAL** (some frontend analytics still derived from live lists) |
| 25 | Audit trail + integrity verification | Yes | Yes | Yes | Yes | Yes | Partial | **COMPLETE** |
| 26 | OpenAPI / API documentation | No | — | — | — | — | No | **MISSING** |
| 27 | Automated regression suite | — | — | — | — | — | Partial | **PARTIAL** (16 API tests; no frontend test suite) |
| 28 | CI/CD, backups, DR, monitoring | No | — | — | — | — | No | **MISSING** |
| 29 | Judicial integration (external) | — | — | — | — | — | — | **BLOCKED** (needs institutional authority, certificates, sandbox) |
| 30 | Live bank core-banking APIs | — | Adapter | — | — | — | — | **BLOCKED** (needs bank-approved API specs, OAuth2/mTLS, UAT) |

## 3. New-specification gap detail

### 3.1 `Hold and release.docx` — Cash Margin Management
Required: transfer to cash-margin account, hold/block, release, refund, ledger, maker–checker–approver, idempotency, status inquiry before retry, reconciliation, never mark success before core-banking confirmation, never refund with active claim/dispute/legal restriction.

Implemented this phase:
- `bank_account`, `bank_account_verification`, `bank_balance_inquiry`, `cash_margin_ledger`, `cash_margin_transaction` (migration `010`).
- Bank adapter contract + explicit `SANDBOX` adapter and `UNAVAILABLE` production guard (`api/src/banks/`).
- Maker initiation → checker/approver authorization → adapter dispatch → confirmed status, with SoD and idempotency.
- Release/refund blocked while a claim, open dispute, or legal hold is active.
- Masked account numbers in responses; immutable audit events.

Remaining: live CBE adapter (blocked), scheduled reconciliation worker, applicant-side account capture in the guarantee wizard, legal-hold/evidence integration.

### 3.2 `Letter.pdf` — Bank Account Verification
Required: capture account details, notify issuer, verify account/ownership/TIN/status, balance inquiry, collateral/credit assessment, maker–checker–approver.

Implemented this phase: verification + balance inquiry through the adapter, persisted evidence, masked responses, audit. Credit/collateral assessment remains partial (existing `collateral_record` + maker review).

### 3.3 `Certification.docx` — Hybrid PKI
Required: per-user certificates from INSA/National CA, private keys on device/HSM (never DB), registration/renewal/revocation, applicant and issuer signing, verification, trust chain.

Current: demo hash/seal only. **PARTIAL / BLOCKED** on CA and HSM credentials. Next implementation step is a provider-adapter boundary and certificate registry without private-key storage.

### 3.4 `Qr.pdf` / `Ndgp.pdf` — Certificate & PDF
Current: verification reference, public privacy-safe verification, version/history, certificate view. Missing: conditional/unconditional wording selection, professional PDF letter with amount-in-words and bank logo, cryptographically random opaque QR token separate from the human reference, revocation/amended detection in the public projection.

### 3.5 `NDGP_Commission_Workflow.docx`
Current: one `platform_fee_record` inserted at issuance (0.05%, min 250). Missing: versioned/effective-dated tariffs, itemized invoice, payment confirmation, earned/settlement/reconciliation lifecycle, refunds/adjustments with dual approval.

### 3.6 `NDGP_Final_AI_Operating_Model.docx`
Current: none. Required phase-one: auditable deterministic rules (duplicates, amount/exposure anomalies, document changes, auth anomalies, QR abuse), alert management, investigation, disposition. No model-driven approvals.

## 4. Verification baseline (this repository state)

| Check | Result |
|---|---|
| `npx tsc --noEmit` (frontend) | Pass |
| `npx tsc --noEmit -p tsconfig.json` (API) | Pass |
| `npm test` (API) | 16/16 pass (workflow, documents, cash margin, adapters) |
| Auth loop (signup → login → dashboard) | Verified E2E |
| Avatar upload/get/delete roundtrip | Verified |
| Institution user create → login | Verified |
| Status badge / certificate / profile UI | Browser-verified |
| Cash-margin module | Live API smoke + browser render verified; see `docs/operations/CASH_MARGIN_MODULE.md` |

## 5. Honest limitations

- No live bank, CA/HSM, payment, SMS or court integration exists. All such paths are sandbox or unavailable and are labelled as such.
- No production CI/CD, backup/restore drill, OpenAPI publication, or load/performance evidence.
- Frontend still contains a small number of demo-oriented affordances (role switcher, some hardcoded dashboard series). These are being removed as modules are wired.
- Passing typechecks/tests does not constitute regulatory compliance. Ethiopian banking, e-signature, procurement and judicial requirements require institutional and legal validation.
