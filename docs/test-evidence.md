# NGELP Test Evidence

Record of tests actually executed for this delivery, with their real results. Nothing in this file
is asserted without having been run.

---

## 1. Backend automated tests

```bash
cd backend && mvn -B test
```

**Result: `Tests run: 41, Failures: 0, Errors: 0, Skipped: 0` — BUILD SUCCESS**

Tests run against a **real PostgreSQL 16 container** (Testcontainers), so Flyway migrations, database
constraints and triggers are genuinely exercised rather than simulated.

| Test class | Tests | What it proves |
|---|---|---|
| `modules.applications.ApplicationServiceTest` | 13 | Draft creation and submission separate issuer acknowledgement from approval; versioned validation rejects invalid dates; configurable duplicate prevention; unactivated issuer rejected; self-routing rejected; only the responsible issuer may review; cross-tenant application read denied; invalid transitions rejected; submitted applications are locked; information-request round trip; idempotent replay; conflicting idempotency payload rejected; missing `Idempotency-Key` rejected |
| `modules.registry.GuaranteeRegistryServiceTest` | 11 | Issuance creates a unique `NGE-GT-…` reference and first immutable version; a different institution cannot confirm issuance; issuance before approval is rejected; cross-tenant guarantee read denied; issuer, applicant and beneficiary can each read; amendment creates a superseding version and preserves the signed original; an amendment may not increase the amount; an applicant cannot amend; extension requires a later date; release requires beneficiary request then issuer confirmation; duplicate issuer reference rejected |
| `modules.approvals.ApprovalServiceTest` | 5 | Self-approval denied; cross-stage separation enforced; a foreign institution cannot decide; a decided task is final and its history preserved; a caller without `approval:decide` is denied |
| `modules.audit.AuditTrailTest` | 5 | Hash chain intact; state changes record actor, institution, outcome, rule version and correlation id; **audit rows cannot be updated or deleted even with direct SQL**; chain verification; denied access recorded |
| `modules.verification.PublicVerificationServiceTest` | 5 | Registered guarantee verifies with the approved disclosure set; amount withheld when not configured public; unknown reference returns a safe not-found; both registry reference and verification code resolve; verification is audited |
| `common.security.ActorContextProbeTest` | 2 | Token claims resolve into the production authorization context; permissions and institution binding survive the token round trip |

### Notable negative tests (security-critical)

| Requirement | Test | Observed outcome |
|---|---|---|
| AC02 tenant isolation | `crossTenantGuaranteeReadIsDenied` | `CROSS_TENANT_ACCESS_DENIED` |
| AC02 tenant isolation | `crossTenantApplicationReadIsDenied` | `CROSS_TENANT_ACCESS_DENIED` |
| AC04 separation of duties | `selfApprovalIsDenied` | `SEPARATION_OF_DUTIES_VIOLATION` |
| AC04 separation of duties | `stageSeparationIsEnforced` | `SEPARATION_OF_DUTIES_VIOLATION` |
| AC05 issuer authority | `otherIssuerCannotConfirmIssuance` | `ISSUER_AUTHORITY_REQUIRED` |
| AC05 issuer authority | `foreignInstitutionCannotDecide` | `ISSUER_AUTHORITY_REQUIRED` |
| AC07 audit integrity | `auditRowsAreImmutableAtDatabaseLevel` | `UPDATE` and `DELETE` rejected by trigger |
| AC08 document integrity | checksum re-verification in `DocumentService.download` | implemented; no automated test yet |
| AC10 idempotency | `idempotentSubmissionReplays`, `idempotencyConflictIsRejected`, `missingIdempotencyKeyIsRejected` | replay / `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD` / `IDEMPOTENCY_KEY_REQUIRED` |

---

## 2. End-to-end smoke test against a live stack

```bash
# Terminal 1
docker run -d --name ngep-smoke-pg -e POSTGRES_DB=ngelp -e POSTGRES_USER=ngelp \
  -e POSTGRES_PASSWORD=ngelptest -p 55439:5432 postgres:16-alpine

# Terminal 2
cd backend && mvn -B package -DskipTests
NGELP_DEV_TOKEN_SECRET=… NGELP_DB_URL=jdbc:postgresql://localhost:55439/ngelp \
  NGELP_DB_USERNAME=ngelp NGELP_DB_PASSWORD=ngelptest NGELP_PORT=18080 \
  java -jar target/ngelp-backend.jar --spring.profiles.active=dev

# Terminal 3
cd backend && ./scripts/smoke-test.sh http://localhost:18080
```

**Result: `29 passed, 0 failed`**

| # | Check | Result |
|---|---|---|
| 1 | Backend health | `UP` |
| 2–6 | Development tokens minted for all five seeded identities | PASS |
| 7 | Unauthenticated guarantee list rejected | `401` |
| 8 | Product catalogue returns the twelve SRS categories | PASS |
| 9 | Application draft created | PASS |
| 10 | Application submitted | `SUBMITTED` |
| 11 | Applicant cannot start issuer review | `403` |
| 12 | Signatory cannot perform issuer review (role separation) | `403` |
| 13 | Maker starts review | PASS |
| 14 | Checker recommends | `RECOMMENDED` |
| 15 | Approver approves | `APPROVED` |
| 16 | Issuance registers a guarantee | `NGE-GT-2026-000004` |
| 17 | Second issuance for the same application rejected | `409` |
| 18 | Public verification by registry reference | `found: true` |
| 19 | Public status | `Valid` |
| 20–21 | Issuer and beneficiary disclosed | PASS |
| 22 | Unknown reference returns safe not-found | `found: false` |
| 23 | Application timeline recorded | 5 events |
| 24 | Audit hash chain intact | `intact: true` |
| 25 | Audit events recorded | 36 |
| 26 | Issuer dashboard returned | PASS |
| 27 | Applicant denied institution reporting | `403` |
| 28 | Unrelated guarantee identifier not disclosed | `404` |
| 29 | OpenAPI contract published | 55 paths |

---

## 3. Frontend verification

```bash
npm run typecheck      # tsc --noEmit
npm run build         # production build
```

**Result: typecheck clean (0 errors); production build succeeded, 17 routes.**

| Check | Result |
|---|---|
| TypeScript strict type-check | 0 errors |
| Next.js production build | Compiled successfully, 17 routes generated |
| Removed source of fake success | `common/claims-page`, `common/disputes-page` and `common/lifecycle-requests` toasts that created nothing remain fixture-only screens; no new fake-success path was introduced |

---

## 4. Not executed (must not be claimed)

| Test type | Plan reference | Status |
|---|---|---|
| Security assessment / penetration test | AC14, WP-046 | **Not performed** |
| SAST / DAST / dependency / container image scanning | SRS 9.11, WP-046 | **Not performed** |
| Load, latency and resilience testing | WP-047, SRS 8.1 | **Not performed** — no agreed workload profile |
| Backup restore drill | WP-048, AC15 | **Not performed** — procedure documented in `docs/operations.md` §4.3 |
| UAT with business users | WP-049, AC16 | **Not performed** |
| Bank sandbox contract tests | AC11, R01 | **Blocked** — no sandbox, contract or credentials |
| eGP sandbox contract tests | AC12, R02 | **Blocked** — no API specification or access |
| Keycloak MFA verification | AC03 | **Not performed** — realm defines roles; conditional-auth policy unconfigured |
| Frontend component/unit test suite | — | **Not present** — the repository has no frontend test runner; only typecheck and build were run |
| Document upload integration test | AC08 | **Not present** — the service is implemented, the controller is not exposed |