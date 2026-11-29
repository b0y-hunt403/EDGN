# NGELP Data Model and ERD

All tables are created by Flyway migrations in `backend/src/main/resources/db/migration`.
Money is `NUMERIC(19,4)`; timestamps are `timestamptz` (UTC); identifiers are UUID primary keys
with human-readable non-reused public references.

---

## 1. Entity relationship overview

```
institution ──┬──< institution_contact
              ├──< institution_product_activation >── guarantee_product
              ├──< user_role_assignment >── platform_user
              ├──< platform_user (impersonation is not supported)

guarantee_product ──< guarantee_product_version
        │
        ├──< guarantee_application ──< guarantee
        │         │                        │
        │         └──< approval_task       ├──< guarantee_version      (append-only)
        │                                  ├──< guarantee_status_history (append-only)
        │                                  ├──< guarantee_relationship
        │                                  ├──< claim ──< claim_decision (embedded fields)
        │                                  └──< dispute_case ──< dispute_decision (append-only)
        │
        └──< eligibility_check

document ──(object_type/object_id polymorphic)── guarantee_application | guarantee | claim | dispute_case
debarment_source ──< debarment_record >── supplier_eligibility_profile
procurement_reference ──(reference only)── guarantee

audit_event (append-only, SHA-256 hash chain)
case_event (append-only timeline projection)
idempotency_record, outbox_event, integration_transaction, exception_case
notification, platform_ledger_entry, lifecycle_request
```

## 2. Core tables

### 2.1 `institution` — tenant root
| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | Stable internal tenant identifier |
| `code` | varchar(40) | Unique external institution code |
| `institution_type` | enum | ISSUER, APPLICANT_ORGANIZATION, BENEFICIARY, REGULATOR, PLATFORM_OPERATOR |
| `status` | enum | DRAFT → PENDING_VERIFICATION → VERIFIED → ACTIVE → SUSPENDED/TERMINATED |
| `licence_reference`, `licence_valid_until` | | Evidence of issuance authority |
| `data_sharing_scope` | varchar(1000) | Permitted cross-institution disclosure scope |

### 2.2 `guarantee_application` — party record
`institution_id` = the submitting **applicant organization**. `issuer_institution_id` and
`beneficiary_institution_id` are the counterparties. Exactly these three institutions may read the
record (plus authorized platform/oversight identities).

| Constraint | Purpose |
|---|---|
| `ck_application_amount_positive` | Monetary sanity |
| `ck_application_currency` | ISO 4217 alpha-3 |
| `ck_application_dates` | Expiry after effective date, relaxed while the record is a draft |
| `ck_application_status` | Controlled status vocabulary |
| `ux_application_issuer_external_reference` (partial index) | Configurable duplicate prevention from submission onwards |

### 2.3 `approval_task` — maker-checker-approver
One row per decision step. `object_type` + `object_id` links the task to the application, guarantee,
claim or dispute it governs, so a single workflow implementation serves every controlled action.

Database-level controls:
* `trg_approval_task_sod` — rejects any UPDATE that sets `decided_by_user_id` on a task that is
  already decided, and rejects a decision by the preparer.
* Application-level controls add: correct institution authority, stage role, and "a user who decided
  an earlier stage may not decide a later stage of the same chain".

### 2.4 `guarantee` — structured digital guarantee record (SRS 7.1.1)
Tenant ownership is the **issuing institution**. Applicant and beneficiary institutions are recorded
separately.

| Column group | Columns |
|---|---|
| Identity | `reference` (unique, never reused), `verification_code` (unique, opaque), `issuer_guarantee_number` |
| Parties | `institution_id` (issuer), `applicant_institution_id`, `beneficiary_institution_id` |
| Product & rule | `product_id`, `product_version_id`, `product_version_label` — the version in force at issuance |
| Money | `amount`, `outstanding_amount`, `claimed_amount`, `settled_amount`, `currency` |
| Dates | `issue_date`, `effective_date`, `expiry_date`, `previous_expiry_date` |
| State | `registry_state`, `status` |
| Integrity | `signed_document_id`, `signed_document_checksum`, `signature_status`, `signature_verified_at` |
| Discharge | `released_at`, `release_reference`, `discharged_at`, `discharge_reference`, `closed_at` |

Expiry, demand status, release evidence and legally confirmed discharge are **separate columns** so
calendar expiry never implies discharge.

### 2.5 `guarantee_version` — immutable instrument versions
Append-only (`trg_guarantee_version_immutable` rejects UPDATE and DELETE). Each amendment or
extension creates a new row with `supersedes_version_number`. The authoritative current version is
`guarantee.current_version`; the historical rows are never rewritten.

### 2.6 `guarantee_status_history` / `dispute_decision` / `audit_event` / `case_event`
All append-only. `audit_event` additionally carries `sequence_no`, `previous_hash` and `entry_hash`
forming a SHA-256 chain; `GET /api/v1/audit/integrity` reports the first broken link.

### 2.7 `claim`
Tenant ownership is the **beneficiary institution** presenting the demand; `issuer_institution_id`
is the responsible issuer. Only the issuer may examine and decide. Payment reference, payment status
and settled amount are recorded from issuer reports — NGELP never executes payment.

### 2.8 `dispute_case`
Tenant ownership is the case-owning institution; `counterparty_institution_id` is the other party.
The linked guarantee, claim, contract and procurement references are recorded **for traceability
only** — a dispute never mutates them. `trg_dispute_decision_sod` rejects a decision recorded by
the party who opened the case.

## 3. Referential integrity rules

* Every tenant-owned table carries `institution_id NOT NULL REFERENCES institution(id)`.
* `guarantee.institution_id` is the issuer, so a guarantee can never be attributed to a party that
  did not issue it.
* `claim.institution_id` is the beneficiary; `claim.issuer_institution_id` is the issuer. A foreign
  key between them is not declared because either side may belong to an institution of a different
  type; the service layer enforces the pairing.
* `guarantee_relationship` has `CHECK (guarantee_id <> related_guarantee_id)`.
* `guarantee_version` has `UNIQUE (guarantee_id, version_number)`.

## 4. Data classification (SRS 7.5)

| Class | Examples | Handling |
|---|---|---|
| Public metadata | Registry reference, status, issuer name, type, dates, verification code | Disclosed through the public verification endpoint |
| Institutional confidential | Amounts, contract references, party contact data, workflow notes | Institution-scoped; amount hidden on public verification when `public_amount_visible = false` |
| Personal data | Names, e-mail, phone of institutional contacts | Minimized in projections; masked in operational logs |
| Restricted oversight | Audit exports, regulator extracts | Explicit `audit:export` / `report:export` permission; every export is itself audited |

## 5. Retention, holds and deletion

`document.legal_hold` and `document.retention_until` block lifecycle deletion. Append-only tables
have no delete path at all. Deletion of business records uses soft lifecycle closure
(`CLOSED`/`TERMINATED`), never physical removal.

## 6. Migrations

| Version | Content |
|---|---|
| V1 | Sequences and the `ngep_touch_audit()` trigger function |
| V2 | `institution`, `institution_contact`, `institution_product_activation` |
| V3 | `app_permission`, `app_role`, `role_permission`, `platform_user`, `user_role_assignment` |
| V4 | `guarantee_product`, `guarantee_product_version` (+ published-version immutability trigger) |
| V5 | `guarantee_application` (+ duplicate-prevention partial unique index) |
| V6 | `approval_task` (+ separation-of-duties trigger) |
| V7 | `guarantee`, `guarantee_version`, `guarantee_relationship`, `guarantee_status_history` |
| V8 | `document` (+ signed-document integrity trigger) |
| V9 | `claim` |
| V10 | `dispute_case`, `dispute_decision` (+ dispute SoD trigger) |
| V11 | `audit_event` (append-only + hash chain), `case_event` |
| V12 | `idempotency_record`, `outbox_event`, `integration_transaction`, `exception_case` |
| V13 | `debarment_source`, `supplier_eligibility_profile`, `debarment_record`, `eligibility_check`, `procurement_reference` |
| V14 | `lifecycle_request`, `notification`, `platform_ledger_entry` |
| V15 | Permission and role reference data with role→permission grants |
| V16 | The 12 guarantee product categories and their structural rule versions |

Development seed data lives in `db/seed` and is loaded **only** by the `dev` profile.