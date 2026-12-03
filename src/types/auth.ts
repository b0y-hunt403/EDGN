export type UserRole =
  | "super-admin"
  | "regulator"
  | "support"
  | "finance"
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
  avatarUrl?: string | null;
  roleCode?: string;
  roles?: string[];
  permissions?: string[];
  institutionId?: string;
  institutionShortName?: string;
  institutionCode?: string;
  institutionType?: string;
  institutionStatus?: string;
  institutionRegistrationNumber?: string;
  institutionLogoUrl?: string | null;
  branchId?: string;
  branchName?: string;
  status?: string;
}

export interface Session {
  id: string;
  user: User;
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