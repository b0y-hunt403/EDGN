# NGELP — Legal Hold Module

**Status:** Implemented end-to-end (`api/` + `src/` + PostgreSQL)  
**Migration:** `api/sql/migrations/011_legal_hold_evidence_dispute.sql`  
**Backend:** `api/src/legal/legal-hold.controller.ts`, `api/src/legal/legal-hold.service.ts`, `api/src/legal/legal-state.ts`, `api/src/legal/legal.dto.ts`  
**Frontend:** `src/features/bank/legal-holds-page.tsx` (`/bank/legal-holds`, `/admin/legal-holds`), `src/services/legal-hold.service.ts`  
**Tests:** `api/tests/legal-support-billing.test.js`, `api/tests/cash-margin.test.js`

---

## 1. Purpose and Scope

The Legal Hold module manages court-ordered, regulatory, law-enforcement, and internal legal restrictions placed on digital guarantees, claims, disputes, or judicial case references. While a blocking hold is active, the platform prevents prohibited collateral release, cash-margin release/refund, guarantee discharge/release, and evidence voiding/deletion.

## 2. Database Schema (`011_legal_hold_evidence_dispute.sql`)

- **`legal_hold`**: Stores `reference` (`LH-YYYY-XXXXXX` via `seq_legal_hold`), `guarantee_id`, optional `claim_id`, `dispute_id`, `judicial_case_id`, `issuer_institution_id`, `reason`, `hold_type` (`COURT_ORDER`, `REGULATOR_DIRECTION`, `LAW_ENFORCEMENT`, `INTERNAL_LEGAL`, `OTHER`), `requesting_authority`, `authority_reference`, `requested_by_user_id`, `approved_by_user_id`, `released_by_user_id`, `effective_date`, `review_date`, `expiry_date`, `status`, and release/review timestamps.
  - Enforces one blocking hold per guarantee via partial unique index `ux_legal_hold_active_guarantee` on `(guarantee_id)` where `status IN ('ACTIVE', 'UNDER_REVIEW', 'RELEASE_REQUESTED')`.
  - Date integrity constraints `ck_legal_hold_dates` (`expiry_date >= effective_date`) and `ck_legal_hold_review` (`review_date >= effective_date`).
- **`legal_hold_event`**: Append-only status transition and review history (`action`, `from_status`, `to_status`, `actor_user_id`, `reason`, `created_at`).

## 3. Lifecycle & State Machine

```
DRAFT ──→ PENDING_APPROVAL ──→ ACTIVE ⇄ UNDER_REVIEW
  │              │               │            │
  └──→ REJECTED  └──→ REJECTED   └──→ RELEASE_REQUESTED ──→ RELEASED
                                              │
                                              └──→ ACTIVE (release rejected)
```

Blocking statuses (`BLOCKING_HOLD_STATUSES`): `ACTIVE`, `UNDER_REVIEW`, `RELEASE_REQUESTED`.  
`DRAFT` and `PENDING_APPROVAL` record intent without blocking downstream operations until formally approved.

## 4. Separation of Duties & Authorization

- **Creation (`legalhold:create`):** `ISSUER_MAKER`, `ISSUER_APPROVER`, `ISSUER_OFFICER`, `INSTITUTION_ADMIN`, `PLATFORM_OPERATOR`.
- **Approval / Rejection (`legalhold:approve`):** `ISSUER_APPROVER`, `INSTITUTION_ADMIN`, `PLATFORM_OPERATOR`. `assertLegalHoldApprovalSeparation` blocks self-approval (`requestedByUserId !== approverUserId`).
- **Review (`legalhold:review`):** `ISSUER_CHECKER`, `ISSUER_APPROVER`, `INSTITUTION_ADMIN`, `PLATFORM_OPERATOR`.
- **Release Request (`legalhold:release`):** Authorized officer submits a documented `reason`.
- **Release Decision (`legalhold:release`):** `assertLegalHoldReleaseSeparation` blocks the officer who requested release from authorizing the final release (`releaseRequestedBy !== releasedByUserId`).

## 5. Downstream Transactional Integration

`LegalHoldService.assertNoActiveHold(client, guaranteeId)` is called **inside the authorizing database transaction** in:
1. **Cash Margin Release/Refund (`api/src/banks/cash-margin.service.ts`):** Blocks `POST /api/v1/cash-margin/ledger/:id/release` and authorization with `409 LEGAL_HOLD_ACTIVE`.
2. **Guarantee Release & Discharge (`api/src/workspace/workspace.service.ts`):** Blocks guarantee release/discharge confirmation while a blocking hold exists.
3. **Claim Settlement (`api/src/workspace/workspace.service.ts`):** Blocks claim settlement when a blocking hold exists on the guarantee.
4. **Evidence Voiding (`api/src/legal/evidence.service.ts`):** Blocks voiding/deleting evidence linked to a guarantee with an active legal hold (`assertEvidenceVoidAllowed`).

## 6. API Endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/v1/legal-holds` | List tenant-scoped (or platform-wide for oversight) legal holds |
| `GET` | `/api/v1/legal-holds/active?guaranteeId=` | Check active blocking hold for a guarantee |
| `POST` | `/api/v1/legal-holds` | Create legal hold (optionally submit immediately) |
| `GET` | `/api/v1/legal-holds/:id` | Retrieve legal hold detail, events, and linked audit records |
| `POST` | `/api/v1/legal-holds/:id/submit` | Submit `DRAFT` hold to `PENDING_APPROVAL` |
| `POST` | `/api/v1/legal-holds/:id/decision` | Approve (`ACTIVE`) or reject (`REJECTED`) |
| `POST` | `/api/v1/legal-holds/:id/review` | Record periodic review (`UNDER_REVIEW` / `MAINTAIN` / `REQUEST_RELEASE`) |
| `POST` | `/api/v1/legal-holds/:id/release-request` | Request release with mandatory reason |
| `POST` | `/api/v1/legal-holds/:id/release-decision` | Approve (`RELEASED`) or reject (`ACTIVE`) release |
