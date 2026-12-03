# NGELP — Dispute Management & Court Referral Integration

**Status:** Implemented end-to-end (`api/` + `src/` + PostgreSQL)  
**Migrations:** `api/sql/migrations/004_guarantees_claims_disputes_docs.sql`, `011_legal_hold_evidence_dispute.sql`, `012_judicial_integration.sql`  
**Backend:** `api/src/workspace/workspace.controller.ts`, `api/src/workspace/workspace.service.ts`, `api/src/legal/judicial-case.controller.ts`, `api/src/legal/judicial-case.service.ts`, `api/src/legal/legal-state.ts`  
**Frontend:** `src/features/common/disputes-page.tsx` (`/applicant/disputes`, `/beneficiary/disputes`, `/bank/disputes`)  
**Tests:** `api/tests/legal-support-billing.test.js`, `api/tests/judicial-fraud-state.test.js`, `api/tests/security-and-workflow.test.js`

---

## 1. Dispute Lifecycle

Extended on the existing `dispute`, `dispute_message`, `dispute_decision`, `dispute_party`, and `dispute_status_history` tables (`011_legal_hold_evidence_dispute.sql`):

```
OPEN ──→ UNDER_REVIEW ──→ RESPONSE_REQUIRED ──→ RESPONSE_SUBMITTED
  │            │                                        │
  │            ├──────────────→ ESCALATED ◀─────────────┤
  │            │                    │                   │
  │            ├──→ COURT_REFERRED ◀┴───────────────────┤
  │            ▼                                        ▼
  └────────→ CLOSED ◀─────────── RESOLVED ◀─────────────┘
                │
                └──→ APPEALED ──→ UNDER_REVIEW / RESOLVED / CLOSED
```

All transitions are validated by `assertDisputeTransition` in `api/src/legal/legal-state.ts` and persisted in `dispute_status_history` alongside immutable `audit_event` records.

## 2. Capabilities Implemented

- **Parties & Assignment:** `dispute_party` tracks applicant, beneficiary, and issuer institution parties; `POST /api/v1/disputes/:id/assignment` assigns an internal reviewing officer.
- **Response Deadlines & Submissions:** `response_deadline`, `response_submitted_at`, and `POST /api/v1/disputes/:id/response` manage formal party responses and move `RESPONSE_REQUIRED` → `RESPONSE_SUBMITTED`.
- **Messages & Restricted Internal Notes:** Public party messages (`POST /api/v1/disputes/:id/messages`) vs. restricted internal notes (`POST /api/v1/disputes/:id/internal-notes`, excluded from external applicant/beneficiary views).
- **Evidence Linking:** `POST /api/v1/disputes/:id/evidence` attaches documents/evidence to the dispute record.
- **Escalation & Closure:** `POST /api/v1/disputes/:id/escalation` and `POST /api/v1/disputes/:id/closure` record mandatory reasons and update timestamps.
- **Decisions & Appeals:** `POST /api/v1/disputes/:id/decision` enforces separation of duties (initiator cannot decide) and blocks non-appeal decisions on closed disputes.
- **Legal Hold & Court Referral:** `POST /api/v1/disputes/:id/referral` links an authorized escalated/reviewed dispute to an internal `judicial_case` reference (via `assertCourtReferralAllowed`) and can associate a `legal_hold` without fabricating external court rulings.

## 3. Judicial Reference Boundary

NGELP records internal `judicial_case` references, court-role reviews (`COURT_ADMIN`, `JUDGE`, `COURT_CLERK`, `COURT_REGISTRY`, `COURT_INTEGRATION`), authenticated decisions, and bank acknowledgements (`012_judicial_integration.sql`). No live external Federal/Regional Court API integration exists; court integration remains explicitly internal/reference-based until an external court specification and mTLS/PKI credentials are provided.
