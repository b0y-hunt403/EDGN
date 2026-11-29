/**
 * Centralized runtime configuration for the NGELP frontend.
 *
 * The API base URL and feature switches are resolved from environment variables only. No
 * production URL, token or credential is ever compiled into the bundle.
 */

export interface RuntimeConfig {
  /** Base URL of the NGELP API, without a trailing slash. */
  apiBaseUrl: string;
  /** OIDC issuer used for interactive login (Keycloak realm URL). */
  oidcIssuer: string;
  /** OIDC client id of the portal application. */
  oidcClientId: string;
  /**
   * When true the application talks to a locally started backend that mints its own
   * development tokens. Never enable in staging or production.
   */
  useDevTokens: boolean;
  /** Request timeout in milliseconds. */
  requestTimeoutMs: number;
}

function readEnv(key: string): string | undefined {
  const value = process.env[key];
  return value && value.length > 0 ? value : undefined;
}

export const config: RuntimeConfig = {
  apiBaseUrl: (readEnv("NEXT_PUBLIC_NGELP_API_BASE_URL") ?? "http://localhost:8080").replace(/\/+$/, ""),
  oidcIssuer: readEnv("NEXT_PUBLIC_NGELP_OIDC_ISSUER") ?? "http://localhost:8180/realms/ngelp",
  oidcClientId: readEnv("NEXT_PUBLIC_NGELP_OIDC_CLIENT_ID") ?? "ngelp-web",
  useDevTokens: readEnv("NEXT_PUBLIC_NGELP_USE_DEV_TOKENS") === "true",
  requestTimeoutMs: Number(readEnv("NEXT_PUBLIC_NGELP_REQUEST_TIMEOUT_MS") ?? "30000"),
};

export const API_BASE_URL = config.apiBaseUrl;