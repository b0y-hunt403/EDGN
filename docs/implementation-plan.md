# NGELP Implementation Plan

**Baseline documents:** `NGELP_Final_SRS_v6_1_.docx` (v6.1, stakeholder-approved),
`NDGP TECHNOLOGY STACK REVIEW.docx`, `NDGP_Detailed_45_Day_Delivery_Plan_2027.xlsx`,
`implementation.md` (prior blueprint), `README.md`.

**Status date:** 2026-10-16

---

## 1. Document precedence and conflict resolution

The approved SRS and the technology review take precedence. Where the earlier
`implementation.md` blueprint conflicts with them, the blueprint is treated as
*advisory only*. Conflicts found and their resolution:

| # | Conflict | `implementation.md` | Approved baseline | Resolution |
|---|----------|---------------------|-------------------|------------|
| C-1 | Backend language/framework | NestJS / Node.js / TypeScript | Java 21 LTS + Spring Boot (tech review decision table, "Approve") | **Spring Boot 3.5 on Java 21.** The blueprint's NestJS recommendation is superseded. |
| C-2 | Infrastructure components | Redis + durable job queue mandatory | "Do not add Redis, Kafka, microservices … without demonstrating a real requirement" | **No Redis, no Kafka, no broker.** Idempotency, outbox and retry use PostgreSQL tables and scheduled jobs. |
| C-3 | Frontend | React/Next.js | React 19 + TypeScript, Next.js 16 ("Recommends") | **Preserved.** The existing Next.js application is retained and extended. |
| C-4 | Court / judicial portal | Chapter-level module, G5 gate | SRS v6.1 has **no** court portal; it has Dispute Resolution (§4.20) | **Dispute module implemented; court portal excluded from the MVP** and recorded as a gap. Court screens remain fixture-only and are labelled as such. |
| C-5 | Product catalogue | 8 configurable product types | SRS chapter 5 defines **12** categories | **All 12 categories seeded** with structural, versioned rule payloads. |
| C-6 | Integration adapters | Redis queue + event broker | SRS 11.4 transactional outbox, idempotent consumers | **Transactional outbox table + in-process scheduler.** No broker dependency. |
| C-7 | Timeline | Gates G0–G7 ending Sep 2027 | 45-day plan WP-001…WP-055, gates M1–M7 | **The 45-day plan is the delivery baseline.** Work is mapped to its phases below. |

## 2. Phase mapping (NGELP 45-day plan)

| Plan phase | Plan window | Work packages | This repository |
|---|---|---|---|
| P1 Scope, architecture & setup | D1–D5 | WP-001…WP-009 | `docs/implementation-audit.md`, `docs/requirements-traceability.md`, `docs/implementation-plan.md`, `docs/architecture.md`, `docs/erd.md`, threat model in `docs/security-model.md` |
| P2 Foundation & identity | D6–D12 | WP-010…WP-018 | `backend/` Spring Boot foundation, Flyway schema, Keycloak realm, tenant isolation, maker-checker permissions, audit design, unit-test gates |
| P3 Core guarantee workflows | D13–D21 | WP-019…WP-028 | Product catalogue, applications, approvals, registry issuance, documents, search, notifications schema, workflow tests |
| P4 Lifecycle & verification | D22–D29 | WP-029…WP-035 | Public verification, amendments, extensions, expiry, claims, signature interface, audit search |
| P5 Integrations & reporting | D30–D37 | WP-036…WP-044 | API gateway contract, idempotency, outbox, reconciliation schema, dashboards, exports, observability config |
| P6 Testing & acceptance | D38–D42 | WP-045…WP-050 | Automated test suites (executed), security test coverage, traceability evidence |
| P7 Deployment & handover | D43–D45 | WP-051…WP-055 | Dockerfile, Docker Compose, Nginx, `.env.example`, runbooks, handover docs |

## 3. Delivery order actually implemented

1. **Foundation** — Maven project, environment-driven configuration, PostgreSQL + Flyway, correlation IDs, structured error contract, OpenAPI.
2. **Identity and authorization** — OIDC resource server, Keycloak realm, role/permission reference data, institution binding, tenant-aware persistence, separation of duties.
3. **Data model** — 14 migrations covering institutions, identity, products, applications, approvals, registry, documents, claims, disputes, audit, integrations, eligibility/procurement, lifecycle/notifications/billing, reference data, product catalogue.
4. **Core workflows** — application draft/submit/validate/review, maker-checker-approver chain, issuer-confirmed issuance, registry + immutable instrument versions, public verification.
5. **Lifecycle** — amendment, extension, release, discharge, quarantine, expiry sweep, claims, disputes.
6. **Reporting and audit** — institution-scoped dashboards, portfolio, exports, audit search with hash-chain verification.
7. **Frontend connection** — runtime configuration, typed API client, OIDC PKCE login, callback route, public verification, registry list, loading/error/empty states.
8. **Verification** — 41 backend tests against real PostgreSQL, frontend typecheck and production build.

## 4. Explicitly excluded from this delivery

These are **not** implemented and must not be represented as delivered:

| Item | Reason | Plan reference |
|---|---|---|
| Bank/eGP/insurance live adapters | No sandbox access, no API contract, no credentials (risks R01/R02/R03 are open) | WP-037, WP-038 |
| Digital signature provider integration | No approved signing vendor or trust service (R03 open). The *interface* is modelled (`signature_status`, `signature_validation_result`, `document_checksum`) but no provider is called | WP-033 |
| Court / judicial portal | Not in SRS v6.1 (see C-4) | — |
| e-invoice / PSP integration | No counterparty contract | SRS 6.13 |
| Fee and SLA configuration UI | Tables and model exist; commercial values are not approved | WP-005/006 |
| Nginx/WAF in front of Keycloak in dev | Provided in `docker-compose.yml`; hardening is a production concern | WP-008 |

## 5. Risk register position

| Risk | Plan ID | Current position |
|---|---|---|
| Bank sandbox, API specs, credentials | R01 | **Open.** No adapter can be certified. Issuer exchange is implemented as a first-party command path only. |
| eGP API specification and test access | R02 | **Open.** Procurement tables exist; no synchronisation adapter. |
| Digital signing service and certificate policy | R03 | **Open.** Signature evidence is recorded but not verified against a trust service. |
| Product catalogue and regulatory interpretation | R04 | **Mitigated.** All 12 products are configurable with no invented legal thresholds; institution publication workflow is implemented. |
| Dedicated staffing | R05 | **Not addressed by code.** |
| Production infrastructure and security approvals | R06 | **Open.** Deployment artifacts provided; hosting approval outstanding. |
| National-scale performance/DR assumptions | R07 | **Open.** Load targets unagreed; no load test executed. |
| Scope expansion | R08 | **Addressed** by this plan and the traceability matrix. |

## 6. Quality gates used in this delivery

| Gate | Command | Result |
|---|---|---|
| Backend compile | `cd backend && mvn -B compile` | BUILD SUCCESS (122 sources) |
| Backend tests | `cd backend && mvn -B test` | **41 tests, 0 failures, 0 errors** (PostgreSQL 16 container) |
| Frontend typecheck | `npm run typecheck` | 0 errors |
| Frontend production build | `npm run build` | 17 routes, build succeeded |

## 7. What "production ready" still requires

This delivery is an **implementation baseline**, not a production release. Before production:

1. Security assessment with no unapproved critical/high findings (AC14) — **not performed**.
2. Restore drill against agreed RPO/RTO (AC15) — **not performed**.
3. Signed UAT from issuer, applicant and beneficiary representatives (AC16) — **not performed**.
4. Bank sandbox contract tests (AC11) and eGP tests (AC12) — **blocked** on R01/R02.
5. Keycloak realm hardening, MFA policy enforcement for privileged roles (AC03), and secrets
   management integration (Vault) — realm export provided, production hardening outstanding.
6. Vulnerability scanning (SAST/DAST), dependency and container image scanning — **not performed**.
7. Performance/load/resilience testing against agreed profiles (AC10 partial, WP-047) — **not performed**.
8. Legal and regulatory validation of each product version before institutional use (SRS 12.3).