# Cash Margin & Bank Account Verification

**Status:** Implemented as a sandbox-labelled vertical slice (2026-12-02)
**Specifications:** `Hold and release.docx`, `Letter.pdf`
**Code:** `api/src/banks/`, `api/sql/migrations/010_cash_margin_bank_verification.sql`, `src/features/bank/cash-margin-page.tsx`, `src/services/cash-margin.service.ts`
**Tests:** `api/tests/cash-margin.test.js`

## 1. What is implemented

### Bank account verification and balance inquiry

- `POST /api/v1/cash-margin/accounts/verify` captures account number, holder name, TIN and bank code, calls the configured bank adapter, persists the verification result and evidence, and returns a masked account number.
- `POST /api/v1/cash-margin/accounts/balance` performs a balance inquiry through the adapter and stores ledger balance, available balance and existing holds.
- `GET /api/v1/cash-margin/accounts` lists accounts scoped to the issuer institution.
- Verification and balance requests are written to the append-only audit trail.
- Full account numbers are persisted only for adapter execution; every API response masks them (`****6789`).

### Cash margin ledger and transactions

- `POST /api/v1/cash-margin/ledger` (maker only) creates one ledger record and one `PENDING_APPROVAL` transaction. It accepts either a percentage or a fixed margin amount and links to a guarantee or application.
- `POST /api/v1/cash-margin/transactions/:id/decision` (checker/approver/admin) authorizes or rejects. The same actor cannot initiate and approve (separation of duties).
- Only after authorization does the adapter execute the transfer/hold/release/refund. A transaction is never marked `SUCCESS` merely because an API call was accepted: the adapter must return `SUCCESS`, and `PENDING` remains `PROCESSING` until reconciled.
- `POST /api/v1/cash-margin/transactions/:id/reconcile` queries the adapter by bank reference and updates the transaction.
- `POST /api/v1/cash-margin/ledger/:id/release` requests release/refund, subject to eligibility checks. A successful release/refund marks the linked collateral record `RELEASED`; a rejected or failed release returns the ledger to its prior state.
- `GET /api/v1/cash-margin/ledger`, `/ledger/:id`, `/transactions`, `/transactions/:id` provide scoped read models.

### Controls enforced

| Control | Enforcement |
|---|---|
| Maker–checker–approver separation | `assertSeparationOfDuties` on decision |
| No success without bank confirmation | Adapter result is required; `PENDING`/`FAILED` are recorded honestly |
| Idempotency | `Idempotency-Key` on initiation, unique `idempotency_key`, adapter receives the transaction reference |
| Release eligibility | Blocked by active claim, open dispute, legal hold, or non-releasable guarantee status; re-checked again at authorization time |
| Tenant isolation | Every query is scoped by `issuer_institution_id`; global read is limited to platform/regulator/auditor roles |
| Account masking | Full number never returned by the API |
| Auditability | Initiation, authorization, rejection, execution, failure, reconciliation and release are audited |
| Optimistic/concurrency safety | State changes run inside transactions; transaction state transitions are validated |
| Money | `NUMERIC(18,2)` amounts, ISO-4217-style currency codes |

### Bank adapter boundary

`api/src/banks/bank-adapter.ts` defines a capability-based contract:

- `verifyAccount`
- `getBalance`
- `executeTransaction` (`TRANSFER`, `HOLD`, `RELEASE`, `REFUND`)
- `getTransactionStatus`

Two adapters exist:

1. `SandboxBankAdapter` (`NDGP_SANDBOX_BANK`) — deterministic responses, explicitly labelled `SANDBOX`, never moves real funds. Used when `BANK_INTEGRATION_MODE` is unset or `SANDBOX`.
2. `UnavailableBankAdapter` — used when `BANK_INTEGRATION_MODE=PRODUCTION` and no issuer-approved adapter is configured. It fails closed with `503 BANK_INTEGRATION_UNAVAILABLE` rather than simulating success.

The UI displays the active environment and the adapter notice. Production activation requires an issuer-approved API specification, OAuth2/mTLS credentials, idempotency semantics, status-inquiry endpoint and UAT evidence.

## 2. Transaction states

```
INITIATED → PENDING_APPROVAL → APPROVED → PROCESSING → SUCCESS
                    │               │           ├──→ FAILED
                    ├──→ REJECTED   └──→ FAILED └──→ REVERSED
SUCCESS → RELEASE_REQUESTED → RELEASE_APPROVED → PROCESSING → SUCCESS
SUCCESS → REFUNDED
```

`assertCashMarginTransition` rejects illegal jumps such as `PENDING_APPROVAL → SUCCESS`.

## 3. API summary

| Method | Path | Roles |
|---|---|---|
| GET | `/api/v1/banks/adapters` | Any authenticated |
| GET | `/api/v1/cash-margin/accounts` | Issuer officers, platform/regulator/auditor read |
| POST | `/api/v1/cash-margin/accounts/verify` | Issuer maker/checker/approver/admin |
| POST | `/api/v1/cash-margin/accounts/balance` | Issuer maker/checker/approver/admin |
| GET | `/api/v1/cash-margin/ledger` | Issuer officers, global read |
| GET | `/api/v1/cash-margin/ledger/:id` | Issuer officers, global read |
| POST | `/api/v1/cash-margin/ledger` | Issuer maker/admin |
| POST | `/api/v1/cash-margin/ledger/:id/release` | Issuer maker/admin |
| GET | `/api/v1/cash-margin/transactions` | Issuer officers, global read |
| GET | `/api/v1/cash-margin/transactions/:id` | Issuer officers, global read |
| POST | `/api/v1/cash-margin/transactions/:id/decision` | Issuer checker/approver/admin |
| POST | `/api/v1/cash-margin/transactions/:id/reconcile` | Issuer officers, global read |

## 4. Verification performed

- `npx tsc --noEmit -p tsconfig.json` (API): pass.
- `npm test` (API): **16/16 pass**, including 10 new cash-margin/adapter tests.
- `npm run db:migrate`: applied `010_cash_margin_bank_verification.sql`.
- Live API smoke test (sandbox): verify account → balance → initiate → self-approval blocked (`403 SEPARATION_OF_DUTIES_VIOLATION`) → approver authorizes → `SUCCESS` with bank reference.
- Release guard smoke test: blocked with `409 OPEN_DISPUTE_EXISTS` for a guarantee with an open dispute.
- Browser check of `/bank/cash-margin`: renders live ledger/transactions, environment badge and controls; no console errors.

## 5. Honest limitations

- No live CBE or other core-banking adapter exists. Sandbox responses are deterministic and must not be presented as real bank confirmations.
- No scheduled reconciliation worker; reconciliation is currently an explicit action.
- Legal hold is modelled as an input to the release guard but the legal-hold/evidence module is not yet implemented; the current service passes `false`.
- Credit/collateral assessment remains in the existing maker-review and `collateral_record` flow; this module updates collateral confirmation but does not implement a full credit engine.
- No applicant-side account capture in the guarantee wizard yet; accounts are captured on the bank operations page.
- The sandbox adapter is not a substitute for bank certification, security review, or regulatory approval.
