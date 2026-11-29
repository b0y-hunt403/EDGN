# NGELP API Reference

Base URL (local): `http://localhost:8080` · OpenAPI JSON: `/v3/api-docs` · Swagger UI: `/swagger-ui.html`

All endpoints are under `/api/v1`. Authentication is a Keycloak OIDC bearer token except for the
public verification surface.

## Conventions

| Concern | Rule |
|---|---|
| Versioning | Path prefix `/api/v1`. Breaking changes require a new prefix with a documented deprecation window. |
| Correlation | Send `X-Correlation-ID`; it is echoed on every response and recorded in the audit trail. |
| Idempotency | `Idempotency-Key` is **required** on retryable mutating endpoints. Scope: institution + operation + key. |
| Money | Decimal strings with ISO 4217 currency (`"1500000.0000"`, `"ETB"`). Never binary floating point. |
| Time | ISO-8601 UTC; dates are `yyyy-MM-dd`. |
| Pagination | `page` (0-based), `size` (max 200). Response: `{content, page, size, totalElements, totalPages, first, last}`. |
| Errors | RFC 9457 body with a stable `code`, safe `detail`, `correlationId` and optional `fieldErrors`. |

## Error codes

`VALIDATION_FAILED`, `MALFORMED_REQUEST`, `IDEMPOTENCY_KEY_REQUIRED`,
`IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD`, `UNAUTHENTICATED`, `INVALID_TOKEN`, `FORBIDDEN`,
`CROSS_TENANT_ACCESS_DENIED`, `OBJECT_ACCESS_DENIED`, `SEPARATION_OF_DUTIES_VIOLATION`,
`STEP_UP_AUTHENTICATION_REQUIRED`, `NOT_FOUND`, `GUARANTEE_NOT_FOUND`, `INVALID_STATE_TRANSITION`,
`DUPLICATE_REFERENCE`, `ISSUER_AUTHORITY_REQUIRED`, `CONCURRENT_MODIFICATION`,
`INTEGRATION_OUTCOME_UNKNOWN`, `INTEGRATION_UNAVAILABLE`, `RATE_LIMITED`, `SERVICE_UNAVAILABLE`,
`INTERNAL_ERROR`.

---

## Public (no authentication)

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/public/verification/{reference}` | Privacy-safe verification by registry reference or verification code |

---

## Institutions

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/institutions` | `institution:read` | Institution-scoped unless the caller holds an oversight mandate |
| GET | `/api/v1/institutions/{id}` | `institution:read` | |
| POST | `/api/v1/institutions` | — | Registration; creates a `PENDING_VERIFICATION` institution, never active |
| PUT | `/api/v1/institutions/{id}` | `institution:manage` | |
| PATCH | `/api/v1/institutions/{id}/status` | `institution:activate` | DRAFT→PENDING→VERIFIED→ACTIVE→SUSPENDED/TERMINATED |
| GET | `/api/v1/institutions/{id}/contacts` | `institution:read` | |
| POST | `/api/v1/institutions/{id}/contacts` | `institution:manage` | |
| GET | `/api/v1/institutions/{id}/products` | `institution:read` | |
| POST | `/api/v1/institutions/{id}/products` | `institution:manage` | Activate/withdraw a product; requires an explicit decision reason |

## Products

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/products` | `product:read` | |
| GET | `/api/v1/products/types` | `product:read` | The twelve SRS categories |
| GET | `/api/v1/products/{code}` | `product:read` | Product plus version history |
| POST | `/api/v1/products/{code}/versions` | `product:manage` | Publish a new effective-dated rule version; overlaps are retired automatically |

## Applications

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/applications` | `application:read` | `status`, `reference`, `search`, `role`, `page`, `size` |
| GET | `/api/v1/applications/{id}` | `application:read` | Applicant, issuer or beneficiary only |
| POST | `/api/v1/applications` | `application:create` | **Idempotency-Key required** |
| PUT | `/api/v1/applications/{id}` | `application:create` | Draft or returned only |
| POST | `/api/v1/applications/{id}/submit` | `application:submit` | **Idempotency-Key required.** Runs versioned validation |
| POST | `/api/v1/applications/{id}/withdraw` | `application:submit` | |
| POST | `/api/v1/applications/{id}/review/start` | `application:review` | Responsible issuer only; opens the maker stage |
| POST | `/api/v1/applications/{id}/review/transition` | `approval:decide` | Responsible issuer only |
| POST | `/api/v1/applications/{id}/review/stage` | `application:review` | Opens CHECKER/APPROVER stage |
| POST | `/api/v1/applications/{id}/information-requests` | `application:review` | |
| POST | `/api/v1/applications/{id}/information-responses` | `application:submit` | |
| GET | `/api/v1/applications/{id}/timeline` | `application:read` | |

## Approvals

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/approvals` | `approval:read` | Work queue; institution-scoped |
| POST | `/api/v1/approvals/{taskId}/decision` | `approval:decide` | `APPROVE`, `REJECT`, `RETURN_FOR_CORRECTION`, `WITHDRAW` |
| GET | `/api/v1/approvals/chains/{objectType}/{objectId}` | `approval:read` | Full approval history |

Self-approval returns `SEPARATION_OF_DUTIES_VIOLATION`. A decision by a user who decided an earlier
stage of the same chain returns the same code.

## Guarantees

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/api/v1/guarantees/issue` | `guarantee:issue` | Responsible issuer only; application must be `APPROVED`. **Idempotency-Key required** |
| GET | `/api/v1/guarantees` | `guarantee:read` | `status`, `guaranteeType`, `search`, `role`, `page`, `size` |
| GET | `/api/v1/guarantees/{id}` | `guarantee:read` | |
| GET | `/api/v1/guarantees/{id}/detail` | `guarantee:read` | Guarantee + versions + status history + timeline |
| GET | `/api/v1/guarantees/{id}/versions` | `guarantee:read` | |
| GET | `/api/v1/guarantees/{id}/timeline` | `guarantee:read` | |
| POST | `/api/v1/guarantees/{id}/amendments` | `guarantee:administer` | Issuer only; may not increase the amount. **Idempotency-Key required** |
| POST | `/api/v1/guarantees/{id}/extensions` | `guarantee:administer` | Issuer only; later date required. **Idempotency-Key required** |
| POST | `/api/v1/guarantees/{id}/release-requests` | `lifecycle:request` | Beneficiary request |
| POST | `/api/v1/guarantees/{id}/release-confirmations` | `guarantee:administer` | Issuer confirmation |
| POST | `/api/v1/guarantees/{id}/discharge-confirmations` | `guarantee:administer` | Legal discharge, independent of expiry |
| POST | `/api/v1/guarantees/{id}/quarantine` | `guarantee:administer` | Review flag; does not invalidate the instrument |

## Claims

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/api/v1/claims` | `claim:submit` | Beneficiary only; must not exceed the outstanding amount. **Idempotency-Key required** |
| GET | `/api/v1/claims?guaranteeId=` | `claim:read` | |
| GET | `/api/v1/claims/{id}` | `claim:read` | |
| POST | `/api/v1/claims/{id}/transitions` | `claim:decide` | Issuer only |
| POST | `/api/v1/claims/{id}/decision` | `claim:decide` | Issuer authoritative decision |
| POST | `/api/v1/claims/{id}/payment-status` | `claim:decide` | Records issuer-reported status; never executes payment |

## Disputes

| Method | Path | Permission | Notes |
|---|---|---|---|
| POST | `/api/v1/disputes` | `dispute:manage` | Linked to a guarantee. **Idempotency-Key required** |
| GET | `/api/v1/disputes?guaranteeId=` | `dispute:read` | |
| GET | `/api/v1/disputes/{id}` | `dispute:read` | Case plus immutable decision history |
| POST | `/api/v1/disputes/{id}/transitions` | `dispute:manage` | Cannot transition to a decision state |
| POST | `/api/v1/disputes/{id}/assignment` | `dispute:manage` | |
| POST | `/api/v1/disputes/{id}/decision` | `dispute:decide` | Initiator may not decide. **Idempotency-Key required** |
| POST | `/api/v1/disputes/{id}/appeals` | `dispute:decide` | Original decision is never modified |
| POST | `/api/v1/disputes/{id}/closure` | `dispute:manage` | |

## Reporting and audit

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/api/v1/reports/dashboard` | `report:read` | |
| GET | `/api/v1/reports/portfolio` | `report:read` | `from`, `to` |
| GET | `/api/v1/reports/applications` | `report:read` | |
| GET | `/api/v1/reports/claims` | `report:read` | |
| GET | `/api/v1/reports/expiring` | `report:read` | |
| GET | `/api/v1/reports/guarantees/export.csv` | `report:export` | Requires `X-Export-Reason`; the export is audited |
| GET | `/api/v1/audit/events` | `audit:read` | `action`, `objectType`, `objectId`, `correlationId`, `from`, `to` |
| GET | `/api/v1/audit/integrity` | `audit:read` | Hash-chain verification |

## Development only

| Method | Path | Notes |
|---|---|---|
| GET | `/api/v1/dev/tokens/identities` | Seeded identities (dev profile only) |
| POST | `/api/v1/dev/tokens` | Mints a short-lived signed token (dev profile only) |

These endpoints do not exist unless the `dev` profile **and**
`ngelp.security.dev-token-enabled=true` are active.

## Health and documentation

`GET /actuator/health`, `/actuator/health/liveness`, `/actuator/health/readiness`,
`/actuator/metrics`, `/v3/api-docs`, `/swagger-ui.html`.

## Worked example: application to registered guarantee

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/v1/dev/tokens \
  -H 'Content-Type: application/json' \
  -d '{"subject":"dev.issuer.signatory"}' | jq -r .accessToken)

ISSUER_ID=11111111-0000-0000-0000-000000000002
APPLICANT_ID=11111111-0000-0000-0000-000000000003

# 1. Product catalogue (any authenticated caller)
curl -s http://localhost:8080/api/v1/products -H "Authorization: Bearer $TOKEN" | jq '.[0]'

# 2. Create, then submit an application (as the applicant)
curl -s -X POST http://localhost:8080/api/v1/applications \
  -H "Authorization: Bearer $APPLICANT_TOKEN" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: demo-app-1' -d '{...}' | jq .

curl -s -X POST http://localhost:8080/api/v1/applications/$APP_ID/submit \
  -H "Authorization: Bearer $APPLICANT_TOKEN" -H 'Idempotency-Key: demo-submit-1' | jq .status

# 3. Issuer review and approval
curl -s -X POST http://localhost:8080/api/v1/applications/$APP_ID/review/start \
  -H "Authorization: Bearer $ISSUER_TOKEN" | jq .
curl -s -X POST http://localhost:8080/api/v1/applications/$APP_ID/review/transition \
  -H "Authorization: Bearer $ISSUER_TOKEN" -H 'Content-Type: application/json' \
  -d '{"targetStatus":"APPROVED","reason":"Approved within delegated authority",
       "issuerDecisionReference":"DEC-001"}' | jq .status

# 4. Issuer-confirmed issuance
curl -s -X POST http://localhost:8080/api/v1/guarantees/issue \
  -H "Authorization: Bearer $SIGNATORY_TOKEN" -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: demo-issue-1' \
  -d '{"applicationId":"'$APP_ID'","issuerGuaranteeNumber":"BG-2027-0001",
       "issuerConfirmationReference":"CONF-001","amount":"1500000.0000","currency":"ETB",
       "issueDate":"2027-01-05","effectiveDate":"2027-01-06","expiryDate":"2027-07-06",
       "signatureValidationResult":"VALIDATED"}' | jq '{reference, verificationCode, status}'

# 5. Public verification
curl -s http://localhost:8080/api/v1/public/verification/NGE-GT-2027-000001 | jq .
```

The same `Idempotency-Key` replayed returns the original result rather than creating a second
guarantee.