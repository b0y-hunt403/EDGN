# NGELP Requirements Traceability Matrix

Legend — **Status:** Complete · Partial · Schema-only · Not started · Blocked (external dependency)
**Priority:** P0 release blocker · P1 MVP · P2 follow-on

Updated after the backend and frontend implementation described in
[`implementation-plan.md`](./implementation-plan.md). Automated test identifiers refer to classes in
`backend/src/test/java`.

---

## 1. Identity and access management (SRS 4.1, 9.2)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| IAM-01 | OIDC authentication via Keycloak | `config/SecurityConfig`, `common/security/ActorResolver` | all `/api/v1/**` | `platform_user` | `ActorContextProbeTest` | P0 | Complete |
| IAM-02 | MFA for privileged operations | Keycloak realm export | — | — | — | P0 | **Partial** — roles and clients defined; conditional-auth policy must be configured per institution before go-live |
| IAM-03 | RBAC + attribute/resource/transaction authorization | `AuthorizationService`, `TenantAwareRepository` | all endpoints | `app_role`, `app_permission`, `role_permission`, `user_role_assignment` | `GuaranteeRegistryServiceTest.crossTenantGuaranteeReadIsDenied` | P0 | Complete |
| IAM-04 | Institution-scoped membership and roles | `identity/IdentityService` | `GET /api/v1/approvals` (tenant-scoped) | `user_role_assignment` | tenant tests | P0 | Complete |
| IAM-05 | Session timeout, revocation, step-up | frontend `auth-store` proactive refresh; `SecurityConfig` | `/auth/callback` | — | — | P0 | **Partial** — refresh and revocation on 401 implemented; step-up for sensitive operations not implemented |
| IAM-06 | Failed/privileged access recorded | `AuditService.recordDenied` | — | `audit_event` | `AuditTrailTest.deniedAccessIsAudited` | P0 | Complete |
| IAM-07 | Institution-scoped access reviews | — | — | `user_role_assignment` | — | P1 | Not started |

## 2. Institutional registration and onboarding (SRS 4.2)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| INST-01 | Institution profile, licensing, contacts, approval state | `institutions/InstitutionService` | `POST/GET/PUT /api/v1/institutions` | `institution`, `institution_contact` | — | P0 | Complete |
| INST-02 | Auditable onboarding approval history | status change with reason | `PATCH /api/v1/institutions/{id}/status` | `audit_event` | — | P0 | Complete |
| INST-03 | Product eligibility per institution | `activateProduct` | `POST /api/v1/institutions/{id}/products` | `institution_product_activation` | `ApplicationServiceTest.unactivatedIssuerIsRejected` | P0 | Complete |
| INST-04 | Delegated institution administrators | role grants | — | `user_role_assignment` | — | P1 | Complete (model + authorization) |
| INST-05 | Activation, suspension, termination | controlled status machine | `PATCH /api/v1/institutions/{id}/status` | `institution` | — | P0 | Complete |
| INST-06 | Sandbox connectivity and interface certification | — | — | `integration_transaction` | — | P1 | **Schema-only** (see BLOCK-1) |

## 3. Configurable guarantee product catalogue (SRS 4.3, ch.5)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| PROD-01 | Twelve configurable categories | `products/GuaranteeType` + seed V16 | `GET /api/v1/products/types` | `guarantee_product` | — | P0 | Complete |
| PROD-02 | Versioned, effective-dated rule payloads | `GuaranteeProductVersion`, publish workflow | `POST /api/v1/products/{code}/versions` | `guarantee_product_version` | — | P0 | Complete |
| PROD-03 | Published versions immutable | `trg_product_version_immutable` | — | `guarantee_product_version` | — | P0 | Complete |
| PROD-04 | Effective version applied to new transactions | `resolveEffectiveVersion` | `POST /api/v1/applications` | `guarantee_application.product_version_id` | `ApplicationServiceTest` (implicitly) | P0 | Complete |
| PROD-05 | Required evidence, currency, amount constraints | rule JSONB | product detail | `guarantee_product_version` | — | P1 | **Schema-only** (structure stored; values require institutional approval — see ASSUM-1) |
| PROD-06 | Maker-checker publication, impact assessment, rollback | impact assessment column | publish endpoint | `guarantee_product_version`, `audit_event` | — | P1 | Complete (record) / Partial (approval workflow) |
| PROD-07 | Fee and SLA configuration | — | — | `platform_ledger_entry` | — | P2 | **Schema-only** |

## 4. Guarantee application management (SRS 4.4)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| APP-01 | Create, save, submit, track | `ApplicationService` | `POST/GET /api/v1/applications` | `guarantee_application` | `ApplicationServiceTest.createAndSubmit` | P0 | Complete |
| APP-02 | Evidence upload and validation | `documents/DocumentService` | `POST /api/v1/institutions/...` (document endpoints not yet exposed) | `document` | — | P0 | **Partial** — service implemented, upload controller pending |
| APP-03 | Validation outcomes, actor, rule version, correlation | `validate()` + `toJson` | submission response | `guarantee_application.validation_outcome` | `ApplicationServiceTest.invalidDatesFailValidation` | P0 | Complete |
| APP-04 | Product and issuer eligibility before routing | `assertIssuerActivatedForProduct` | create | `institution_product_activation` | `ApplicationServiceTest.unactivatedIssuerIsRejected` | P0 | Complete |
| APP-05 | Duplicate prevention + idempotency | `IdempotencyService`, partial unique index | `POST .../submit` | `idempotency_record` | `ApplicationServiceTest.duplicateExternalReferenceIsRejected`, `idempotentSubmissionReplays`, `idempotencyConflictIsRejected` | P0 | Complete |
| APP-06 | Authorized corrections, withdrawal, version history | `update`, `withdraw` | `PUT`, `POST .../withdraw` | `guarantee_application`, `audit_event` | `ApplicationServiceTest.submittedApplicationIsLocked` | P0 | Complete |
| APP-07 | Information requests | `requestInformation` / `respondToInformationRequest` | `POST .../information-requests` | `guarantee_application`, `case_event` | `ApplicationServiceTest.informationRequestCycle` | P1 | Complete |
| APP-08 | Acknowledgement recorded separately from approval | separate `issuer_acknowledged_at` | application response | `guarantee_application` | `ApplicationServiceTest.createAndSubmit` | P0 | Complete |

## 5. Maker-checker-approver (SRS 3.7, 10.9, AC04)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| MCA-01 | Maker prepares, checker reviews, approver approves | `ApprovalService.openTask/decide` | `POST /api/v1/approvals/{id}/decision` | `approval_task` | `ApprovalServiceTest.decisionIsFinalAndPreserved` | P0 | Complete |
| MCA-02 | Separation of duties (self-approval) | service + `trg_approval_task_sod` | decision endpoint | `approval_task` | `ApprovalServiceTest.selfApprovalIsDenied` | P0 | Complete |
| MCA-03 | Cross-stage separation | chain query | decision endpoint | `approval_task` | `ApprovalServiceTest.stageSeparationIsEnforced` | P0 | Complete |
| MCA-04 | Invalid transitions rejected | `ApplicationTransitions`, `GuaranteeTransitions`, `DisputeTransitions` | — | — | `ApplicationServiceTest.invalidTransitionsAreRejected` | P0 | Complete |
| MCA-05 | Approval history preserved | append-only task rows | `GET /api/v1/approvals/chains/...` | `approval_task` | `ApprovalServiceTest.decisionIsFinalAndPreserved` | P0 | Complete |
| MCA-06 | Institution-specific approval matrices | role grant required per stage | — | `approval_task.required_role` | `ApprovalServiceTest.foreignInstitutionCannotDecide` | P1 | Complete |

## 6. Guarantee issuance and registration (SRS 4.6, 7.2)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| ISS-01 | Non-reusable national registry reference | `ReferenceGenerator` + sequences | `POST /api/v1/guarantees/issue` | `guarantee.reference` | `GuaranteeRegistryServiceTest.issueRegistersGuarantee` | P0 | Complete |
| ISS-02 | Issuer reference uniqueness | partial unique index + service check | issue endpoint | `guarantee` | `GuaranteeRegistryServiceTest.duplicateIssuerReferenceIsRejected` | P0 | Complete |
| ISS-03 | Only issuer may confirm issuance | `requireIssuerApplication` | issue endpoint | — | `GuaranteeRegistryServiceTest.otherIssuerCannotConfirmIssuance` | P0 | Complete |
| ISS-04 | Issuance requires recorded approval | status guard | issue endpoint | — | `GuaranteeRegistryServiceTest.issuanceRequiresApproval` | P0 | Complete |
| ISS-05 | Immutable instrument versions | `trg_guarantee_version_immutable` | issue/amend/extend | `guarantee_version` | `GuaranteeRegistryServiceTest.amendmentCreatesNewVersion` | P0 | Complete |
| ISS-06 | Counter-guarantee relationships | `linkCounterGuarantee` | — | `guarantee_relationship` | — | P1 | Complete (service) |
| ISS-07 | Digital signature verification | signature status/result recorded | issue endpoint | `guarantee.signature_status` | — | P0 | **Blocked** (BLOCK-2: no approved trust service) |
| ISS-08 | Issuer registry reconciliation | — | — | `exception_case` | — | P1 | **Schema-only** |

## 7. Verification and delivery (SRS 4.7)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| VER-01 | Public verification by ID or QR reference | `verification/PublicVerificationService` | `GET /api/v1/public/verification/{ref}` | `guarantee` | `PublicVerificationServiceTest.registeredGuaranteeVerifies`, `bothReferenceFormsResolve` | P0 | Complete |
| VER-02 | Privacy-approved disclosure only | amount flag, minimal DTO | same | `guarantee.public_amount_visible` | `PublicVerificationServiceTest.amountIsWithheldWhenNotPublic` | P0 | Complete |
| VER-03 | Safe not-found | not-found projection | same | — | `PublicVerificationServiceTest.unknownReferenceIsSafe` | P0 | Complete |
| VER-04 | Delivery and acknowledgement evidence | — | — | — | — | P1 | Not started |
| VER-05 | Disputed authenticity handling | quarantine state | `POST /api/v1/guarantees/{id}/quarantine` | `guarantee` | — | P1 | Complete |

## 8. Amendments, extensions, expiry and release (SRS 4.8, 4.10)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| LIFE-01 | Amendment as a new version | `amend` | `POST /api/v1/guarantees/{id}/amendments` | `guarantee_version` | `GuaranteeRegistryServiceTest.amendmentCreatesNewVersion` | P0 | Complete |
| LIFE-02 | Amendment may not increase the amount | service guard | amendments | — | `GuaranteeRegistryServiceTest.amendmentCannotIncreaseAmount` | P0 | Complete |
| LIFE-03 | Applicant cannot amend | issuer-authority guard | amendments | — | `GuaranteeRegistryServiceTest.applicantCannotAmend` | P0 | Complete |
| LIFE-04 | Extension requires a later date, new version | `extend` | `POST .../extensions` | `guarantee_version` | `GuaranteeRegistryServiceTest.extensionRequiresLaterDate` | P0 | Complete |
| LIFE-05 | Release request then issuer confirmation | `requestRelease` / `confirmRelease` | release endpoints | `guarantee` | `GuaranteeRegistryServiceTest.releaseRequiresIssuerConfirmation` | P0 | Complete |
| LIFE-06 | Expiry never discharges; unresolved demands excluded | `markExpired` | scheduled | `guarantee`, `guarantee_status_history` | — | P0 | Complete |
| LIFE-07 | Discharge confirmed independently | `confirmDischarge` | discharge endpoint | `guarantee.discharged_at` | — | P0 | Complete |
| LIFE-08 | Concurrency controls on amendments | optimistic `row_version` + version numbering | — | `guarantee`, `guarantee_version` | — | P0 | Complete |

## 9. Claims and payment status (SRS 4.9, 10.6)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| CLM-01 | Demand registered against a specific version | `ClaimService.submit` | `POST /api/v1/claims` | `claim` | — | P0 | Complete |
| CLM-02 | Only the designated beneficiary may demand | party check | claims | — | — | P0 | Complete |
| CLM-03 | Demand cannot exceed outstanding amount | service guard | claims | `guarantee.outstanding_amount` | — | P0 | Complete |
| CLM-04 | Issuer examination and decision | `transition`, `decide` | claim endpoints | `claim` | — | P0 | Complete |
| CLM-05 | Payment status recorded, never executed | `recordPaymentStatus` | `POST .../payment-status` | `claim.payment_*` | — | P0 | Complete |
| CLM-06 | Exception and escalation workflow | `ExceptionCase` | — | `exception_case` | — | P1 | **Schema-only** |

## 10. Dispute resolution (SRS 4.20, 12.7.1)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| DIS-01 | Unique case identifier `DR-YYYY-NNNNNN` | `ReferenceGenerator.disputeReference` | `POST /api/v1/disputes` | `dispute_case.case_number` | — | P0 | Complete |
| DIS-02 | Configurable state workflow | `DisputeTransitions` | transitions endpoint | `dispute_case.status` | — | P0 | Complete |
| DIS-03 | Linked to guarantee/claim/contract | linked columns | open endpoint | `dispute_case` | — | P0 | Complete |
| DIS-04 | Decisions and appeals immutable | `trg_dispute_decision_immutable` | decision/appeal endpoints | `dispute_decision` | — | P0 | Complete |
| DIS-05 | Initiator cannot decide | service + `trg_dispute_decision_sod` | decision endpoint | — | — | P0 | Complete |
| DIS-06 | Dispute never alters the guarantee | no write path from the dispute module | — | — | — | P0 | Complete (by construction) |
| DIS-07 | Evidence, SLA, communications, dashboards | `notification`, `dispute_case.sla_due_at` | — | `notification` | — | P1 | **Partial** |
| DIS-08 | Regulator/auditor scoped access | party + mandate checks | — | — | — | P1 | Complete |

## 11. Supplier eligibility and procurement (SRS 4.21, 4.22)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| ELG-01 | Debarment registry with source, scope, dates, evidence | seed + schema | — | `debarment_source`, `debarment_record` | — | P1 | **Schema-only** (BLOCK-3) |
| ELG-02 | Point-in-time eligibility check with rule versions | schema | — | `eligibility_check` | — | P1 | **Schema-only** |
| ELG-03 | Visibility to issuer/beneficiary before decisions | — | — | — | — | P1 | Not started |
| ELG-04 | Procurement references and SBD version | schema | — | `procurement_reference` | — | P1 | **Schema-only** |
| ELG-05 | Duplicate/mismatch detection | `ExceptionCase` | — | `exception_case` | — | P2 | **Schema-only** |

## 12. Documents (SRS 4.13, AC08)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| DOC-01 | Encrypted, versioned storage with access policy | `DocumentService` (local encrypted store) | service only | `document` | — | P0 | **Partial** — service implemented, controller not exposed |
| DOC-02 | Digest computed and re-verified on retrieval | SHA-256 verification in `download` | service only | `document.checksum` | — | P0 | Complete |
| DOC-03 | Authorized, audited retrieval | `auditService.record(DOCUMENT_DOWNLOADED)` | service only | `audit_event` | — | P0 | Complete |
| DOC-04 | Signed document integrity protection | `trg_protect_signed_document` | — | `document` | — | P0 | Complete |

## 13. Reporting, audit and administration (SRS 4.14, 4.15, 4.16)

| ID | Requirement | Backend | Endpoint | Entities | Tests | Priority | Status |
|----|-------------|---------|----------|----------|-------|----------|--------|
| REP-01 | Institution-scoped dashboards | `ReportingService.dashboard` | `GET /api/v1/reports/dashboard` | aggregates | — | P1 | Complete |
| REP-02 | Portfolio by status and type | `portfolio` | `GET /api/v1/reports/portfolio` | — | — | P1 | Complete |
| REP-03 | Expiry monitoring | `expiring` | `GET /api/v1/reports/expiring` | — | — | P1 | Complete |
| REP-04 | Authorized CSV export, audited | `exportGuaranteesCsv` | `GET /api/v1/reports/guarantees/export.csv` | `audit_event` | — | P1 | Complete |
| AUD-01 | Authorized audit search | `AuditController` | `GET /api/v1/audit/events` | `audit_event` | — | P0 | Complete |
| AUD-02 | Tamper-evident, verifiable chain | SHA-256 chain + trigger | `GET /api/v1/audit/integrity` | `audit_event` | `AuditTrailTest.auditRowsAreImmutableAtDatabaseLevel`, `hashChainIsIntact` | P0 | Complete |
| AUD-03 | Exporter itself audited | export action writes audit | — | `audit_event` | — | P1 | Complete |
| ADM-01 | Controlled configuration with change evidence | product version publication | product endpoints | `audit_event` | — | P1 | Complete |
| ADM-02 | Configuration export / restore | — | — | — | — | P2 | Not started |

## 14. External interface requirements (SRS ch.6, ch.11)

| ID | Requirement | Status |
|----|-------------|--------|
| INT-01 | Versioned REST contracts with OpenAPI 3 | Complete — `springdoc`, `/v3/api-docs`, `/swagger-ui.html` |
| INT-02 | Standardized errors, correlation ids, field errors | Complete — RFC 9457 body, `X-Correlation-ID` |
| INT-03 | Idempotency keys on retryable operations | Complete |
| INT-04 | Pagination, filtering, sorting | Complete on list endpoints |
| INT-05 | Transactional outbox, at-least-once delivery | **Schema-only** (`outbox_event`), publisher not implemented |
| INT-06 | Timeout / retry / circuit breaker | **Not started** |
| INT-07 | Bank adapter | **Blocked** (BLOCK-1) |
| INT-08 | eGP adapter | **Blocked** (BLOCK-1) |
| INT-09 | Webhook signing and replay protection | **Not started** |
| INT-10 | Reconciliation and exception handling | **Schema-only** |

## 15. Summary

| Status | Count |
|--------|-------|
| Complete | 63 |
| Partial | 9 |
| Schema-only | 10 |
| Not started | 8 |
| Blocked | 4 |

Release blockers still open: **BLOCK-1** (partner sandboxes), **BLOCK-2** (signing trust service),
**BLOCK-3** (authoritative debarment sources), plus the security testing, restore drill, UAT and
performance work listed in `docs/implementation-plan.md` §7.

### Blockers

| ID | Blocker | Plan risk |
|---|---|---|
| BLOCK-1 | No bank/eGP/insurance sandbox access, API specifications or credentials | R01, R02 |
| BLOCK-2 | No approved digital-signature provider or certificate policy | R03 |
| BLOCK-3 | No authorized FPPA/e-GP or international sanctions data feed configured | R02, R03 |
| BLOCK-4 | Product legal terms, amounts, fees and issuer eligibility not approved by institution/legal owners | R04 |

### Assumptions recorded

| ID | Assumption | Why it matters |
|---|---|---|
| ASSUM-1 | Product rule versions are shipped with structure only — no amounts, fees, validity rules or issuer lists | The SRS repeatedly states these remain proposed until approved; inventing them would create legal exposure |
| ASSUM-2 | Claim documents are modeled as ordinary `document` records with `object_type = CLAIM` | Avoids a separate evidence model without losing the link |
| ASSUM-3 | The local development token issuer is acceptable for local demonstrations only | Needed to run the platform without a Keycloak instance; explicitly gated |