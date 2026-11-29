# NGELP Architecture

Modular monolith, as recommended by the technology review (section 2) and required by SRS 12.9/14.7
for the MVP. Package boundaries are enforced by convention and by dependency direction: a module
calls another module's **application service**, never its repositories or tables.

## 1. Container view

```
┌──────────────────────────────────────────────────────────────────────────┐
│ Browser: Next.js 16 portals (applicant, beneficiary, issuer, operator)      │
│ Public verification is served without authentication                        │
└───────────────┬──────────────────────────────────────────────────────────┘
                │ OIDC access token (Keycloak) · X-Correlation-ID · Idempotency-Key
┌───────────────▼──────────────────────────────────────────────────────────┐
│ Nginx reverse proxy (TLS, correlation id, rate limiting, access log)       │
│ Spring Cloud Gateway in front of institution adapters in the target        │
│ deployment topology (see §6)                                               │
└───────────────┬──────────────────────────────────────────────────────────┘
                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ NGELP API — Spring Boot 3.5 / Java 21 modular monolith                     │
│                                                                           │
│  identity · institutions · products · applications · approvals              │
│  registry · verification · documents · lifecycle · claims · disputes        │
│  eligibility · procurement · notifications · reporting · audit              │
│  integrations (idempotency, outbox, exceptions) · administration          │
└───────────────┬──────────────────────────────────────────────────────────┘
                ▼
┌──────────────────────────────────────────────────────────────────────────┐
│ PostgreSQL 16 — Flyway-managed schema, tenant columns, constraints,        │
│ triggers, append-only audit and instrument tables                          │
│ Encrypted document storage (metadata in PostgreSQL, bytes in object store) │
└──────────────────────────────────────────────────────────────────────────┘
```

## 2. Module responsibilities and dependency rule

| Module | Owns | May call |
|---|---|---|
| `identity` | users, roles, permissions, role grants | — |
| `institutions` | tenant root, contacts, product activation | `products` (read) |
| `products` | product catalogue, versioned rule payloads | `audit` |
| `applications` | application lifecycle, validation | `products`, `institutions`, `approvals`, `audit` |
| `approvals` | maker-checker-approver tasks | `audit` |
| `registry` | guarantee record, versions, relationships, status history | `applications`, `documents`, `audit` |
| `verification` | public, privacy-safe projection | `registry` (read) |
| `documents` | secure storage, checksums, authorized retrieval | `audit` |
| `lifecycle` | amendment/extension/release requests | `registry`, `approvals` |
| `claims` | demands, issuer decisions, payment status | `registry` (via `GuaranteeAccess`), `audit` |
| `disputes` | cases, decisions, appeals | `registry` (read), `audit` |
| `eligibility` | debarment and supplier eligibility | `applications`, `audit` |
| `integrations` | idempotency, outbox, integration transactions | — |
| `audit` | append-only trail and timelines | — (never called for business state) |
| `reporting` | institution-scoped aggregates and exports | read-only across modules |

`claims.GuaranteeAccess` is the explicit, single seam through which the claims module changes a
guarantee status — the registry module remains the only writer of registry rows.

## 3. Key design decisions

### 3.1 Party-scoped records, not single-tenant records
An application, claim or dispute belongs to one institution but is legitimately written by its
counterparties. Tenant ownership is therefore modelled as *ownership* (`institution_id`) with
*party access* (`applicant`, `issuer`, `beneficiary`, `counterparty`) enforced explicitly in the
service layer. A blanket "only the owner may write" rule would have blocked legitimate issuer actions.

### 3.2 Immutable history in the database, not just the application
`guarantee_version`, `guarantee_status_history`, `dispute_decision`, `debarment_record` and
`audit_event` reject `UPDATE` and `DELETE` through triggers. The application therefore cannot be the
only protection for legally significant history.

### 3.3 Append-only versions, derived "current" flag
Because instrument versions cannot be rewritten, the current version is `guarantee.current_version`
and the `isCurrent` flag in API responses is derived from it. This keeps immutability without losing
a useful read model.

### 3.4 Configurable rules as data
Product rules, approval paths, evidence requirements, currencies, legal source and effective dates
are stored as versioned JSONB on `guarantee_product_version`. No numerical threshold, fee, validity
rule or issuer eligibility list is hard-coded, because the SRS states these remain proposed until
approved by the responsible institution and legal owner.

### 3.5 Idempotency in the database
Duplicate prevention uses a `idempotency_record` table with a unique scope rather than an in-memory
cache, so duplicate protection survives restarts and works across multiple instances.

## 4. Request lifecycle

1. `CorrelationIdFilter` accepts or creates `X-Correlation-ID` and puts it in the logging MDC.
2. Spring Security validates the access token; `NgelpClaimAuthoritiesConverter` maps roles and
   permissions onto authorities.
3. `ApiClientError`/`NgelpException` map onto the RFC 9457 error contract with a stable code.
4. Service layer: permission check → institution binding → party/object authorization → business
   rule → persistence.
5. `AuditService` appends the evidence row in its own transaction (surviving a rollback).
6. `IdempotencyService` records the command result for replay.

## 5. Scheduled work

`spring.task.scheduling` drives:

| Job | Purpose |
|---|---|
| Expiry sweep | Marks guarantees `EXPIRED` on their calendar date, skipping any guarantee with an open claim, release request or pending amendment. Expiry never discharges an obligation. |
| Outbox publication | Publishes committed domain events; at-least-once with idempotent consumers. |
| Reconciliation | Compares NGELP records with institution-reported values and raises exception cases. |

All scheduled work is idempotent and safe to re-run.

## 6. Target deployment topology

```
                     ┌──────────────┐
   Users ───────────▶│ Nginx / WAF  │
   Partners ─────────▶│ (TLS, mTLS)  │
                     └──────┬───────┘
                            │
                  ┌─────────▼─────────┐
                  │ Spring Cloud      │  rate limiting, versioning, partner routing
                  │ Gateway           │
                  └────┬────────┬─────┘
                       │        │
              ┌────────▼──┐  ┌──▼───────────────┐
              │ NGELP API │  │ Institution      │
              │ (2+ nodes)│  │ adapters (future)│
              └────┬──────┘  └──────────────────┘
                   │
        ┌──────────┼──────────┐
        ▼          ▼          ▼
   PostgreSQL  Document   Metrics/logs
   (primary +  storage    (Prometheus,
    standby)               Loki)
```

Redis, Kafka and a service mesh are **not** used. They are only justified if a demonstrated
requirement emerges; adding them now would create operational cost without evidence.

## 7. Scalability posture

* Stateless API nodes behind the gateway; horizontal scaling does not change authorization.
* Registry reference uniqueness relies on PostgreSQL sequences, so it survives horizontal scaling.
* Reporting queries are read-only and scoped; expensive exports are rate-controlled by the gateway.
* Document content is outside the database, so instrument volume does not bloat the transactional
  store.
* Known limitation: the expiry sweep currently scans all guarantees. At national scale this should
  become an indexed range query (`WHERE expiry_date <= :date AND status IN (...)`).

## 8. Technology decisions and rejected alternatives

| Decision | Alternative rejected | Reason |
|---|---|---|
| Java 21 + Spring Boot 3.5 | NestJS (per `implementation.md`) | Technology review approved Java/Spring; blueprint superseded |
| PostgreSQL + Flyway | Liquibase | Equivalent; Flyway chosen for migration simplicity |
| Keycloak OIDC | Custom auth / JWT issued by NGELP | Never implement homemade authentication for identity |
| Transactional outbox in PostgreSQL | Kafka / RabbitMQ | No demonstrated requirement at MVP scale |
| No Redis | Redis cache/locks | Idempotency and locking are satisfied by database constraints |
| Modular monolith | Microservices | Explicitly recommended against for the first release |
| Local filesystem document store | S3 at MVP | Narrow interface; swap for encrypted object storage without business change |