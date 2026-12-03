import { config } from "@/config/runtime";
import { ApiClient } from "@/lib/api-client";
import * as oidc from "@/lib/oidc-client";
import type {
  User,
  UserRole,
  PortalId,
  Session,
  LoginResponse,
  RegistrationRequest,
  RegistrationResponse,
} from "@/types/auth";

const SESSION_KEY = "ngelp-session-meta-v2";
const TOKEN_KEY = "ngelp-access-token";

if (typeof window !== "undefined") {
  window.localStorage.removeItem("ngelp-access-token-persistent");
}

interface BackendUser {
  id: string;
  email: string;
  fullName: string;
  jobTitle?: string | null;
  phone?: string | null;
  status?: string;
  roleCode: string;
  roles?: string[];
  permissions?: string[];
  institutionId?: string | null;
  institutionName?: string | null;
  institutionShortName?: string | null;
  institutionCode?: string | null;
  institutionType?: string | null;
  institutionStatus?: string | null;
  institutionRegistrationNumber?: string | null;
  institutionLogoUrl?: string | null;
  branchId?: string | null;
  branchName?: string | null;
  avatarUrl?: string | null;
}

interface BackendLoginResponse {
  accessToken: string;
  tokenType: string;
  expiresIn: number;
  user: BackendUser;
}

const COUNTRY_ISO_CODES: Record<string, string> = {
  Ethiopia: "ET",
  Kenya: "KE",
  Nigeria: "NG",
  "South Africa": "ZA",
  Ghana: "GH",
};

function toCountryCode(country: string): string {
  return COUNTRY_ISO_CODES[country] ?? country.slice(0, 2).toUpperCase();
}

const ROLE_PORTAL: Record<string, { roleId: UserRole; portal: PortalId }> = {
  PLATFORM_OPERATOR: { roleId: "super-admin", portal: "admin" },
  PLATFORM_AUDITOR: { roleId: "regulator", portal: "admin" },
  REGULATOR: { roleId: "regulator", portal: "admin" },
  SUPPORT: { roleId: "support", portal: "admin" },
  SYSTEM_FINANCE_MANAGER: { roleId: "finance", portal: "admin" },
  INSTITUTION_ADMIN: { roleId: "bank-admin", portal: "bank" },
  BRANCH_MANAGER: { roleId: "bank-admin", portal: "bank" },
  ISSUER_MAKER: { roleId: "bank-maker", portal: "bank" },
  ISSUER_CHECKER: { roleId: "bank-checker", portal: "bank" },
  ISSUER_APPROVER: { roleId: "bank-approver", portal: "bank" },
  ISSUER_SIGNATORY: { roleId: "bank-approver", portal: "bank" },
  APPLICANT: { roleId: "applicant", portal: "applicant" },
  BENEFICIARY_OFFICER: { roleId: "beneficiary", portal: "beneficiary" },
  BENEFICIARY: { roleId: "beneficiary", portal: "beneficiary" },
};

export function rolePortalFor(roleCode?: string | null): {
  roleId: UserRole;
  portal: PortalId;
} {
  return (
    (roleCode ? ROLE_PORTAL[roleCode] : undefined) ?? {
      roleId: "applicant",
      portal: "applicant",
    }
  );
}

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function persistSession(session: Session): void {
  if (!isBrowser()) return;
  const { token: _token, refreshToken: _refreshToken, ...metadata } = session;
  window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(metadata));
  if (session.token) {
    window.sessionStorage.setItem(TOKEN_KEY, session.token);
  }
}

function clearSession(): void {
  if (!isBrowser()) return;
  window.localStorage.removeItem(SESSION_KEY);
  window.localStorage.removeItem("ngelp-session-v2");
  window.localStorage.removeItem("ngelp-access-token-persistent");
  window.sessionStorage.removeItem(SESSION_KEY);
  window.sessionStorage.removeItem(TOKEN_KEY);
}

export function currentAccessToken(): string | null {
  if (!isBrowser()) return null;
  return window.sessionStorage.getItem(TOKEN_KEY);
}

function expiryFrom(expiresInSeconds: number, now = Date.now()): number {
  return now + Math.max(expiresInSeconds - 30, 30) * 1000;
}

function initialsFrom(name: string): string {
  return (
    name
      .split(/[\s.@_-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "NG"
  );
}

function userFromClaims(claims: oidc.IdTokenClaims | null, fallbackEmail: string): User {
  const subject = claims?.sub ?? "unknown";
  const email = claims?.email ?? claims?.preferred_username ?? fallbackEmail;
  const name = claims?.preferred_username ?? email;
  const roles = claims?.roles ?? [];
  const roleCode = roles[0];
  const mapped = rolePortalFor(roleCode);
  return {
    id: subject,
    email,
    name,
    initials: initialsFrom(name),
    title: "",
    organization: claims?.institution_id ?? "",
    location: "",
    roleId: mapped.roleId,
    portal: mapped.portal,
    roleCode,
    roles,
    permissions: claims?.permissions ?? [],
    institutionId: claims?.institution_id,
    phone: undefined,
    emailVerified: true,
    createdAt: new Date().toISOString(),
  };
}

function userFromBackend(backend: BackendUser): User {
  const mapped = rolePortalFor(backend.roleCode);
  return {
    id: backend.id,
    email: backend.email,
    name: backend.fullName,
    initials: initialsFrom(backend.fullName),
    title: backend.jobTitle ?? "",
    organization: backend.institutionName ?? "",
    location: "Addis Ababa",
    roleId: mapped.roleId,
    portal: mapped.portal,
    roleCode: backend.roleCode,
    roles: backend.roles ?? [backend.roleCode],
    permissions: backend.permissions ?? [],
    institutionId: backend.institutionId ?? undefined,
    institutionShortName: backend.institutionShortName ?? undefined,
    institutionCode: backend.institutionCode ?? undefined,
    institutionType: backend.institutionType ?? undefined,
    institutionStatus: backend.institutionStatus ?? undefined,
    institutionRegistrationNumber: backend.institutionRegistrationNumber ?? undefined,
    institutionLogoUrl: backend.institutionLogoUrl ?? null,
    branchId: backend.branchId ?? undefined,
    branchName: backend.branchName ?? undefined,
    status: backend.status,
    phone: backend.phone ?? undefined,
    emailVerified: true,
    createdAt: new Date().toISOString(),
    avatarUrl: backend.avatarUrl ?? null,
  };
}

export const authService = {
  usesIdentityProvider(): boolean {
    return !config.useDevTokens;
  },

  async refreshUser(): Promise<User> {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    const me = await client.get<BackendUser>("/api/v1/auth/me");
    const mapped = userFromBackend(me);
    const raw = isBrowser() ? window.sessionStorage.getItem(SESSION_KEY) : null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Session;
        persistSession({ ...parsed, user: mapped, token: currentAccessToken() ?? "" });
      } catch {
      }
    }
    return mapped;
  },

  async getAvatar(userId: string): Promise<{ blob: Blob; mimeType: string } | null> {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    return client.getAvatar(userId);
  },

  async uploadAvatar(file: File): Promise<BackendUser> {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    const form = new FormData();
    form.append("file", file);
    return client.post<BackendUser>("/api/v1/auth/avatar/upload", form);
  },

  async removeAvatar(): Promise<BackendUser> {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    return client.delete<BackendUser>("/api/v1/auth/avatar");
  },

  async beginLogin(redirectUri: string): Promise<string> {
    const request = await oidc.buildAuthorizationRequest(redirectUri);
    return request.url;
  },

  async completeCallback(
    code: string,
    state: string,
    redirectUri: string,
  ): Promise<LoginResponse> {
    const tokens = await oidc.completeCallback(code, state, redirectUri);
    const claims = oidc.decodeClaims(tokens.id_token ?? tokens.access_token);
    const session: Session = {
      id: claims?.sub ?? `sess-${Date.now()}`,
      user: userFromClaims(claims, ""),
      token: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: expiryFrom(tokens.expires_in),
      createdAt: Date.now(),
    };
    persistSession(session);
    return { session, user: session.user };
  },

  async loginWithCredentials(
    identifier: string,
    password: string,
    rememberMe = false,
  ): Promise<LoginResponse> {
    if (!config.useDevTokens) {
      throw new Error(
        "Password sign-in is only enabled for the local demo. Use your organisation's identity provider.",
      );
    }
    const trimmed = identifier.trim();
    const isEmail = trimmed.includes("@");
    const isPhone = /^\+?\d[\d\s-]{6,}$/.test(trimmed);
    const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
    const response = await client.post<BackendLoginResponse>("/api/v1/auth/login", {
      identifier: trimmed,
      ...(isEmail ? { email: trimmed } : isPhone ? { phone: trimmed } : {}),
      password,
      rememberMe,
    });
    const user = userFromBackend(response.user);
    const session: Session = {
      id: response.user.id,
      user,
      token: response.accessToken,
      expiresAt: expiryFrom(response.expiresIn),
      createdAt: Date.now(),
    };
    persistSession(session);
    return { session, user };
  },

  async forgotPassword(identifier: string): Promise<{ acknowledged: boolean; message: string }> {
    const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
    return client.post<{ acknowledged: boolean; message: string }>(
      "/api/v1/auth/forgot-password",
      { identifier: identifier.trim() },
    );
  },

  async updateProfile(patch: {
    fullName?: string;
    jobTitle?: string;
    phone?: string;
  }): Promise<User> {
    const client = new ApiClient({
      baseUrl: config.apiBaseUrl,
      getToken: currentAccessToken,
    });
    const updated = await client.patch<BackendUser>("/api/v1/auth/me", patch);
    const mapped = userFromBackend(updated);
    const raw = isBrowser() ? window.sessionStorage.getItem(SESSION_KEY) : null;
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Session;
        persistSession({ ...parsed, user: mapped, token: currentAccessToken() ?? "" });
      } catch {
      }
    }
    return mapped;
  },

  async loginForDevelopment(identitySubject: string): Promise<LoginResponse> {
    if (!config.useDevTokens) {
      throw new Error("Development tokens are disabled. Use the identity provider sign-in.");
    }
    const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
    const response = await client.post<{
      accessToken: string;
      tokenType: string;
      expiresIn: number;
      subject: string;
    }>("/api/v1/dev/tokens", { subject: identitySubject });
    const session: Session = {
      id: response.subject,
      user: userFromClaims({ sub: response.subject }, `${response.subject}@ngelp.local`),
      token: response.accessToken,
      expiresAt: expiryFrom(response.expiresIn),
      createdAt: Date.now(),
    };
    persistSession(session);
    return { session, user: session.user };
  },

  async listDevelopmentIdentities(): Promise<
    Array<{ subject: string; institutionId?: string; roles: string[] }>
  > {
    const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
    return client.get<Array<{ subject: string; institutionId?: string; roles: string[] }>>(
      "/api/v1/dev/tokens/identities",
    );
  },

  async refresh(session: Session): Promise<Session> {
    if (config.useDevTokens) {
      try {
        const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
        const response = await client.post<BackendLoginResponse>("/api/v1/auth/refresh", {});
        const user = userFromBackend(response.user);
        const next: Session = {
          ...session,
          token: response.accessToken,
          expiresAt: expiryFrom(response.expiresIn),
          user,
        };
        persistSession(next);
        return next;
      } catch {
        clearSession();
        throw new Error("Session expired. Please sign in again.");
      }
    }
    if (!session.refreshToken) {
      clearSession();
      throw new Error("Session expired. Please sign in again.");
    }
    const tokens = await oidc.refresh(session.refreshToken);
    const claims = oidc.decodeClaims(tokens.id_token ?? tokens.access_token);
    const next: Session = {
      ...session,
      token: tokens.access_token,
      refreshToken: tokens.refresh_token ?? session.refreshToken,
      expiresAt: expiryFrom(tokens.expires_in),
      user: userFromClaims(claims, session.user.email),
    };
    persistSession(next);
    return next;
  },

  async logout(session: Session | null): Promise<void> {
    const idTokenHint = session?.token;
    clearSession();
    try {
      const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
      await client.post("/api/v1/auth/logout");
    } catch {
    }
    if (!config.useDevTokens && idTokenHint) {
      try {
        const url = await oidc.endSessionUrl(undefined, `${window.location.origin}/login`);
        if (url) window.location.assign(url);
      } catch {
      }
    }
  },

  async restoreSession(): Promise<Session | null> {
    if (!isBrowser()) return null;
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    const token = currentAccessToken();
    if (raw && token) {
      try {
        const session = JSON.parse(raw) as Session;
        if (session.expiresAt > Date.now()) {
          return { ...session, token };
        }
      } catch {
      }
    }

    if (config.useDevTokens) {
      try {
        const client = new ApiClient({
          baseUrl: config.apiBaseUrl,
          getToken: currentAccessToken,
        });
        const me = await client.get<BackendUser>("/api/v1/auth/me");
        const user = userFromBackend(me);
        const restored: Session = {
          id: me.id,
          user,
          token: token ?? "",
          expiresAt: expiryFrom(8 * 60 * 60),
          createdAt: Date.now(),
        };
        persistSession(restored);
        return restored;
      } catch {
        clearSession();
        return null;
      }
    }

    clearSession();
    return null;
  },

  async register(request: RegistrationRequest): Promise<RegistrationResponse> {
    const client = new ApiClient({ baseUrl: config.apiBaseUrl, anonymous: true });
    const created = await client.post<{
      id: string;
      code: string;
      message?: string;
    }>("/api/v1/institutions", {
      code: request.organization.registrationNumber || `PENDING-${Date.now()}`,
      legalName: request.organization.name,
      institutionType:
        request.accountType === "applicant"
          ? "APPLICANT_ORGANIZATION"
          : request.accountType === "beneficiary"
            ? "BENEFICIARY"
            : "ISSUER",
      registrationNumber: request.organization.registrationNumber,
      tin: request.organization.tin,
      countryCode: toCountryCode(request.organization.country),
      region: request.organization.region,
      city: request.organization.city,
      address: request.organization.address,
      contactEmail: request.administrator.email,
      contactPhone: request.administrator.phone,
      administrator: {
        firstName: request.administrator.firstName,
        lastName: request.administrator.lastName,
        fullName: request.administrator.fullName,
        position: request.administrator.position,
        email: request.administrator.email,
        phone: request.administrator.phone,
        password: request.administrator.password,
      },
    });

    return {
      success: true,
      reference: created.code,
      message:
        created.message ??
        "Your organization registration has been recorded and remains pending verification and " +
          "approval. Sign-in is enabled only after the platform operator activates the institution " +
          "and issues the first administrator role.",
    };
  },
};