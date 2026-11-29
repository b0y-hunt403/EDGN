# NGELP — National Guarantee Exchange and Lifecycle Platform

NGELP is a national, multi-institution guarantee exchange and lifecycle platform. It coordinates
guarantee applications, issuer decision exchange, signed guarantee registration, verification,
amendments, claims, payment-status exchange, expiry and release, reporting and authorised
integrations.

> **Authority boundary.** NGELP facilitates and records **authorised issuer decisions**. It does not
> underwrite, issue guarantees, decide issuer claims, execute settlement or hold issuer funds.
> Issuer core systems remain authoritative for underwriting, issued instruments and financial
> settlement.

**Status: implementation baseline — not production ready.** Security assessment, restore drill,
performance testing, signed UAT and the partner integrations remain outstanding. See
[`docs/implementation-plan.md`](./docs/implementation-plan.md) §7.

---

## Repository layout

```
.
├── src/                     Next.js 16 portals (applicant, beneficiary, issuer, operator)
│   ├── app/                 Routes and layouts (existing routes preserved)
│   ├── components/          Reusable UI, layout, auth guards
│   ├── config/              Navigation, roles, permissions, runtime configuration
│   ├── features/            Feature modules per portal
│   ├── lib/                 API client, OIDC client, hooks, utilities
│   ├── services/            Typed service modules (one per backend module)
│   ├── store/               Auth and demo-fixture state
│   └── types/               Wire DTOs and domain types
├── backend/                 Spring Boot 3.5 / Java 21 modular monolith
│   ├── src/main/java/et/nlt/ngelp/
│   │   ├── common/          API contract, security, persistence, error handling
│   │   ├── config/          Security, OpenAPI, Jackson, correlation id
│   │   ├── dev/             Local development token issuer (dev profile only)
│   │   └── modules/         Business modules
│   ├── src/main/resources/db/migration/   Flyway migrations
│   ├── src/main/resources/db/seed/        Development seed data (dev profile only)
│   ├── src/test/java/       JUnit 5 + Mockito + Testcontainers
│   └── ops/                 Nginx, Keycloak realm, PostgreSQL init
└── docs/                    Architecture, ERD, security model, traceability, runbooks
```

---

## Technology

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4 |
| Demo backend | NestJS 11, TypeScript, `pg`, BCrypt password hashes, signed JWTs |
| Baseline backend | Java 21 LTS, Spring Boot 3.5, Spring Security (OIDC resource server), Spring Data JPA |
| Demo database | Neon Postgres (`api/.env`, gitignored) |
| Baseline database | PostgreSQL 16 with Flyway migrations |
| Identity | Keycloak OIDC for production; API-verified credential sign-in for the local demo only |
| Infrastructure | Docker, Docker Compose, Nginx (Spring Boot baseline topology) |

No Redis, Kafka, or microservices are used. Adding them requires a demonstrated requirement.

---

## Quick start — stakeholder demo

The demo uses the Next.js frontend and a focused NestJS API backed by Neon Postgres. The Spring Boot
stack in `backend/` is preserved as the implementation baseline but is **not used** by this demo.

### 1. NestJS API

```bash
cd api
cp .env.example .env          # set DATABASE_URL (Neon) and a JWT_SECRET
npm install
npm run seed                  # idempotent: schema + demo users/institutions/records
npm run dev                   # http://localhost:3001
```

`api/.env` is gitignored. The connection string is never compiled into the frontend bundle.

### 2. Frontend

```bash
cd ..
cp .env.local.example .env.local
npm install
npm run dev                   # http://localhost:3000
```

`.env.local` points the browser at `http://localhost:3001` and enables the demo sign-in form. Set
`NEXT_PUBLIC_NGELP_USE_DEV_TOKENS=false` to switch back to the OIDC redirect path.

### 3. Sign in

The password for every seeded identity is **`Demo#2026`**. The API verifies it against a BCrypt
hash in Neon; the browser never accepts an arbitrary credential.

| Email | Portal | Persona |
|---|---|---|
| `operator@ngelp.local` | Admin | Platform operator, cross-tenant read |
| `regulator@eraexample.test` | Admin | Regulator, cross-tenant read |
| `maker@dbexample.test` | Bank | Issuer maker |
| `checker@dbexample.test` | Bank | Issuer checker |
| `approver@dbexample.test` | Bank | Issuer approver |
| `signatory@dbexample.test` | Bank | Issuer signatory |
| `applicant@ecwexample.test` | Applicant | Example Construction Works PLC |
| `beneficiary@erpaexample.test` | Beneficiary | Example Regional Procurement Authority |

A pending onboarding account is also retained to demonstrate the approval gate:
`onboarding@pending.example.test` / `Demo#2026` returns **403 Awaiting approval** until an operator
activates the institution and assigns a role.

### 4. Demo API endpoints

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | API and database health |
| `POST` | `/api/v1/auth/login` | Verify credentials and issue a JWT |
| `GET` | `/api/v1/auth/me` | Return the authenticated profile |
| `POST` | `/api/v1/institutions` | Create a pending institution and pending primary contact |
| `GET` | `/api/v1/institutions` | Operator/regulator institution list |
| `POST` | `/api/v1/applications` | Persist a guarantee application from the wizard |
| `GET` | `/api/v1/applications` | Institution-scoped application list |
| `GET` | `/api/v1/applications/:id` | Institution-scoped application detail |
| `GET` | `/api/v1/guarantees` | Institution-scoped guarantee list |
| `GET` | `/api/v1/claims` | Institution-scoped claim list |
| `GET` | `/api/v1/dashboard/summary` | Institution-scoped counts |

---

## Commands

| Command | Description |
|---|---|
| `cd api && npm install` | Install NestJS API dependencies |
| `cd api && npm run seed` | Apply schema and idempotent demo seed to Neon |
| `cd api && npm run dev` | API on http://localhost:3001 |
| `cd api && npm run build && npm run start` | Build and run compiled API |
| `cd api && npm run typecheck` | API TypeScript type-check |
| `npm install && npm run dev` | Frontend on http://localhost:3000 |
| `npm run build` | Frontend production build |
| `npm run typecheck` | Frontend TypeScript type-check |
| `cd backend && mvn -B test` | Baseline Spring Boot tests (not part of this demo) |
| `cd backend && ./scripts/smoke-test.sh http://localhost:8080` | Baseline Spring Boot smoke test |

**Demo verification actually run:** frontend typecheck clean; frontend production build succeeded;
API typecheck clean; API build clean; ad-hoc API smoke checks **33 passed, 0 failed** covering all
eight logins, bad credentials, missing token, institution-role RBAC, cross-tenant access,
application persistence, pending registration and self-assigned-regulator rejection. Baseline Spring
Boot tests were not re-run because that stack is unchanged and unused by this demo; prior baseline
evidence is in [`docs/test-evidence.md`](./docs/test-evidence.md).

---

## Documentation

| Document | Purpose |
|---|---|
| [`docs/implementation-audit.md`](./docs/implementation-audit.md) | Phase A assessment of the existing frontend |
| [`docs/requirements-traceability.md`](./docs/requirements-traceability.md) | SRS → backend → endpoint → entity → test matrix with status |
| [`docs/implementation-plan.md`](./docs/implementation-plan.md) | Document precedence, conflict resolution, phase mapping, blockers |
| [`docs/architecture.md`](./docs/architecture.md) | Container and module architecture, design decisions |
| [`docs/erd.md`](./docs/erd.md) | Data model, ERD, constraints, migrations |
| [`docs/security-model.md`](./docs/security-model.md) | Authorization, separation of duties, audit integrity |
| [`docs/api-reference.md`](./docs/api-reference.md) | Endpoint reference and a worked end-to-end example |
| [`docs/operations.md`](./docs/operations.md) | Deployment, backup/restore, runbooks, readiness checklist |
| [`docs/test-evidence.md`](./docs/test-evidence.md) | Tests actually executed, their real results, and what was **not** executed |

---

## Implemented today

**Demo API (NestJS + Neon):** credential sign-in verified against BCrypt hashes and account/institution
status · signed JWT access tokens with guarded routes · institution-scoped application, guarantee,
claim and dashboard reads with operator/regulator cross-tenant access · public pending registration
that cannot self-assign issuer, regulator or operator roles · application persistence from the
wizard with audit events · idempotent seed and schema script.

**Frontend:** professional email/password sign-in with validation, loading and API error states ·
role-correct routing for Applicant, Issuer, Beneficiary, Platform Operator and Regulator · pending
registration confirmation · guarantee wizard submissions persisted through the API · brand-aligned
navy/blue design · existing portal screens and demo workflow data preserved.

**Preserved baseline:** the Spring Boot implementation and its tests remain in `backend/` for the
production-target architecture. They are not used by this local stakeholder demo.

---

## Known limitations

The following are **not** implemented and must not be treated as delivered:

For the local stakeholder demo specifically, most dashboard and issuer-workflow screens still use
the existing in-browser demo store. Only authentication, institution registration, and guarantee
application submission are backed by the NestJS API.

1. **Partner integrations** — bank, e-GP, customs, payment and signature adapters. Blocked on
   sandbox access, API contracts and credentials (45-day plan risks R01, R02, R03).
2. **Digital signature verification** — evidence is recorded and integrity-checked, but no trust
   service is called.
3. **Supplier debarment synchronisation** — the registry schema and sources exist; no authoritative
   feed is configured.
4. **Court / judicial portal** — not in SRS v6.1; the frontend's court screens are fixture-only.
5. **Document upload endpoints** — the storage, checksum and authorization service is implemented;
   the multipart controller is not yet exposed.
6. **Outbox publisher, retry/circuit-breaker policy, webhook delivery** — schema exists, runtime
   components pending.
7. **Keycloak MFA enforcement, SAST/DAST, penetration test, restore drill, load test, UAT.**
8. **Product legal parameters** — no amounts, fees, validity rules or issuer eligibility lists are
   hard-coded. Institutions must publish approved rule versions.

---

## Source documents

* `NGELP_Final_SRS_v6_1_.docx` — stakeholder-approved requirements baseline (authoritative)
* `NDGP TECHNOLOGY STACK REVIEW.docx` — approved technology decisions
* `NDGP_Detailed_45_Day_Delivery_Plan_2027.xlsx` — delivery plan, work packages, acceptance criteria
* `implementation.md` — earlier implementation blueprint (advisory; superseded where it conflicts)