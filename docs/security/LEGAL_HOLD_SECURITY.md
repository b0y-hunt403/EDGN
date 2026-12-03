# NGELP — Security Controls for Legal Hold, Evidence, PKI, Support & Finance

**Date:** 2026-12-03  
**Scope:** Security architecture and verified controls across `api/` and `src/`.

---

## 1. Tenant & Institution Isolation

- **Institution Profile & Administration:** `GET /api/v1/institutions/my` and `GET /api/v1/institutions/:id` resolve membership from the authenticated principal (`req.user.institutionId`). Cross-institution reads or `PATCH /api/v1/institutions/:id` updates by an `INSTITUTION_ADMIN` of another institution are rejected with `403`.
- **Legal Hold & Evidence:** Queries filter by `issuer_institution_id = $2` unless the caller holds an oversight/platform role (`PLATFORM_OPERATOR`, `REGULATOR`, `PLATFORM_AUDITOR`). Cross-tenant evidence downloads and link updates are denied and logged in `evidence_access_log`.
- **Cash Margin:** Ledger, accounts, and transactions are scoped by `issuer_institution_id`; account numbers are always masked (`****6789`) in API responses (`maskAccountNumber`).
- **Branch PKI:** Branch certificate listing, registration, validation, and revocation are scoped to `institution_id`.

## 2. Role & Permission Boundaries

### `SUPPORT` (`Platform Support Officer`)
- **Permitted:** `profile:manage`, `support:read`, `support:create`, `support:assign`, `support:respond`, `support:escalate`, `support:resolve`, `support:close`, `notification:read`, `audit:read_own`.
- **Prohibited (enforced server-side):** Cannot issue or approve guarantees, decide claims, manage tariffs or refunds, approve cash margin, manage legal holds, or register/sign with PKI certificates.
- **Purpose-Bound Support Access (`support_access_grant`):** Temporary sensitive diagnostics require a linked `support_ticket`, explicit `purpose`, `scope`, and `expires_at`, can be revoked at any time (`POST /api/v1/support/access-grants/:grantId/revoke`), and record immutable `support_ticket_event` + `audit_event` entries.

### `SYSTEM_FINANCE_MANAGER` (`System Finance Manager`)
- **Permitted:** `profile:manage`, `billing:read`, `billing:manage`, `billing:settle`, `tariff:manage`, `invoice:manage`, `refund:manage`, `settlement:manage`, `reconciliation:manage`, `report:read_platform`, `audit:read_all`, `notification:read`.
- **Prohibited (enforced server-side):** Has no underwriting, guarantee issuance, claim decision, branch creation, or cash-margin approval authority. Guarantee principal and cash collateral (`cash_margin_ledger`) are never aggregated as platform revenue.

## 3. Financial Integrity & Immutability

- **Tariff Versioning (`tariff_schedule`):** Historical tariff versions are preserved; `PENDING_APPROVAL` → `ACTIVE` transitions record `reviewed_by_user_id` / `approved_by_user_id`, and existing fee records retain their applied amounts.
- **Refund & Reversal Controls (`billing_refund` + `billing_refund_event`):**
  - Every refund references a source `fee_record_id`, `invoice_id`, or `settlement_id` (`ck_billing_refund_source`).
  - Unique `idempotency_key` prevents duplicate refund creation.
  - Original transactions are never mutated or deleted; `billing_refund_event` is protected by `trg_billing_refund_event_immutable` (`BEFORE UPDATE OR DELETE`).

## 4. Branch PKI & Private Key Protection

- **`signing_certificate` stores metadata only** (`subject_dn`, `serial_number`, `issuer_dn`, `fingerprint_sha256`, `valid_from`, `valid_to`, `status`, `certificate_type`, `algorithm`, `signing_identity`, `provider_name`, `provider_mode`).
- **No private keys or HSM secrets** are stored in the database or returned in API payloads.
- **Fail-closed production behavior (`api/src/signatures/signature-provider.ts`):**
  - `MANUAL` refuses synthetic signing (`MANUAL_SIGNATURE_EVIDENCE_REQUIRED`).
  - `PRODUCTION` (`UnavailableSignatureProvider`) fails closed with `503 SIGNATURE_PROVIDER_NOT_CONFIGURED` until an approved INSA/CA/HSM adapter is configured.
  - `SANDBOX` (`SandboxSignatureProvider`) produces explicitly non-production `SANDBOX_HMAC_SHA256` artifacts.
- Expired, suspended, or revoked certificates cannot be used to sign requests.

## 5. Legal Hold & Evidence Tamper Controls

- **Dual-control SoD:** Legal hold creation vs. approval (`assertLegalHoldApprovalSeparation`) and release request vs. release decision (`assertLegalHoldReleaseSeparation`) require distinct actors (`403 SEPARATION_OF_DUTIES_VIOLATION`).
- **Transactional Revalidation:** Cash-margin release, guarantee release/discharge, claim settlement, and evidence voiding re-check `LegalHoldService.assertNoActiveHold(client, guaranteeId)` inside the authorizing DB transaction.
- **Evidence Integrity:** Private storage path outside web root, SHA-256 verification on demand (`GET /api/v1/evidence/:id/verify`), and `Cache-Control: private, no-store` + `X-Content-Type-Options: nosniff` on downloads.
