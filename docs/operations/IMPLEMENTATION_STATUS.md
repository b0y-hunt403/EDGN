# NGELP / EDGN — Implementation Status & Requirements Traceability

**Status date:** 2026-12-03  
**Active runtime inspected:** `src/` (Next.js 16.3.1, React 19.2.4, TypeScript 5.9.3) + `api/` (NestJS 11, PostgreSQL/Neon)  
**Preserved baseline:** `backend/` (Java 21 / Spring Boot 3.5) — not used by the active runtime.  
**Authoritative functional baseline:** `docs/NGELP_Final_SRS_v6_1.docx`

> This matrix records what was **verified in code and live runtime tests**, not what filenames suggest. External institutional integrations (INSA PKI, live CBE/core-banking APIs, live court gateways, payment processors) remain **BLOCKED** pending external credentials and specifications, and fail closed in production mode.

---

## 1. Architecture & Modules Implemented

| Layer | Implementation |
|---|---|
| Frontend | Next.js App Router (`src/`); portals `/applicant`, `/bank`, `/admin`, `/beneficiary`, public `/verify`; role-scoped navigation in `src/config/navigation.ts` and `src/config/roles.ts`. |
| Backend | NestJS modular monolith (`api/src/`): `auth`, `institutions`, `workspace`, `documents`, `integrations`, `banks`, `legal`, `fraud`, `billing`, `signatures`, `support`, `common`. |
| Database | PostgreSQL (Neon), migrations `001`–`008` and `010`–`018` (17 applied migrations tracked in `schema_migrations`); append-only `audit_event`, `support_ticket_event`, and `billing_refund_event` immutability triggers. |
| AuthN/AuthZ | JWT access token + HTTP-only cookie, Argon2id, TOTP MFA, lockout, `JwtAuthGuard`, `RolesGuard`, service-level tenant isolation, and primary branch resolution via `branch_membership`. |

## 2. Recent Enhancements Traceability (2026-12-02 – 2026-12-03)

| Area | Migration | Backend | Frontend | Status |
|---|---|---|---|---|
| **Institution Profile Identity** | `018` (`logo_url`) | `auth.service.ts` (`USER_SELECT` + `branch_membership` lateral join), `institutions.service.ts` | `topbar.tsx`, `bank-dashboard.tsx`, `profile-page.tsx`, `demo-store.tsx` | **COMPLETE** |
| **Consolidated All Claims** | `004` | `workspace.controller.ts` (`GET /api/v1/claims` filters/sort/pagination) | `navigation.ts` (removed standalone Pending Claims), `claims-working.tsx` | **COMPLETE** |
| **Product-Specific Guarantee Monitoring** | `003`, `004` | `workspace.controller.ts` (`GET /api/v1/guarantees?productCode=...`) | `navigation.ts` (collapsible parent + 12 SRS products), `monitoring-page.tsx` | **COMPLETE** |
| **Branch PKI & Digital Signatures** | `016`, `017` | `api/src/signatures/` (`SignatureProvider` adapter: `MANUAL`, `SANDBOX`, `PRODUCTION` fail-closed) | `branches-page.tsx` (Certificates tab), `signature-list.tsx` | **COMPLETE (Adapter / Sandbox)** — live INSA CA/HSM **BLOCKED** |
| **Support Role & Desk** | `017`, `018` | `api/src/support/`, `SUPPORT` role in `permissions.ts`, `support_access_grant` | `support-page.tsx`, `navigation.ts` | **COMPLETE** |
| **System Finance Manager & Billing** | `014`, `015`, `018` | `api/src/billing/` (versioned tariffs, fee ledger, invoices, settlements, immutable refunds, CSV/JSON reports) | `finance-page.tsx`, `navigation.ts` | **COMPLETE (Ledger & Controls)** — live payment execution **BLOCKED** |
| **Legal Hold, Evidence & Dispute Integration** | `011`, `012` | `api/src/legal/` (`LegalHoldService`, `EvidenceService`, `JudicialCaseService`), `workspace.service.ts`, `cash-margin.service.ts` | `legal-holds-page.tsx`, `evidence-page.tsx`, `disputes-page.tsx` | **COMPLETE (Internal & Transactional Checks)** — live external court API **BLOCKED** |
| **Cash Margin & Bank Account Verification** | `010` | `api/src/banks/` (`SandboxBankAdapter` / `UnavailableBankAdapter`) | `cash-margin-page.tsx` | **COMPLETE (Sandbox)** — live CBE adapter **BLOCKED** |
| **Fraud Risk Rules & Alerts** | `013` | `api/src/fraud/` | `admin-dashboard.tsx` / `monitoring-page.tsx` | **COMPLETE (Deterministic Rules)** |

## 3. Related Documentation

- [Cash Margin Module](file:///home/b0y/Documents/Projects/EDGN/docs/operations/CASH_MARGIN_MODULE.md)
- [Legal Hold Module](file:///home/b0y/Documents/Projects/EDGN/docs/operations/LEGAL_HOLD_MODULE.md)
- [Evidence Management](file:///home/b0y/Documents/Projects/EDGN/docs/operations/EVIDENCE_MANAGEMENT.md)
- [Dispute Management](file:///home/b0y/Documents/Projects/EDGN/docs/operations/DISPUTE_MANAGEMENT.md)
- [Legal Hold, PKI, Support & Finance Security](file:///home/b0y/Documents/Projects/EDGN/docs/security/LEGAL_HOLD_SECURITY.md)
- [API Inventory](file:///home/b0y/Documents/Projects/EDGN/docs/api/API_INVENTORY.md)

## 4. Honest Limitations & External Dependencies

- **INSA PKI / National CA / HSM:** `SignatureService` uses `SignatureProvider` abstraction; `PRODUCTION` mode fails closed (`503 SIGNATURE_PROVIDER_NOT_CONFIGURED`) until INSA specifications, mTLS/HSM credentials, and OCSP/CRL endpoints are provided.
- **Core Banking & Payment Gateways:** `BankAdapter` (`PRODUCTION`) fails closed (`503 BANK_INTEGRATION_UNAVAILABLE`); no real bank debits or settlements are executed.
- **External Court Systems:** `judicial_case` manages internal references and court-role records (`FED-COURT` demo tenant); no external court gateway integration exists.
