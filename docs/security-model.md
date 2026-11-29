# NGELP Security and Authorization Model

Implements SRS chapter 9 and the technology review section 4. This document states what is
implemented, what is enforced where, and what remains outstanding.

---

## 1. Trust boundaries

```
Browser (Next.js portals)
      │  OIDC access token (Keycloak)
      ▼
Nginx / Spring Cloud Gateway  ── correlation id, TLS termination, rate limiting
      ▼
Spring Boot API (modular monolith)
      │  institution binding + object-level authorization in the service layer
      ▼
PostgreSQL (tenant columns, constraints, triggers)
      ▼
Encrypted document storage (SRS 4.13)
```

Trust rules:
* The **only** trusted source of identity and institution scope is the validated access token.
* A client-supplied institution identifier is never treated as proof of authorization. It is used at
  most to *select* a record; the record's own stored `institution_id` then decides access.
* Platform operator/auditor/regulator roles grant cross-tenant **read and support**. They never
  confer issuer underwriting, issuance, claim or settlement authority.

## 2. Authentication (SRS 9.2)

* Spring Security resource server validating **OIDC access tokens**.
* Production validation uses the Keycloak JWKS (`spring.security.oauth2.resourceserver.jwt.jwk-set-uri`)
  or issuer discovery.
* **No passwords are stored anywhere in NGELP.** The former mock username/password flow has been
  removed from the frontend.
* A local development token issuer exists **only** under the `dev` profile, gated by
  `ngelp.security.dev-token-enabled=true` and a ≥32-character secret. Startup fails without the
  secret. It mints a token for a *seeded local identity*, never for an arbitrary caller.
* Session handling: stateless access tokens with a refresh token, proactive refresh before expiry,
  immediate local session clear on any 401.

## 3. Authorization model (SRS 4.1, 9.2)

Four layers, all server-side:

1. **Permission** — `module:action` strings such as `guarantee:issue`, `approval:decide`. Granted to
   roles in `role_permission` (seeded, migration V15).
2. **Role** — platform and institution roles. Issuer roles are deliberately disjoint:
   `ISSUER_MAKER`, `ISSUER_CHECKER`, `ISSUER_APPROVER`, `ISSUER_SIGNATORY`.
3. **Institution binding** — the `institution_id` claim. `TenantEntity` stamps it on persist and the
   column is `updatable = false`, so a record can never be moved between tenants.
4. **Object / party authorization** — the decisive layer for transaction data. `assertPartyAccess`
   grants access only to the issuer, applicant or beneficiary institutions of the specific record,
   plus identities with an explicit oversight mandate. Implemented in
   `ApplicationService`, `GuaranteeRegistryService`, `ClaimService`, `DisputeService`.

Public verification is deliberately the only unauthenticated business surface, and returns a
privacy-minimised projection.

## 4. Separation of duties (SRS 3.7, 10.9, AC04)

| Control | Layer |
|---|---|
| Preparer may not decide their own action | `ApprovalService.enforceSeparationOfDuties` **and** `trg_approval_task_sod` database trigger |
| A user who decided an earlier stage may not decide a later stage of the same chain | `ApprovalService` (queries the whole chain) |
| Terminal tasks cannot be decided again | Service state check **and** database trigger |
| Dispute initiator may not decide their own case | `DisputeService` **and** `trg_dispute_decision_sod` |
| Issuer decisions only by the responsible issuer | `assertIssuerAuthority` in application, registry and claim services |

Automated tests cover all five (see `backend/src/test/java/.../ApprovalServiceTest.java`).

## 5. Audit trail (SRS 9.6, AC07)

* Every state-changing operation records actor identity, actor roles, institution, action, object
  type/id/reference, outcome, rule version, correlation id, source IP and user agent.
* Writes use `REQUIRES_NEW` so evidence survives the rollback of the business transaction.
* Rows are chained with SHA-256 (`previous_hash` → `entry_hash`); `GET /api/v1/audit/integrity`
  reports the first broken link.
* `trg_audit_event_immutable` **rejects `UPDATE` and `DELETE` at the database level**, so a privileged
  operator with direct SQL access still cannot rewrite history. Verified by an automated test that
  attempts both operations with `JdbcTemplate`.

## 6. Data protection

| Concern | Control |
|---|---|
| Transport | TLS terminated at the gateway; `sslRequired: external` in the realm export |
| At rest | PostgreSQL volume encryption and encrypted document storage are deployment responsibilities; `docs/operations.md` lists the required settings |
| Documents | Quarantine on upload, type/size validation, SHA-256 digest, digest re-verified on every retrieval, authorized + audited download |
| Signed instruments | `trg_protect_signed_document` rejects content changes to a validated document |
| Public disclosure | `public_amount_visible` flag; the public projection never returns confidential fields |
| Secrets | No secret has a default value; `.env.example` contains placeholders only |
| Logging | Correlation id in the MDC; no token, password or payload logging; correlation id is what a user quotes in support |

## 7. Cross-tenant isolation (SRS 9.3, AC02)

Enforcement points:
1. `TenantAwareRepository.findAllByTenant / findOneByTenant` — reads state the institution scope.
2. Explicit party predicates in every query service (`ApplicationQueryService`,
   `GuaranteeQueryService`, `ReportingService`).
3. `AuthorizationService.assertInstitutionAccess` on every object load.
4. Database `NOT NULL` tenant columns and composite indexes.
5. Platform mandates are an explicit, enumerated exception — never a fallback.

Negative tests: reading another institution's application, guarantee and dispute are all rejected
with `CROSS_TENANT_ACCESS_DENIED`; the issuer-authority denial is tested separately.

## 8. Idempotency and duplicate prevention (SRS 11.6, AC10)

* `Idempotency-Key` is required on every retryable mutating endpoint.
* Scope is `(institution_id, operation, key)` with a stored payload digest:
  * exact duplicate → stored result replayed, no second business action;
  * different payload → `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`;
  * concurrent duplicate → `CONCURRENT_MODIFICATION` (client retries).
* Independent business uniqueness: issuer guarantee reference, registry reference, verification code,
  application external reference.

## 9. Outstanding security work

| Item | Status |
|---|---|
| Keycloak MFA enforcement for privileged roles (AC03) | Realm export defines the roles; the OTP/conditional-authentication policy must be configured and tested per institution before go-live |
| SAST / DAST / dependency and image scanning | **Not performed** |
| Penetration test including tenant-escape attempts (AC02, AC14) | **Not performed** |
| Vault-backed secret management | Design recorded; integration not implemented |
| Rate limiting per institution (SRS 6.8) | Gateway policy required; not configured in the local stack |
| Document malware scanning | Upload validation implemented; AV integration pending |
| Certificate/mTLS for institutional adapters (SRS 6.7) | Interface designed; no adapter exists to certify |