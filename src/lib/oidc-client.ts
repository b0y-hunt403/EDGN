/**
 * Minimal OIDC Authorization Code + PKCE client.
 *
 * NGELP delegates authentication to the approved identity provider (Keycloak). This module performs
 * only the standard browser-side authorization-code flow; it never handles or stores a password.
 */

import { config } from "@/config/runtime";

export interface OidcDiscovery {
  authorization_endpoint: string;
  token_endpoint: string;
  end_session_endpoint?: string;
  userinfo_endpoint?: string;
  jwks_uri?: string;
}

export interface TokenSet {
  access_token: string;
  id_token?: string;
  refresh_token?: string;
  token_type: string;
  expires_in: number;
  scope?: string;
}

let discoveryCache: OidcDiscovery | null = null;

export async function discover(): Promise<OidcDiscovery> {
  if (discoveryCache) return discoveryCache;
  const url = `${config.oidcIssuer.replace(/\/+$/, "")}/.well-known/openid-configuration`;
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store" });
  } catch {
    throw new Error(
      "Organisation SSO is currently unavailable in this environment. Sign in with your work email or phone credentials instead.",
    );
  }
  if (!response.ok) {
    throw new Error(`Identity provider discovery failed (${response.status})`);
  }
  discoveryCache = (await response.json()) as OidcDiscovery;
  return discoveryCache;
}

function randomString(length = 64): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ("0" + b.toString(16)).slice(-2)).join("");
}

async function sha256Base64Url(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export interface AuthorizationRequest {
  url: string;
  state: string;
  codeVerifier: string;
}

/** Builds the authorization redirect for an interactive login. */
export async function buildAuthorizationRequest(
  redirectUri: string,
  scopes = ["openid", "profile", "email", "roles"],
): Promise<AuthorizationRequest> {
  const meta = await discover();
  const state = randomString(24);
  const codeVerifier = randomString(64);
  const codeChallenge = await sha256Base64Url(codeVerifier);
  sessionStorage.setItem("ngelp-oidc-state", state);
  sessionStorage.setItem("ngelp-oidc-verifier", codeVerifier);
  sessionStorage.setItem("ngelp-oidc-redirect", redirectUri);

  const params = new URLSearchParams({
    response_type: "code",
    client_id: config.oidcClientId,
    redirect_uri: redirectUri,
    scope: scopes.join(" "),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return { url: `${meta.authorization_endpoint}?${params.toString()}`, state, codeVerifier };
}

async function tokenRequest(params: URLSearchParams): Promise<TokenSet> {
  const meta = await discover();
  const response = await fetch(meta.token_endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params.toString(),
  });
  if (!response.ok) {
    throw new Error(`Token exchange failed (${response.status})`);
  }
  return (await response.json()) as TokenSet;
}

/** Completes the callback by exchanging the authorization code for tokens. */
export async function completeCallback(
  code: string,
  state: string,
  redirectUri: string,
): Promise<TokenSet> {
  const expectedState = sessionStorage.getItem("ngelp-oidc-state");
  const verifier = sessionStorage.getItem("ngelp-oidc-verifier");
  if (!expectedState || expectedState !== state) {
    throw new Error("Login state mismatch. Please start the sign-in again.");
  }
  if (!verifier) {
    throw new Error("Login session expired. Please start the sign-in again.");
  }
  sessionStorage.removeItem("ngelp-oidc-state");
  sessionStorage.removeItem("ngelp-oidc-verifier");

  const tokens = await tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: config.oidcClientId,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
  );
  sessionStorage.removeItem("ngelp-oidc-redirect");
  return tokens;
}

export async function refresh(refreshToken: string): Promise<TokenSet> {
  return tokenRequest(
    new URLSearchParams({
      grant_type: "refresh_token",
      client_id: config.oidcClientId,
      refresh_token: refreshToken,
    }),
  );
}

export async function endSessionUrl(idTokenHint?: string, postLogoutRedirectUri?: string): Promise<string> {
  const meta = await discover();
  if (!meta.end_session_endpoint) return "";
  const params = new URLSearchParams({ client_id: config.oidcClientId });
  if (idTokenHint) params.set("id_token_hint", idTokenHint);
  if (postLogoutRedirectUri) params.set("post_logout_redirect_uri", postLogoutRedirectUri);
  return `${meta.end_session_endpoint}?${params.toString()}`;
}

export interface IdTokenClaims {
  sub: string;
  preferred_username?: string;
  email?: string;
  institution_id?: string;
  roles?: string[];
  permissions?: string[];
}

/**
 * Decodes the claims the portal needs from the ID token. The backend never trusts these values; it
 * derives authority from the validated access token. They are used only to shape the navigation.
 */
export function decodeClaims(idToken?: string): IdTokenClaims | null {
  if (!idToken) return null;
  try {
    const payload = idToken.split(".")[1];
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4))
        .split("")
        .map((c) => `%${`00${c.charCodeAt(0).toString(16)}`.slice(-2)}`)
        .join(""),
    );
    return JSON.parse(json) as IdTokenClaims;
  } catch {
    return null;
  }
}