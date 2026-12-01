/**
 * Session type. `token` is either an OIDC access token from the approved identity provider or, in
 * the local demo only, a signed access token issued by the NestJS API after server-side credential
 * verification. Passwords are never stored in browser state.
 */

export type UserRole =
  | "super-admin"
  | "regulator"
  | "bank-admin"
  | "bank-maker"
  | "bank-checker"
  | "bank-approver"
  | "applicant"
  | "beneficiary";

export type PortalId = "admin" | "bank" | "applicant" | "beneficiary";

export interface User {
  id: string;
  email: string;
  name: string;
  initials: string;
  title: string;
  organization: string;
  location: string;
  roleId: UserRole;
  portal: PortalId;
  phone?: string;
  emailVerified: boolean;
  createdAt: string;
  /** Profile picture served by the API (`/api/v1/auth/avatar/:userId`). */
  avatarUrl?: string | null;
  /** Authoritative backend role code, e.g. ISSUER_MAKER. */
  roleCode?: string;
  /** All backend role codes granted to the identity. */
  roles?: string[];
  /** Permission codes granted to the identity (module:action). */
  permissions?: string[];
  institutionId?: string;
  institutionType?: string;
  status?: string;
}

export interface Session {
  id: string;
  user: User;
  /** OIDC access token. */
  token: string;
  refreshToken?: string;
  expiresAt: number;
  createdAt: number;
}

export interface LoginRequest {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface LoginResponse {
  session: Session;
  user: User;
}

export interface RegistrationRequest {
  accountType: string;
  organization: {
    name: string;
    type: string;
    registrationNumber: string;
    tin: string;
    country: string;
    region: string;
    city: string;
    address: string;
  };
  administrator: {
    firstName?: string;
    lastName?: string;
    fullName: string;
    position: string;
    email: string;
    phone: string;
    password: string;
  };
}

export interface RegistrationResponse {
  success: boolean;
  reference: string;
  message: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface DevIdentity {
  subject: string;
  institutionId?: string;
  roles: string[];
}

export type AuthLoadingState = "idle" | "loading" | "error" | "success";