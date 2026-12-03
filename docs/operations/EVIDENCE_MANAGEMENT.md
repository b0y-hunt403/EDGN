# NGELP — Evidence Management

**Status:** Implemented end-to-end (`api/` + `src/` + PostgreSQL)  
**Migration:** `api/sql/migrations/011_legal_hold_evidence_dispute.sql`  
**Backend:** `api/src/legal/evidence.controller.ts`, `api/src/legal/evidence.service.ts`, `api/src/documents/documents.service.ts`, `api/src/legal/legal-state.ts`  
**Frontend:** `src/features/bank/evidence-page.tsx` (`/bank/evidence`, `/admin/evidence`, `/applicant/evidence`), `src/services/legal-hold.service.ts`  
**Tests:** `api/tests/legal-support-billing.test.js`, `api/tests/security-and-workflow.test.js`

---

## 1. Architecture & Storage Integrity

`EvidenceService` builds on top of `DocumentsService` rather than duplicating file storage:
- Binary files are stored via `DocumentsService` in a private server directory outside the web root with UUID storage keys and path-traversal protection (`DocumentsService` unit-tested in `security-and-workflow.test.js`).
- Upload enforces MIME allowlisting, magic-byte inspection, 15 MB size limit (`FileInterceptor("file", { limits: { fileSize: 15 * 1024 * 1024 } })`), and SHA-256 checksum computation.
- Original evidence binaries are **never overwritten**; new uploads create versioned records (`document.version_no`).

## 2. Database Schema (`011_legal_hold_evidence_dispute.sql`)

- **`evidence_record`**: Stores `reference` (`EV-YYYY-XXXXXX`), `document_id` (unique FK to `document`), links to `guarantee_id`, `claim_id`, `dispute_id`, `judicial_case_id`, `legal_hold_id`, `issuer_institution_id`, `category` (`CONTRACT`, `AMENDMENT`, `DEMAND_CORRESPONDENCE`, `COURT_FILING`, `IDENTITY`, `FINANCIAL_RECORD`, `TECHNICAL_RECORD`, `OTHER`), `title`, `description`, `status` (`ACTIVE` | `VOID`), `retention_until`, and void metadata (`voided_by_user_id`, `void_reason`, `voided_at`).
  - Constraint `ck_evidence_link` guarantees at least one parent entity (`guarantee_id`, `claim_id`, `dispute_id`, or `judicial_case_id`) is linked.
- **`evidence_access_log`**: Records every `UPLOAD`, `VIEW`, `VERIFY`, `DOWNLOAD`, `LINK_UPDATE`, and `VOID` attempt with `actor_user_id`, `actor_institution_id`, `outcome` (`ALLOWED` / `DENIED`), `ip_address`, `user_agent`, and `created_at`.

## 3. Integrity Verification & Legal Hold Protection

- **SHA-256 Verification (`GET /api/v1/evidence/:id/verify`):** Re-reads the stored binary from private storage, computes the SHA-256 digest, compares it against `document.sha256_hash`, records an access log and audit event, and returns `{ verified: true | false, expectedHash, actualHash }`.
- **Authenticated Downloads (`GET /api/v1/evidence/:id/download`):** Enforces JWT authentication, role permissions, and tenant scoping; sets `X-Content-Type-Options: nosniff`, `X-Evidence-SHA256`, and `Cache-Control: private, no-store`. Never exposes unauthenticated public URLs.
- **Legal Hold Lock (`DELETE /api/v1/evidence/:id`):** Checks `LegalHoldService.hasActiveHold(evidence.guarantee_id)` and blocks deletion/voiding with `409 LEGAL_HOLD_ACTIVE` if a blocking legal hold is active.

## 4. API Endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/v1/evidence/upload` | Multipart upload + SHA-256 hash + link to guarantee/claim/dispute/case/hold |
| `GET` | `/api/v1/evidence` | Filtered, tenant-scoped evidence list |
| `GET` | `/api/v1/evidence/:id` | Evidence metadata, links, and access history |
| `GET` | `/api/v1/evidence/:id/access` | Access log history (`ALLOWED`/`DENIED` attempts) |
| `GET` | `/api/v1/evidence/:id/verify` | Re-compute SHA-256 hash and detect tampering |
| `GET` | `/api/v1/evidence/:id/download` | Authorized binary download with security headers |
| `PATCH` | `/api/v1/evidence/:id` | Update legal hold / judicial case associations |
| `DELETE` | `/api/v1/evidence/:id` | Void active evidence with reason (blocked under active legal hold) |
