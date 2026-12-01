# PROJECT OVERVIEW AUDIT

## 1. Project Architecture

### Frontend Framework and Version
- **Next.js 13+** with App Router (`src/app/`)
- React 18+ with TypeScript
- Tailwind CSS for styling
- Page Router and App Router coexisting
- `src/components/` - reusable UI components
- `src/features/` - feature-specific pages and logic
- `src/lib/` - shared utilities and API client
- `src/store/` - React context providers (demo-store, auth-store)

### Backend Framework and Version
- **Spring Boot** with Java 17+
- Maven-based project (`pom.xml`)
- RESTful JSON API under `/api/v1/`
- JPA/Hibernate with PostgreSQL
- Flyway for database migrations

### Database Technology
- **PostgreSQL**
- Schema managed via Flyway migrations (V1-V16)
- Entity relationships defined with JPA annotations

### ORM and Database Connection Configuration
- **Hibernate** JPA as ORM
- Spring Data JpaRepository for data access
- Tenant isolation per institution
- Connection configuration in `application.yml`

### Authentication Architecture
- **Keycloak OIDC** for production
- Local development token issuer for testing
- `AuthenticatedActor` record holds: subject, email, institutionId, roles, permissions
- Token validated on every request via `ActorResolver`
- Session management via Bearer tokens in `Authorization: Bearer <token>` header

### Authorization/RBAC Architecture
- **Role-Based Access Control** with granular permissions
- Permission format: `module:action` (e.g., `application:create`, `approval:decide`)
- Roles defined in `RoleCatalog` and seeded via Flyway
- Institution-scoped permissions with cross-tenant isolation
- Platform operator roles grant read/support only, no issuer decision authority

### API Architecture
- RESTful JSON under `/api/v1/`
- Standardized response models (`PageResponse`, `ApiResponse`, `ApiError`)
- Idempotency-Key header for retryable state-changing commands
- RFC 9457 Problem JSON for error responses
- Correlation-ID propagation via `X-Correlation-ID` header

### External Integrations
- Keycloak OIDC authentication
- Flyway database migration tool
- PostgreSQL database
- Potential certified institutional adapters (not yet implemented)

### Deployment Architecture
- Docker Compose available (`backend/docker-compose.yml`)
- Spring Boot default deployment profile
- Next.js static/external serving

### Environment Configuration
- `.env.local` for frontend environment variables
- `application.yml` and `application-dev.yml` for backend
- `config/runtime.ts` for frontend runtime config
- Separate configs for development vs production

## 2. Component Communication

### Frontend → Backend
- All API calls go through `src/lib/api-client.ts`
- Bearer token attached from session store
- `X-Correlation-ID` generated per request
- `Idempotency-Key` for retryable commands
- Error normalization via `ApiClientError`

### Frontend → Store (React Context)
- `DemoProvider` wraps the application
- Global state: applications, guarantees, users, banks, integrations
- Role management via `useAuth` and `useDemo`
- LocalStorage persistence for demo role/language

### Backend Service Layer
- `ApplicationService` - business logic for application lifecycle
- `ApprovalService` - maker-checker-approver workflow with SoD enforcement
- `AuthorizationService` - institution binding and permission checks
- `AuditService` - immutable audit event ledger
- `CaseTimelineService` - application lifecycle timeline

### Database Operations
- JPA Repository pattern for CRUD operations
- Transactional boundaries at service method level
- Audit stamps recorded on every state change
- Tenant isolation via `institution_id` column

## 3. Key Directories

| Directory | Purpose |
|-----------|---------|
| `src/app/` | Next.js App Router pages and layouts |
| `src/features/` | Feature-specific modules (bank, applicant, admin, etc.) |
| `src/components/` | Reusable UI components organized by category |
| `src/lib/` | Shared utilities, API client, types, formatters |
| `src/store/` | React context providers for global state |
| `backend/src/main/java/` | Spring Boot backend modules |
| `backend/src/main/resources/db/migration/` | Flyway SQL migrations |
| `backend/src/main/resources/db/seed/` | Seed data SQL scripts |

## 4. Communication Flow Example

**Application Submission:**
1. Applicant fills form → `submitApplication()` in demo-store
2. `api-client.post("/api/v1/applications", payload, {idempotencyKey})`
3. Backend `ApplicationController.create()` → `ApplicationService.create()`
4. Validation → Persist to PostgreSQL → Audit event → Timeline update
5. Response mapped via `mapRemoteApp()` → UI updated

**Issuer Approval Decision:**
1. Issuer clicks "Approve" in bank application-review
2. `makerAction()` → `POST /api/v1/applications/{id}/maker/submit-to-checker`
3. Backend `ApplicationService.startReview()` → `ApprovalService.openTask()`
4. Checker reviews → `decide()` on approval task → `ApprovalService.decide()`
5. Approver decides → `openStage()` → `decide()` → Status transition
6. Audit recorded, timeline updated, UI refreshed