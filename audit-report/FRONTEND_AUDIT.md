# FRONTEND UI AUDIT

## Overall Status: PARTIALLY IMPLEMENTED

### Framework and Version
- Next.js 13+ with App Router
- React 18+, TypeScript
- Tailwind CSS v3
- UI components from `src/components/ui/` (shadcn-style)

### Page and Route Inventory

| Route | Page Name | Status | Notes |
|-------|-----------|--------|-------|
| `/` | Home/Page | implemented | Basic page |
| `/auth/login` | Login Page | implemented | OIDC flow |
| `/auth/signup` | Signup Page | implemented |  |
| `/auth/forgot-password` | Forgot Password | implemented |  |
| `/auth/unauthorized` | Unauthorized Page | implemented |  |
| `/auth/accept-invitation` | Accept Invitation | implemented |  |
| `/bank/drafts` | Bank Drafts | implemented |  |
| `/bank/pending-reviews` | Bank Pending Reviews | implemented |  |
| `/bank/pending-approvals` | Bank Pending Approvals | implemented |  |
| `/bank/applications/[id]` | Application Review | partially | Uses demo data |
| `/bank/sign` | Issuance Confirmation | partially | Hardcoded MC workflow |
| `/guarantees` | Guarantee List | implemented |  |
| `/guarantee/detail/[id]` | Guarantee Detail | implemented |  |
| `/verification/landing` | Public Verification | implemented |  |
| `/verification/result` | Verification Result | implemented |  |
| `/admin` | Admin Dashboard | implemented | Bank admin features |
| `/bank-admin` | Bank Admin Pages | implemented |  |
| `/workspace` | Workspace Dashboard | implemented |  |

### UI Implementation Status per Feature

#### 1. AUTHENTICATION PAGES
- **Login**: Form with email/password, OIDC button - FULLY IMPLEMENTED
- **Signup**: Registration form - FULLY IMPLEMENTED
- **Forgot Password**: Password reset request - FULLY IMPLEMENTED
- **Accept Invitation**: Invitation acceptance flow - FULLY IMPLEMENTED
- **Unauthorized**: Access denied display - FULLY IMPLEMENTED

#### 2. BANK FEATURE (HARDCODED MAKER-CHECKER-APPROVER)
- **bank-dashboard.tsx**: Bank dashboard - PARTIALLY IMPLEMENTED
  - Hardcoded Maker/C/Checker/Approver navigation
  - Does not support configurable workflow modes
  - Status badges only show MC-APR states
  
- **application-review.tsx**: Application review - PARTIALLY IMPLEMENTED
  - Three hardcoded modes: maker, checker, approver
  - MODAL_COPY has 18 hardcoded MC-APR actions
  - Workflow transitions hardcoded to MAKER→CHECKER→APPROVER
  - No support for EXTERNAL_ISSUER or SIMPLIFIED_INTERNAL modes
  - Demo data via `useDemo()` hook - NOT connected to real API state
  - Buttons disabled based on hardcoded status checks
  
- **bank-operations-page.tsx**: Bank operations - PARTIALLY IMPLEMENTED
  - Bank-specific operations UI
  - Limited workflow configurability
  
- **signatory-flow.tsx**: Signatory flow - PARTIALLY IMPLEMENTED
  - Hardcoded approver/signatory actions
  - No external workflow support
  
- **work-queue.tsx**: Work queue - PARTIALLY IMPLEMENTED
  - Queue management with hardcoded stages

#### 3. BANK-ADMIN FEATURE
- **approval-matrix-page.tsx**: Approval matrix - PARTIALLY IMPLEMENTED
  - Hardcoded Maker/C/Checker/Approver role assignments
  - No configurable workflow stages
  
- **branches-page.tsx**: Branches management - FULLY IMPLEMENTED
- **permissions-page.tsx**: Permissions management - PARTIALLY IMPLEMENTED
  - Hardcoded role-permission mappings
- **roles-page.tsx**: Roles management - PARTIALLY IMPLEMENTED
  - Limited role configurability
- **monitoring-page.tsx**: Monitoring - FULLY IMPLEMENTED
- **sla-page.tsx**: SLA rules - PARTIALLY IMPLEMENTED
  - Hardcoded MC-APR stages
- **claim-monitoring-page.tsx**: Claim monitoring - FULLY IMPLEMENTED
- **pending-page.tsx**: Pending items - PARTIALLY IMPLEMENTED

#### 4. APPLICANT FEATURE
- **applicant-dashboard.tsx**: Applicant dashboard - FULLY IMPLEMENTED
- **application-detail.tsx**: Application detail - PARTIALLY IMPLEMENTED
  - Hardcoded status display
- **new-guarantee-wizard.tsx**: New guarantee wizard - PARTIALLY IMPLEMENTED
  - Multi-step form with wizard-steps.tsx
  - Missing validation for some fields
- **wizard-steps.tsx**: Wizard steps - PARTIALLY IMPLEMENTED
  - Hardcoded step progression

#### 5. AUTH FEATURE
- **login/**: Login page - FULLY IMPLEMENTED
- **signup/**: Signup page - FULLY IMPLEMENTED
- **forgot-password/**: Forgot password - FULLY IMPLEMENTED
- **unauthorized/**: Unauthorized page - FULLY IMPLEMENTED

#### 6. BENEFICIARY FEATURE
- **beneficiary-dashboard.tsx**: Beneficiary dashboard - FULLY IMPLEMENTED
- **beneficiary-verification.tsx**: Verification - FULLY IMPLEMENTED
- **expiring-guarantees.tsx**: Expiring guarantees - FULLY IMPLEMENTED

#### 7. CLAIMS FEATURE
- **claims/**: Claims module - FULLY IMPLEMENTED (but limited)

#### 8. GUARANTEE FEATURE
- **guarantee-list.tsx**: Guarantee list - FULLY IMPLEMENTED
- **guarantee-detail.tsx**: Guarantee detail - PARTIALLY IMPLEMENTED
  - Rich detail view but limited interactivity
- **guarantee-registry-list.tsx**: Registry list - FULLY IMPLEMENTED
- **lifecycle-dialog.tsx**: Lifecycle dialog - PARTIALLY IMPLEMENTED

#### 9. SHARED COMPONENTS
- **status-badge.tsx**: Status badge - FULLY IMPLEMENTED
- **status-progress.tsx**: Status progress - FULLY IMPLEMENTED
- **metric-card.tsx**: Metric card - FULLY IMPLEMENTED
- **detail-grid.tsx**: Detail grid - FULLY IMPLEMENTED
- **data-table.tsx**: Data table - FULLY IMPLEMENTED
- **search-filter-bar.tsx**: Search filter - FULLY IMPLEMENTED
- **search-bar.tsx**: Search bar - FULLY IMPLEMENTED
- **page-header.tsx**: Page header - FULLY IMPLEMENTED
- **card.tsx**: Card component - FULLY IMPLEMENTED
- **button.tsx**: Button - FULLY IMPLEMENTED
- **badge.tsx**: Badge - FULLY IMPLEMENTED
- **card.tsx**: Card - FULLY IMPLEMENTED
- **modal.tsx**: Modal - FULLY IMPLEMENTED
- **tabs.tsx**: Tabs - FULLY IMPLEMENTED
- **timeline.tsx**: Timeline - FULLY IMPLEMENTED
- **detail-drawer.tsx**: Detail drawer - FULLY IMPLEMENTED
- **qr-mark.tsx**: QR code mark - FULLY IMPLEMENTED
- **document-card.tsx**: Document card - FULLY IMPLEMENTED
- **qrcode/generate**: QR generation - FULLY IMPLEMENTED

#### 10. LAYOUT AND NAVIGATION
- **app-shell.tsx**: Main shell layout - FULLY IMPLEMENTED
- **sidebar.tsx**: Sidebar navigation - PARTIALLY IMPLEMENTED
  - Hardcoded menu items based on role
  - Does not adapt to configurable workflow modes
- **topbar.tsx**: Top bar - FULLY IMPLEMENTED
- **brand.tsx**: Brand header - FULLY IMPLEMENTED
- **role-switcher.tsx**: Role switching - PARTIALLY IMPLEMENTED
- **notification-panel.tsx**: Notification panel - FULLY IMPLEMENTED

### UI Issues Identified

#### Static/Mock Data
- `useDemo()` hook in `application-review.tsx` provides mock data
- Bank dashboard uses fabricated application data
- No real API state management for workflow stages
- `mapRemoteApp()` in demo-store translates DB rows to UI format with assumptions

#### Hardcoded Values
- Maker/C/Checker/Approver workflow hardcoded in multiple places
- `RoleCatalog.ISSUER_MAKER`, `ISSUER_CHECKER`, `ISSUER_APPROVER` used everywhere
- Status transition buttons only appear for hardcoded states
- Approval matrix hardcoded to 1 approver with fixed roles
- SLA rules hardcoded to MAKER_REVIEW stage

#### Non-Functional Buttons
- Buttons disabled based on hardcoded status checks
- "Start Maker review" only appears for SUBMITTED/ROUTED_TO_ISSUER/PENDING_MAKER
- "Submit to Checker" only for PENDING_CHECKER
- "Start Approver review" only for PENDING_APPROVER
- No graceful degradation when workflow mode changes

#### Incomplete Forms
- `new-guarantee-wizard.tsx`: Missing some validation
- Wizard steps hardcoded progression

#### Broken Navigation
- Sidebar role-based visibility is partial
- Some routes require authentication but protection is inconsistent

#### Missing Pages
- No configurable workflow mode selection UI
- No institution-specific dashboard customization
- No workflow mode switcher

#### Duplicate Components
- StatusBadge appears in multiple variants (`status-badge.tsx`, `status-progress.tsx`)
- Similar components with overlapping functionality

#### Inconsistent UI
- Different pages use different form layouts
- Inconsistent button styling across features
- Mixed Tailwind class conventions

### Authentication Protection
- Login/logout protected via Keycloak OIDC
- `AuthGuard` protects routes requiring authentication
- Role-based visibility in sidebar
- Unauthenticated users redirected to login

### Role-Based Visibility
- **Platform operator**: Cross-tenant read/support only
- **Institution admin**: Full institutional management
- **Issuer maker/checker/approver**: Workflow-stage-specific access
- **Applicant**: Application creation and tracking
- **Beneficiary**: Verification and receipt tracking
- **Demo mode**: Bypasses auth with local role storage

### Missing Functionality
1. **No workflow mode configuration UI** - Cannot switch between INTERNAL_NGELP, EXTERNAL_ISSUER, SIMPLIFIED_INTERNAL, MANUAL_AUTHORIZED
2. **No institution-specific dashboard customization** - All banks see same MC-APR layout
3. **No external issuer integration adapters** - EXTERNAL_ISSUER mode not supported
4. **No simplified internal workflow** - SIMPLIFIED_INTERNAL mode not supported
5. **No manual authorized recording** - MANUAL_AUTHORIZED mode not supported
6. **No workflow mode selector** - Cannot configure per-institution workflow
7. **Dashboard cannot render per workflow mode** - Hardcoded MC-APR navigation
8. **No configurable approval matrices** - Fixed 3-stage chain only
9. **No stage assignment policies** - Cannot define custom stages
10. **No delegation policies** - Cannot define role delegation

### Responsive Design
- Most pages have mobile-responsive layouts
- Some tables overflow on narrow screens
- Sidebar collapses to hamburger menu on mobile
- Modals are responsive

### Empty States
- Some pages have empty states (no applications, no guarantees)
- Others show "No data available" from tables
- Could be improved with illustrative graphics

### Data Loading
- `useEffect` hydration in `DemoProvider`
- Loading spinners during data fetch
- Error states displayed via toast notifications
- Some pages show skeleton loaders

### Form Validation
- `react-hook-form` or similar not explicitly used
- Manual validation in components
- Some forms have minimal validation
- Demo store has buildAppPayload with some validation

### Error States
- Toast notifications for errors
- Some error boundaries missing
- API errors normalized via `ApiClientError`
- Some uncaught fetch errors possible

## 2. Frontend Audit Summary

### Fully Implemented
- Authentication pages (login, signup, forgot-password, unauthorized)
- Basic UI components (buttons, modals, cards, badges, inputs)
- Navigation layout (app-shell, sidebar, topbar)
- Beneficiary dashboard and verification
- Guarantee list and registry list
- Public verification landing and result

### Partially Implemented
- Bank feature (hardcoded MC-APR workflow only)
- Bank-admin features (limited configurability)
- Applicant wizard and detail views
- Bank operations and signatory flow
- SLA rules and approval matrix management
- Role and permissions management

### Not Implemented (for configurable workflow)
- Workflow mode selection (INTERNAL_NGELP, EXTERNAL_ISSUER, SIMPLIFIED_INTERNAL, MANUAL_AUTHORIZED)
- Institution-specific dashboard customization per workflow mode
- External issuer integration adapters
- Simplified internal workflow UI
- Manual authorized exception recording
- Configurable approval matrices with custom stages
- Stage assignment and delegation policies
- Dashboard rendering according to active workflow configuration

### Critical Gaps
1. **No workflow mode configuration** - System assumes MC-APR for all issuers
2. **Hardcoded role assignments** - Cannot define custom roles/stages
3. **No per-institution workflow customization** - All banks see same interface
4. **Demo data masks reality** - `useDemo()` hides missing backend integration
5. **No extension points for new workflow modes** - Adding new modes requires code changes