# NGELP Operations Guide

Local development, deployment artifacts, backup and recovery, and the runbooks referenced by
SRS 14.4 and the 45-day plan (WP-051 … WP-055).

---

## 1. Run the complete local platform

### Prerequisites
Docker with Compose v2, Java 21, Maven 3.9, Node.js 20+.

### 1.1 Backend stack (PostgreSQL + Keycloak + API + Nginx)

```bash
cd backend
cp .env.example .env          # replace every change-me value
docker compose up --build
```

Services: `nginx` (http://localhost), `backend` (http://localhost:8080),
`postgres` (localhost:5432), `keycloak` (http://localhost:8180).

### 1.2 Frontend

```bash
cd ..
cp .env.local.example .env.local   # then edit
npm install
npm run dev                        # http://localhost:3000
```

### 1.3 Backend without Docker (fast inner loop)

```bash
cd backend
export NGELP_DB_URL=jdbc:postgresql://localhost:5432/ngelp
export NGELP_DB_USERNAME=ngelp
export NGELP_DB_PASSWORD=...
export NGELP_DEV_TOKEN_SECRET=$(head -c 48 /dev/urandom | base64)
mvn spring-boot:run -Dspring-boot.run.profiles=dev
```

---

## 2. Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `NGELP_DB_URL` | `jdbc:postgresql://localhost:5432/ngelp` | JDBC URL |
| `NGELP_DB_USERNAME` / `NGELP_DB_PASSWORD` | `ngelp` / *(none)* | Database credentials — **no default password** |
| `NGELP_DEV_TOKEN_ENABLED` | `false` | Local token issuer. **Must remain false outside dev/test.** |
| `NGELP_DEV_TOKEN_SECRET` | *(none)* | ≥32 characters; startup fails if the issuer is enabled without it |
| `NGELP_CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowed browser origins |
| `NGELP_DOCUMENT_STORAGE` | `./var/ngelp-documents` | Encrypted document store root |
| `NGELP_LOG_LEVEL` | `INFO` | Application log level |
| `spring.security.oauth2.resourceserver.jwt.jwk-set-uri` | *(none)* | **Required in staging/production** |
| `spring.security.oauth2.resourceserver.jwt.issuer-uri` | *(none)* | Alternative issuer discovery |
| `NGELP_PORT` | `8080` | HTTP port |

If neither JWKS nor issuer is configured and the development issuer is disabled, **startup fails**
with an explicit message. The platform never starts without a token validation source.

Frontend (`NEXT_PUBLIC_*`): `NGELP_API_BASE_URL`, `NGELP_OIDC_ISSUER`, `NGELP_OIDC_CLIENT_ID`,
`NGELP_USE_DEV_TOKENS`, `NGELP_REQUEST_TIMEOUT_MS`.

---

## 3. Database migrations

Flyway runs automatically on startup. To rebuild a local schema:

```bash
cd backend
docker compose exec postgres psql -U ngep -d ngep -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'
# restart the backend; migrations re-run from empty
```

Migrations are append-only. Never edit an applied migration; add a new one.

---

## 4. Backup, restore and recovery

### 4.1 Backup

```bash
docker compose exec -T postgres pg_dump -U ngep -Fc ngep > ngep-$(date +%F).dump
```

Required production controls (not implemented in the local stack):
* Continuous archiving with `archive_mode=on` for point-in-time recovery.
* Encrypted, off-site copies with retention aligned to the approved retention schedule.
* Regular integrity verification of each backup (restore drill, see 4.3).

### 4.2 Restore

```bash
docker compose stop backend
docker compose exec -T postgres dropdb -U ngep --if-exists ngep_restore
docker compose exec -T postgres createdb -U ngep ngep_restore
docker compose exec -T postgres pg_restore -U ngep -d ngep_restore --clean --if-exists < ngep-YYYY-MM-DD.dump
# validate before switching traffic
```

### 4.3 Restore drill (WP-048 / AC15)

1. Restore the most recent backup into an isolated environment.
2. Verify `GET /api/v1/audit/integrity` reports `intact: true` — this proves the audit chain
   survived the restore.
3. Verify `flyway_schema_history` shows the expected version.
4. Re-run the integration test suite against the restored database.
5. Confirm national reference uniqueness by querying for duplicates in `guarantee.reference`.
6. Record restore time, observed RPO/RTO and any exceptions.

**Not yet performed.** No restore drill has been executed for this delivery.

### 4.4 After a disaster

Unreconciled in-flight external requests must be **held for verification**, not automatically
resubmitted. The `integration_transaction` rows with state `PENDING` are that holding queue.

---

## 5. Observability

* **Logs**: JSON-friendly structured output with `correlationId` in the MDC. Format:
  `%d{ISO8601} %-5level [%X{correlationId}] %logger - %msg`.
* **Metrics**: `/actuator/metrics`, `/actuator/prometheus`.
* **Health**: `/actuator/health/liveness` (process up), `/actuator/health/readiness` (database
  reachable). Both are wired into the Compose health checks.
* **Alerts to configure** (not configured in the local stack): registry inconsistency, integration
  backlog, failed reconciliation, audit-chain verification failure, connection-pool exhaustion,
  document integrity failures.

When a user reports a problem, ask for the `correlationId`. It appears in every log line of that
request and in the audit row.

---

## 6. Runbooks

### 6.1 Failed issuance exchange
1. Locate the correlation id and query `GET /api/v1/audit/events?correlationId=…`.
2. Confirm whether the issuer confirmed issuance. An application in `APPROVED` with no `guarantee`
   row means the exchange failed; the application is **not** a guarantee.
3. Retry with the **same** `Idempotency-Key`. Never retry with a new key while the outcome is unknown.
4. If the issuer registry disagrees with NGELP, raise an `exception_case`; do not overwrite
   issuer-authoritative data.

### 6.2 Signature validation outage
1. Set the instrument's `signature_status` to `PENDING_TRUST_SERVICE`. Do **not** publish it as
   validated.
2. Public verification continues to work and reports the pending state honestly.
3. Re-run validation when the trust service recovers and record the result in
   `guarantee.signature_verified_at`.

### 6.3 Claim routing failure
1. Check `claim.status`; a claim in `SUBMITTED` beyond its SLA has not been acknowledged.
2. Re-drive via the institution adapter. Do not create a second claim — duplicate demands are
   detected by `guarantee.outstanding_amount` and the claim reference.
3. Escalate through `exception_case` after the configured retry budget.

### 6.4 Reconciliation discrepancy
1. Open the `exception_case`; it records severity, owner and evidence.
2. Compare NGELP values with the institution-reported values. Both source values are retained.
3. Corrections are applied only as authorized events with before/after evidence.

### 6.5 Suspected cross-tenant exposure
1. `GET /api/v1/audit/integrity` — a non-zero `firstInvalidSequence` means the chain was disturbed.
2. Query `audit_event` for the actor and object.
3. Revoke the identity in Keycloak, suspend the platform user, and preserve all logs.

### 6.6 Institution offboarding
1. Set the institution to `SUSPENDED` or `TERMINATED` (status endpoint, reason required).
2. Revoke role assignments and service credentials.
3. Existing instrument obligations and legally required records are **retained**; offboarding never
   deletes them.

---

## 7. Backup of the document store

Documents live outside the database with their metadata and SHA-256 digest inside it. A backup plan
must therefore cover both, and a restore must verify digests: any mismatch is an integrity failure
that must be investigated, not silently accepted.

---

## 8. Production readiness checklist

None of the following is complete; see `docs/implementation-plan.md` §7 for the full list.

- [ ] Keycloak realm hardening, MFA policy for privileged roles, production secrets in Vault
- [ ] TLS/mTLS certificates issued and installed; old certificates revoked
- [ ] SAST, DAST, dependency and container image scanning with no unapproved critical/high findings
- [ ] Penetration test including tenant-escape and privilege-escalation attempts
- [ ] Load and resilience test against an agreed profile
- [ ] Backup restore drill with recorded RPO/RTO
- [ ] Signed UAT from issuer, applicant and beneficiary representatives
- [ ] Institution onboarding checklist completed per participating institution
- [ ] Monitoring dashboards and alert routing with named owners
- [ ] Runbook review and operational handover signed off