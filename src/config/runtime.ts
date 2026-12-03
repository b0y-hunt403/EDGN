export interface RuntimeConfig {
  apiBaseUrl: string;
  oidcIssuer: string;
  oidcClientId: string;
  useDevTokens: boolean;
  requestTimeoutMs: number;
}

function nonEmpty(value: string | undefined): string | undefined {
  return value && value.length > 0 ? value : undefined;
}

export const config: RuntimeConfig = {
  apiBaseUrl: (
    nonEmpty(process.env.NEXT_PUBLIC_NGELP_API_BASE_URL) ?? "http://localhost:8080"
  ).replace(/\/+$/, ""),
  oidcIssuer:
    nonEmpty(process.env.NEXT_PUBLIC_NGELP_OIDC_ISSUER) ?? "http://localhost:8180/realms/ngelp",
  oidcClientId:
    nonEmpty(process.env.NEXT_PUBLIC_NGELP_OIDC_CLIENT_ID) ?? "ngelp-web",
  useDevTokens: nonEmpty(process.env.NEXT_PUBLIC_NGELP_USE_DEV_TOKENS) === "true",
  requestTimeoutMs: Number(
    nonEmpty(process.env.NEXT_PUBLIC_NGELP_REQUEST_TIMEOUT_MS) ?? "30000",
  ),
};

export const API_BASE_URL = config.apiBaseUrl;